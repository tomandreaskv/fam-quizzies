package familyquiz

import org.slf4j.LoggerFactory
import org.springframework.beans.factory.annotation.Value
import org.springframework.core.io.ClassPathResource
import org.springframework.stereotype.Component
import tools.jackson.module.kotlin.readValue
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

    /** [appInFront] is the bundle id of the app that was in front before the song started. */
    private data class Started(val playing: Playing, val appInFront: String?)

    private val log = LoggerFactory.getLogger(javaClass)
    private val script = ClassPathResource("spotify.js").getContentAsString(Charsets.UTF_8)

    /** Only a Mac has osascript. */
    val available = Files.isExecutable(osascript)

    /** Returns what Spotify says it is playing, once it has started. */
    fun play(trackId: String, startSeconds: Int): Playing {
        val started = fileJson.readValue<Started>(run("play", trackId, "$startSeconds"))
        log.info("Spotify plays track {} from second {}. In front before it: {}", trackId, startSeconds, started.appInFront)
        started.appInFront?.let(::guard)
        return started.playing
    }

    /** Spotify can come to the front a little after the song has started. This runs beside the countdown. */
    private fun guard(app: String) {
        Thread.startVirtualThread {
            runCatching { execute("guard", app) }
                .onSuccess { log.info(it) }
                .onFailure { log.warn("Could not keep Spotify in the background: {}", it.message) }
        }
    }

    fun pause() {
        run("pause")
        log.info("Spotify is paused")
    }

    @Synchronized
    private fun run(vararg args: String): String = execute(*args)

    /** The values are arguments to a fixed script, never part of its text. */
    private fun execute(vararg args: String): String {
        if (!available) throw SpotifyException(SpotifyProblem.SPOTIFY_MISSING)
        val output = Files.createTempFile("familyquiz", ".txt")
        try {
            val process = ProcessBuilder(osascript.toString(), "-l", "JavaScript", "-e", script, *args)
                .redirectErrorStream(true).redirectOutput(output.toFile()).start()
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
