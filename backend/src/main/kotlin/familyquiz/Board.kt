package familyquiz

/**
 * A Jeopardy board, played between the categories of the quiz. A square gives as many points as its row, counted from
 * the top, and the questions get harder downwards.
 */
data class Board(
    val columns: List<Column>,
    /** What the quizmaster has said is fine, to get more stored questions. */
    val allowed: Set<Obstacle> = emptySet(),
    /** Whoever was right chooses the next square. Otherwise the teams take turns. */
    val winnerChooses: Boolean = false,
) {
    data class Column(val category: String, val squares: List<Square>)

    data class Square(
        /** Null until there is a question for it. */
        val questionId: String? = null,
        /** The team that finds it bets its own points. Nobody knows which square it is until it is opened. */
        val bet: Boolean = false,
    )

    /** Why a stored question is not used on the board. The quizmaster may allow those with [canAllow]. */
    enum class Obstacle(val canAllow: Boolean) {
        /** In the quiz, or on the board already. */
        IN_USE(false),

        /** Too like one in use, or one of them gives away the answer to the other. */
        ALIKE(false),

        /** Not confirmed, reported as wrong, or too old. */
        UNCHECKED(false),
        LANGUAGE(false),

        /** The closest guess wins, which takes a guess from every team. */
        NUMBER(false),
        TRUE_FALSE(true),

        /** The guests have heard it, or it was played recently. */
        HEARD(true),

        /** Swapped or taken out of this quiz. */
        REMOVED(true),
        AUDIENCE(true),
    }

    /** How many stored questions about a category have exactly these [obstacles]. Without any, they are ready to use. */
    data class Held(val category: String, val obstacles: Set<Obstacle>, val count: Int)

    companion object {
        /** Those that can be answered aloud, where a guess is rarely right. */
        val TYPES = listOf(QuestionType.WRITTEN, QuestionType.MULTIPLE_CHOICE)

        /** From easy at the top to hard at the bottom. */
        fun difficultyOf(row: Int, rows: Int): Difficulty = Difficulty.entries[row * Difficulty.entries.size / rows]
    }
}

val Board.questionIds: List<String> get() = columns.flatMap { it.squares }.mapNotNull { it.questionId }

fun Board.mapSquares(change: (Board.Square) -> Board.Square) =
    copy(columns = columns.map { it.copy(squares = it.squares.map(change)) })
