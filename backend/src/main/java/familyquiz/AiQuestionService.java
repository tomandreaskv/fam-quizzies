package familyquiz;

import com.anthropic.client.AnthropicClient;
import com.anthropic.client.okhttp.AnthropicOkHttpClient;
import com.anthropic.errors.AnthropicException;
import com.anthropic.errors.PermissionDeniedException;
import com.anthropic.errors.RateLimitException;
import com.anthropic.errors.UnauthorizedException;
import com.anthropic.models.beta.AnthropicBeta;
import com.anthropic.models.beta.messages.BetaOutputConfig;
import com.anthropic.models.beta.messages.BetaStopReason;
import com.anthropic.models.beta.messages.MessageCreateParams;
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
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

/** Asks Claude for follow-up questions to the player, and then for new quiz questions. */
@Service
public class AiQuestionService {
    private static final Logger log = LoggerFactory.getLogger(AiQuestionService.class);

    /** The message is shown to the player. */
    public static class AiUnavailableException extends RuntimeException {
        AiUnavailableException(String message, Throwable cause) {
            super(message, cause);
        }
    }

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

    private final QuestionStore store;
    private final Clock clock;
    private final String model;
    private AnthropicClient client;

    public AiQuestionService(QuestionStore store, Clock clock, @Value("${quiz.ai-model}") String model) {
        this.store = store;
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
        return ask(prompt, FollowUps.class, BetaOutputConfig.Effort.LOW).followUps();
    }

    /** Writes new questions, stores the valid ones, and returns those. */
    public List<Question> generate(QuizRequest r, int howMany, List<Answer> answers) {
        String wishes = answers.stream().filter(a -> a.answer() != null && !a.answer().isBlank())
                .map(a -> "- " + a.question() + " " + a.answer()).collect(Collectors.joining("\n"));
        // Newest first, because those are the ones the model is most likely to write again.
        String existing = store.all().reversed().stream().filter(q -> q.category().equals(r.category())).limit(200)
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

                These are already stored, so do not repeat them:
                %s
                """.formatted(howMany, describe(r), LocalDate.now(clock.withZone(ZoneOffset.UTC)),
                wishes.isEmpty() ? "- nothing more" : wishes, languageName(r), songRule(r),
                existing.isEmpty() ? "- none" : existing);

        var valid = new ArrayList<Question>();
        for (Generated g : ask(prompt, GeneratedList.class, BetaOutputConfig.Effort.MEDIUM).questions()) {
            Question q = toQuestion(g, r);
            if (q != null) valid.add(q);
        }
        var added = store.addNew(valid);
        log.info("AI added {} of {} requested questions for {}", added.size(), howMany, r.category());
        return added;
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
                        tags, "ai", clock.instant(), 0, null, parseDate(g.validUntil()), false));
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
        return r.language().equals("no") ? "Norwegian (bokmål)" : "English";
    }

    private <T> T ask(String prompt, Class<T> answerType, BetaOutputConfig.Effort effort) {
        try {
            var params = MessageCreateParams.builder()
                    .model(model)
                    .maxTokens(16000L)
                    // If a safety filter wrongly refuses, the API retries on another Claude model.
                    .addBeta(AnthropicBeta.SERVER_SIDE_FALLBACK_2026_07_01)
                    .fallbacksDefault()
                    .outputConfig(BetaOutputConfig.builder().effort(effort).build())
                    .outputConfig(answerType)
                    .addUserMessage(prompt)
                    .build();
            var response = client().beta().messages().create(params);
            var stop = response.stopReason().orElse(null);
            if (!BetaStopReason.END_TURN.equals(stop)) {
                log.warn("AI response not usable, stop reason {}", stop);
                throw new AiUnavailableException("The AI could not write questions for this. Try other choices.", null);
            }
            return response.content().stream().flatMap(b -> b.text().stream())
                    .reduce((first, last) -> last)
                    .orElseThrow(() -> new AiUnavailableException("The AI sent an empty answer. Try again.", null))
                    .text();
        } catch (UnauthorizedException | PermissionDeniedException e) {
            throw new AiUnavailableException("The AI key was not accepted. Check ANTHROPIC_API_KEY.", e);
        } catch (RateLimitException e) {
            throw new AiUnavailableException("The AI is busy. Wait a minute and try again.", e);
        } catch (AnthropicException e) {
            log.warn("AI request failed", e);
            throw new AiUnavailableException("Could not reach the AI. Check the key and the network.", e);
        }
    }

    private synchronized AnthropicClient client() {
        if (client == null) client = AnthropicOkHttpClient.fromEnv();
        return client;
    }
}
