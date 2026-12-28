package familyquiz

import jakarta.validation.Valid
import jakarta.validation.constraints.NotBlank
import jakarta.validation.constraints.Size
import java.math.BigDecimal

/**
 * The scoreboard of the evening. The quizmaster keeps it, and the browser works out the standings. The names are about
 * the guests, so they stay in quizzes.json and are never sent to the AI.
 */
data class Game(
    val scoring: Scoring = Scoring.SHEETS,
    @field:Size(max = 10) val teams: List<@Valid Team> = emptyList(),
    /** One entry for each point given, so a point can be taken back on the right question. */
    @field:Size(max = 2000) val points: List<Point> = emptyList(),
    /** One total for each team and category, from the answer sheets. */
    @field:Size(max = 500) val roundPoints: List<RoundPoints> = emptyList(),
    /** What each team guessed in closest wins. The browser finds the closest when the answer is shown. */
    @field:Size(max = 1000) val guesses: List<Guess> = emptyList(),
    /** Questions where the quizmaster has turned the bonus on. */
    @field:Size(max = 100) val activeBonusIds: List<String> = emptyList(),
    /** Oldest first. Only the last one can still be going on. */
    @field:Size(max = 50) val tiebreaks: List<Tiebreak> = emptyList(),
    /** Spare questions that have been shown, also in a tie-break that was cancelled. */
    @field:Size(max = 200) val usedSpareIds: List<String> = emptyList(),
)

/**
 * With [SHEETS] the quiz is played one category at a time, everyone writes the answers on paper, and the answers are
 * shown when the sheets are handed in. With [LIVE] each answer is shown at once, and so are the points.
 */
enum class Scoring { SHEETS, LIVE }

/** A team, or one person playing alone. */
data class Team(
    @field:NotBlank @field:Size(max = 64) val id: String,
    @field:NotBlank @field:Size(max = 30) val name: String,
    /** Points the quizmaster added or took away outside the questions. */
    val adjustment: Int = 0,
)

data class Point(val teamId: String, val questionId: String, val bonus: Boolean = false)

data class RoundPoints(val teamId: String, val category: String, val points: Int)

data class Guess(val teamId: String, val questionId: String, val value: BigDecimal)

/** In a [SHOWDOWN] the closest guess wins. In [LAST_STANDING] a wrong answer puts a team out. */
enum class TiebreakMode(val types: List<QuestionType>, val spares: Int) {
    SHOWDOWN(listOf(QuestionType.CLOSEST_NUMBER), 4),
    LAST_STANDING(listOf(QuestionType.TRUE_FALSE, QuestionType.MULTIPLE_CHOICE, QuestionType.WRITTEN), 8),
}

/** Won when only one of [teamIds] is not in [outIds]. */
data class Tiebreak(
    val mode: TiebreakMode,
    val teamIds: List<String>,
    val outIds: List<String> = emptyList(),
    /** The spare question on the screen. Null when there are none left, and the quizmaster asks one. */
    val questionId: String? = null,
)
