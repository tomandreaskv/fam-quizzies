package familyquiz

import com.fasterxml.jackson.annotation.JsonPropertyDescription
import org.slf4j.LoggerFactory
import org.springframework.beans.factory.annotation.Value
import org.springframework.stereotype.Service
import java.math.BigDecimal
import java.time.Clock
import java.time.LocalDate
import java.time.ZoneOffset
import java.util.concurrent.Callable
import java.util.concurrent.ExecutionException
import java.util.concurrent.Executors

/**
 * The second AI. It answers each new question itself from web sources. It is not told which answer the writer
 * marked as correct, so it can't simply agree. A question passes only when both arrive at the same answer.
 */
@Service
class QuestionChecker(
    private val claude: ClaudeGateway,
    private val clock: Clock,
    private val sourceRules: SourceRules,
    @Value("\${quiz.ai-checker-model}") private val model: String,
    /** How much it thinks: low, medium, high, xhigh or max. */
    @Value("\${quiz.ai-checker-effort}") private val effort: String = "high",
) {
    data class RatedSource(
        @field:JsonPropertyDescription("Exact URL of a search result that confirms the answer") val url: String,
        @field:JsonPropertyDescription("Who is behind the site, and why it can or can't be trusted on this") val publisher: String,
        val reliable: Boolean,
    )

    data class Finding(
        val questionNumber: Int,
        @field:JsonPropertyDescription("The letter of every option that is a correct answer. Empty if none is, or if the question has no options")
        val correctOptionIds: List<String>,
        @field:JsonPropertyDescription(
            "For a question where the answer is a number: the number you found, digits only with a point for " +
                "decimals. Else empty",
        )
        val number: String,
        @field:JsonPropertyDescription(
            "For a question where the players write the answer: the answer you found in its full, usual form, then " +
                "other spellings and shorter forms of the same answer that deserve a point. Else empty",
        )
        val writtenAnswers: List<String>,
        @field:JsonPropertyDescription(
            "False if the question is unclear, contains a false claim, depends on opinion, or could not be " +
                "confirmed by a source",
        )
        val sound: Boolean,
        @field:JsonPropertyDescription("One sentence for the players that confirms the answer, from the sources only")
        val explanation: String,
        val sources: List<RatedSource>,
        @field:JsonPropertyDescription("What is wrong with the question, or empty") val problem: String,
    )

    data class Findings(val findings: List<Finding>)

    private val log = LoggerFactory.getLogger(javaClass)

    /** Returns only the questions that passed. A batch the AI could not check counts as not passed. */
    fun check(questions: List<Question>): List<Question> {
        val results = Executors.newVirtualThreadPerTaskExecutor().use { threads ->
            questions.chunked(BATCH_SIZE)
                .map { batch -> threads.submit(Callable(withRequestId { checkBatch(batch) })) }
                .map { runCatching { it.get() } }
        }
        val failures = results.mapNotNull { (it.exceptionOrNull() as? ExecutionException)?.cause ?: it.exceptionOrNull() }
        failures.forEach { log.warn("A batch could not be checked: {}", it.message) }
        failures.find { it !is AiUnavailableException }?.let { throw it }

        val passed = results.flatMap { it.getOrDefault(emptyList()) }
        log.info("{} of {} questions passed the check", passed.size, questions.size)
        if (passed.isEmpty()) failures.firstOrNull()?.let { throw it }
        return passed
    }

    private fun checkBatch(batch: List<Question>): List<Question> {
        val prompt = """
            |You check quiz questions before a family plays them. A wrong answer key spoils the quiz, so reject
            |a question whenever you are in doubt.
            |
            |For each question, search the web and work out the answer yourself. Do not rely on memory alone.
            |Test every option, because a question where two options can be correct must be rejected.
            |Where the players write the answer, they see no options. If two different answers can be defended, the
            |question is not sound.
            |Also check the claims inside the question, such as names, years and places.
            |
            |Judge every source before you rely on it. Reliable sources are encyclopedias, public agencies,
            |universities, museums, scientific publications, established news media with an editor, and the
            |organisation that the fact is about. Satire, fake news, conspiracy and propaganda sites, content farms,
            |quiz and trivia sites, forums, social media, personal blogs and sites with no clear publisher are not
            |reliable. Neither is a page that only repeats one of those. If reliable sources disagree, the question
            |is not sound. Try to find an encyclopedia or an official source, or else two independent ones.
            |Never use these sites: ${sourceRules.blocked.joinToString()}.
            |
            |Give one finding for each question. Write the explanations in ${languageName(batch.first().language)}.
            |Today is ${LocalDate.now(clock.withZone(ZoneOffset.UTC))}.
            |
            |${batch.withIndex().joinToString("\n\n") { (i, q) -> describe(i + 1, q) }}
        """.trimMargin()
        val reply = claude.ask(
            model, prompt, Findings::class.java, Effort.of(effort.trim().lowercase()), maxSearches = batch.size * SEARCHES_PER_QUESTION,
        )
        return batch.mapIndexedNotNull { i, q ->
            val finding = reply.value.findings.find { it.questionNumber == i + 1 }
            if (finding == null) log.info("Rejected question {}: the checker did not answer", q.id)
            finding?.let { judge(q, it, reply.foundPages.keys) }
        }
    }

    /** The answer the writer marked is left out on purpose. */
    private fun describe(number: Int, q: Question): String {
        val song = q.music?.let { "\nThe players hear the song \"${it.title}\" by ${it.artist}." }.orEmpty()
        val answer = when (q.type) {
            QuestionType.CLOSEST_NUMBER -> "\n  The answer is a number" + if (q.number?.unit.isNullOrEmpty()) "." else " in ${q.number.unit}."
            QuestionType.WRITTEN -> "\n  The players write the answer themselves."
            else -> q.options.joinToString("") { "\n  ${it.id}. ${it.text}" }
        }
        return "Question $number: ${q.text}$song$answer"
    }

    /**
     * Returns the confirmed question, or null if it fails. The rules are applied here, in code, so the checker
     * can't wave a question through. Its explanation replaces the writer's, because only it looked the facts up.
     */
    fun judge(q: Question, finding: Finding, foundUrls: Set<String>): Question? {
        val found = finding.number.trim().toBigDecimalOrNull()
        val sameAnswer = when {
            q.number != null -> found != null && sameNumber(q.number.value, found)
            q.written != null -> sameWritten(q.written, finding.writtenAnswers)
            else -> finding.correctOptionIds == listOf(q.correctOptionId)
        }
        // The web search must really have returned the page, so a made-up link does not count.
        val sources = sourceRules.accepted(finding.sources.filter { it.reliable && it.url in foundUrls }.map { it.url })
        val problem = when {
            !finding.sound -> "unclear, wrong or not confirmed"
            !sameAnswer -> "the checker found another answer"
            sources.isEmpty() -> "too weak sources"
            finding.explanation.isBlank() -> "no explanation"
            else -> null
        }
        if (problem != null) {
            log.info("Rejected question {} ({}, {}): {}", q.id, q.category, q.type, problem)
            log.debug("Rejected question {} is \"{}\". The checker says: {}", q.id, q.text, finding.problem)
            return null
        }
        return q.copy(
            number = q.number?.copy(value = found!!),
            written = q.written?.let { writtenAnswer(it.text, finding.writtenAnswers.take(MAX_ACCEPTED)) },
            explanation = finding.explanation,
            audit = Audit(Audit.Status.VERIFIED, clock.instant(), sources),
        )
    }

    /** Sources often round large numbers a little differently. Years and other small numbers must be the same. */
    private fun sameNumber(a: BigDecimal, b: BigDecimal): Boolean {
        val difference = (a - b).abs()
        return if (b.abs() > BigDecimal(3000)) difference <= b.abs() * BigDecimal("0.01") else difference.signum() == 0
    }

    /**
     * One of them must have the full answer of the other among its forms. Two short forms alone are not enough, since
     * different kings can both be called Harald.
     */
    private fun sameWritten(writer: WrittenAnswer, checker: List<String>): Boolean {
        val found = checker.map(::normalize).filter { it.isNotEmpty() }
        val written = (listOf(writer.text) + writer.accepted).map(::normalize)
        return found.isNotEmpty() && (written.first() in found || found.first() in written)
    }

    private companion object {
        const val MAX_ACCEPTED = 8
        const val BATCH_SIZE = 4
        const val SEARCHES_PER_QUESTION = 3
    }
}
