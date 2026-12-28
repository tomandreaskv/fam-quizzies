package familyquiz;

import familyquiz.AiQuestionService.Answer;
import familyquiz.AiQuestionService.FollowUp;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import java.util.List;
import java.util.Map;
import org.springframework.core.io.FileSystemResource;
import org.springframework.core.io.Resource;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaTypeFactory;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api")
public class QuizController {
    public record GenerateRequest(@Valid @NotNull QuizRequest quiz, @NotNull List<Answer> answers) {}

    public record StartRequest(@Valid @NotNull QuizRequest quiz, @NotNull List<String> preferredIds) {}

    /** The answer is included, since the first version trusts players not to look. */
    public record QuizQuestion(String id, String text, List<String> options, int correctIndex, String explanation,
            Question.Music music, boolean hasAudioFile, Question.Difficulty difficulty, String source, List<String> sources) {}

    private final QuizService quizzes;
    private final AiQuestionService ai;
    private final QuestionStore store;
    private final AudioLibrary audio;

    public QuizController(QuizService quizzes, AiQuestionService ai, QuestionStore store, AudioLibrary audio) {
        this.quizzes = quizzes;
        this.ai = ai;
        this.store = store;
        this.audio = audio;
    }

    @GetMapping("/categories")
    List<QuizService.Category> categories() {
        return quizzes.categories();
    }

    @PostMapping("/coverage")
    QuizService.Coverage coverage(@Valid @RequestBody QuizRequest quiz) {
        return quizzes.coverage(quiz);
    }

    @PostMapping("/ai/follow-ups")
    List<FollowUp> followUps(@Valid @RequestBody QuizRequest quiz) {
        return ai.followUps(quiz);
    }

    /** Has the AI write and check what the store is missing, and returns the ids of the saved questions. */
    @PostMapping("/ai/questions")
    List<String> generate(@Valid @RequestBody GenerateRequest body) {
        int missing = quizzes.coverage(body.quiz()).missing();
        if (missing == 0) return List.of();
        return ai.generate(body.quiz(), missing, body.answers()).stream().map(Question::id).toList();
    }

    @PostMapping("/quiz")
    List<QuizQuestion> start(@Valid @RequestBody StartRequest body) {
        return quizzes.draw(body.quiz(), body.preferredIds()).stream()
                .map(q -> new QuizQuestion(q.id(), q.text(), q.options(), q.correctIndex(), q.explanation(), q.music(),
                        q.music() != null && audio.find(q.music()).isPresent(), q.meta().difficulty(),
                        q.meta().source(), q.meta().sources()))
                .toList();
    }

    @PostMapping("/questions/{id}/flag")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void flag(@PathVariable String id) {
        store.update(List.of(id), Question::flagged);
    }

    @GetMapping("/questions/{id}/audio")
    ResponseEntity<Resource> audio(@PathVariable String id) {
        return store.all().stream().filter(q -> q.id().equals(id) && q.music() != null).findFirst()
                .flatMap(q -> audio.find(q.music()))
                .map(path -> {
                    Resource file = new FileSystemResource(path);
                    return ResponseEntity.ok()
                            .contentType(MediaTypeFactory.getMediaType(file).orElse(MediaType.APPLICATION_OCTET_STREAM))
                            .body(file);
                })
                .orElse(ResponseEntity.notFound().build());
    }

    @ExceptionHandler(AiUnavailableException.class)
    @ResponseStatus(HttpStatus.SERVICE_UNAVAILABLE)
    Map<String, String> aiUnavailable(AiUnavailableException e) {
        return Map.of("message", e.getMessage());
    }
}
