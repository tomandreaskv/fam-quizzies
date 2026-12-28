package familyquiz

/**
 * A Jeopardy board, played between the categories of the quiz. A square gives as many points as its row, counted from
 * the top, and the questions get harder downwards.
 */
data class Board(val columns: List<Column>) {
    data class Column(val category: String, val squares: List<Square>)

    data class Square(
        /** Null until there is a question for it. */
        val questionId: String? = null,
        /** The team that finds it bets its own points. Nobody knows which square it is until it is opened. */
        val bet: Boolean = false,
    )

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
