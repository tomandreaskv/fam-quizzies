package familyquiz

import org.springframework.stereotype.Service
import java.util.concurrent.ConcurrentHashMap
import kotlin.math.abs

/** Fills the Jeopardy board of a quiz with questions that are not used elsewhere in it. */
@Service
class BoardMaker(
    private val maker: QuizMaker,
    private val quizzes: QuizStore,
    private val questions: QuestionStore,
    private val writer: QuestionWriter,
    private val checker: QuestionChecker,
) {
    private val fillings = ConcurrentHashMap<String, QuizMaker.AiJob>()

    /** An empty square, or one where the question has been rejected. */
    private data class Gap(val category: String, val row: Int, val difficulty: Difficulty)

    fun filling(id: String): QuizMaker.AiJob? = fillings[id]

    /** Makes a new board in place of any old one, with stored questions. The rest is left empty. */
    fun make(id: String, categories: List<String>, rows: Int, bets: Int): Quiz? {
        val names = categories.map(Themes::canonical).distinct()
        questions.showCategories(names)
        // Never in the top row, where the question is easy and few points are at stake.
        val places = names.flatMap { name -> (1 until rows).map { name to it } }.shuffled().take(bets).toSet()
        val board = Board(names.map { name -> Board.Column(name, List(rows) { Board.Square(bet = (name to it) in places) }) })
        quizzes.update(id) { it.copy(board = board) } ?: return null
        return fillFromStore(id)
    }

    fun remove(id: String): Quiz? = quizzes.update(id) { it.copy(board = null) }

    /** Fills each gap with the stored question that is closest to the right difficulty. */
    fun fillFromStore(id: String): Quiz? = quizzes.update(id) { quiz ->
        val gaps = gapsIn(quiz).groupBy { it.category }.values
        gaps.fold(quiz) { q, column ->
            val left = candidates(q, column.first().category).toMutableList()
            val found = column.mapNotNull { gap -> left.closestTo(gap.difficulty)?.also { left -= it } }
            place(q, column.zip(found.sortedBy { it.difficulty }))
        }
    }

    /** Returns at once. The songs are prepared too, as for the rest of the quiz. */
    fun startFillWithAi(id: String): Quiz? = maker.runJob("Fill board with AI", fillings, id, id) {
        fillWithAi(id).also { maker.startFindSongs(id) }
    }

    /** Uses stored questions first. Then writes and checks questions for the gaps, one difficulty at a time. What is done is kept if the AI fails. */
    fun fillWithAi(id: String): Quiz? {
        fillWithChosen(id) ?: return null
        val rejected = mutableListOf<Question>()
        for (difficulty in Difficulty.entries) {
            for (round in 1..ROUNDS) {
                val quiz = quizzes.find(id) ?: return null
                val needed = gapsIn(quiz).filter { it.difficulty == difficulty }.groupingBy { it.category }.eachCount()
                if (needed.isEmpty()) break
                val brief = quiz.brief.copy(categories = needed.keys.toList(), difficulty = difficulty, types = Board.TYPES)
                // One more in each category, because some will not pass the check.
                val written = writer.write(brief, quiz.answers, needed.mapValues { it.value + 1 }, rejected)
                val passed = checker.check(questions.withoutKnown(written))
                rejected += written.filter { w -> passed.none { it.id == w.id } }
                val stored = questions.addNew(passed).groupBy { it.category }
                quizzes.update(id) { q ->
                    val gaps = gapsIn(q).filter { it.difficulty == difficulty }.groupBy { it.category }
                    place(q, gaps.flatMap { (category, column) -> column.zip(stored[category].orEmpty()) })
                }
            }
        }
        val quiz = quizzes.find(id) ?: return null
        if (gapsIn(quiz).isNotEmpty()) throw AiUnavailableException(AiProblem.NONE_PASSED)
        return quiz
    }

    /** Lets the AI find stored questions about the themes that are stored under other categories. */
    private fun fillWithChosen(id: String): Quiz? {
        val quiz = fillFromStore(id) ?: return null
        val needed = gapsIn(quiz).groupingBy { it.category }.eachCount()
        if (needed.isEmpty()) return quiz
        val brief = quiz.brief.copy(categories = needed.keys.toList(), difficulty = null, types = Board.TYPES, reuse = Reuse.UNPLAYED)
        val chosen = maker.chooseStored(brief, quiz.answers, quiz.takenIds(), needed).groupBy { it.category }
        return quizzes.update(id) { q ->
            val gaps = gapsIn(q).groupBy { it.category }
            place(q, gaps.flatMap { (category, column) -> column.zip(chosen[category].orEmpty().sortedBy { it.difficulty }) })
        }
    }

    /** Puts another question in the same square. The AI writes one if no stored question fits. */
    fun swap(id: String, questionId: String): Quiz? {
        val quiz = quizzes.find(id)?.takeIf { questionId in it.board?.questionIds.orEmpty() } ?: return null
        val category = quiz.board!!.columns.first { column -> column.squares.any { it.questionId == questionId } }.category
        val old = questions.find(questionId)?.copy(category = category) ?: return null
        val brief = quiz.brief.copy(categories = listOf(old.category), difficulty = old.difficulty, types = Board.TYPES)
        val new = candidates(quiz, old.category).closestTo(old.difficulty) ?: maker.writeForSwap(brief, quiz.answers, old)
        return quizzes.update(id) { q ->
            q.copy(
                board = q.board?.mapSquares { if (it.questionId == questionId) it.copy(questionId = new.id) else it },
                removedIds = q.removedIds + questionId,
            )
        }
    }

    fun setBet(id: String, questionId: String, bet: Boolean): Quiz? = quizzes.update(id) { q ->
        q.copy(board = q.board?.mapSquares { if (it.questionId == questionId) it.copy(bet = bet) else it })
    }

    private fun gapsIn(quiz: Quiz): List<Gap> {
        val board = quiz.board ?: return emptyList()
        val usable = questions.findUsable(board.questionIds).map { it.id }.toSet()
        return board.columns.flatMap { column ->
            column.squares.indices.filter { column.squares[it].questionId !in usable }
                .map { Gap(column.category, it, Board.difficultyOf(it, column.squares.size)) }
        }
    }

    private fun place(quiz: Quiz, found: List<Pair<Gap, Question>>): Quiz {
        val byPlace = found.associate { (gap, question) -> (gap.category to gap.row) to question.id }
        val columns = quiz.board?.columns?.map { column ->
            column.copy(squares = column.squares.mapIndexed { row, square ->
                byPlace[column.category to row]?.let { square.copy(questionId = it) } ?: square
            })
        } ?: return quiz
        return quiz.copy(board = Board(columns))
    }

    private fun candidates(quiz: Quiz, category: String): List<Question> {
        val brief = quiz.brief.copy(categories = listOf(category), difficulty = null, types = Board.TYPES)
        // There are few questions for children only, so family questions make up the rest.
        return listOf(brief, brief.copy(audience = Audience.FAMILY))
            .flatMap { questions.candidates(it, quiz.takenIds()) }.distinctBy { it.id }
    }

    private fun List<Question>.closestTo(difficulty: Difficulty): Question? =
        minByOrNull { abs(it.difficulty.ordinal - difficulty.ordinal) }

    private companion object {
        const val ROUNDS = 2
    }
}
