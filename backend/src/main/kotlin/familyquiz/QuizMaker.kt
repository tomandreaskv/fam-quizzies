package familyquiz

import org.slf4j.LoggerFactory
import org.springframework.stereotype.Service
import java.time.Clock
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap

/** Builds and changes saved quizzes. Playing one needs no AI. */
@Service
class QuizMaker(
    private val quizzes: QuizStore,
    private val questions: QuestionStore,
    private val writer: QuestionWriter,
    private val checker: QuestionChecker,
    private val clock: Clock,
) {
    /** How it goes with the AI filling a quiz. A [problem] means that it stopped early. */
    data class Filling(val running: Boolean, val problem: AiProblem? = null)

    private val log = LoggerFactory.getLogger(javaClass)
    private val fillings = ConcurrentHashMap<String, Filling>()

    fun filling(id: String): Filling? = fillings[id]

    /** Runs [fillWithAi] in the background, because it can take longer than a browser waits for an answer. */
    fun startFillWithAi(id: String): Quiz? {
        val quiz = quizzes.find(id) ?: return null
        val before = fillings.put(id, Filling(running = true))
        if (before?.running == true) return quiz
        Thread.startVirtualThread {
            val problem = try {
                fillWithAi(id)
                null
            } catch (e: AiUnavailableException) {
                e.problem
            } catch (e: Exception) {
                log.error("Filling quiz {} failed", id, e)
                AiProblem.NO_ANSWER
            }
            fillings[id] = Filling(running = false, problem)
        }
        return quiz
    }

    /** Saves an empty quiz. It is filled in a second step, so nothing the quizmaster typed is lost if the AI fails. */
    fun create(brief: Brief, answers: List<Answer>): Quiz {
        val categories = brief.categories.map { it.trim().lowercase() }.distinct()
        return quizzes.add(
            Quiz(UUID.randomUUID().toString(), brief.copy(categories = categories), answers, createdAt = clock.instant()),
        )
    }

    /** Adds stored questions until the quiz has as many as asked for, or there are no more that fit. */
    fun fillFromStore(id: String): Quiz? {
        val quiz = quizzes.find(id) ?: return null
        val candidates = questions.candidates(quiz.brief, quiz.questionIds + quiz.removedIds)
        return append(id, candidates.upTo(needed(quiz)))
    }

    /**
     * Lets the AI choose stored questions that suit the crowd, then writes and checks new ones for the rest. Each
     * round is saved, so a failure on the way keeps what is done. New questions that are not needed stay in the store.
     */
    fun fillWithAi(id: String): Quiz? {
        var quiz = quizzes.find(id) ?: return null
        if (needed(quiz).values.sum() == 0) return quiz
        val candidates = questions.candidates(quiz.brief, quiz.questionIds + quiz.removedIds)
        quiz = append(id, writer.select(quiz.brief, quiz.answers, candidates, needed(quiz))) ?: return null

        val rejected = mutableListOf<Question>()
        val maxRounds = Math.ceilDiv(needed(quiz).values.sum(), WRITE_AT_ONCE) + EXTRA_ROUNDS
        for (round in 1..maxRounds) {
            val needed = needed(quiz)
            if (needed.values.sum() == 0) break
            val written = writer.write(quiz.brief, quiz.answers, portion(needed), rejected)
            val passed = checker.check(written)
            val stored = questions.addNew(passed)
            rejected += written.filter { w -> passed.none { it.id == w.id } }
            log.info("Round {}: {} written, {} passed the check, {} stored", round, written.size, passed.size, stored.size)
            quiz = append(id, stored.upTo(needed)) ?: return null
        }
        if (quiz.questionIds.isEmpty()) throw AiUnavailableException(AiProblem.NONE_PASSED)
        return quiz
    }

    /** Puts another question of the same category in the same place. The AI writes one if no stored question fits. */
    fun swap(id: String, questionId: String): Quiz? {
        val quiz = quizzes.find(id) ?: return null
        val old = questions.find(questionId)?.takeIf { !it.personal } ?: return null
        val brief = quiz.brief.copy(categories = listOf(old.category))
        val replacement = questions.candidates(brief, quiz.questionIds + quiz.removedIds).firstOrNull()
            ?: writeForSwap(brief, quiz.answers, old)
        return replace(id, questionId, replacement.id)
    }

    /** Adds a question the quizmaster wrote, or returns null if there is no such quiz. */
    fun addPersonal(id: String, write: (Brief) -> Question): Quiz? {
        val quiz = quizzes.find(id) ?: return null
        return append(id, questions.addNew(listOf(write(quiz.brief))))
    }

    /**
     * Changes a question. The quizmaster's own are changed in place. Any other is kept as it was, and this quiz gets
     * a personal copy, because the new text may be about the guests and has not been checked.
     */
    fun edit(id: String, questionId: String, change: (Question) -> Question): Quiz? {
        val quiz = quizzes.find(id)?.takeIf { questionId in it.questionIds } ?: return null
        val old = questions.find(questionId) ?: return null
        if (old.personal) {
            questions.update(questionId, change)
            return quiz
        }
        val copy = change(old).copy(
            id = UUID.randomUUID().toString(), translationOf = null, personal = true, source = Source.OWN,
            createdAt = clock.instant(), audit = Audit(),
        )
        val added = questions.addNew(listOf(copy)).firstOrNull() ?: return quiz
        return replace(id, questionId, added.id)
    }

    private fun replace(id: String, oldId: String, newId: String): Quiz? =
        quizzes.update(id) { q ->
            q.copy(questionIds = q.questionIds.map { if (it == oldId) newId else it }, removedIds = q.removedIds + oldId)
        }

    private fun writeForSwap(brief: Brief, answers: List<Answer>, old: Question): Question {
        val written = writer.write(brief, answers, mapOf(old.category to SWAP_CHOICES), listOf(old))
        return questions.addNew(checker.check(written)).firstOrNull()
            ?: throw AiUnavailableException(AiProblem.NONE_PASSED)
    }

    /** Saves the quizmaster's own order. Questions that are no longer listed count as removed. */
    fun arrange(id: String, title: String, clipSeconds: Int, questionIds: List<String>): Quiz? =
        quizzes.update(id) { q ->
            q.copy(
                brief = q.brief.copy(title = title, clipSeconds = clipSeconds),
                questionIds = questionIds.distinct(),
                removedIds = (q.removedIds + q.questionIds).distinct() - questionIds.toSet(),
            )
        }

    fun append(id: String, added: List<Question>): Quiz? =
        quizzes.update(id) { it.copy(questionIds = (it.questionIds + added.map(Question::id)).distinct()) }

    /** How many more questions each category should get, spread evenly over the categories asked for. */
    private fun needed(quiz: Quiz): Map<String, Int> {
        val used = questions.findUsable(quiz.questionIds).filter { !it.personal }
        val inCategory = used.groupingBy { it.category }.eachCount()
        val needed = quiz.brief.categories.associateWith { 0 }.toMutableMap()
        repeat(maxOf(0, quiz.brief.count - used.size)) {
            val smallest = needed.keys.minBy { (inCategory[it] ?: 0) + needed.getValue(it) }
            needed.merge(smallest, 1, Int::plus)
        }
        return needed
    }

    /** The first [WRITE_AT_ONCE] of what is needed, plus a spare in each category because some will be rejected. */
    private fun portion(needed: Map<String, Int>): Map<String, Int> {
        var left = WRITE_AT_ONCE
        return needed.mapValues { (_, n) -> minOf(n, left).also { left -= it } }
            .filterValues { it > 0 }
            .mapValues { it.value + 1 }
    }

    private companion object {
        const val WRITE_AT_ONCE = 8
        const val EXTRA_ROUNDS = 2
        const val SWAP_CHOICES = 2
    }
}
