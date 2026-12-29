package familyquiz

import org.slf4j.LoggerFactory
import org.springframework.beans.factory.annotation.Value
import org.springframework.stereotype.Component
import java.nio.file.Files
import java.nio.file.Path
import java.time.Instant

/** One time a quiz was played with guests, and not just tested. */
data class Evening(
    val id: String,
    val quizId: String,
    /** Kept here too, in case the quiz is deleted. */
    val title: String,
    val playedAt: Instant,
    /** Names, so they are never sent to the AI or logged. Empty if the quizmaster has not said who was there. */
    val guests: List<String> = emptyList(),
    val questionIds: List<String> = emptyList(),
    /** False when it was added afterwards, so the play history did not change because of it. */
    val inHistory: Boolean = true,
)

/** Who has heard which questions, in evenings.json. There are few evenings, so they are not in the database. */
@Component
class EveningStore(@Value("\${quiz.data-dir}") dataDir: Path) {
    private val log = LoggerFactory.getLogger(javaClass)
    private val file = JsonFile(Files.createDirectories(dataDir).resolve("evenings.json"), "evenings", Evening::class.java)

    /** Guests from evenings that are forgotten, so the quizmaster does not have to write the names again. */
    private val namesFile = JsonFile(dataDir.resolve("guests.json"), "guests", String::class.java)

    @Volatile
    private var otherNames: List<String> = if (namesFile.exists()) namesFile.read() else emptyList()

    @Volatile
    private var evenings: List<Evening> = if (file.exists()) file.read() else emptyList()

    /** Latest first. */
    fun all(): List<Evening> = evenings.sortedByDescending { it.playedAt }

    fun find(id: String?): Evening? = evenings.find { it.id == id }

    @Synchronized
    fun save(evening: Evening): Evening {
        write(evenings.filter { it.id != evening.id } + evening)
        log.info("Saved evening {} with {} guests and {} questions", evening.id, evening.guests.size, evening.questionIds.size)
        return evening
    }

    @Synchronized
    fun delete(id: String) = write(evenings.filter { it.id != id })

    /** Every guest there has been, also on evenings that are forgotten. */
    fun names(): List<String> = (evenings.flatMap { it.guests } + otherNames).distinct()

    /** Forgets every evening, but not the names. */
    @Synchronized
    fun clear() {
        val names = names()
        namesFile.write(names)
        otherNames = names
        write(emptyList())
    }

    /** Those of the [guests] who have heard each question, by its id. */
    fun heardBy(guests: List<String>, exceptId: String? = null): Map<String, List<String>> {
        val heard = mutableMapOf<String, Set<String>>()
        for (evening in evenings.filter { it.id != exceptId }) {
            val present = guests.filter { it in evening.guests }
            if (present.isNotEmpty()) evening.questionIds.forEach { heard.merge(it, present.toSet(), Set<String>::plus) }
        }
        return heard.mapValues { (_, names) -> guests.filter { it in names } }
    }

    /** Questions from evenings where the guests are known. */
    fun questionsWithGuests(): Set<String> = evenings.filter { it.guests.isNotEmpty() }.flatMap { it.questionIds }.toSet()

    /** Whoever has heard one of two questions that ask the same has heard the other. */
    @Synchronized
    fun replaceQuestion(id: String, newId: String) {
        if (evenings.none { id in it.questionIds }) return
        write(evenings.map { e -> e.copy(questionIds = e.questionIds.map { if (it == id) newId else it }.distinct()) })
    }

    private fun write(changed: List<Evening>) {
        file.write(changed)
        evenings = changed
    }
}
