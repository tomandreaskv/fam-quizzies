package familyquiz

import jakarta.servlet.FilterChain
import jakarta.servlet.http.HttpServletRequest
import jakarta.servlet.http.HttpServletResponse
import org.slf4j.LoggerFactory
import org.slf4j.MDC
import org.springframework.boot.webmvc.error.ErrorAttributes
import org.springframework.stereotype.Component
import org.springframework.validation.BindingResult
import org.springframework.web.context.request.ServletWebRequest
import org.springframework.web.filter.OncePerRequestFilter
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap

// Never log the API key, or the text of personal questions, comments, bonuses, names of teams and guests, or the description of the
// evening. Ids and counts are enough. Text from the AI is logged on DEBUG only, because it can repeat what was sent.

/** The id that every line about the same request has in common. */
private const val REQUEST = "request"

/** Keeps the request id when the work moves to another thread, so its lines can still be found together. */
fun <T> withRequestId(work: () -> T): () -> T {
    val id = MDC.get(REQUEST) ?: return work
    return { MDC.putCloseable(REQUEST, id).use { work() } }
}

fun millisSince(startNanos: Long): Long = (System.nanoTime() - startNanos) / 1_000_000

/** Logs each call to the API with its result and time. Pages, scripts and pictures are left out. */
@Component
class RequestLog(private val errors: ErrorAttributes) : OncePerRequestFilter() {
    private val log = LoggerFactory.getLogger(javaClass)

    /** When each address was last read. */
    private val lastRead = ConcurrentHashMap<String, Long>()

    override fun shouldNotFilter(request: HttpServletRequest) = !request.requestURI.startsWith("/api/")

    override fun doFilterInternal(request: HttpServletRequest, response: HttpServletResponse, chain: FilterChain) {
        MDC.putCloseable(REQUEST, UUID.randomUUID().toString().take(8)).use {
            val start = System.nanoTime()
            // Without the query, which can hold what the quizmaster typed.
            val call = "${request.method} ${request.requestURI}"
            val reading = request.method == "GET"
            // Reading is quick and has no lines of its own, so one line at the end is enough.
            if (!reading) log.info("{} received", call)
            try {
                chain.doFilter(request, response)
            } catch (e: Exception) {
                log.error("{} failed after {} ms: {}", call, millisSince(start), e.javaClass.simpleName)
                throw e
            }
            val status = response.status
            when {
                status >= 400 -> log.warn("{} answered {} in {} ms{}", call, status, millisSince(start), reason(request))
                reading && isRepeated(call, start) -> log.debug("{} answered {} in {} ms", call, status, millisSince(start))
                else -> log.info("{} answered {} in {} ms", call, status, millisSince(start))
            }
        }
    }

    /** The browser reads a quiz every other second while the AI works, and that would drown everything else. */
    private fun isRepeated(call: String, now: Long): Boolean {
        val before = lastRead.put(call, now) ?: return false
        return now - before < REPEATED_WITHIN_NANOS
    }

    /** Which fields were wrong, but not what they contained. */
    private fun reason(request: HttpServletRequest): String = when (val error = errors.getError(ServletWebRequest(request))) {
        null -> ""
        is BindingResult -> ", not valid: " + error.fieldErrors.map { it.field }.distinct().joinToString()
        else -> ", " + error.javaClass.simpleName
    }

    private companion object {
        const val REPEATED_WITHIN_NANOS = 5_000_000_000
    }
}
