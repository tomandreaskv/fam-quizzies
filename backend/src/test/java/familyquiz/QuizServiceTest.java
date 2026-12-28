package familyquiz;

import static org.assertj.core.api.Assertions.assertThat;

import familyquiz.Question.Audience;
import familyquiz.Question.Difficulty;
import java.nio.file.Path;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

class QuizServiceTest {
    private static final Instant NOW = Instant.parse("2027-01-01T12:00:00Z");
    private static final QuizRequest FAMILY_FILM = request("film", null, Audience.FAMILY, "en", 10, "");

    @TempDir Path dir;
    QuestionStore store;
    QuizService quizzes;

    @BeforeEach
    void setUp() throws Exception {
        store = new QuestionStore(dir);
        quizzes = at(NOW);
    }

    @Test
    void seedFillsAFirstFamilyQuizInEveryDefaultCategory() {
        for (String category : QuizService.DEFAULT_CATEGORIES) {
            var r = request(category, null, Audience.FAMILY, "en", 10, "");
            assertThat(quizzes.coverage(r).enough()).as(category).isTrue();
            assertThat(quizzes.draw(r, List.of())).hasSize(10).doesNotHaveDuplicates();
        }
    }

    @Test
    void playedQuestionsStopCountingUntilTheRepeatPeriodHasPassed() {
        quizzes.draw(FAMILY_FILM, List.of());

        assertThat(quizzes.coverage(FAMILY_FILM)).isEqualTo(new QuizService.Coverage(10, 11, 1, 9, false));
        assertThat(at(NOW.plus(Duration.ofDays(31))).coverage(FAMILY_FILM).enough()).isTrue();
    }

    @Test
    void metadataNarrowsWhatMatches() {
        assertThat(quizzes.coverage(request("film", null, Audience.KIDS, "en", 5, "")).matching()).isEqualTo(4);
        assertThat(quizzes.coverage(request("film", Difficulty.HARD, Audience.ADULTS, "en", 5, "")).matching()).isEqualTo(2);
        assertThat(quizzes.coverage(request("film", null, Audience.FAMILY, "en", 5, "Pixar")).matching()).isEqualTo(3);
        assertThat(quizzes.coverage(request("film", null, Audience.FAMILY, "no", 5, "")).matching()).isZero();
        assertThat(quizzes.coverage(request("football", null, Audience.FAMILY, "en", 5, "")).missing()).isEqualTo(5);
    }

    @Test
    void flaggedQuestionsAreNeverDrawnAndChangesSurviveARestart() throws Exception {
        store.update(List.of("seed-film-01"), Question::flagged);
        store = new QuestionStore(dir);
        quizzes = at(NOW);

        assertThat(quizzes.draw(FAMILY_FILM, List.of("seed-film-01"))).extracting(Question::id).doesNotContain("seed-film-01");
    }

    @Test
    void storeSkipsAQuestionItAlreadyHas() {
        assertThat(store.addNew(List.of(store.all().getFirst()))).isEmpty();
    }

    private QuizService at(Instant now) {
        return new QuizService(store, Clock.fixed(now, ZoneOffset.UTC), 30);
    }

    private static QuizRequest request(String c, Difficulty d, Audience a, String lang, int count, String topic) {
        return new QuizRequest(c, d, a, lang, count, topic);
    }
}
