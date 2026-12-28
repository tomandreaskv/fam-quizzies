package familyquiz

import com.fasterxml.jackson.annotation.JsonPropertyDescription
import org.springframework.beans.factory.annotation.Value
import org.springframework.core.io.ClassPathResource
import org.springframework.stereotype.Component
import java.nio.file.Files
import java.nio.file.Path
import java.util.UUID

/** A question about the family with ___ where the quizmaster fills in the rest. It holds nothing personal. */
data class FamilyTemplate(
    val id: String,
    val language: String,
    val type: QuestionType,
    val text: String,
    val unit: String = "",
    val source: Source,
)

/** Bundled templates and those the AI has added, which are kept in family-templates.json. */
@Component
class FamilyTemplates(
    private val claude: ClaudeGateway,
    @Value("\${quiz.ai-model}") private val model: String,
    @Value("\${quiz.data-dir}") dataDir: Path,
) {
    data class Draft(
        val type: QuestionType,
        @field:JsonPropertyDescription("The question with ___ for each blank") val text: String,
        @field:JsonPropertyDescription("Unit of a CLOSEST_NUMBER answer, or empty") val unit: String,
    )

    data class Drafts(val templates: List<Draft>)

    private val file =
        JsonFile(Files.createDirectories(dataDir).resolve("family-templates.json"), "templates", FamilyTemplate::class.java)
    private val bundled = file.parse(ClassPathResource("family-templates.json").contentAsByteArray)
    private var added = if (file.exists()) file.read() else emptyList()

    @Synchronized
    fun all(language: String): List<FamilyTemplate> = (added + bundled).filter { it.language == language }

    /** Has the AI write more. It is told nothing about the family, the quiz or the quizmaster's own questions. */
    fun suggestNew(language: String, audience: Audience): List<FamilyTemplate> {
        val prompt = """
            |A family quiz has a round about the guests themselves. Write 8 new question templates that a quizmaster
            |can complete in seconds by filling in names, places and events.
            |
            |- Write ___ (three underscores) for each blank, with one or two blanks in each template.
            |- MULTIPLE_CHOICE templates have a guest as the answer, such as "Who in the family once ___?"
            |- TRUE_FALSE templates are statements. CLOSEST_NUMBER templates ask for a number about a guest.
            |- WRITTEN templates have no options, and ask for one name, place or word that the guests may remember.
            |- Use a mix of the four types. Keep them warm and funny, never embarrassing or hurtful, and avoid
            |  health, money, weight, relationships and alcohol.
            |- The guests are ${if (audience == Audience.ADULTS) "adults" else "children and adults together"}.
            |- Write in natural ${languageName(language)}.
            |
            |These exist already, so make yours different:
            |${all(language).joinToString("\n") { "- ${it.text}" }}
        """.trimMargin()
        val known = all(language).map { normalize(it.text) }
        val new = claude.ask(model, prompt, Drafts::class.java, Effort.MEDIUM).value.templates
            .filter { "___" in it.text && normalize(it.text) !in known }
            .map { FamilyTemplate(UUID.randomUUID().toString(), language, it.type, it.text.trim(), it.unit.trim(), Source.AI) }
        if (new.isEmpty()) throw AiUnavailableException(AiProblem.NO_ANSWER)
        add(new)
        return new
    }

    @Synchronized
    private fun add(new: List<FamilyTemplate>) {
        added = new + added
        file.write(added)
    }
}
