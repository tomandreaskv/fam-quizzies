package familyquiz

import org.slf4j.LoggerFactory
import org.springframework.beans.factory.annotation.Value
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.stereotype.Component
import tools.jackson.module.kotlin.readValue
import java.nio.file.Files
import java.nio.file.Path

/** Saved quizzes, in the in-memory database and in quizzes.json. */
@Component
class QuizStore(private val db: JdbcClient, @Value("\${quiz.data-dir}") dataDir: Path) {
    private val log = LoggerFactory.getLogger(javaClass)
    private val file = JsonFile(Files.createDirectories(dataDir).resolve("quizzes.json"), "quizzes", Quiz::class.java)

    init {
        if (file.exists()) file.read().map(Quiz::canonical).forEach(::insert)
        log.info("The in-memory database has {} quizzes", all().size)
    }

    /** Newest first. */
    fun all(): List<Quiz> = query("order by seq desc")

    fun find(id: String): Quiz? = query("where id = :id", mapOf("id" to id)).firstOrNull()

    @Synchronized
    fun add(quiz: Quiz): Quiz {
        insert(quiz)
        log.info("Added quiz {} to the in-memory database", quiz.id)
        save()
        return quiz
    }

    @Synchronized
    fun update(id: String, change: (Quiz) -> Quiz): Quiz? {
        val changed = change(find(id) ?: return null)
        db.sql("update quiz set body = :body where id = :id")
            .param("body", fileJson.writeValueAsString(changed)).param("id", id).update()
        log.info("Changed quiz {} in the in-memory database, now with {} questions", id, changed.questionIds.size)
        save()
        return changed
    }

    @Synchronized
    fun delete(id: String) {
        val deleted = db.sql("delete from quiz where id = :id").param("id", id).update()
        log.info("Deleted {} quizzes with id {} from the in-memory database", deleted, id)
        save()
    }

    private fun insert(quiz: Quiz) {
        db.sql("insert into quiz (id, body) values (:id, :body)")
            .param("id", quiz.id).param("body", fileJson.writeValueAsString(quiz)).update()
    }

    private fun save() = file.write(query("order by seq"))

    private fun query(rest: String, params: Map<String, Any> = emptyMap()): List<Quiz> =
        db.sql("select body from quiz $rest").params(params)
            .query { rs, _ -> fileJson.readValue<Quiz>(rs.getString("body")) }.list()
}
