package familyquiz

import com.anthropic.client.AnthropicClient
import com.anthropic.client.okhttp.AnthropicOkHttpClient
import com.anthropic.errors.AnthropicException
import com.anthropic.errors.PermissionDeniedException
import com.anthropic.errors.RateLimitException
import com.anthropic.errors.UnauthorizedException
import com.anthropic.helpers.BetaMessageAccumulator
import com.anthropic.models.beta.AnthropicBeta
import com.anthropic.models.beta.messages.BetaOutputConfig
import com.anthropic.models.beta.messages.BetaStopReason
import com.anthropic.models.beta.messages.BetaWebSearchTool20260318
import com.anthropic.models.beta.messages.MessageCreateParams
import com.anthropic.models.beta.messages.StructuredMessage
import com.anthropic.models.beta.messages.StructuredMessageCreateParams
import org.slf4j.LoggerFactory
import org.springframework.beans.factory.annotation.Value
import org.springframework.stereotype.Component
import kotlin.jvm.optionals.getOrNull

typealias Effort = BetaOutputConfig.Effort

/** The screens have a text for each of these, in every language. */
enum class AiProblem { KEY_REJECTED, BUSY, UNREACHABLE, NO_ANSWER, NONE_PASSED }

class AiUnavailableException(val problem: AiProblem, cause: Throwable? = null) : RuntimeException(problem.name, cause)

/** Sends one prompt to Claude and returns the answer as a typed value. */
@Component
class ClaudeGateway(@Value("\${ANTHROPIC_API_KEY:}") apiKey: String = "") {
    /** [foundPages] holds the URL and title of every page the web search returned, whatever the model says it used. */
    data class Reply<T>(val value: T, val foundPages: Map<String, String>)

    private val log = LoggerFactory.getLogger(javaClass)

    // The key may come from .env, where people often put quotes around values.
    private val apiKey = apiKey.trim().trim('"', '\'')

    // Created on first use, so the quiz also starts without an AI key.
    private val client: AnthropicClient by lazy {
        val builder = AnthropicOkHttpClient.builder().fromEnv()
        if (this.apiKey.isNotEmpty()) builder.apiKey(this.apiKey)
        builder.build()
    }

    /** Lets the AI search the web, or only one site, when [maxSearches] is above zero. */
    fun <T : Any> ask(
        model: String,
        prompt: String,
        answerType: Class<T>,
        effort: Effort,
        maxSearches: Int = 0,
        onlySite: String? = null,
    ): Reply<T> {
        val request = MessageCreateParams.builder()
            .model(model)
            .maxTokens(32_000)
            // If a safety filter wrongly refuses, the API retries on another Claude model.
            .addBeta(AnthropicBeta.SERVER_SIDE_FALLBACK_2026_07_01)
            .fallbacksDefault()
            .outputConfig(BetaOutputConfig.builder().effort(effort).build())
            .addUserMessage(prompt)
        if (maxSearches > 0) {
            val search = BetaWebSearchTool20260318.builder()
                .maxUses(maxSearches.toLong())
                // Direct calls put every search result in the response, so the sources can be verified.
                .allowedCallers(listOf(BetaWebSearchTool20260318.AllowedCaller.DIRECT))
            if (onlySite != null) search.allowedDomains(listOf(onlySite))
            request.addTool(search.build())
        }
        // Tells who asks and for what, such as QuestionChecker.Findings.
        val task = answerType.name.substringAfterLast('.').replace('$', '.')
        log.info("Asking the AI for {}: model {}, effort {}, at most {} web searches", task, model, effort, maxSearches)
        val start = System.nanoTime()
        return try {
            send(request.outputConfig(answerType).build(), answerType, task, start)
        } catch (e: AiUnavailableException) {
            log.warn("The AI gave no usable answer for {} after {} ms", task, millisSince(start))
            throw e
        } catch (e: AnthropicException) {
            val problem = when (e) {
                is UnauthorizedException, is PermissionDeniedException -> AiProblem.KEY_REJECTED
                is RateLimitException -> AiProblem.BUSY
                else -> AiProblem.UNREACHABLE
            }
            log.warn("The AI request for {} failed after {} ms: {}", task, millisSince(start), problem, e)
            throw AiUnavailableException(problem, e)
        }
    }

    private fun <T : Any> send(
        first: StructuredMessageCreateParams<T>,
        answerType: Class<T>,
        task: String,
        start: Long,
    ): Reply<T> {
        var params = first
        var tokensIn = 0L
        var tokensOut = 0L
        var searches = 0L
        val pages = mutableMapOf<String, String>()
        repeat(MAX_PARTS) { part ->
            // Streamed, because a silent connection can be cut while the AI thinks and searches for minutes.
            val accumulator = BetaMessageAccumulator.create()
            client.beta().messages().createStreaming(params).use { it.stream().forEach(accumulator::accumulate) }
            val response = accumulator.message(answerType)
            pages += searchResults(response)
            val usage = response.usage()
            tokensIn += usage.inputTokens()
            tokensOut += usage.outputTokens()
            searches += usage.serverToolUse().getOrNull()?.webSearchRequests() ?: 0
            log.debug("Part {} of {} is here, stop reason {}", part + 1, task, response.stopReason().getOrNull())
            when (val stop = response.stopReason().getOrNull()) {
                BetaStopReason.END_TURN -> return Reply(lastText(response), pages).also {
                    log.info(
                        "The AI answered {} in {} ms: model {}, {} tokens in, {} tokens out, {} web searches",
                        task, millisSince(start), response.model(), tokensIn, tokensOut, searches,
                    )
                }
                BetaStopReason.PAUSE_TURN ->
                    params = params.toBuilder().addMessage(response.rawMessage).build()
                else -> {
                    log.warn("AI response not usable, stop reason {}", stop)
                    throw AiUnavailableException(AiProblem.NO_ANSWER)
                }
            }
        }
        throw AiUnavailableException(AiProblem.NO_ANSWER)
    }

    private fun searchResults(response: StructuredMessage<*>): List<Pair<String, String>> =
        response.rawMessage.content()
            .mapNotNull { it.webSearchToolResult().getOrNull() }
            .flatMap { it.content().resultBlocks().getOrNull().orEmpty() }
            .map { it.url() to it.title() }

    private fun <T : Any> lastText(response: StructuredMessage<T>): T =
        response.content().mapNotNull { it.text().getOrNull() }.lastOrNull()?.text()
            ?: throw AiUnavailableException(AiProblem.NO_ANSWER)

    private companion object {
        /** Long web searches come back in parts. This stops a request that never finishes. */
        const val MAX_PARTS = 6
    }
}
