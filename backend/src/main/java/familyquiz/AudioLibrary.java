package familyquiz;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Optional;
import java.util.Set;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

/** Finds the player's own file for a song: data/audio/Artist - Title.mp3 */
@Component
public class AudioLibrary {
    private static final Set<String> TYPES = Set.of("mp3", "m4a", "ogg", "wav", "flac");
    private final Path dir;

    public AudioLibrary(@Value("${quiz.data-dir}") Path dataDir) throws IOException {
        dir = Files.createDirectories(dataDir.resolve("audio"));
    }

    public Optional<Path> find(Question.Music song) {
        String wanted = QuestionStore.normalize(song.artist() + song.title());
        try (var files = Files.list(dir)) {
            return files.filter(f -> {
                String name = f.getFileName().toString();
                int dot = name.lastIndexOf('.');
                return dot > 0 && TYPES.contains(name.substring(dot + 1).toLowerCase())
                        && QuestionStore.normalize(name.substring(0, dot)).equals(wanted);
            }).findFirst();
        } catch (IOException e) {
            return Optional.empty();
        }
    }
}
