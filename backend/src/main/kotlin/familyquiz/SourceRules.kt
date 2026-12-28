package familyquiz

import org.springframework.beans.factory.annotation.Value
import org.springframework.stereotype.Component
import java.net.URI

/**
 * Decides which web pages are good enough to confirm an answer. The lists are in application.properties.
 * One page on a trusted site is enough. Otherwise it takes two different sites that the checker finds reliable.
 */
@Component
class SourceRules(
    @Value("\${quiz.trusted-sites}") private val trusted: List<String>,
    /** Never accepted, whatever the checker thinks of them. */
    @Value("\${quiz.blocked-sites}") val blocked: List<String>,
) {
    /** Returns up to three pages that confirm the answer together, trusted ones first, or none if they are too weak. */
    fun accepted(reliableUrls: List<String>): List<String> {
        val pages = reliableUrls.distinct().mapNotNull { url -> hostOf(url)?.let { url to it } }
            .filter { (_, host) -> !host.isIn(blocked) }
        val (good, other) = pages.partition { (_, host) -> host.isIn(trusted) }
        val enough = good.isNotEmpty() || other.distinctBy { (_, host) -> site(host) }.size >= 2
        return if (enough) (good + other.distinctBy { (_, host) -> site(host) }).map { it.first }.take(3) else emptyList()
    }

    private fun hostOf(url: String): String? =
        runCatching { URI(url) }.getOrNull()?.takeIf { it.scheme == "https" || it.scheme == "http" }?.host?.lowercase()

    /** Also matches subdomains, so wikipedia.org covers no.wikipedia.org. */
    private fun String.isIn(sites: List<String>) = sites.any { this == it || endsWith(".$it") }

    /** The last two parts of the host name, so two pages of the same newspaper count as one. */
    private fun site(host: String) = host.split('.').takeLast(2).joinToString(".")
}
