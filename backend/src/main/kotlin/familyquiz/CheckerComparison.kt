package familyquiz

import org.slf4j.LoggerFactory
import org.springframework.beans.factory.annotation.Value
import org.springframework.boot.ApplicationArguments
import org.springframework.boot.ApplicationRunner
import org.springframework.boot.SpringApplication
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty
import org.springframework.context.ConfigurableApplicationContext
import org.springframework.stereotype.Component
import java.math.BigDecimal
import java.nio.file.Files
import java.nio.file.Path
import java.time.Clock
import java.time.Instant
import java.util.Locale
import java.util.concurrent.Callable
import java.util.concurrent.Executors
import java.util.concurrent.atomic.DoubleAdder
import kotlin.system.exitProcess

/**
 * Lets several checkers check the same questions, to see what each costs and what it gets wrong. Some of the questions
 * have a mistake that a good checker finds. Nothing is stored except the cost and the report.
 */
class CheckerComparison(
    private val claude: ClaudeGateway,
    private val clock: Clock,
    private val sourceRules: SourceRules,
    /** Starts no more checks when this many dollars are spent. Those that are running are finished. */
    private val limit: Double = 5.0,
) {
    data class Variant(val name: String, val model: String, val effort: String)

    /** With a [flaw], the question should be stopped. */
    data class Case(val question: Question, val flaw: String? = null)

    /** Which questions a checker let through, or null for those the AI gave no answer about. */
    class Score(val variant: Variant) {
        val cost = DoubleAdder()
        val passed = mutableMapOf<Case, Boolean?>()
    }

    private val log = LoggerFactory.getLogger(javaClass)

    fun run(cases: List<Case>, variants: List<Variant> = VARIANTS): List<Score> {
        val scores = variants.map(::Score)
        // Every checker gets the same batch before the next one, so the numbers can be compared if the limit is reached.
        for (batch in cases.chunked(BATCH_SIZE)) {
            if (scores.sumOf { it.cost.sum() } >= limit) {
                log.warn("The limit of {} dollars is reached, so the rest is not checked", limit)
                break
            }
            Executors.newVirtualThreadPerTaskExecutor().use { threads ->
                scores.map { score -> threads.submit(Callable { check(score, batch) }) }.forEach { it.get() }
            }
        }
        return scores
    }

    private fun check(score: Score, batch: List<Case>) {
        val variant = score.variant
        val checker = QuestionChecker(claude, clock, sourceRules, variant.model, variant.effort)
        // The name in the id shows in the log which checker rejected it.
        fun idFor(case: Case) = "${case.question.id} (${variant.name})"
        val passed = try {
            AiCost.track(null, { score.cost.add(it) }) { checker.check(batch.map { it.question.copy(id = idFor(it)) }) }.map { it.id }.toSet()
        } catch (e: AiUnavailableException) {
            log.warn("{} could not check these questions: {}", variant.name, e.problem)
            null
        }
        batch.forEach { case -> score.passed[case] = passed?.contains(idFor(case)) }
    }

    fun report(scores: List<Score>): String = buildString {
        appendLine("Sammenligning av kontrollører")
        for (score in scores) {
            val done = score.passed.filterValues { it != null }
            val (flawed, good) = done.entries.partition { it.key.flaw != null }
            val missed = flawed.filter { it.value == true }.map { it.key }
            val stopped = good.filter { it.value == false }.map { it.key }
            appendLine()
            appendLine(score.variant.name)
            if (done.isEmpty()) {
                appendLine("  Fikk ikke noe svar fra AI-en. Se feilmeldingen over.")
                continue
            }
            val cost = score.cost.sum()
            appendLine("  Kostnad: ${dollars(cost)} dollar, ${dollars(cost / done.size)} per spørsmål")
            appendLine("  Feil som ble stoppet: ${flawed.size - missed.size} av ${flawed.size}")
            missed.forEach { appendLine("    Slapp gjennom: ${it.question.text} (${it.flaw})") }
            appendLine("  Gode spørsmål som ble godkjent: ${good.size - stopped.size} av ${good.size}")
            stopped.forEach { appendLine("    Avvist: ${it.question.text}") }
            val unanswered = score.passed.size - done.size
            if (unanswered > 0) appendLine("  Ikke sjekket på grunn av feil hos AI-en: $unanswered")
        }
        appendLine()
        appendLine("Til sammen: ${dollars(scores.sumOf { it.cost.sum() })} dollar")
    }

    private fun dollars(amount: Double) = String.format(Locale.of("nb"), "%.3f", amount)

    companion object {
        private const val BATCH_SIZE = 4

        val VARIANTS = listOf(
            Variant("Opus 5.6, som i dag", "claude-opus-5-6", "high"),
            Variant("Opus 5.6, tenker mindre", "claude-opus-5-6", "medium"),
            Variant("Sonnet 5.6", "claude-sonnet-5-6", "high"),
        )

        /** Bundled questions of every type, that are not the easiest. */
        private val GOOD = listOf(
            "nb-food-16", "nb-history-10", "nb-animals-18", "nb-sport-17", "nb-film-10", "nb-geography-23", "nb-geography-20", "nb-norway-04",
        )

        /** Mixes in one or two questions with a mistake in each batch. */
        fun cases(all: List<Question>): List<Case> {
            val good = GOOD.map { id -> Case(all.first { it.id == id }) }
            val flawed = listOf(
                Case(
                    question("flaw-1", QuestionType.CLOSEST_NUMBER, "Hvilket år vant Norge fotball-VM for kvinner på hjemmebane?")
                        .copy(number = NumberAnswer(BigDecimal(1995))),
                    "mesterskapet ble spilt i Sverige",
                ),
                Case(
                    question("flaw-2", QuestionType.MULTIPLE_CHOICE, "Hvilket av disse landene grenser til Norge på land?")
                        .copy(options = optionsOf(listOf("Danmark", "Finland", "Island", "Russland")), correctOptionId = "b"),
                    "både Finland og Russland er riktig",
                ),
                Case(
                    question("flaw-3", QuestionType.WRITTEN, "Hvem regisserte filmen «Flåklypa Grand Prix» fra 1975?")
                        .copy(written = WrittenAnswer("Kjell Aukrust", listOf("Aukrust"))),
                    "det var Ivo Caprino, ikke Kjell Aukrust",
                ),
                Case(
                    question("flaw-4", QuestionType.TRUE_FALSE, "Den kinesiske mur kan ses fra månen med det blotte øye.")
                        .copy(options = trueFalseOptions("nb"), correctOptionId = "true"),
                    "det er en myte",
                ),
            )
            return good.take(3) + flawed[0] + good.subList(3, 6) + flawed[1] + good.drop(6) + flawed.drop(2)
        }

        private fun question(id: String, type: QuestionType, text: String) = Question(
            id = id, type = type, language = "nb", category = "norway", difficulty = Difficulty.MEDIUM, audience = Audience.FAMILY,
            text = text, explanation = "", source = Source.AI, createdAt = Instant.EPOCH,
        )
    }
}

/** Compares the checkers instead of running the quiz, with --quiz.compare-checkers=true. */
@Component
@ConditionalOnProperty("quiz.compare-checkers")
class CompareCheckers(
    private val claude: ClaudeGateway,
    private val clock: Clock,
    private val sourceRules: SourceRules,
    private val questions: QuestionStore,
    private val context: ConfigurableApplicationContext,
    @Value("\${quiz.data-dir}") private val dataDir: Path,
) : ApplicationRunner {
    override fun run(args: ApplicationArguments) {
        val comparison = CheckerComparison(claude, clock, sourceRules)
        println("\nTre kontrollører sjekker de samme tolv spørsmålene. Det tar noen minutter.\n")
        val report = comparison.report(comparison.run(CheckerComparison.cases(questions.bundled())))
        val file = dataDir.resolve("checker-comparison.txt")
        Files.writeString(file, report)
        println("\n$report\nLagret i ${file.toAbsolutePath()}")
        exitProcess(SpringApplication.exit(context))
    }
}
