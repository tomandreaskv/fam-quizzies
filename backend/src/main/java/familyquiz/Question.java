package familyquiz;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;

/** One entry in questions.json. {@code music} is null for questions without a song. */
public record Question(
        String id,
        String category,
        String text,
        List<String> options,
        int correctIndex,
        String explanation,
        Music music,
        Meta meta) {

    public enum Difficulty { EASY, MEDIUM, HARD }

    public enum Audience {
        KIDS, FAMILY, ADULTS;

        /** Whether a question written for {@code written} suits a quiz for this audience. */
        boolean accepts(Audience written) {
            return switch (this) {
                case KIDS -> written == KIDS;
                case FAMILY -> written != ADULTS;
                case ADULTS -> written != KIDS;
            };
        }
    }

    public record Music(String title, String artist, int startSeconds) {}

    /** What the store uses to decide whether it can fill a quiz or the AI must add questions. */
    public record Meta(
            Difficulty difficulty,
            Audience audience,
            String language,
            List<String> tags,
            String source,
            Instant createdAt,
            int timesUsed,
            Instant lastUsedAt,
            LocalDate validUntil,
            boolean flagged,
            Instant verifiedAt,
            List<String> sources) {

        public Meta {
            sources = sources == null ? List.of() : List.copyOf(sources);
        }
    }

    Question used(Instant now) {
        return withMeta(new Meta(meta.difficulty, meta.audience, meta.language, meta.tags, meta.source,
                meta.createdAt, meta.timesUsed + 1, now, meta.validUntil, meta.flagged, meta.verifiedAt, meta.sources));
    }

    Question flagged() {
        return withMeta(new Meta(meta.difficulty, meta.audience, meta.language, meta.tags, meta.source,
                meta.createdAt, meta.timesUsed, meta.lastUsedAt, meta.validUntil, true, meta.verifiedAt, meta.sources));
    }

    /** The checker's explanation replaces the writer's, because only the checker looked the facts up. */
    Question verified(Instant now, String checkedExplanation, List<String> sources) {
        return new Question(id, category, text, options, correctIndex, checkedExplanation, music,
                new Meta(meta.difficulty, meta.audience, meta.language, meta.tags, meta.source, meta.createdAt,
                        meta.timesUsed, meta.lastUsedAt, meta.validUntil, meta.flagged, now, sources));
    }

    private Question withMeta(Meta m) {
        return new Question(id, category, text, options, correctIndex, explanation, music, m);
    }
}
