package familyquiz;

import com.anthropic.client.AnthropicClient;
import com.anthropic.client.okhttp.AnthropicOkHttpClient;
import com.anthropic.errors.AnthropicException;
import com.anthropic.errors.PermissionDeniedException;
import com.anthropic.errors.RateLimitException;
import com.anthropic.errors.UnauthorizedException;
import com.anthropic.models.beta.AnthropicBeta;
import com.anthropic.models.beta.messages.BetaOutputConfig;
import com.anthropic.models.beta.messages.BetaStopReason;
import com.anthropic.models.beta.messages.BetaWebSearchTool20260318;
import com.anthropic.models.beta.messages.MessageCreateParams;
import com.anthropic.models.beta.messages.StructuredMessage;
import com.anthropic.models.beta.messages.StructuredMessageCreateParams;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;

/** Sends one prompt to Claude and returns the answer as a typed value. */
@Component
public class ClaudeGateway {
    private static final Logger log = LoggerFactory.getLogger(ClaudeGateway.class);
    /** Long web searches come back in parts. This stops a request that never finishes. */
    private static final int MAX_PARTS = 6;

    /** {@code foundUrls} holds every page the web search returned, whatever the model says it used. */
    public record Reply<T>(T value, Set<String> foundUrls) {}

    private AnthropicClient client;

    public <T> Reply<T> ask(String model, String prompt, Class<T> answerType, BetaOutputConfig.Effort effort) {
        return send(request(model, prompt, effort).outputConfig(answerType).build());
    }

    public <T> Reply<T> askWithWebSearch(String model, String prompt, Class<T> answerType,
            BetaOutputConfig.Effort effort, int maxSearches) {
        var search = BetaWebSearchTool20260318.builder()
                .maxUses(maxSearches)
                // Direct calls put every search result in the response, so the sources can be verified.
                .allowedCallers(List.of(BetaWebSearchTool20260318.AllowedCaller.DIRECT))
                .build();
        return send(request(model, prompt, effort).addTool(search).outputConfig(answerType).build());
    }

    private static MessageCreateParams.Builder request(String model, String prompt, BetaOutputConfig.Effort effort) {
        return MessageCreateParams.builder()
                .model(model)
                .maxTokens(16000L)
                // If a safety filter wrongly refuses, the API retries on another Claude model.
                .addBeta(AnthropicBeta.SERVER_SIDE_FALLBACK_2026_07_01)
                .fallbacksDefault()
                .outputConfig(BetaOutputConfig.builder().effort(effort).build())
                .addUserMessage(prompt);
    }

    private <T> Reply<T> send(StructuredMessageCreateParams<T> params) {
        try {
            var urls = new HashSet<String>();
            for (int part = 1; part <= MAX_PARTS; part++) {
                var response = client().beta().messages().create(params);
                collectUrls(response, urls);
                var stop = response.stopReason().orElse(null);
                if (BetaStopReason.END_TURN.equals(stop)) return new Reply<>(lastText(response), urls);
                if (!BetaStopReason.PAUSE_TURN.equals(stop)) {
                    log.warn("AI response not usable, stop reason {}", stop);
                    throw new AiUnavailableException("The AI could not finish this. Try other choices.", null);
                }
                params = params.toBuilder().addMessage(response.rawMessage()).build();
            }
            throw new AiUnavailableException("The AI took too long. Try again.", null);
        } catch (UnauthorizedException | PermissionDeniedException e) {
            throw new AiUnavailableException("The AI key was not accepted. Check ANTHROPIC_API_KEY.", e);
        } catch (RateLimitException e) {
            throw new AiUnavailableException("The AI is busy. Wait a minute and try again.", e);
        } catch (AnthropicException e) {
            log.warn("AI request failed", e);
            throw new AiUnavailableException("Could not reach the AI. Check the key and the network.", e);
        }
    }

    private static void collectUrls(StructuredMessage<?> response, Set<String> urls) {
        response.rawMessage().content().stream()
                .flatMap(block -> block.webSearchToolResult().stream())
                .flatMap(result -> result.content().resultBlocks().stream())
                .flatMap(List::stream)
                .forEach(page -> urls.add(page.url()));
    }

    private static <T> T lastText(StructuredMessage<T> response) {
        return response.content().stream().flatMap(block -> block.text().stream())
                .reduce((first, last) -> last)
                .orElseThrow(() -> new AiUnavailableException("The AI sent an empty answer. Try again.", null))
                .text();
    }

    private synchronized AnthropicClient client() {
        if (client == null) client = AnthropicOkHttpClient.fromEnv();
        return client;
    }
}
