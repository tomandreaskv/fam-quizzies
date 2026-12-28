package familyquiz

import com.fasterxml.jackson.annotation.JsonPropertyDescription
import org.slf4j.LoggerFactory
import org.springframework.beans.factory.annotation.Value
import org.springframework.core.io.ClassPathResource
import org.springframework.stereotype.Component
import java.nio.file.Files
import java.nio.file.Path
import java.util.concurrent.ConcurrentHashMap

/** Knows the Spotify track of each song and where to start it, so the quizmaster sets that once for all quizzes. */
@Component
class SongLibrary(
    private val claude: ClaudeGateway,
    @Value("\${quiz.ai-model}") private val model: String,
    @Value("\${quiz.data-dir}") dataDir: Path,
) {
    /** What is null has not been found or chosen yet. */
    data class Song(val artist: String, val title: String, val trackId: String? = null, val startSeconds: Int? = null)

    data class Link(
        val songNumber: Int,
        @field:JsonPropertyDescription("Exact URL of the search result, or empty if none is right") val url: String,
    )

    data class Links(val links: List<Link>)

    data class Start(
        val songNumber: Int,
        @field:JsonPropertyDescription("Second where the clip should start") val startSeconds: Int,
    )

    data class Starts(val starts: List<Start>)

    private val log = LoggerFactory.getLogger(javaClass)
    private val file = JsonFile(Files.createDirectories(dataDir).resolve("spotify-tracks.json"), "tracks", Song::class.java)
    private val saved = ConcurrentHashMap<String, Song>()
    private val bundled =
        file.parse(ClassPathResource("bundled-songs.json").contentAsByteArray).associateBy { key(it.artist, it.title) }

    init {
        if (file.exists()) file.read().forEach { saved[key(it.artist, it.title)] = it }
    }

    fun trackId(song: Music): String? = lookUp(song) { it.trackId }

    /** What the quizmaster chose, or else a good place that is known. The question itself only has the writer's guess. */
    fun startSeconds(song: Music): Int = knownStart(song) ?: 0

    fun saveTrack(song: Music, trackId: String) = save(song) { it.copy(trackId = trackId) }

    fun saveStart(song: Music, startSeconds: Int) = save(song) { it.copy(startSeconds = startSeconds) }

    private fun knownStart(song: Music): Int? = lookUp(song) { it.startSeconds } ?: song.startSeconds.takeIf { it > 0 }

    private fun <T : Any> lookUp(song: Music, value: (Song) -> T?): T? {
        val key = key(song.artist, song.title)
        return saved[key]?.let(value) ?: bundled[key]?.let(value)
    }

    @Synchronized
    private fun save(song: Music, change: (Song) -> Song) {
        saved.compute(key(song.artist, song.title)) { _, old -> change(old ?: Song(song.artist, song.title)) }
        file.write(saved.values.sortedBy { it.artist + it.title })
    }

    fun needsStart(q: Question) = q.music != null && !q.personal && knownStart(q.music) == null

    /** Asks the AI where the chorus is. It answers from memory, so the quizmaster should listen and adjust. */
    fun findMissingStarts(questions: List<Question>) {
        for (batch in questions.filter(::needsStart).distinctBy { key(it.music!!.artist, it.music.title) }.chunked(STARTS_AT_ONCE)) {
            val prompt = """
                |Guests at a quiz hear a short clip of each song below. Say at which second of the original studio
                |recording the clip should start.
                |Choose the start of the first chorus, a second or two before the singing begins. Answer 0 if the
                |question is about the opening of the song, or if the song opens with the chorus.
                |
                |${batch.withIndex().joinToString("\n") { (i, q) -> "Song ${i + 1}: \"${q.music!!.title}\" by ${q.music.artist}. Question: ${q.text}" }}
            """.trimMargin()
            for (start in claude.ask(model, prompt, Starts::class.java, Effort.MEDIUM).value.starts) {
                val question = batch.getOrNull(start.songNumber - 1) ?: continue
                // The quizmaster may have chosen a start in the meantime.
                if (start.startSeconds in 0..MAX_START && needsStart(question)) saveStart(question.music!!, start.startSeconds)
            }
        }
    }

    /**
     * Finds the songs that have no track yet with a web search, not with Spotify's API, which quiz games may not use.
     * A link counts only if the search really returned it and the page has the right title and artist.
     */
    fun findMissingTracks(songs: List<Music>) {
        for (batch in songs.filter { trackId(it) == null }.distinctBy { key(it.artist, it.title) }.chunked(SONGS_AT_ONCE)) {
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
                if (trackId != null && isAbout(reply.foundPages[link.url], song)) saveTrack(song, trackId)
            }
            log.info("Found {} of {} songs on Spotify", batch.count { trackId(it) != null }, batch.size)
        }
    }

    private fun isAbout(pageTitle: String?, song: Music): Boolean {
        val page = normalize(pageTitle.orEmpty())
        return page.startsWith(normalize(song.title)) && normalize(song.artist) in page
    }

    private fun key(artist: String, title: String) = normalize(artist) + "|" + normalize(title)

    companion object {
        private const val SONGS_AT_ONCE = 6
        private const val STARTS_AT_ONCE = 20
        const val MAX_START = 900
        private val TRACK = Regex("""(?:https://open\.spotify\.com/(?:intl-[a-z-]+/)?track/|spotify:track:)([A-Za-z0-9]{22})(?:\?.*)?""")

        /** The id in a link to a track, or null if it is anything else. */
        fun trackIdOf(link: String): String? = TRACK.matchEntire(link.trim())?.groupValues?.get(1)
    }
}
