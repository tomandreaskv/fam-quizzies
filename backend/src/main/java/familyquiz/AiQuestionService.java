package familyquiz;

import com.anthropic.models.beta.messages.BetaOutputConfig;
import com.fasterxml.jackson.annotation.JsonPropertyDescription;
import java.time.Clock;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.UUID;
import java.util.stream.Collectors;
import java.util.stream.Stream;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

/** Asks the AI for follow-up questions to the player, then for new quiz questions, and saves those that pass the check. */
@Service
public class AiQuestionService {
    private static final Logger log = LoggerFactory.getLogger(AiQuestionService.class);

    public record FollowUp(
            String question,
            @JsonPropertyDescription("3 to 5 short answers to tap") List<String> suggestions) {}

    public record FollowUps(List<FollowUp> followUps) {}

    public record Answer(String question, String answer) {}

    record Generated(
            String text,
            String correctAnswer,
            @JsonPropertyDescription("Exactly 3 answers that are clearly wrong") List<String> wrongAnswers,
            @JsonPropertyDescription("One sentence shown after the answer") String explanation,
            Question.Difficulty difficulty,
            Question.Audience audience,
            @JsonPropertyDescription("2 to 4 lower case topic words") List<String> tags,
            @JsonPropertyDescription("YYYY-MM-DD when the answer may stop being true, or empty if it never will")
                    String validUntil,
            @JsonPropertyDescription("Song to play, or empty if the question has no song") String songTitle,
            @JsonPropertyDescription("Artist of the song, or empty") String songArtist,
            @JsonPropertyDescription("Second where a recognisable part of the song starts, or 0")
                    int songStartSeconds) {}

    record GeneratedList(List<Generated> questions) {}

    private static final int MAX_ROUNDS = 2;

    private final QuestionStore store;
    private final QuestionChecker checker;
    private final ClaudeGateway claude;
    private final Clock clock;
    private final String model;

    public AiQuestionService(QuestionStore store, QuestionChecker checker, ClaudeGateway claude, Clock clock,
            @Value("${quiz.ai-model}") String model) {
        this.store = store;
        this.checker = checker;
        this.claude = claude;
        this.clock = clock;
        this.model = model;
    }

    public List<FollowUp> followUps(QuizRequest r) {
        String prompt = """
                A player wants a quiz, and new questions must be written for it.
                %s
                Ask the player 2 or 3 short follow-up questions that would most help you write questions
                they will enjoy, such as era, subtopic or region. Do not ask about anything already given above.
                Write in %s.
                """.formatted(describe(r), languageName(r));
        return claude.ask(model, prompt, FollowUps.class, BetaOutputConfig.Effort.LOW).value().followUps();
    }

    /**
     * Writes new questions, has each one checked, saves those that pass, and returns them. It writes a few extra,
     * and tries once more if too many are rejected, so the result can be more or fewer than {@code needed}.
     */
    public List<Question> generate(QuizRequest r, int needed, List<Answer> answers) {
        var saved = new ArrayList<Question>();
        var rejected = new ArrayList<Question>();
        for (int round = 1; round <= MAX_ROUNDS && saved.size() < needed; round++) {
            int missing = needed - saved.size();
            var written = write(r, missing + Math.ceilDiv(missing, 4), answers, rejected);
            var passed = checker.check(written);
            var added = store.addNew(passed);
            saved.addAll(added);
            var passedIds = passed.stream().map(Question::id).collect(Collectors.toSet());
            written.stream().filter(q -> !passedIds.contains(q.id())).forEach(rejected::add);
            log.info("Round {} for {}: {} written, {} passed the check, {} saved", round, r.category(),
                    written.size(), passed.size(), added.size());
        }
        if (saved.isEmpty()) {
            throw new AiUnavailableException("No new question passed the check. Try other choices.", null);
        }
        return saved;
    }

    private List<Question> write(QuizRequest r, int howMany, List<Answer> answers, List<Question> rejected) {
        String wishes = answers.stream().filter(a -> a.answer() != null && !a.answer().isBlank())
                .map(a -> "- " + a.question() + " " + a.answer()).collect(Collectors.joining("\n"));
        // Newest first, because those are the ones the model is most likely to write again.
        var stored = store.all().reversed().stream().filter(q -> q.category().equals(r.category())).limit(200);
        String existing = Stream.concat(rejected.stream(), stored)
                .map(q -> "- " + q.text() + (q.music() == null ? "" : " [" + q.music().title() + "]"))
                .collect(Collectors.joining("\n"));
        String prompt = """
                Write %d multiple choice quiz questions.
                %s
                Today is %s.

                What the player answered when asked for more detail:
                %s

                Rules:
                - Only use facts you are certain of. Each question has exactly one correct answer.
                - Write the question, the answers and the explanation in %s. Keep tags in lower case English.
                - Do not give the answer away in the question.
                %s

                These are already stored or were rejected, so do not repeat them:
                %s
                """.formatted(howMany, describe(r), LocalDate.now(clock.withZone(ZoneOffset.UTC)),
                wishes.isEmpty() ? "- nothing more" : wishes, languageName(r), songRule(r),
                existing.isEmpty() ? "- none" : existing);

        var valid = new ArrayList<Question>();
        for (Generated g : claude.ask(model, prompt, GeneratedList.class, BetaOutputConfig.Effort.MEDIUM).value().questions()) {
            Question q = toQuestion(g, r);
            if (q != null) valid.add(q);
        }
        return valid;
    }

    /** Returns null when the model's question can't be used. */
    private Question toQuestion(Generated g, QuizRequest r) {
        var options = new ArrayList<>(g.wrongAnswers());
        options.add(g.correctAnswer());
        boolean fourDifferent = options.size() == 4
                && options.stream().map(o -> o.strip().toLowerCase()).filter(o -> !o.isEmpty()).distinct().count() == 4;
        boolean songMissing = r.category().equals("music") && (g.songTitle().isBlank() || g.songArtist().isBlank());
        if (g.text().isBlank() || !fourDifferent || songMissing) return null;
        Collections.shuffle(options);

        var tags = new ArrayList<>(g.tags().stream().map(t -> t.strip().toLowerCase()).toList());
        if (!r.topic().isEmpty() && !tags.contains(r.topic())) tags.add(r.topic());

        var music = g.songTitle().isBlank() ? null
                : new Question.Music(g.songTitle(), g.songArtist(), Math.max(0, g.songStartSeconds()));
        return new Question(UUID.randomUUID().toString(), r.category(), g.text(), options,
                options.indexOf(g.correctAnswer()), g.explanation(), music,
                new Question.Meta(r.difficulty() != null ? r.difficulty() : g.difficulty(), g.audience(), r.language(),
                        tags, "ai", clock.instant(), 0, null, parseDate(g.validUntil()), false,
                        null, List.of()));
    }

    private static LocalDate parseDate(String s) {
        try {
            return s.isBlank() ? null : LocalDate.parse(s.strip());
        } catch (DateTimeParseException e) {
            return null;
        }
    }

    private static String describe(QuizRequest r) {
        String audience = switch (r.audience()) {
            case KIDS -> "children aged about 6 to 11 (use audience KIDS)";
            case FAMILY -> "a family with children and adults together (use audience KIDS or FAMILY)";
            case ADULTS -> "adults (use audience FAMILY or ADULTS)";
        };
        return "Category: %s\nTopic within the category: %s\nDifficulty: %s\nPlayers: %s".formatted(
                r.category(), r.topic().isEmpty() ? "any" : r.topic(),
                r.difficulty() == null ? "a mix of EASY, MEDIUM and HARD" : r.difficulty(), audience);
    }

    private static String songRule(QuizRequest r) {
        return r.category().equals("music")
                ? "- Every question is about one well-known song that the players hear while they think. The music "
                        + "player shows them the title, artist and album, so never ask for those. Do not name the "
                        + "song in the question."
                : "- Leave the song fields empty.";
    }

    private static String languageName(QuizRequest r) {
        return languageName(r.language());
    }

    static String languageName(String code) {
        return code.equals("no") ? "Norwegian (bokmål)" : "English";
    }
}
