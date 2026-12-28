package familyquiz

import org.slf4j.LoggerFactory
import org.springframework.beans.factory.annotation.Value
import org.springframework.core.io.ClassPathResource
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.stereotype.Component
import tools.jackson.module.kotlin.readValue
import java.nio.file.Files
import java.nio.file.Path
import java.sql.ResultSet
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.time.LocalDate
import java.time.OffsetDateTime
import java.time.ZoneOffset

/**
 * Questions are searched in an in-memory database. It is filled from the files in the data folder at startup, and
 * every change is written back. Bundled questions missing from questions.json are added at startup.
 */
@Component
class QuestionStore(
    private val db: JdbcClient,
    private val clock: Clock,
    @Value("\${quiz.data-dir}") dataDir: Path,
    @Value("\${quiz.repeat-after-days}") private val repeatAfterDays: Long,
) {
    data class Played(val questionId: String, val timesPlayed: Int, val lastPlayedAt: Instant)

    private val log = LoggerFactory.getLogger(javaClass)
    private val questionFile = JsonFile(dataDir.resolve("questions.json"), "questions", Question::class.java)
    private val privateFile = JsonFile(dataDir.resolve("private-questions.json"), "questions", Question::class.java)
    private val historyFile = JsonFile(dataDir.resolve("play-history.json"), "played", Played::class.java)
    private val hiddenFile = JsonFile(dataDir.resolve("hidden-categories.json"), "categories", String::class.java)
    private val hiddenCategories = mutableSetOf<String>()

    init {
        Files.createDirectories(dataDir)
        if (questionFile.exists()) questionFile.read().forEach(::insert)
        questionFile.parse(ClassPathResource("bundled-questions.json").contentAsByteArray)
            .filter { find(it.id) == null }.forEach(::insert)
        if (privateFile.exists()) privateFile.read().forEach(::insert)
        if (historyFile.exists()) historyFile.read().forEach(::insert)
        if (hiddenFile.exists()) hiddenCategories += hiddenFile.read()
        log.info("The in-memory database has {} questions", db.sql("select count(*) from question").query(Int::class.java).single())
    }

    fun find(id: String): Question? =
        db.sql("select body from question where id = :id").param("id", id).query(::toQuestion).optional().orElse(null)

    /** Keeps the order of [ids], and leaves out rejected questions. */
    fun findUsable(ids: List<String>): List<Question> =
        ids.mapNotNull(::find).filter { it.audit.status != Audit.Status.REJECTED }

    @Synchronized
    fun categories(): List<String> =
        db.sql("select distinct category from question where not personal order by category")
            .query { rs, _ -> rs.getString(1) }.list() - hiddenCategories

    /** Takes a category off the list. Its questions are kept, because saved quizzes may use them. */
    @Synchronized
    fun hideCategory(category: String) {
        if (hiddenCategories.add(category)) hiddenFile.write(hiddenCategories.sorted())
    }

    @Synchronized
    fun showCategories(categories: Collection<String>) {
        if (hiddenCategories.removeAll(categories.toSet())) hiddenFile.write(hiddenCategories.sorted())
    }

    /** Newest first, rejected ones included and personal ones left out. */
    fun inCategories(categories: List<String>, limit: Int): List<Question> =
        db.sql("select body from question where category in (:categories) and not personal order by seq desc limit :limit")
            .param("categories", categories).param("limit", limit).query(::toQuestion).list()

    /** Verified questions that suit the brief and were not played recently, in random order. */
    fun candidates(brief: Brief, excludedIds: Collection<String>): List<Question> {
        val now = clock.instant()
        return db.sql(
            """
            select q.body from question q left join play_history h on h.question_id = q.id
            where q.language = :language
              and q.category in (:categories)
              and q.audience in (:audiences)
              and q.difficulty in (:difficulties)
              and q.type in (:types)
              and not q.personal
              and q.status = 'VERIFIED'
              and (q.valid_until is null or q.valid_until >= :today)
              and (h.last_played_at is null or h.last_played_at < :freshBefore)
            order by rand()
            """,
        )
            .param("language", brief.language)
            .param("categories", brief.categories)
            .param("types", brief.types.map { it.name })
            .param("audiences", brief.audience.suitable.map { it.name })
            .param("difficulties", (brief.difficulty?.let(::listOf) ?: Difficulty.entries).map { it.name })
            .param("today", LocalDate.ofInstant(now, ZoneOffset.UTC))
            .param("freshBefore", (now - Duration.ofDays(repeatAfterDays)).utc())
            .query(::toQuestion).list()
            .filter { it.id !in excludedIds }
            .also { log.debug("Found {} stored questions that fit in the in-memory database", it.size) }
    }

    /** Adds the questions that are not already stored, and returns those. Personal ones are always added. */
    @Synchronized
    fun addNew(questions: List<Question>): List<Question> {
        val added = questions.filter { q ->
            val isNew = q.personal || duplicateOf(q) == null
            if (isNew) insert(q)
            isNew
        }
        log.info("Added {} questions to the in-memory database, {} were there already", added.size, questions.size - added.size)
        saveQuestions()
        return added
    }

    @Synchronized
    fun update(id: String, change: (Question) -> Question): Question? {
        val changed = change(find(id) ?: return null)
        db.sql(
            """
            update question set type = :type, category = :category, language = :language, audience = :audience,
                difficulty = :difficulty, status = :status, valid_until = :validUntil, dedupe_key = :key, body = :body
            where id = :id
            """,
        ).params(columns(changed)).update()
        log.info("Changed question {} in the in-memory database", id)
        saveQuestions()
        return changed
    }

    /**
     * Stores a new version of a question. If the text is the same, the stored question is changed, so there are never
     * two alike. Otherwise the old one is kept for other quizzes. Returns null if yet another question is the same.
     */
    @Synchronized
    fun addRevision(oldId: String, new: Question): Question? =
        if (duplicateOf(new)?.id == oldId) update(oldId) { new.copy(id = oldId) } else addNew(listOf(new)).firstOrNull()

    @Synchronized
    fun markPlayed(ids: List<String>) {
        val now = clock.instant()
        log.info("Marking {} questions as played in the in-memory database", ids.size)
        for (id in ids) {
            val before = history("where question_id = :id", mapOf("id" to id)).firstOrNull()
            db.sql("delete from play_history where question_id = :id").param("id", id).update()
            insert(Played(id, (before?.timesPlayed ?: 0) + 1, now))
        }
        historyFile.write(history("order by question_id"))
    }

    /** The stored question that asks the same, if there is one. Personal ones do not count. */
    fun duplicateOf(q: Question): Question? =
        db.sql("select body from question where language = :language and dedupe_key = :key and not personal")
            .param("language", q.language).param("key", dedupeKey(q)).query(::toQuestion).list().firstOrNull()

    private fun insert(q: Question) {
        db.sql(
            """
            insert into question (id, type, personal, category, language, audience, difficulty, status, valid_until, dedupe_key, body)
            values (:id, :type, :personal, :category, :language, :audience, :difficulty, :status, :validUntil, :key, :body)
            """,
        ).params(columns(q)).update()
    }

    private fun insert(p: Played) {
        db.sql("insert into play_history (question_id, times_played, last_played_at) values (:id, :times, :last)")
            .param("id", p.questionId).param("times", p.timesPlayed).param("last", p.lastPlayedAt.utc()).update()
    }

    private fun columns(q: Question) = mapOf(
        "id" to q.id,
        "type" to q.type.name,
        "personal" to q.personal,
        "category" to q.category,
        "language" to q.language,
        "audience" to q.audience.name,
        "difficulty" to q.difficulty.name,
        "status" to q.audit.status.name,
        "validUntil" to q.validUntil,
        "key" to dedupeKey(q),
        "body" to fileJson.writeValueAsString(q),
    )

    /** "What film is this from?" is a different question for a different song. */
    private fun dedupeKey(q: Question) = normalize(q.text) + "|" + normalize(q.music?.title.orEmpty())

    private fun saveQuestions() {
        val (personal, shared) =
            db.sql("select body from question order by seq").query(::toQuestion).list().partition { it.personal }
        questionFile.write(shared)
        privateFile.write(personal)
    }

    private fun history(rest: String, params: Map<String, Any> = emptyMap()): List<Played> =
        db.sql("select * from play_history $rest").params(params).query { rs, _ ->
            Played(
                rs.getString("question_id"),
                rs.getInt("times_played"),
                rs.getObject("last_played_at", OffsetDateTime::class.java).toInstant(),
            )
        }.list()

    @Suppress("UNUSED_PARAMETER")
    private fun toQuestion(rs: ResultSet, row: Int): Question = fileJson.readValue(rs.getString("body"))

    private fun Instant.utc() = atOffset(ZoneOffset.UTC)
}
