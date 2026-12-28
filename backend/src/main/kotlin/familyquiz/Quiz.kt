package familyquiz

import jakarta.validation.constraints.Max
import jakarta.validation.constraints.Min
import jakarta.validation.constraints.NotBlank
import jakarta.validation.constraints.Pattern
import jakarta.validation.constraints.Size
import java.time.Instant

/**
 * How stored questions are used when the AI makes a quiz. With [UNPLAYED] they are those that none of the guests have
 * heard, and with [PLAYED_TOO] also those that only some have heard. Without guests it depends on when a question was last
 * played. The AI writes what is missing, at least half with [HALF], and everything with [NONE].
 */
enum class Reuse { UNPLAYED, PLAYED_TOO, HALF, NONE }

/** What the quizmaster asked for. A null difficulty means mixed. */
data class Brief(
    @field:NotBlank @field:Size(max = 100) val title: String,
    /** Free text about the evening and the people, for the AI. */
    @field:Size(max = 2000) val occasion: String = "",
    @field:Size(min = 1, max = 12) val categories: List<@NotBlank @Size(max = 40) String>,
    val audience: Audience,
    val difficulty: Difficulty? = null,
    @field:Pattern(regexp = "nb|en") val language: String,
    @field:Size(min = 1) val types: List<QuestionType> = QuestionType.entries,
    /** How many questions about the world. Family questions come in addition. */
    @field:Min(1) @field:Max(30) val count: Int,
    @field:Min(5) @field:Max(120) val clipSeconds: Int = 20,
    val reuse: Reuse = Reuse.UNPLAYED,
    /** The names of those who will be there. Never sent to the AI or logged. */
    @field:Size(max = 60) val guests: List<@NotBlank @Size(max = 40) String> = emptyList(),
    /** How many of the questions each category gets, compared with the others. Empty means the same for all. */
    @field:Size(max = 12) val shares: Map<@NotBlank @Size(max = 40) String, @Min(0) @Max(30) Int> = emptyMap(),
) {
    /** [total] questions divided by [shares]. What is left after rounding down goes to those that lost the most. */
    fun split(total: Int = count): Map<String, Int> {
        val weights = categories.associateWith { if (shares.isEmpty()) 1 else shares[it] ?: 0 }
        val sum = weights.values.sum()
        if (sum == 0) return copy(shares = emptyMap()).split(total)
        val split = weights.mapValues { (_, weight) -> maxOf(0, total) * weight / sum }
        val first = categories.sortedByDescending { maxOf(0, total) * weights.getValue(it) % sum }.take(maxOf(0, total) - split.values.sum())
        return split.mapValues { (category, n) -> if (category in first) n + 1 else n }
    }

    /** With one name for each theme, so "Romfart" and "verdensrommet" become the same category. */
    fun canonical(): Brief = copy(
        categories = categories.map(Themes::canonical).distinct(),
        shares = shares.entries.groupBy({ Themes.canonical(it.key) }, { it.value }).mapValues { it.value.sum() },
    )
}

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

/** A question with a chance of extra points. It counts only when the quizmaster turns it on during the quiz. */
data class Bonus(
    val questionId: String,
    /** What gives the extra point, such as naming the artist too. May be empty. Also the idea that the AI works from. */
    val text: String = "",
    val answer: WrittenAnswer? = null,
    /** Where the AI confirmed the answer. Empty when the quizmaster wrote it. */
    val sources: List<String> = emptyList(),
    /** Written and checked by the AI, but not in use until the quizmaster accepts it. */
    val proposal: Question? = null,
    /** The AI tried, and nothing it wrote passed the check. */
    val failed: Boolean = false,
) {
    companion object {
        const val MAX_TEXT = 120
    }
}

/** One entry in quizzes.json. It points to questions by id. */
data class Quiz(
    val id: String,
    val brief: Brief,
    val answers: List<Answer> = emptyList(),
    val questionIds: List<String> = emptyList(),
    /**
     * The category a question counts as in this quiz, by its id, when it is stored under another. A question about
     * space may be stored under science, and still be used for the theme "romfart".
     */
    val themes: Map<String, String> = emptyMap(),
    /** Questions the quizmaster took out, so they are not suggested again for this quiz. */
    val removedIds: List<String> = emptyList(),
    val notes: List<Note> = emptyList(),
    val bonuses: List<Bonus> = emptyList(),
    /** How it will be played, also in the rehearsal. The [game] keeps the one it was started with. */
    val scoring: Scoring = Scoring.SHEETS,
    /** How long the teams have to write each answer, or 0 for no countdown. */
    val answerSeconds: Int = 0,
    val twists: Twists = Twists(),
    /** Questions kept for a tie-break. They are not part of the quiz itself. */
    val spareIds: List<String> = emptyList(),
    val board: Board? = null,
    /** The layout of the answer sheets when they were last printed, to warn if the quiz has changed since. */
    val printedSheet: String? = null,
    /** The latest evening it was played with points, or null. */
    val game: Game? = null,
    /** The latest evening it was played, or null if that was only a test. */
    val eveningId: String? = null,
    /** Roughly what the AI has cost for this quiz, in US dollars. */
    val aiCost: Double = 0.0,
    val createdAt: Instant,
)

/** Whether the AI wrote the question after the quiz was made. */
fun Quiz.isNew(q: Question): Boolean = q.source == Source.AI && q.createdAt >= createdAt

/** The question as it is in this quiz. */
fun Quiz.themed(q: Question): Question = themes[q.id]?.let { q.copy(category = it) } ?: q

/** With the names that [Brief.canonical] gives the categories, everywhere the quiz has one. */
fun Quiz.canonical(): Quiz {
    fun Question.renamed() = copy(category = Themes.canonical(category))
    return copy(
        brief = brief.canonical(),
        themes = themes.mapValues { Themes.canonical(it.value) },
        notes = notes.map { it.copy(proposal = it.proposal?.renamed()) },
        bonuses = bonuses.map { it.copy(proposal = it.proposal?.renamed()) },
        twists = twists.copy(
            interludes = twists.interludes.map { it.copy(afterCategory = Themes.canonical(it.afterCategory)) }.distinctBy { it.afterCategory },
        ),
        board = board?.let { b -> b.copy(columns = b.columns.map { it.copy(category = Themes.canonical(it.category)) }) },
        game = game?.let { g ->
            g.copy(
                roundPoints = g.roundPoints.groupBy { it.teamId to Themes.canonical(it.category) }
                    .map { (key, same) -> RoundPoints(key.first, key.second, same.sumOf { it.points }) },
                sheetMarks = g.sheetMarks.map { it.copy(category = Themes.canonical(it.category)) },
                spins = g.spins.map { it.copy(afterCategory = Themes.canonical(it.afterCategory)) },
            )
        },
    )
}

/** Every stored question the quiz points to, now or in the latest game. */
fun Quiz.usedIds(): Set<String> =
    (questionIds + spareIds + board?.questionIds.orEmpty() + game?.usedSpareIds.orEmpty() + game?.boardTurns.orEmpty().map { it.questionId }).toSet()

/**
 * Questions that must not be suggested for this quiz, because it has them already or had them taken out. Those that only
 * ask nearly the same are found by [QuizMaker.takenForQuiz] and [QuizMaker.takenForBoard].
 */
fun Quiz.takenIds(): List<String> = questionIds + removedIds + spareIds + board?.questionIds.orEmpty()
