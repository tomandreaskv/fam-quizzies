package familyquiz

import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.springframework.core.io.ClassPathResource
import java.time.Clock
import java.util.concurrent.CopyOnWriteArrayList

class CheckerComparisonTest {
    private val bundled: List<Question> =
        fileJson.treeToValue(fileJson.readTree(ClassPathResource("bundled-questions.json").contentAsByteArray).get("questions"), Array<Question>::class.java).toList()
    private val cases = CheckerComparison.cases(bundled)
    private val rules = SourceRules(listOf("example.org"), emptyList())

    /** Agrees with every answer key, except that only Opus sees that two countries are right. Sonnet has no answer about films. */
    private inner class Checker(private val dollars: Double) : ClaudeGateway() {
        val asked = CopyOnWriteArrayList<Triple<String, Effort, String>>()

        override fun <T : Any> ask(model: String, prompt: String, answerType: Class<T>, effort: Effort, maxSearches: Int, onlySite: String?): Reply<T> {
            asked += Triple(model, effort, prompt)
            AiCost.add(dollars)
            if ("sonnet" in model && "Flåklypa" in prompt) throw AiUnavailableException(AiProblem.BUSY)
            val findings = Regex("^Question (\\d+): (.+)$", RegexOption.MULTILINE).findAll(prompt).map { match ->
                val q = cases.first { it.question.text == match.groupValues[2] }.question
                val options = listOfNotNull(q.correctOptionId) + if ("grenser til Norge" in q.text && "opus" in model) listOf("d") else emptyList()
                QuestionChecker.Finding(
                    match.groupValues[1].toInt(), options, q.number?.value?.toPlainString().orEmpty(), listOfNotNull(q.written?.text), true, "Yes.",
                    listOf(QuestionChecker.RatedSource("https://example.org/", "", true)), "",
                )
            }.toList()
            return Reply(answerType.cast(QuestionChecker.Findings(findings)), mapOf("https://example.org/" to "Page"))
        }
    }

    @Test
    fun `each checker gets the same questions, and the report shows cost and mistakes`() {
        val ai = Checker(0.1)
        val comparison = CheckerComparison(ai, Clock.systemUTC(), rules)
        val (opus, medium, sonnet) = comparison.run(cases)

        assertThat(cases).hasSize(12)
        assertThat(cases.count { it.flaw != null }).isEqualTo(4)
        assertThat(ai.asked.groupBy { it.third }.values).hasSize(3).allMatch { it.size == 3 }
        assertThat(ai.asked.map { it.second }.toSet()).containsExactlyInAnyOrder(Effort.HIGH, Effort.MEDIUM)
        fun Regex.inPrompts() = ai.asked.count { containsMatchIn(it.third) }
        assertThat(Regex("Ivo Caprino|det er en myte|i Sverige").inPrompts()).isZero()

        val border = cases.first { it.question.id == "flaw-2" }
        assertThat(listOf(opus, medium, sonnet).map { it.passed[border] }).containsExactly(false, false, true)
        assertThat(sonnet.passed.values.count { it == null }).isEqualTo(4)
        assertThat(comparison.report(listOf(opus, sonnet)))
            .contains("Kostnad: 0,300 dollar, 0,025 per spørsmål", "Feil som ble stoppet: 1 av 4", "Gode spørsmål som ble godkjent: 8 av 8")
            .contains("Slapp gjennom: ${border.question.text}", "Ikke sjekket på grunn av feil hos AI-en: 4", "Til sammen: 0,600 dollar")
    }

    @Test
    fun `no more is checked when the limit is reached`() {
        val ai = Checker(1.0)
        val scores = CheckerComparison(ai, Clock.systemUTC(), rules, limit = 2.5).run(cases)
        assertThat(ai.asked).hasSize(3)
        assertThat(scores.map { it.passed.size }).containsExactly(4, 4, 4)
    }
}
