package familyquiz

import org.springframework.beans.factory.annotation.Value
import org.springframework.stereotype.Component
import java.nio.file.Files
import java.nio.file.Path
import kotlin.io.path.extension
import kotlin.io.path.listDirectoryEntries
import kotlin.io.path.nameWithoutExtension

/** Finds the player's own file for a song: data/audio/Artist - Title.mp3 */
@Component
class AudioLibrary(@Value("\${quiz.data-dir}") dataDir: Path) {
    private val dir = Files.createDirectories(dataDir.resolve("audio"))

    fun find(song: Music): Path? {
        val wanted = normalize(song.artist + song.title)
        return dir.listDirectoryEntries().find {
            it.extension.lowercase() in TYPES && normalize(it.nameWithoutExtension) == wanted
        }
    }

    private companion object {
        val TYPES = setOf("mp3", "m4a", "ogg", "wav", "flac")
    }
}
