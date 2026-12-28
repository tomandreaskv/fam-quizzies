package familyquiz

import java.math.BigDecimal
import java.time.Instant
import java.time.LocalDate

/**
 * With [CLOSEST_NUMBER] everyone guesses a number, and the closest guess wins. With [WRITTEN] there are no options, and
 * everyone writes the answer on paper.
 */
enum class QuestionType { MULTIPLE_CHOICE, TRUE_FALSE, CLOSEST_NUMBER, WRITTEN }

enum class Difficulty { EASY, MEDIUM, HARD }

enum class Audience {
    KIDS, FAMILY, ADULTS;

    /** Which questions suit a quiz for this audience, by who they were written for. */
    val suitable: List<Audience>
        get() = when (this) {
            KIDS -> listOf(KIDS)
            FAMILY -> listOf(KIDS, FAMILY)
            ADULTS -> listOf(FAMILY, ADULTS)
        }
}

enum class Source { BUNDLED, AI, OWN }

/**
 * One entry in questions.json. Nothing in it depends on this app, so the file can be reused elsewhere.
 * [options] and [correctOptionId] are for the types with options, [number] is for [QuestionType.CLOSEST_NUMBER], and
 * [written] is for [QuestionType.WRITTEN].
 */
data class Question(
    val id: String,
    val type: QuestionType,
    /** ISO 639-1 code. A translation is a question of its own, and [translationOf] is the id it was made from. */
    val language: String,
    val translationOf: String? = null,
    val category: String,
    val difficulty: Difficulty,
    val audience: Audience,
    val tags: List<String> = emptyList(),
    val text: String,
    val options: List<Option> = emptyList(),
    val correctOptionId: String? = null,
    val number: NumberAnswer? = null,
    val written: WrittenAnswer? = null,
    val explanation: String,
    val music: Music? = null,
    /** Last day the answer is known to hold, for facts that change. */
    val validUntil: LocalDate? = null,
    val source: Source,
    val createdAt: Instant,
    /**
     * Written by the quizmaster, perhaps about the guests. It is saved in private-questions.json instead, never
     * sent to the AI, and never suggested for another quiz.
     */
    val personal: Boolean = false,
    val audit: Audit = Audit(),
)

data class Option(val id: String, val text: String)

data class NumberAnswer(val value: BigDecimal, val unit: String = "")

/** [accepted] holds other spellings and shorter forms that also give a point. The quizmaster does the marking. */
data class WrittenAnswer(val text: String, val accepted: List<String> = emptyList())

/** Gives the options the ids a, b, c and d. */
fun optionsOf(texts: List<String>) = texts.mapIndexed { i, text -> Option(('a' + i).toString(), text) }

/** Both options of a true or false question. Their ids are "true" and "false" in every language. */
fun trueFalseOptions(language: String) =
    if (language == "nb") listOf(Option("true", "Sant"), Option("false", "Usant"))
    else listOf(Option("true", "True"), Option("false", "False"))

data class Music(val title: String, val artist: String, val startSeconds: Int = 0)

/** Whether someone other than the writer has confirmed the answer. */
data class Audit(
    val status: Status = Status.UNCHECKED,
    val checkedAt: Instant? = null,
    val sources: List<String> = emptyList(),
    val note: String? = null,
) {
    /** A [REJECTED] question stays in the file, so it is not written again, but is never used. */
    enum class Status { UNCHECKED, VERIFIED, REJECTED }
}

/** Lower case letters and digits only, so punctuation and spacing do not hide a match. */
fun normalize(s: String) = s.lowercase().filter(Char::isLetterOrDigit)
