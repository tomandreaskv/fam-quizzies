package familyquiz

import jakarta.servlet.FilterChain
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.extension.ExtendWith
import org.slf4j.MDC
import org.springframework.boot.test.system.CapturedOutput
import org.springframework.boot.test.system.OutputCaptureExtension
import org.springframework.boot.webmvc.error.DefaultErrorAttributes
import org.springframework.mock.web.MockHttpServletRequest
import org.springframework.mock.web.MockHttpServletResponse
import java.util.concurrent.CompletableFuture

@ExtendWith(OutputCaptureExtension::class)
class LoggingTest {
    private val requests = RequestLog(DefaultErrorAttributes())

    @Test
    fun `a request has an id that also follows work in another thread`() {
        val ids = mutableListOf<String?>()
        call("POST", "/api/quizzes") {
            ids += MDC.get("request")
            val work = withRequestId { ids += MDC.get("request") }
            CompletableFuture.runAsync { work() }.join()
        }

        assertThat(ids).hasSize(2).doesNotContainNull()
        assertThat(ids[0]).isEqualTo(ids[1])
        assertThat(MDC.get("request")).isNull()
    }

    @Test
    fun `each call is logged without its query, and repeated reading only once`(output: CapturedOutput) {
        call("DELETE", "/api/categories", query = "name=secret")
        repeat(3) { call("GET", "/api/quizzes/1") }
        call("GET", "/index.html")

        assertThat(output.all).contains("DELETE /api/categories received", "DELETE /api/categories answered 200")
            .containsOnlyOnce("GET /api/quizzes/1 answered 200")
            .doesNotContain("secret", "index.html")
    }

    @Test
    fun `a call that fails is logged as failed`(output: CapturedOutput) {
        runCatching { call("POST", "/api/quizzes") { error("private text") } }

        assertThat(output.all).contains("POST /api/quizzes failed", "IllegalStateException").doesNotContain("private text")
    }

    private fun call(method: String, path: String, query: String? = null, work: () -> Unit = {}) {
        val request = MockHttpServletRequest(method, path).apply { queryString = query }
        requests.doFilter(request, MockHttpServletResponse(), FilterChain { _, _ -> work() })
    }
}
