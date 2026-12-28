package familyquiz;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

/** What the player asked for. A null difficulty means mixed; a blank topic means the whole category. */
public record QuizRequest(
        @NotBlank @Size(max = 40) String category,
        Question.Difficulty difficulty,
        @NotNull Question.Audience audience,
        @NotNull @Pattern(regexp = "en|no") String language,
        @Min(1) @Max(20) int count,
        @Size(max = 80) String topic) {

    public QuizRequest {
        category = category == null ? null : category.strip().toLowerCase();
        topic = topic == null ? "" : topic.strip().toLowerCase();
    }
}
