package familyquiz

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.io.TempDir
import java.nio.file.Files
import java.nio.file.Path
import java.util.concurrent.TimeUnit

class SpotifyPlayerTest {
    @TempDir
    lateinit var dir: Path

    /** Stands in for osascript. It gets the same arguments, notes them, and guards the song until it is stopped. */
    private fun player(): SpotifyPlayer {
        val script = dir.resolve("osascript")
        Files.writeString(
            script,
            """
            #!/bin/sh
            shift 4
            echo "${'$'}${'$'} ${'$'}*" >> "$dir/calls"
            case "${'$'}1" in
              guard) exec sleep 60 ;;
              play) echo '{"playing":{"artist":"A","title":"T","positionSeconds":60.5,"lengthSeconds":200},"volume":70,"appInFront":"com.google.Chrome"}' ;;
            esac
            """.trimIndent() + "\n",
        )
        script.toFile().setExecutable(true)
        return SpotifyPlayer(script)
    }

    private fun calls() = dir.resolve("calls").let { if (Files.exists(it)) Files.readAllLines(it) else emptyList() }

    /** The guard starts beside the quiz, so its call can come a little later. */
    private fun guards(count: Int): List<ProcessHandle?> {
        val deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(10)
        while (calls().count { " guard " in it } < count && System.nanoTime() < deadline) Thread.sleep(20)
        return calls().filter { " guard " in it }.map { ProcessHandle.of(it.substringBefore(' ').toLong()).orElse(null) }
    }

    private fun ProcessHandle?.runs() = this != null && isAlive

    @Test
    fun `the song is watched from where it is until it is paused`() {
        val player = player()

        player.play("ID", 60)

        assertTrue(guards(1).single().runs())
        assertEquals("guard ID 60.5 com.google.Chrome", calls().single { " guard " in it }.substringAfter(' '))

        player.pause()

        assertFalse(guards(1).single().runs())
    }

    @Test
    fun `a new start point is not moved back to the earlier one`() {
        val player = player()
        player.play("ID", 60)
        guards(1)

        player.play("ID", 0)

        val (first, second) = guards(2)
        assertFalse(first.runs())
        assertTrue(second.runs())
        player.pause()
    }

    @Test
    fun `the volume from last time is passed on, in case it was never turned up again`() {
        val player = player()

        player.play("ID", 60)
        player.play("ID", 60)
        player.pause()

        assertEquals(listOf("play ID 60", "play ID 60 70"), calls().filter { " play " in it }.map { it.substringAfter(' ').trim() })
    }
}
