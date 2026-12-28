package familyquiz

import com.fasterxml.jackson.annotation.JsonPropertyDescription
import org.slf4j.LoggerFactory
import org.springframework.beans.factory.annotation.Value
import org.springframework.core.io.ClassPathResource
import org.springframework.stereotype.Component
import java.nio.file.Files
import java.nio.file.Path
import java.util.concurrent.ConcurrentHashMap

/** Knows which Spotify track belongs to each song, so a song is linked once for all quizzes. */
@Component
class SpotifyTracks(
    private val claude: ClaudeGateway,
    @Value("\${quiz.ai-model}") private val model: String,
    @Value("\${quiz.data-dir}") dataDir: Path,
) {
    data class Track(val artist: String, val title: String, val trackId: String)

    data class Link(
        val songNumber: Int,
        @field:JsonPropertyDescription("Exact URL of the search result, or empty if none is right") val url: String,
    )

    data class Links(val links: List<Link>)

    private val log = LoggerFactory.getLogger(javaClass)
    private val file = JsonFile(Files.createDirectories(dataDir).resolve("spotify-tracks.json"), "tracks", Track::class.java)
    private val saved = ConcurrentHashMap<String, Track>()
    private val bundled =
        file.parse(ClassPathResource("bundled-spotify-tracks.json").contentAsByteArray).associateBy { key(it.artist, it.title) }

    init {
        if (file.exists()) file.read().forEach { saved[key(it.artist, it.title)] = it }
    }

    fun find(song: Music): String? = key(song.artist, song.title).let { saved[it] ?: bundled[it] }?.trackId

    @Synchronized
    fun save(song: Music, trackId: String) {
        saved[key(song.artist, song.title)] = Track(song.artist, song.title, trackId)
        file.write(saved.values.sortedBy { it.artist + it.title })
    }

    /**
     * Finds the songs that have no track yet with a web search, not with Spotify's API, which quiz games may not use.
     * A link counts only if the search really returned it and the page has the right title and artist.
     */
    fun findMissing(songs: List<Music>) {
        for (batch in songs.filter { find(it) == null }.distinctBy { key(it.artist, it.title) }.chunked(SONGS_AT_ONCE)) {
            val prompt = """
                |Search the web for the Spotify track page of each song below. Choose the original recording by the
                |artist. Never choose a live, karaoke, remix, instrumental or cover version, or an album or playlist.
                |
                |${batch.withIndex().joinToString("\n") { (i, s) -> "Song ${i + 1}: \"${s.title}\" by ${s.artist}" }}
            """.trimMargin()
            val reply = claude.ask(
                model, prompt, Links::class.java, Effort.LOW, maxSearches = batch.size * 2, onlySite = "open.spotify.com",
            )
            for (link in reply.value.links) {
                val song = batch.getOrNull(link.songNumber - 1) ?: continue
                val trackId = trackIdOf(link.url)
                if (trackId != null && isAbout(reply.foundPages[link.url], song)) save(song, trackId)
            }
            log.info("Found {} of {} songs on Spotify", batch.count { find(it) != null }, batch.size)
        }
    }

    private fun isAbout(pageTitle: String?, song: Music): Boolean {
        val page = normalize(pageTitle.orEmpty())
        return page.startsWith(normalize(song.title)) && normalize(song.artist) in page
    }

    private fun key(artist: String, title: String) = normalize(artist) + "|" + normalize(title)

    companion object {
        private const val SONGS_AT_ONCE = 6
        private val TRACK = Regex("""(?:https://open\.spotify\.com/(?:intl-[a-z-]+/)?track/|spotify:track:)([A-Za-z0-9]{22})(?:\?.*)?""")

        /** The id in a link to a track, or null if it is anything else. */
        fun trackIdOf(link: String): String? = TRACK.matchEntire(link.trim())?.groupValues?.get(1)
    }
}
