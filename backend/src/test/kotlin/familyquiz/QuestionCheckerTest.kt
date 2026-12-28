package familyquiz

import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import java.math.BigDecimal
import java.time.Clock
import java.time.Instant
import java.time.ZoneOffset

class QuestionCheckerTest {
    private val checker = QuestionChecker(ClaudeGateway(), Clock.fixed(NOW, ZoneOffset.UTC), RULES, "unused")

    @Test
    fun `agreement with a real source passes and keeps the checked explanation`() {
        val q = judge(CAPITAL, listOf("b"), urls = listOf(PAGE, "https://made-up.example"))!!

        assertThat(q.explanation).isEqualTo("From the checker.")
        assertThat(q.audit).isEqualTo(Audit(Audit.Status.VERIFIED, NOW, listOf(PAGE)))
    }

    @Test
    fun `anything less is rejected`() {
        assertThat(judge(CAPITAL, listOf("a"))).`as`("another answer").isNull()
        assertThat(judge(CAPITAL, listOf("a", "b"))).`as`("two correct answers").isNull()
        assertThat(judge(CAPITAL, emptyList())).`as`("no correct answer").isNull()
        assertThat(judge(CAPITAL, listOf("b"), sound = false)).`as`("unsound question").isNull()
        assertThat(judge(CAPITAL, listOf("b"), urls = emptyList())).`as`("no source").isNull()
        assertThat(judge(CAPITAL, listOf("b"), urls = listOf("https://made-up.example"))).`as`("made-up source").isNull()
    }

    @Test
    fun `small numbers must be exact, and large ones take the value the checker found`() {
        assertThat(judge(number("1994"), number = "1994")).isNotNull()
        assertThat(judge(number("1994"), number = "1995")).isNull()
        assertThat(judge(number("1994"), number = "")).isNull()
        assertThat(judge(number("384000"), number = "384400")!!.number!!.value).isEqualTo(BigDecimal("384400"))
        assertThat(judge(number("384000"), number = "400000")).isNull()
    }

    @Test
    fun `a written answer must be the same, and the forms the checker found are accepted`() {
        val munch = written("Edvard Munch", "Munch")
        assertThat(judge(munch, written = listOf("Edvard Munch", "Munch", "E. Munch"))!!.written)
            .isEqualTo(WrittenAnswer("Edvard Munch", listOf("Munch", "E. Munch")))
        assertThat(judge(munch, written = listOf("Munch"))).isNotNull()
        assertThat(judge(written("Harald Hårfagre", "Harald"), written = listOf("Harald V", "Harald"))).isNull()
        assertThat(judge(munch, written = listOf("Henrik Ibsen"))).isNull()
        assertThat(judge(munch)).isNull()
    }

    @Test
    fun `one trusted site is enough, others need two different ones`() {
        assertThat(RULES.accepted(listOf(PAGE))).containsExactly(PAGE)
        assertThat(RULES.accepted(listOf("https://a.example/1"))).isEmpty()
        assertThat(RULES.accepted(listOf("https://a.example/1", "https://www.a.example/2"))).isEmpty()
        assertThat(RULES.accepted(listOf("https://a.example/1", "https://b.test/2"))).hasSize(2)
    }

    @Test
    fun `blocked, unreliable and lookalike sites do not count`() {
        assertThat(RULES.accepted(listOf("https://www.fake.example/1", "https://a.test/1"))).isEmpty()
        assertThat(RULES.accepted(listOf("https://nottrusted.org/1", "javascript:alert(1)"))).isEmpty()
        assertThat(judge(CAPITAL, listOf("b"), reliable = false)).isNull()
    }

    private fun judge(
        q: Question,
        correct: List<String> = emptyList(),
        number: String = "",
        written: List<String> = emptyList(),
        urls: List<String> = listOf(PAGE),
        sound: Boolean = true,
        reliable: Boolean = true,
    ) = checker.judge(q, QuestionChecker.Finding(1, correct, number, written, sound, "From the checker.", urls.map { QuestionChecker.RatedSource(it, "", reliable) }, ""), setOf(PAGE))

    private fun number(value: String) = CAPITAL.copy(
        type = QuestionType.CLOSEST_NUMBER, options = emptyList(), correctOptionId = null,
        number = NumberAnswer(BigDecimal(value)),
    )

    private fun written(answer: String, vararg accepted: String) = CAPITAL.copy(
        type = QuestionType.WRITTEN, options = emptyList(), correctOptionId = null,
        written = WrittenAnswer(answer, accepted.toList()),
    )

    private companion object {
        val NOW: Instant = Instant.parse("2027-01-01T12:00:00Z")
        const val PAGE = "https://en.trusted.org/norway"
        val RULES = SourceRules(trusted = listOf("trusted.org"), blocked = listOf("fake.example"))
        val CAPITAL = Question(
            id = "q1", type = QuestionType.MULTIPLE_CHOICE, language = "en", category = "geography",
            difficulty = Difficulty.EASY, audience = Audience.KIDS, text = "What is the capital of Norway?",
            options = optionsOf(listOf("Bergen", "Oslo", "Trondheim", "Stavanger")), correctOptionId = "b",
            explanation = "From the writer.", source = Source.AI, createdAt = NOW,
        )
    }
}
