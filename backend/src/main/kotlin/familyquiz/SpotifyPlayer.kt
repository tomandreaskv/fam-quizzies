package familyquiz

import org.slf4j.LoggerFactory
import org.springframework.beans.factory.annotation.Value
import org.springframework.core.io.ClassPathResource
import org.springframework.stereotype.Component
import tools.jackson.module.kotlin.readValue
import java.io.IOException
import java.nio.file.Files
import java.nio.file.Path
import java.util.concurrent.TimeUnit

/** The screens have a text for each of these, in every language. */
enum class SpotifyProblem { SPOTIFY_MISSING, SPOTIFY_DENIED, SPOTIFY_FAILED }

class SpotifyException(val problem: SpotifyProblem) : RuntimeException(problem.name)

/**
 * Plays songs in the quizmaster's own Spotify app on a Mac, through the scripting that macOS and Spotify offer. It does
 * not use Spotify's Web API or developer tools, because their policy forbids quiz games.
 */
@Component
class SpotifyPlayer(@Value("\${quiz.osascript:/usr/bin/osascript}") private val osascript: Path) {
    data class Playing(val artist: String, val title: String, val positionSeconds: Double, val lengthSeconds: Double)

    /**
     * [appInFront] is the bundle id of the app that was in front before the song started. [volume] is what Spotify's own
     * volume was before the script turned it down, or null if it did not.
     */
    private data class Started(val playing: Playing, val volume: Int?, val appInFront: String?)

    private val log = LoggerFactory.getLogger(javaClass)
    private val script = ClassPathResource("spotify.js").getContentAsString(Charsets.UTF_8)

    /** Only a Mac has osascript. */
    val available = Files.isExecutable(osascript)

    /** Watches the song that is playing. */
    private var guard: Process? = null

    /** Used if the script was stopped before it could turn the volume up again. */
    private var lastVolume: Int? = null

    /** Returns what Spotify says it is playing, once it has started. */
    @Synchronized
    fun play(trackId: String, startSeconds: Int): Playing {
        stopGuard()
        val started = fileJson.readValue<Started>(execute("play", trackId, "$startSeconds", lastVolume?.toString().orEmpty()))
        val playing = started.playing
        log.info(
            "Spotify plays track {} from second {}, and is at {}. Volume: {}. In front before it: {}",
            trackId, startSeconds, playing.positionSeconds, started.volume, started.appInFront,
        )
        if (started.volume != null) lastVolume = started.volume
        startGuard(trackId, playing.positionSeconds, started.appInFront)
        return playing
    }

    @Synchronized
    fun pause() {
        stopGuard()
        execute("pause")
        log.info("Spotify is paused")
    }

    /** Spotify can start the song over, or come to the front, a little after the song has started. */
    private fun startGuard(trackId: String, atSecond: Double, app: String?) {
        val process = try {
            command("guard", trackId, "$atSecond", app.orEmpty()).start()
        } catch (e: IOException) {
            log.warn("Could not watch the song: {}", e.message)
            return
        }
        guard = process
        Thread.startVirtualThread {
            // Reading fails when the script is stopped in the middle of it.
            runCatching { process.inputReader().forEachLine { log.info("While the song played: {}", it) } }
        }
    }

    /** Must be gone before the song is paused or moved, or it would move the song back. */
    private fun stopGuard() {
        guard?.destroyForcibly()?.waitFor(2, TimeUnit.SECONDS)
        guard = null
    }

    private fun command(vararg args: String) =
        ProcessBuilder(osascript.toString(), "-l", "JavaScript", "-e", script, *args).redirectErrorStream(true)

    /** The values are arguments to a fixed script, never part of its text. */
    private fun execute(vararg args: String): String {
        if (!available) throw SpotifyException(SpotifyProblem.SPOTIFY_MISSING)
        val output = Files.createTempFile("familyquiz", ".txt")
        try {
            val process = command(*args).redirectOutput(output.toFile()).start()
            // Long, because the first time macOS waits for the quizmaster to allow it.
            val finished = process.waitFor(90, TimeUnit.SECONDS)
            if (!finished) process.destroyForcibly()
            val text = Files.readString(output).trim()
            if (finished && process.exitValue() == 0) return text
            log.warn("Spotify could not {}: {}", args.first(), text)
            throw SpotifyException(
                when {
                    "NOT_INSTALLED" in text -> SpotifyProblem.SPOTIFY_MISSING
                    "-1743" in text -> SpotifyProblem.SPOTIFY_DENIED
                    else -> SpotifyProblem.SPOTIFY_FAILED
                },
            )
        } finally {
            Files.deleteIfExists(output)
        }
    }
}
