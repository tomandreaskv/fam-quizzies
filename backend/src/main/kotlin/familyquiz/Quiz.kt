package familyquiz

import jakarta.validation.constraints.Max
import jakarta.validation.constraints.Min
import jakarta.validation.constraints.NotBlank
import jakarta.validation.constraints.Pattern
import jakarta.validation.constraints.Size
import java.time.Instant

/** What the quizmaster asked for. A null difficulty means mixed. */
data class Brief(
    @field:NotBlank @field:Size(max = 100) val title: String,
    /** Free text about the evening and the people, for the AI. */
    @field:Size(max = 2000) val occasion: String = "",
    @field:Size(min = 1, max = 8) val categories: List<@NotBlank @Size(max = 40) String>,
    val audience: Audience,
    val difficulty: Difficulty? = null,
    @field:Pattern(regexp = "nb|en") val language: String,
    @field:Size(min = 1) val types: List<QuestionType> = QuestionType.entries,
    /** How many questions about the world. Family questions come in addition. */
    @field:Min(1) @field:Max(30) val count: Int,
    @field:Min(5) @field:Max(120) val clipSeconds: Int = 20,
)

data class Answer(val question: String, val answer: String)

/** What the quizmaster wants changed in a question, and what the AI suggests. */
data class Note(
    val questionId: String,
    val comment: String,
    /** Checked, but not in use until the quizmaster accepts it. */
    val proposal: Question? = null,
    /** The AI tried, and nothing it wrote passed the check. */
    val failed: Boolean = false,
)

/** One entry in quizzes.json. It points to questions by id. */
data class Quiz(
    val id: String,
    val brief: Brief,
    val answers: List<Answer> = emptyList(),
    val questionIds: List<String> = emptyList(),
    /** Questions the quizmaster took out, so they are not suggested again for this quiz. */
    val removedIds: List<String> = emptyList(),
    val notes: List<Note> = emptyList(),
    val createdAt: Instant,
)
