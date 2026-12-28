package familyquiz;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Collections;
import java.util.Comparator;
import java.util.List;
import java.util.Set;
import java.util.TreeMap;
import java.util.stream.Collectors;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

@Service
public class QuizService {
    static final List<String> DEFAULT_CATEGORIES = List.of("music", "science", "film");

    /** {@code fresh} counts matches not played recently; {@code missing} is how many the AI should add. */
    public record Coverage(int needed, int matching, int fresh, int missing, boolean enough) {}

    public record Category(String name, long questions) {}

    private final QuestionStore store;
    private final Clock clock;
    private final Duration repeatAfter;

    public QuizService(QuestionStore store, Clock clock, @Value("${quiz.repeat-after-days}") int repeatAfterDays) {
        this.store = store;
        this.clock = clock;
        this.repeatAfter = Duration.ofDays(repeatAfterDays);
    }

    public List<Category> categories() {
        var counts = store.all().stream().filter(q -> !q.meta().flagged())
                .collect(Collectors.groupingBy(Question::category, TreeMap::new, Collectors.counting()));
        var result = new ArrayList<Category>();
        for (String name : DEFAULT_CATEGORIES) {
            Long n = counts.remove(name);
            result.add(new Category(name, n == null ? 0 : n));
        }
        counts.forEach((name, n) -> result.add(new Category(name, n)));
        return result;
    }

    public Coverage coverage(QuizRequest r) {
        var matching = store.all().stream().filter(q -> matches(q, r)).toList();
        int fresh = (int) matching.stream().filter(this::isFresh).count();
        int missing = Math.max(0, r.count() - fresh);
        return new Coverage(r.count(), matching.size(), fresh, missing, missing == 0);
    }

    /**
     * Picks the quiz and records that its questions were used. Questions just made for this quiz
     * come first, then never or least recently played ones.
     */
    public List<Question> draw(QuizRequest r, Collection<String> preferredIds) {
        var preferred = Set.copyOf(preferredIds);
        var pool = new ArrayList<>(store.all().stream()
                .filter(q -> matches(q, r) || (preferred.contains(q.id()) && !q.meta().flagged()))
                .toList());
        Collections.shuffle(pool);
        pool.sort(Comparator.comparing((Question q) -> !preferred.contains(q.id()))
                .thenComparing(q -> isFresh(q) ? Instant.MIN : q.meta().lastUsedAt()));
        var ids = pool.stream().limit(r.count()).map(Question::id).collect(Collectors.toSet());
        var quiz = new ArrayList<>(store.update(ids, q -> q.used(clock.instant())));
        Collections.shuffle(quiz);
        return quiz;
    }

    private boolean matches(Question q, QuizRequest r) {
        var m = q.meta();
        return q.category().equals(r.category())
                && !m.flagged()
                && (m.validUntil() == null || !m.validUntil().isBefore(LocalDate.now(clock.withZone(ZoneOffset.UTC))))
                && m.language().equals(r.language())
                && r.audience().accepts(m.audience())
                && (r.difficulty() == null || r.difficulty() == m.difficulty())
                && (r.topic().isEmpty() || m.tags().stream().anyMatch(t -> t.equalsIgnoreCase(r.topic())));
    }

    private boolean isFresh(Question q) {
        Instant last = q.meta().lastUsedAt();
        return last == null || last.isBefore(clock.instant().minus(repeatAfter));
    }
}
