package familyquiz

import com.anthropic.core.JsonValue
import com.anthropic.core.http.Headers
import com.anthropic.errors.AnthropicIoException
import com.anthropic.errors.BadRequestException
import com.anthropic.errors.RateLimitException
import com.anthropic.errors.SseException
import com.anthropic.errors.UnauthorizedException
import org.assertj.core.api.Assertions.assertThat
import org.assertj.core.api.Assertions.within
import org.junit.jupiter.api.Test
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.Executors

class ClaudeGatewayTest {
    @Test
    fun `each error is sorted by what the quizmaster can do about it`() {
        val headers = Headers.builder().build()
        fun badRequest(message: String) =
            BadRequestException.builder().headers(headers).body(body("invalid_request_error", message)).build()

        assertThat(problemOf(badRequest("Your credit balance is too low to access the Anthropic API. Please go to Plans & Billing to upgrade or purchase credits.")))
            .isEqualTo(AiProblem.CREDIT_USED_UP)
        assertThat(problemOf(badRequest("You have reached your specified API usage limits. You will regain access on 2027-01-01 at 00:00 UTC.")))
            .isEqualTo(AiProblem.SPEND_LIMIT)
        assertThat(problemOf(badRequest("max_tokens: too large"))).isEqualTo(AiProblem.REFUSED)

        fun tooMany(message: String) = RateLimitException.builder().headers(headers).body(body("rate_limit_error", message)).build()
        assertThat(problemOf(tooMany("You have reached your API usage limits: your organization has crossed its monthly API usage threshold")))
            .isEqualTo(AiProblem.SPEND_LIMIT)
        assertThat(problemOf(tooMany("This request would exceed your rate limit"))).isEqualTo(AiProblem.BUSY)

        val wrongKey = UnauthorizedException.builder().headers(headers).body(body("authentication_error", "invalid x-api-key")).build()
        assertThat(problemOf(wrongKey)).isEqualTo(AiProblem.KEY_REJECTED)

        val midAnswer = SseException.builder().statusCode(200).headers(headers).body(body("overloaded_error", "Overloaded")).build()
        assertThat(problemOf(midAnswer)).isEqualTo(AiProblem.BUSY)
        assertThat(problemOf(AnthropicIoException("no network"))).isEqualTo(AiProblem.UNREACHABLE)
    }

    @Test
    fun `the cost counts tokens, cache and searches, also from other threads`() {
        val use = AiCost.Use(input = 100_000, cacheWrite = 100_000, cacheRead = 1_000_000, output = 10_000, searches = 12)
        assertThat(AiCost.of("claude-opus-5-6", use)).isCloseTo(0.4 + 0.5 + 0.2 + 0.2 + 0.12, within(1e-9))
        assertThat(AiCost.of("claude-sonnet-5-6", AiCost.Use(output = 1_000_000))).isEqualTo(10.0)
        assertThat(AiCost.of("another-model", use)).isNull()

        val costs = CopyOnWriteArrayList<Double>()
        AiCost.track("quiz", { costs += it }) {
            assertThat(AiCost.quizId()).isEqualTo("quiz")
            Executors.newVirtualThreadPerTaskExecutor().use { threads -> repeat(3) { threads.submit { AiCost.add(1.0) } } }
        }
        AiCost.add(1.0)
        assertThat(costs).hasSize(3)
        assertThat(AiCost.quizId()).isNull()
    }

    private fun body(type: String, message: String): JsonValue =
        JsonValue.from(mapOf("type" to "error", "error" to mapOf("type" to type, "message" to message)))
}
