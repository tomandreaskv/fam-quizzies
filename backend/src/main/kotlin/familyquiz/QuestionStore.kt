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
import java.sql.Types
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.time.LocalDate
import java.time.OffsetDateTime
import java.time.ZoneOffset

/**
 * Questions are searched in an in-memory database. It is filled from the files in the data folder at startup, and
 * every change is written back. Bundled questions missing from questions.json are added at startup, unless the
 * quizmaster has removed them.
 */
@Component
class QuestionStore(
    private val db: JdbcClient,
    private val clock: Clock,
    private val evenings: EveningStore,
    @Value("\${quiz.data-dir}") dataDir: Path,
    @Value("\${quiz.repeat-after-days}") private val repeatAfterDays: Long,
) {
    /** Two questions that look alike, where the quizmaster wants both. */
    data class KeptPair(val first: String, val second: String)

    data class Played(val questionId: String, val timesPlayed: Int, val lastPlayedAt: Instant)

    private val log = LoggerFactory.getLogger(javaClass)
    private val questionFile = JsonFile(dataDir.resolve("questions.json"), "questions", Question::class.java)
    private val privateFile = JsonFile(dataDir.resolve("private-questions.json"), "questions", Question::class.java)
    private val historyFile = JsonFile(dataDir.resolve("play-history.json"), "played", Played::class.java)
    private val hiddenFile = JsonFile(dataDir.resolve("hidden-categories.json"), "categories", String::class.java)
    private val hiddenCategories = mutableSetOf<String>()
    private val removedFile = JsonFile(dataDir.resolve("removed-questions.json"), "questions", Question::class.java)
    private val keptPairsFile = JsonFile(dataDir.resolve("kept-pairs.json"), "pairs", KeptPair::class.java)
    private val keptPairs = mutableSetOf<KeptPair>()

    init {
        Files.createDirectories(dataDir)
        // An own category that has since become built-in, such as "geografi", is one with it from now on.
        if (questionFile.exists()) questionFile.read().map { it.copy(category = Themes.canonical(it.category)) }.forEach(::insert)
        val removed = removed().map { it.id }.toSet()
        questionFile.parse(ClassPathResource("bundled-questions.json").contentAsByteArray)
            .filter { find(it.id) == null && it.id !in removed }.forEach(::insert)
        if (privateFile.exists()) privateFile.read().forEach(::insert)
        if (historyFile.exists()) historyFile.read().forEach(::insert)
        if (hiddenFile.exists()) hiddenCategories += hiddenFile.read().filter { Themes.canonical(it) !in DEFAULT_CATEGORIES }
        if (keptPairsFile.exists()) keptPairs += keptPairsFile.read()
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

    /** For the AI that writes, so it does not repeat them. Those about the themes come first, then the newest. */
    fun known(brief: Brief, limit: Int): List<Question> =
        shared(brief.language).asReversed()
            .sortedByDescending { q -> brief.categories.any { Themes.covers(it, q) } }
            .take(limit)

    /**
     * Verified questions that suit the brief. Those that match the description of the evening and the [answers] come
     * first, and those that match equally well are in random order. Each one has the category it would get in the quiz, and
     * those that are stored under that category come before others that match as well. A question that fits several of the categories is there once
     * for each. Whether played ones are included depends on the brief, and those the guests know best come last.
     */
    fun candidates(brief: Brief, excludedIds: Collection<String>, answers: List<Answer> = emptyList()): List<Question> =
        usable(brief, excludedIds)
            .filter { fits(it, brief) }
            .flatMap { u -> themesOf(u.question, brief).map { theme -> u to u.question.copy(category = theme) } }
            .sortedBy { (u, q) -> u.question.category != q.category }
            .bestFirst(brief, answers)
            .also { log.debug("Found {} stored questions that fit in the in-memory database", it.size) }

    /** Like [candidates], but those that do not seem to be about any of the categories. They keep their own. */
    fun others(brief: Brief, excludedIds: Collection<String>, answers: List<Answer> = emptyList()): List<Question> =
        usable(brief, excludedIds).filter { fits(it, brief) }
            .filter { themesOf(it.question, brief).isEmpty() && it.question.category !in hiddenCategories }
            .map { it to it.question }
            .bestFirst(brief, answers)

    /** Those the guests know best still come last, whatever the quizmaster has written. */
    private fun List<Pair<Usable, Question>>.bestFirst(brief: Brief, answers: List<Answer>): List<Question> {
        val wishes = Wishes.of(brief.occasion, answers)
        return groupBy({ (u, _) -> u.familiarity }, { (_, q) -> q }).toSortedMap().values.flatMap(wishes::sort)
    }

    /**
     * Every stored question about the category, in random order, with what stops it from being used on a board. It has
     * the category it would get there.
     */
    fun forBoard(category: String, brief: Brief): List<Pair<Question, Set<Board.Obstacle>>> {
        val now = clock.instant()
        val heard = evenings.heardBy(brief.guests)
        val guestsKnown = if (brief.guests.isEmpty()) emptySet() else evenings.questionsWithGuests()
        val recent = history().filter { it.lastPlayedAt >= now - Duration.ofDays(repeatAfterDays) }.map { it.questionId }.toSet()
        val today = LocalDate.ofInstant(now, ZoneOffset.UTC)
        // There are few questions for children only, so family questions make up the rest.
        val audiences = brief.audience.suitable + Audience.FAMILY.suitable
        return shared().filter { themesOf(it, brief.copy(categories = listOf(category))).isNotEmpty() }.shuffled().map { q ->
            val usable = Usable(q, heard[q.id]?.size ?: 0, q.id in recent && q.id !in guestsKnown)
            q.copy(category = category) to setOfNotNull(
                Board.Obstacle.UNCHECKED.takeIf { q.audit.status != Audit.Status.VERIFIED || q.validUntil?.isBefore(today) == true },
                Board.Obstacle.LANGUAGE.takeIf { q.language != brief.language },
                Board.Obstacle.NUMBER.takeIf { q.type == QuestionType.CLOSEST_NUMBER },
                Board.Obstacle.TRUE_FALSE.takeIf { q.type == QuestionType.TRUE_FALSE },
                Board.Obstacle.HEARD.takeIf { !fits(usable, brief) },
                Board.Obstacle.AUDIENCE.takeIf { q.audience !in audiences },
            )
        }
    }

    /** How many of the stored questions about these categories the guests have heard. */
    fun heard(brief: Brief): Heard {
        val found = usable(brief, emptyList()).filter { themesOf(it.question, brief).isNotEmpty() }
        return Heard(
            byNobody = found.count { it.heardBy == 0 && !it.playedRecently },
            bySome = found.count { it.heardBy in 1 until brief.guests.size },
            byEveryone = found.count { it.heardBy > 0 && it.heardBy == brief.guests.size },
            unknown = found.count { it.heardBy == 0 && it.playedRecently },
        )
    }

    /** With [unknown] it was played recently, but nobody has said who was there. */
    data class Heard(val byNobody: Int, val bySome: Int, val byEveryone: Int, val unknown: Int)

    private data class Usable(
        val question: Question,
        /** How many of the guests in the brief have heard it. */
        val heardBy: Int,
        /** Played in the repeat period. If there are guests, only when it is not known who was there. */
        val playedRecently: Boolean,
    ) {
        val familiarity = heardBy + if (playedRecently) 1 else 0
    }

    private fun fits(u: Usable, brief: Brief): Boolean = when {
        brief.reuse != Reuse.PLAYED_TOO -> u.familiarity == 0
        brief.guests.isEmpty() -> true
        else -> u.heardBy < brief.guests.size
    }

    private fun themesOf(q: Question, brief: Brief): List<String> =
        brief.categories.filter { it == q.category || (q.category !in hiddenCategories && Themes.covers(it, q)) }

    private fun usable(brief: Brief, excludedIds: Collection<String>): List<Usable> {
        val now = clock.instant()
        val heard = evenings.heardBy(brief.guests)
        val guestsKnown = if (brief.guests.isEmpty()) emptySet() else evenings.questionsWithGuests()
        return db.sql(
            """
            select q.body, coalesce(h.last_played_at >= :freshBefore, false) as recent
            from question q left join play_history h on h.question_id = q.id
            where q.language = :language
              and q.audience in (:audiences)
              and q.difficulty in (:difficulties)
              and q.type in (:types)
              and not q.personal
              and q.status = 'VERIFIED'
              and (q.valid_until is null or q.valid_until >= :today)
            order by case when h.last_played_at >= :freshBefore then h.last_played_at end nulls first, rand()
            """,
        )
            .param("language", brief.language)
            .param("types", brief.types.map { it.name })
            .param("audiences", brief.audience.suitable.map { it.name })
            .param("difficulties", (brief.difficulty?.let(::listOf) ?: Difficulty.entries).map { it.name })
            .param("today", LocalDate.ofInstant(now, ZoneOffset.UTC))
            .param("freshBefore", (now - Duration.ofDays(repeatAfterDays)).utc())
            .query { rs, row -> toQuestion(rs, row) to rs.getBoolean("recent") }.list()
            .filter { (q, _) -> q.id !in excludedIds }
            .map { (q, recent) -> Usable(q, heard[q.id]?.size ?: 0, recent && q.id !in guestsKnown) }
    }

    /** Leaves out questions that ask nearly the same as a stored one, or as an earlier one in the list. */
    fun withoutKnown(questions: List<Question>): List<Question> {
        val new = mutableListOf<Question>()
        for ((language, sameLanguage) in questions.groupBy { it.language }) {
            val stored = shared(language)
            val same = SameQuestion(stored)
            for (q in sameLanguage) {
                val known = same.find(q, stored + new)
                if (known == null) new += q else log.info("Left out question {}, which asks the same as {}", q.id, known.id)
            }
        }
        return new
    }

    /** Adds the questions that are not already stored, and returns those. Personal ones are always added. */
    @Synchronized
    fun addNew(questions: List<Question>): List<Question> {
        val (personal, shared) = questions.partition { it.personal }
        val added = personal + withoutKnown(shared)
        added.forEach(::insert)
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
                difficulty = :difficulty, status = :status, valid_until = :validUntil, body = :body
            where id = :id
            """,
        ).params(columns(changed)).update()
        log.info("Changed question {} in the in-memory database", id)
        saveQuestions()
        return changed
    }

    /**
     * Stores a new version of a question. If it still asks nearly the same, the stored question is changed, so there
     * are not two alike. With [keepOld] that happens only if the text is the same, because another quiz uses the old
     * one. Returns null if yet another question asks the same.
     */
    @Synchronized
    fun addRevision(oldId: String, new: Question, keepOld: Boolean): Question? {
        val old = find(oldId) ?: return null
        if (sameAs(new, exceptId = oldId) != null) return null
        val sameText = normalize(new.text) == normalize(old.text) && new.music?.title == old.music?.title
        if (sameText || (!keepOld && SameQuestion(shared(old.language)).find(new, listOf(old)) != null)) {
            return update(oldId) { new.copy(id = oldId) }
        }
        insert(new)
        saveQuestions()
        return new
    }

    /** Takes back one time that [markPlayed] counted, because it was only a test. */
    @Synchronized
    fun unmarkPlayed(ids: List<String>) {
        for (id in ids) {
            val before = history("where question_id = :id", mapOf("id" to id)).firstOrNull() ?: continue
            db.sql("delete from play_history where question_id = :id").param("id", id).update()
            val last = evenings.all().find { id in it.questionIds }?.playedAt
            if (before.timesPlayed > 1) insert(Played(id, before.timesPlayed - 1, last ?: before.lastPlayedAt))
        }
        historyFile.write(history("order by question_id"))
    }

    /** As if no question had ever been played. */
    @Synchronized
    fun clearHistory() {
        db.sql("delete from play_history").update()
        historyFile.write(emptyList())
        log.info("Emptied the play history")
    }

    fun lastPlayed(ids: Collection<String>): Instant? =
        if (ids.isEmpty()) null
        else history("where question_id in (:ids)", mapOf("ids" to ids)).maxOfOrNull { it.lastPlayedAt }

    /** Every stored question, also personal and rejected ones, oldest first, with how often it has been played. */
    @Synchronized
    fun all(): List<Pair<Question, Played?>> {
        val played = history().associateBy { it.questionId }
        return db.sql("select body from question order by seq").query(::toQuestion).list().map { it to played[it.id] }
    }

    /** Pairs that ask nearly the same. Leaves out rejected questions, and pairs where the quizmaster wants both. */
    fun samePairs(): List<Pair<Question, Question>> =
        shared().filter { it.audit.status != Audit.Status.REJECTED }.groupBy { it.language }.values.flatMap { all ->
            val same = SameQuestion(all)
            all.flatMapIndexed { i, q ->
                all.drop(i + 1).filter { pairOf(q.id, it.id) !in keptPairs && same.find(q, listOf(it)) != null }.map { q to it }
            }
        }

    @Synchronized
    fun keepBoth(id: String, otherId: String) {
        if (keptPairs.add(pairOf(id, otherId))) keptPairsFile.write(keptPairs.toList())
    }

    private fun pairOf(id: String, otherId: String) = KeptPair(minOf(id, otherId), maxOf(id, otherId))

    /**
     * Moves a question to removed-questions.json, because [keptId] asks nearly the same. The one that is kept takes over
     * the play history, so it is not suggested as if it were new.
     */
    @Synchronized
    fun removeSame(id: String, keptId: String) {
        val removed = find(id)?.takeIf { !it.personal } ?: return
        removedFile.write(removed() + removed)
        db.sql("delete from question where id = :id").param("id", id).update()
        saveQuestions()
        val played = history("where question_id in (:ids)", mapOf("ids" to listOf(id, keptId)))
        if (played.any { it.questionId == id }) {
            db.sql("delete from play_history where question_id in (:ids)").param("ids", listOf(id, keptId)).update()
            insert(Played(keptId, played.sumOf { it.timesPlayed }, played.maxOf { it.lastPlayedAt }))
            historyFile.write(history("order by question_id"))
        }
        evenings.replaceQuestion(id, keptId)
        log.info("Removed question {}, which asks the same as {}", id, keptId)
    }

    private fun removed(): List<Question> = if (removedFile.exists()) removedFile.read() else emptyList()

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

    /** A stored question that asks nearly the same, if there is one. Personal ones do not count. */
    fun sameAs(q: Question, exceptId: String): Question? =
        shared(q.language).let { stored -> SameQuestion(stored).find(q, stored.filter { it.id != exceptId }) }

    /**
     * Those of [questions] that should not be used on the same evening as one of [with], by id, with the first one they
     * clash with. Personal questions count here, and nothing leaves this computer.
     */
    fun clashes(questions: List<Question>, with: List<Question>): Map<String, Question> {
        if (questions.isEmpty() || with.isEmpty()) return emptyMap()
        val same = with.map { it.language }.distinct().associateWith { SameQuestion(shared(it)) }
        return questions.mapNotNull { q -> with.find { same.getValue(it.language).clash(q, it) }?.let { q.id to it } }.toMap()
    }

    /** The stored questions that should not be used on the same evening as one of [with]. */
    fun clashingIds(with: List<Question>): Set<String> = clashes(shared(), with).keys

    /** Everything but the personal ones, oldest first. */
    private fun shared(language: String? = null): List<Question> =
        db.sql("select body from question where not personal and (:language is null or language = :language) order by seq")
            .param("language", language, Types.VARCHAR).query(::toQuestion).list()

    private fun insert(q: Question) {
        db.sql(
            """
            insert into question (id, type, personal, category, language, audience, difficulty, status, valid_until, body)
            values (:id, :type, :personal, :category, :language, :audience, :difficulty, :status, :validUntil, :body)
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
        "body" to fileJson.writeValueAsString(q),
    )

    private fun saveQuestions() {
        val (personal, shared) =
            db.sql("select body from question order by seq").query(::toQuestion).list().partition { it.personal }
        questionFile.write(shared)
        privateFile.write(personal)
    }

    private fun history(rest: String = "", params: Map<String, Any> = emptyMap()): List<Played> =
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
