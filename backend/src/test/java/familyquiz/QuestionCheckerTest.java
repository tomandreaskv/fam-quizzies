package familyquiz;

import static org.assertj.core.api.Assertions.assertThat;

import familyquiz.QuestionChecker.Finding;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import org.junit.jupiter.api.Test;

class QuestionCheckerTest {
    private static final Instant NOW = Instant.parse("2027-01-01T12:00:00Z");
    private static final String PAGE = "https://example.org/norway";

    /** Oslo is option 2. */
    private static final Question QUESTION = new Question("q1", "geography", "What is the capital of Norway?",
            List.of("Bergen", "Oslo", "Trondheim", "Stavanger"), 1, "From the writer.", null,
            new Question.Meta(Question.Difficulty.EASY, Question.Audience.KIDS, "en", List.of(), "ai", NOW, 0, null,
                    null, false, null, List.of()));

    private final QuestionChecker checker = new QuestionChecker(null, Clock.fixed(NOW, ZoneOffset.UTC), "any");

    @Test
    void agreementWithARealSourcePassesAndKeepsTheCheckedExplanation() {
        var q = judge(true, List.of(2), List.of(PAGE, "https://made-up.example")).orElseThrow();

        assertThat(q.explanation()).isEqualTo("From the checker.");
        assertThat(q.meta().verifiedAt()).isEqualTo(NOW);
        assertThat(q.meta().sources()).containsExactly(PAGE);
    }

    @Test
    void anythingLessIsRejected() {
        assertThat(judge(true, List.of(1), List.of(PAGE))).as("another answer").isEmpty();
        assertThat(judge(true, List.of(1, 2), List.of(PAGE))).as("two correct answers").isEmpty();
        assertThat(judge(true, List.of(), List.of(PAGE))).as("no correct answer").isEmpty();
        assertThat(judge(false, List.of(2), List.of(PAGE))).as("unsound question").isEmpty();
        assertThat(judge(true, List.of(2), List.of())).as("no source").isEmpty();
        assertThat(judge(true, List.of(2), List.of("https://made-up.example"))).as("made-up source").isEmpty();
    }

    private Optional<Question> judge(boolean sound, List<Integer> correct, List<String> urls) {
        return checker.judge(QUESTION, new Finding(1, correct, sound, "From the checker.", urls, ""), Set.of(PAGE));
    }
}
