package familyquiz

import com.anthropic.client.AnthropicClient
import com.anthropic.client.okhttp.AnthropicOkHttpClient
import com.anthropic.errors.AnthropicException
import com.anthropic.errors.AnthropicInvalidDataException
import com.anthropic.errors.AnthropicServiceException
import com.anthropic.errors.CredentialResolutionException
import com.anthropic.errors.NoCredentialsException
import com.anthropic.helpers.BetaMessageAccumulator
import com.anthropic.models.ErrorType
import com.anthropic.models.beta.AnthropicBeta
import com.anthropic.models.beta.messages.BetaCacheControlEphemeral
import com.anthropic.models.beta.messages.BetaOutputConfig
import com.anthropic.models.beta.messages.BetaStopReason
import com.anthropic.models.beta.messages.BetaWebSearchTool20260318
import com.anthropic.models.beta.messages.MessageCreateParams
import com.anthropic.models.beta.messages.StructuredMessage
import com.anthropic.models.beta.messages.StructuredMessageCreateParams
import org.slf4j.LoggerFactory
import org.springframework.beans.factory.annotation.Value
import org.springframework.stereotype.Component
import java.time.Instant
import kotlin.jvm.optionals.getOrNull

typealias Effort = BetaOutputConfig.Effort

/** The screens have a text for each of these, in every language. */
enum class AiProblem {
    KEY_REJECTED,
    /** No credit is left, so nothing works until more is bought. */
    CREDIT_USED_UP,
    /** The spend limit for the month is reached, although there may be credit left. */
    SPEND_LIMIT,
    /** Too many requests, or trouble at the AI service. It passes by itself. */
    BUSY,
    UNREACHABLE,
    /** The AI service refused the request itself, so trying again does not help. */
    REFUSED,
    NO_ANSWER,
    NONE_PASSED,
}

class AiUnavailableException(val problem: AiProblem, cause: Throwable? = null) : RuntimeException(problem.name, cause)

/** Sorts errors by what the quizmaster can do about them. See https://platform.claude.com/docs/en/api/errors. */
fun problemOf(e: AnthropicException): AiProblem = when (e) {
    is NoCredentialsException, is CredentialResolutionException -> AiProblem.KEY_REJECTED
    is AnthropicInvalidDataException -> AiProblem.NO_ANSWER
    is AnthropicServiceException -> problemOf(e)
    else -> AiProblem.UNREACHABLE
}

private fun problemOf(e: AnthropicServiceException): AiProblem {
    val status = e.statusCode()
    val type = e.errorType().getOrNull()
    val message = e.apiMessage().getOrNull().orEmpty()
    return when {
        // An empty balance and a spend limit are sent as ordinary bad requests, so only the text tells them apart.
        status == 402 || type == ErrorType.BILLING_ERROR || "credit balance is too low" in message -> AiProblem.CREDIT_USED_UP
        message.startsWith("You have reached your") && "usage limits" in message -> AiProblem.SPEND_LIMIT
        status == 401 || status == 403 -> AiProblem.KEY_REJECTED
        // An error in the middle of an answer comes with status 200, so its type counts too.
        status == 408 || status == 429 || status >= 500 || type in PASSING -> AiProblem.BUSY
        else -> AiProblem.REFUSED
    }
}

private val PASSING =
    setOf(ErrorType.OVERLOADED_ERROR, ErrorType.API_ERROR, ErrorType.TIMEOUT_ERROR, ErrorType.RATE_LIMIT_ERROR)

/** Sends one prompt to Claude and returns the answer as a typed value. */
@Component
class ClaudeGateway(@Value("\${ANTHROPIC_API_KEY:}") apiKey: String = "", private val ledger: AiUsage? = null) {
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
            // The AI reads everything found so far again after each search. With caching that costs a twentieth.
            request.cacheControl(BetaCacheControlEphemeral.builder().build())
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
            val problem = problemOf(e)
            val details = (e as? AnthropicServiceException)
                ?.let { "status ${it.statusCode()}, request ${it.requestId().getOrNull()}: ${it.apiMessage().getOrNull()}" } ?: e.message
            log.warn("The AI request for {} failed after {} ms: {}, {}", task, millisSince(start), problem, details)
            // The rest explain themselves, and a stack trace would only hide the line above.
            if (problem in UNEXPECTED) log.warn("Where it failed", e)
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
        var total = AiCost.Use()
        var retried = false
        val pages = mutableMapOf<String, String>()
        repeat(MAX_PARTS) { part ->
            // Streamed, because a silent connection can be cut while the AI thinks and searches for minutes.
            val accumulator = BetaMessageAccumulator.create()
            client.beta().messages().createStreaming(params).use { it.stream().forEach(accumulator::accumulate) }
            val response = accumulator.message(answerType)
            pages += searchResults(response)
            val usage = response.usage()
            val use = AiCost.Use(
                usage.inputTokens(), usage.cacheCreationInputTokens().getOrNull() ?: 0, usage.cacheReadInputTokens().getOrNull() ?: 0,
                usage.outputTokens(), usage.serverToolUse().getOrNull()?.webSearchRequests() ?: 0,
            )
            total += use
            val cost = AiCost.of(response.model().toString(), use)
            ledger?.add(AiCall(Instant.now(), AiCost.quizId(), task, response.model().toString(), use, cost))
            if (cost == null) log.warn("The price of {} is not known, so its cost is not counted", response.model()) else AiCost.add(cost)
            log.debug("Part {} of {} is here, stop reason {}", part + 1, task, response.stopReason().getOrNull())
            when (val stop = response.stopReason().getOrNull()) {
                BetaStopReason.END_TURN -> return Reply(lastText(response), pages).also {
                    log.info(
                        "The AI answered {} in {} ms: model {}, {} tokens in, {} to the cache, {} from the cache, {} tokens out, {} web searches",
                        task, millisSince(start), response.model(), total.input, total.cacheWrite, total.cacheRead, total.output, total.searches,
                    )
                }
                BetaStopReason.PAUSE_TURN ->
                    params = params.toBuilder().addMessage(response.rawMessage).build()
                // Rare, and sending the same request again can go well.
                BetaStopReason.SCHEMA_ENFORCEMENT_FAILED if !retried -> {
                    log.warn("The answer for {} did not have the right form, so the AI is asked once more", task)
                    retried = true
                    params = first
                }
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

        /** Something in the app may be wrong, so the log needs the details. */
        val UNEXPECTED = setOf(AiProblem.REFUSED, AiProblem.NO_ANSWER)
    }
}
