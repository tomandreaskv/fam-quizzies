package familyquiz;

import java.io.IOException;
import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.util.ArrayList;
import java.util.Collection;
import java.util.List;
import java.util.function.UnaryOperator;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.io.ClassPathResource;
import org.springframework.stereotype.Component;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.SerializationFeature;
import tools.jackson.databind.json.JsonMapper;

/** Keeps every question in one JSON file, which starts as a copy of the bundled seed questions. */
@Component
public class QuestionStore {
    private final Path file;
    private final JsonMapper json = JsonMapper.builder().enable(SerializationFeature.INDENT_OUTPUT).build();
    private List<Question> questions;

    public QuestionStore(@Value("${quiz.data-dir}") Path dataDir) throws IOException {
        Files.createDirectories(dataDir);
        file = dataDir.resolve("questions.json");
        if (Files.notExists(file)) {
            try (InputStream seed = new ClassPathResource("seed-questions.json").getInputStream()) {
                Files.copy(seed, file);
            }
        }
        questions = json.readValue(Files.readAllBytes(file), new TypeReference<List<Question>>() {});
    }

    public synchronized List<Question> all() {
        return List.copyOf(questions);
    }

    /** Adds the questions whose text is not already stored, and returns those. */
    public synchronized List<Question> addNew(Collection<Question> candidates) {
        var next = new ArrayList<>(questions);
        var added = new ArrayList<Question>();
        for (Question q : candidates) {
            if (next.stream().noneMatch(old -> normalize(old.text()).equals(normalize(q.text()))
                    && old.category().equals(q.category()) && sameSong(old, q))) {
                next.add(q);
                added.add(q);
            }
        }
        save(next);
        return added;
    }

    /** Applies the change to each question with one of these ids, and returns them as stored. */
    public synchronized List<Question> update(Collection<String> ids, UnaryOperator<Question> change) {
        var changed = new ArrayList<Question>();
        var next = new ArrayList<Question>();
        for (Question q : questions) {
            if (ids.contains(q.id())) {
                q = change.apply(q);
                changed.add(q);
            }
            next.add(q);
        }
        save(next);
        return changed;
    }

    /** Lower case letters and digits only, so punctuation and spacing do not hide a duplicate. */
    static String normalize(String s) {
        return s.toLowerCase().replaceAll("[^\\p{L}\\p{N}]", "");
    }

    /** "What film is this from?" is a different question for a different song. */
    private static boolean sameSong(Question a, Question b) {
        return a.music() == null || b.music() == null
                || normalize(a.music().title()).equals(normalize(b.music().title()));
    }

    /** Writes a new file and then swaps it in, so a crash never leaves half a file. */
    private void save(List<Question> next) {
        try {
            Path tmp = file.resolveSibling("questions.json.tmp");
            Files.write(tmp, json.writeValueAsBytes(next));
            Files.move(tmp, file, StandardCopyOption.REPLACE_EXISTING, StandardCopyOption.ATOMIC_MOVE);
            questions = next;
        } catch (IOException e) {
            throw new java.io.UncheckedIOException("Could not save " + file, e);
        }
    }
}
