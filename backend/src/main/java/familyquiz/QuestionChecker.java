package familyquiz;

import com.anthropic.models.beta.messages.BetaOutputConfig;
import com.fasterxml.jackson.annotation.JsonPropertyDescription;
import java.time.Clock;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.concurrent.CompletionException;
import java.util.concurrent.Executors;
import java.util.concurrent.CompletableFuture;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

/**
 * A second AI that answers each new question itself from web sources. It is not told which answer the writer
 * marked as correct, so it can't simply agree. A question passes only when both arrive at the same answer.
 */
@Service
public class QuestionChecker {
    private static final Logger log = LoggerFactory.getLogger(QuestionChecker.class);
    private static final int BATCH_SIZE = 5;
    private static final int SEARCHES_PER_QUESTION = 2;

    record Finding(
            int questionNumber,
            @JsonPropertyDescription("The number of every option that is a correct answer. Empty if none is")
                    List<Integer> correctOptions,
            @JsonPropertyDescription("False if the question is unclear, contains a false claim, depends on opinion, "
                    + "or could not be confirmed by a source")
                    boolean sound,
            @JsonPropertyDescription("One sentence for the players that confirms the answer, from the sources only")
                    String explanation,
            @JsonPropertyDescription("Exact URLs of the search results that confirm the answer")
                    List<String> sourceUrls,
            @JsonPropertyDescription("What is wrong with the question, or empty") String problem) {}

    record Findings(List<Finding> findings) {}

    private final ClaudeGateway claude;
    private final Clock clock;
    private final String model;

    public QuestionChecker(ClaudeGateway claude, Clock clock, @Value("${quiz.ai-checker-model}") String model) {
        this.claude = claude;
        this.clock = clock;
        this.model = model;
    }

    /** Returns only the questions that passed. A batch the AI could not check counts as not passed. */
    public List<Question> check(List<Question> questions) {
        var passed = new ArrayList<Question>();
        AiUnavailableException failure = null;
        try (var threads = Executors.newVirtualThreadPerTaskExecutor()) {
            var batches = new ArrayList<CompletableFuture<List<Question>>>();
            for (int i = 0; i < questions.size(); i += BATCH_SIZE) {
                var batch = questions.subList(i, Math.min(i + BATCH_SIZE, questions.size()));
                batches.add(CompletableFuture.supplyAsync(() -> checkBatch(batch), threads));
            }
            for (var batch : batches) {
                try {
                    passed.addAll(batch.join());
                } catch (CompletionException e) {
                    if (!(e.getCause() instanceof AiUnavailableException unavailable)) throw e;
                    log.warn("A batch could not be checked: {}", unavailable.getMessage());
                    failure = unavailable;
                }
            }
        }
        if (passed.isEmpty() && failure != null) throw failure;
        return passed;
    }

    private List<Question> checkBatch(List<Question> batch) {
        var list = new StringBuilder();
        for (int i = 0; i < batch.size(); i++) {
            Question q = batch.get(i);
            list.append("\nQuestion ").append(i + 1).append(": ").append(q.text()).append('\n');
            if (q.music() != null) {
                list.append("The players hear the song \"").append(q.music().title()).append("\" by ")
                        .append(q.music().artist()).append(".\n");
            }
            for (int o = 0; o < q.options().size(); o++) {
                list.append("  ").append(o + 1).append(". ").append(q.options().get(o)).append('\n');
            }
        }
        String prompt = """
                You check quiz questions before a family plays them. A wrong answer key spoils the quiz, so reject
                a question whenever you are in doubt.

                For each question, search the web and work out the answer yourself. Do not rely on memory alone.
                Test every option, because a question where two options can be correct must be rejected.
                Also check the claims inside the question, such as names, years and places.
                Prefer encyclopedias, official sites and established news over quiz sites and forums.
                Give one finding for each question. Write the explanations in %s. Today is %s.
                %s""".formatted(AiQuestionService.languageName(batch.getFirst().meta().language()),
                LocalDate.now(clock.withZone(ZoneOffset.UTC)), list);

        var reply = claude.askWithWebSearch(model, prompt, Findings.class, BetaOutputConfig.Effort.MEDIUM,
                batch.size() * SEARCHES_PER_QUESTION);
        var passed = new ArrayList<Question>();
        for (int i = 0; i < batch.size(); i++) {
            int number = i + 1;
            Question q = batch.get(i);
            reply.value().findings().stream().filter(f -> f.questionNumber() == number).findFirst()
                    .flatMap(f -> judge(q, f, reply.foundUrls()))
                    .ifPresentOrElse(passed::add, () -> log.info("Rejected: {}", q.text()));
        }
        return passed;
    }

    /** The rules are applied here, in code, so the checker can't wave a question through. */
    Optional<Question> judge(Question q, Finding f, Set<String> foundUrls) {
        boolean sameAnswer = f.correctOptions().equals(List.of(q.correctIndex() + 1));
        // The web search must really have returned the page, so a made-up link does not count.
        var sources = f.sourceUrls().stream().filter(foundUrls::contains).filter(u -> u.startsWith("http"))
                .distinct().limit(3).toList();
        if (!f.sound() || !sameAnswer || sources.isEmpty() || f.explanation().isBlank()) {
            log.info("Check failed: sound={}, sameAnswer={}, sources={}, problem={}", f.sound(), sameAnswer,
                    sources.size(), f.problem());
            return Optional.empty();
        }
        return Optional.of(q.verified(clock.instant(), f.explanation(), sources));
    }
}
