package familyquiz

import com.fasterxml.jackson.annotation.JsonAlias
import com.fasterxml.jackson.annotation.JsonFormat
import jakarta.validation.Valid
import jakarta.validation.constraints.Min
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
    /** A total written for a team and category. It counts instead of [sheetMarks], so nothing is counted twice. */
    @field:Size(max = 500) val roundPoints: List<RoundPoints> = emptyList(),
    /** What each team guessed in closest wins. The browser finds the closest when the answer is shown. */
    @field:Size(max = 1000) val guesses: List<Guess> = emptyList(),
    /** Questions where the quizmaster has turned the bonus on. */
    @field:Size(max = 100) val activeBonusIds: List<String> = emptyList(),
    /** Oldest first. Only the last one can still be going on. */
    @field:Size(max = 50) val tiebreaks: List<Tiebreak> = emptyList(),
    @field:Size(max = 100) val spins: List<Spin> = emptyList(),
    /** What each team risked on the last question. */
    @field:Size(max = 10) val bets: List<@Valid Bet> = emptyList(),
    /** Spare questions that have been shown, also in a tie-break that was cancelled. */
    @field:Size(max = 200) val usedSpareIds: List<String> = emptyList(),
    /** The opened squares of the Jeopardy board, oldest first. */
    @field:Size(max = 100) val boardTurns: List<BoardTurn> = emptyList(),
    /** The team drawn to choose the first square. The browser draws, and null means it has not been done. */
    @field:Size(max = 64) val boardStarter: String? = null,
    /** The screen the quiz has come to, so it can go on from there. */
    @field:Min(0) val position: Int = 0,
    /** The teams that were right on each question on the answer sheets. */
    @field:Size(max = 2000) val sheetMarks: List<SheetMark> = emptyList(),
    /** Everyone plays alone, so each of the [teams] is one person. */
    val solo: Boolean = false,
)

/**
 * With [SHEETS] the quiz is played one category at a time, everyone writes the answers on paper, and the answers are
 * shown when the sheets are handed in. With [SHEETS_AT_END] that is after the last category. With [LIVE] each answer is
 * shown at once, and so are the points.
 */
enum class Scoring { SHEETS, SHEETS_AT_END, LIVE }

/** A team, or one person playing alone. */
data class Team(
    @field:NotBlank @field:Size(max = 64) val id: String,
    @field:NotBlank @field:Size(max = 40) val name: String,
    /** Points the quizmaster added or took away outside the questions. */
    val adjustment: Int = 0,
    /** The guests on the team, if the quizmaster has said who they are. */
    @field:Size(max = 60) val members: List<@NotBlank @Size(max = 40) String> = emptyList(),
)

data class Point(val teamId: String, val questionId: String, val bonus: Boolean = false)

data class SheetMark(val teamId: String, val category: String, val questionId: String, val bonus: Boolean = false)

data class RoundPoints(val teamId: String, val category: String, val points: Int)

data class Guess(val teamId: String, val questionId: String, val value: BigDecimal)

/** One opened square on the Jeopardy board. */
data class BoardTurn(
    val questionId: String,
    /** The team that chose the square. */
    val pickedBy: String,
    /** The team that got or lost [points], or null if nobody had the right answer. */
    val scoredBy: String? = null,
    /** Below zero when a bet was lost. */
    val points: Int = 0,
    /** What the team bet, if it was a square with a bet. */
    val bet: Int? = null,
)

/** The fun extras in a quiz. They are off until the quizmaster turns them on. */
data class Twists(
    /** At most one after each category. A category without one goes on as usual. */
    @field:Size(max = 100) val interludes: List<Interlude> = emptyList(),
    @field:Size(min = 1) val wheelFields: List<WheelField> = WheelField.entries,
    /**
     * What a team can be asked to do for the points on [WheelField.DARE]. One is drawn. The browser has suggestions if
     * it is empty. It used to be a single text called dare.
     */
    @field:Size(max = 20)
    @field:JsonAlias("dare")
    @field:JsonFormat(with = [JsonFormat.Feature.ACCEPT_SINGLE_VALUE_AS_ARRAY])
    val dares: List<@Size(max = 100) String> = emptyList(),
    /** The last question is a final where each team bets some of its points. */
    val allIn: Boolean = false,
)

/** Something else between two categories. It follows its category if the order changes. */
data class Interlude(val afterCategory: String, val kind: InterludeKind)

/** [WHEEL] is spun by the team in last place. [BOARD] is the Jeopardy board, which can come back several times. */
enum class InterludeKind { WHEEL, BOARD }

enum class WheelField { PLUS_TWO, STEAL_ONE, SWAP, MINUS_ONE, DARE }

/**
 * What came out of the wheel. [changes] are the points each team got or lost, so that it can be undone. Empty when a dare
 * failed.
 */
data class Spin(val afterCategory: String, val teamId: String, val field: WheelField, val changes: List<PointChange>)

data class PointChange(val teamId: String, val points: Int)

/** [right] is null until the quizmaster has judged the answer. */
data class Bet(val teamId: String, @field:Min(0) val bet: Int, val right: Boolean? = null)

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
