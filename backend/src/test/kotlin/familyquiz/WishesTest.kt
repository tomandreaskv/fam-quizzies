package familyquiz

import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import java.time.Instant

class WishesTest {
    private val questions = listOf("plain" to "", "seventies" to "70s", "eighties" to "80s", "sport" to "sport", "animals" to "animals", "disney" to "disney", "norway" to "norway")
        .map { (id, tag) -> question(id, listOf(tag)) }

    /** What comes before the question without tags, and what comes after all the others. */
    private fun sorted(text: String, vararg answers: Answer) = Wishes.of(text, answers.toList()).sort(questions).map { it.id }

    private fun first(text: String, vararg answers: Answer) = sorted(text, *answers).takeWhile { it != "plain" }

    @Test
    fun `finds the subjects in ordinary Norwegian and English`() {
        assertThat(first("De eldste liker musikk fra 70-tallet, og de yngste liker dyr.")).containsExactly("seventies", "animals")
        assertThat(first("Musikk fra 70- og 80-tallet")).containsExactly("seventies", "eighties")
        assertThat(first("Bestefar elsker syttitallet")).containsExactly("seventies")
        assertThat(first("They love songs from the 1980s and Disney")).containsExactly("eighties", "disney")
        assertThat(first("Norsk familie, bestemor er 70 år")).isEmpty()
        assertThat(first("Quiz om Norge")).containsExactly("norway")
        assertThat(sorted("")).isEqualTo(questions.map { it.id })
    }

    @Test
    fun `what they do not want comes last`() {
        assertThat(sorted("De liker dyr, men ikke sport.")).startsWith("animals").endsWith("sport")
        assertThat(sorted("Mange som ikke liker sport og Disney")).endsWith("sport", "disney").startsWith("plain")
        assertThat(sorted("Noen er ikke så glad i sport, men liker dyr")).startsWith("animals").endsWith("sport")
        assertThat(sorted("Hater sport, elsker dyr")).startsWith("animals").endsWith("sport")
        assertThat(first("De liker ikke bare sport")).containsExactly("sport")
        assertThat(sorted("", Answer("Er det noe vi bør unngå?", "Sport"), Answer("Hva liker de?", "Dyr"))).startsWith("animals").endsWith("sport")
    }

    @Test
    fun `one wish does not push out another, and a question that meets both comes first`() {
        val disney = List(5) { question("disney$it", listOf("disney")) }
        val sorted = Wishes.of("Disney og dyr").sort(disney + question("animals", listOf("animals")) + question("both", listOf("disney", "animals")))
        assertThat(sorted.first().id).isEqualTo("both")
        assertThat(sorted.take(3).map { it.id }).contains("animals")
    }

    private fun question(id: String, tags: List<String>) = Question(
        id = id, type = QuestionType.TRUE_FALSE, language = "nb", category = "film", difficulty = Difficulty.EASY, audience = Audience.FAMILY,
        tags = tags, text = "$id?", explanation = "", source = Source.BUNDLED, createdAt = Instant.EPOCH,
    )
}
