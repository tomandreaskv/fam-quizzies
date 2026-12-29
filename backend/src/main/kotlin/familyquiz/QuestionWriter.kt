package familyquiz

import com.fasterxml.jackson.annotation.JsonPropertyDescription
import org.slf4j.LoggerFactory
import org.springframework.beans.factory.annotation.Value
import org.springframework.stereotype.Service
import java.time.Clock
import java.time.LocalDate
import java.time.ZoneOffset
import java.time.format.DateTimeParseException
import java.util.UUID

/** The first AI. It asks the quizmaster for detail, picks stored questions that suit the crowd, and writes new ones. */
@Service
class QuestionWriter(
    private val store: QuestionStore,
    private val claude: ClaudeGateway,
    private val clock: Clock,
    @Value("\${quiz.ai-model}") private val model: String,
) {
    data class FollowUp(
        val question: String,
        @field:JsonPropertyDescription("3 to 5 short answers to tap") val suggestions: List<String>,
    )

    data class FollowUps(val followUps: List<FollowUp>)

    data class Pick(
        val number: Int,
        @field:JsonPropertyDescription("The requested category it will be used for, spelled exactly as given") val category: String,
    )

    data class Selection(
        @field:JsonPropertyDescription("What suits these people and what to avoid, as short keywords in English like the tags") val keywords: List<String>,
        @field:JsonPropertyDescription("The stored questions to use, best first") val picks: List<Pick>,
    )

    data class Draft(
        @field:JsonPropertyDescription("One of the requested categories, spelled exactly as given") val category: String,
        val type: QuestionType,
        val text: String,
        @field:JsonPropertyDescription(
            "The answer. For TRUE_FALSE it is the word true or false. For CLOSEST_NUMBER it is digits only, with a " +
                "point for decimals",
        )
        val correctAnswer: String,
        @field:JsonPropertyDescription("Exactly 3 answers that are clearly wrong. Empty unless MULTIPLE_CHOICE")
        val wrongAnswers: List<String>,
        @field:JsonPropertyDescription(
            "Other spellings and shorter forms of the same answer that deserve a point. Empty unless WRITTEN",
        )
        val acceptedAnswers: List<String>,
        @field:JsonPropertyDescription("Unit of a CLOSEST_NUMBER answer, such as metres. Empty for years and others")
        val unit: String,
        @field:JsonPropertyDescription("One sentence shown after the answer") val explanation: String,
        val difficulty: Difficulty,
        val audience: Audience,
        @field:JsonPropertyDescription("2 to 4 lower case topic words") val tags: List<String>,
        @field:JsonPropertyDescription("YYYY-MM-DD when the answer may stop being true, or empty if it never will")
        val validUntil: String,
        @field:JsonPropertyDescription("Song to play, or empty if the question has no song") val songTitle: String,
        @field:JsonPropertyDescription("Artist of the song, or empty") val songArtist: String,
        @field:JsonPropertyDescription("Second where the first chorus starts, a little before the singing, or 0 if the question is about the opening")
        val songStartSeconds: Int,
    )

    data class Drafts(val questions: List<Draft>)

    data class BonusDraft(
        @field:JsonPropertyDescription("The bonus question, at most 90 characters") val text: String,
        @field:JsonPropertyDescription("The answer in its full, usual form, without an article") val answer: String,
        @field:JsonPropertyDescription("Other spellings and shorter forms of the same answer that deserve a point")
        val acceptedAnswers: List<String>,
    )

    data class BonusDrafts(val bonuses: List<BonusDraft>)

    data class Revision(val questionNumber: Int, val question: Draft)

    data class Revisions(val revisions: List<Revision>)

    private val log = LoggerFactory.getLogger(javaClass)

    fun followUps(brief: Brief): List<FollowUp> {
        val prompt = """
            |A quizmaster is preparing a quiz for a specific group of people.
            |${describe(brief, emptyList())}
            |
            |Ask the quizmaster 3 or 4 short follow-up questions that would most help you make the quiz fun and
            |fitting for these people: shared interests, ages, eras, places or traditions, or what to avoid.
            |Do not ask about anything already given above. Write in ${languageName(brief.language)}.
        """.trimMargin()
        return claude.ask(model, prompt, FollowUps::class.java, Effort.LOW).value.followUps
    }

    /**
     * Picks the stored questions that suit this crowd, at most [needed] in each category. The [others] are stored under
     * other categories, but some may be about a requested one. Each question gets the category it is picked for.
     */
    fun select(
        brief: Brief, answers: List<Answer>, candidates: List<Question>, others: List<Question>, needed: Map<String, Int>,
    ): List<Question> {
        val offered = (candidates + others).distinctBy { it.id }.take(MAX_OFFERED)
        if (offered.isEmpty()) return emptyList()
        val prompt = """
            |A quizmaster is preparing a quiz for a specific group of people.
            |${describe(brief, answers)}
            |
            |First make a list of keywords from what the quizmaster has said: subjects, decades, artists, ages and how
            |difficult it should be. Then choose from the stored questions below, with those that match the keywords best
            |first. Let every wish get some questions, and do not give one of them all the places. Use stored questions
            |as far as you can, because writing new ones takes time and costs money. Leave out a question only if it goes
            |against what the quizmaster has said, or clearly does not suit these people. Choose at most:
            |${needed.asList()}
            |
            |The brackets show the category each one is stored under, how difficult it is, who it was written for and some
            |tags, such as the decade of a song. Use them to find what suits these people. You may use a question for
            |another of the requested categories, but only if it is clearly about that.
            |
            |${offered.withIndex().joinToString("\n") { (i, q) -> "${i + 1}. ${offer(q)}" }}
        """.trimMargin()
        return claude.ask(model, prompt, Selection::class.java, Effort.LOW).value.picks.distinctBy { it.number }
            .mapNotNull { pick ->
                val q = offered.getOrNull(pick.number - 1) ?: return@mapNotNull null
                val category = needed.keys.find { it.equals(pick.category.trim(), ignoreCase = true) } ?: return@mapNotNull null
                // A question in the category music is always about a song that was chosen for it.
                q.takeIf { category != "music" || it.category == "music" }?.copy(category = category)
            }
            .upTo(needed)
    }

    /** Writes new questions, which are neither checked nor stored yet. */
    fun write(brief: Brief, answers: List<Answer>, needed: Map<String, Int>, avoid: List<Question>): List<Question> {
        val existing = (avoid + store.known(brief, limit = 300)).distinctBy { it.id }
            .joinToString("\n") { "- ${summary(it)} Answer: ${correctText(it)}" }
        val prompt = """
            |You write quiz questions for a specific group of people.
            |${describe(brief, answers)}
            |
            |Write this many new questions:
            |${needed.asList()}
            |
            |Mix the types.
            |${rules(brief)}
            |
            |These are already stored, in use or rejected. Do not ask about the same fact as any of them, not even in
            |other words, with another type or the other way round. Do not ask about the same fact twice either:
            |${existing.ifEmpty { "- none" }}
        """.trimMargin()
        val drafts = claude.ask(model, prompt, Drafts::class.java, Effort.MEDIUM).value.questions
        return drafts.mapNotNull { toQuestion(it, brief) }
            .also { log.info("AI wrote {} questions, {} of them usable", drafts.size, it.size) }
    }

    /**
     * Changes questions the way the quizmaster asked for. Returns the new versions by the id of the old question.
     * They are neither checked nor stored yet, and a question is missing if the AI gave nothing usable.
     */
    fun revise(brief: Brief, answers: List<Answer>, comments: List<Pair<Question, String>>): Map<String, Question> {
        val questions = comments.map { it.first }
        // A comment may ask for another type, such as the same question without options.
        val allowed = brief.copy(
            categories = questions.map { it.category }.distinct(),
            types = QuestionType.entries,
        )
        val prompt = """
            |You improve quiz questions that were written for a specific group of people.
            |${describe(allowed, answers)}
            |
            |The quizmaster has rehearsed the quiz and commented on the questions at the end. Give one new version of
            |each question that does what its comment asks for. Keep what the comment does not mention, and keep the
            |category. Keep the type too, unless the comment asks for another. If the comment asks for something else
            |entirely, or the question can't be saved, write a new question of the same type and category.
            |
            |${rules(allowed)}
            |
            |${comments.withIndex().joinToString("\n\n") { (i, c) -> describe(i + 1, c.first, c.second) }}
        """.trimMargin()
        return claude.ask(model, prompt, Revisions::class.java, Effort.MEDIUM).value.revisions.mapNotNull { revision ->
            val old = questions.getOrNull(revision.questionNumber - 1)
            val new = toQuestion(revision.question, allowed)
            if (old == null || new == null) null else old.id to new
        }.toMap()
    }

    /**
     * Makes a bonus question out of the quizmaster's [idea], or out of the question alone if the idea is empty. Gives
     * a few versions, best first, neither checked nor stored. Each is a question of its own without options.
     */
    fun writeBonus(brief: Brief, answers: List<Answer>, main: Question, idea: String): List<Question> {
        val prompt = """
            |You write quiz questions for a specific group of people.
            |${describe(brief, answers)}
            |
            |A question in the quiz has a bonus question that gives an extra point. This is the question:
            |${describe(main)}
            |
            |The quizmaster's idea for the bonus: ${idea.ifEmpty { "none, so find something fun that fits" }}
            |
            |Turn the idea into $BONUS_CHOICES versions of a proper bonus question, best first.
            |- Follow the idea. If it can't be used as it is, stay as close to it as you can.
            |- The players write the answer on paper, without options. Ask for one name, title, place, year or word.
            |- There must be only one right answer, which can be confirmed on the web and will not change.
            |- The players see the bonus together with the question, before any answer is shown. Never give away the
            |  answer to the question or to the bonus, and do not ask for the same thing twice.
            |- If they hear a song, do not name the song or the artist in the bonus.
            |- Never ask about the guests themselves.
            |- Write in natural ${languageName(brief.language)}, in at most 90 characters.
        """.trimMargin()
        return claude.ask(model, prompt, BonusDrafts::class.java, Effort.MEDIUM).value.bonuses.take(BONUS_CHOICES).mapNotNull { draft ->
            val answer = answerOf(QuestionType.WRITTEN, draft.answer, emptyList(), "", brief.language, draft.acceptedAnswers)
            if (draft.text.isBlank() || draft.text.trim().length > Bonus.MAX_TEXT || answer == null) return@mapNotNull null
            Question(
                id = UUID.randomUUID().toString(), type = QuestionType.WRITTEN, language = brief.language,
                category = main.category, difficulty = main.difficulty, audience = main.audience, text = draft.text.trim(),
                written = answer.written, explanation = "", music = main.music, source = Source.AI, createdAt = clock.instant(),
            )
        }
    }

    private fun describe(number: Int, q: Question, comment: String) =
        "Question $number: ${describe(q)}\nComment from the quizmaster: $comment"

    private fun describe(q: Question): String {
        val wrong = q.options.filter { it.id != q.correctOptionId }.joinToString { it.text }
        return """
            |${q.text}
            |Category: ${q.category}
            |Type: ${q.type}
            |Correct answer: ${correctText(q)}
            |Also accepted: ${q.written?.accepted.orEmpty().joinToString("; ").ifEmpty { "none" }}
            |Wrong answers: ${wrong.ifEmpty { "none" }}
            |Explanation: ${q.explanation}
            |Song: ${q.music?.let { "\"${it.title}\" by ${it.artist}, from second ${it.startSeconds}" } ?: "none"}
        """.trimMargin()
    }

    private fun rules(brief: Brief) = """
        |Use only these types: ${brief.types.joinToString()}.
        |- MULTIPLE_CHOICE has one correct and three wrong answers.
        |- TRUE_FALSE is a statement, not a question. Make about half of them false.
        |- CLOSEST_NUMBER asks for a number that can be looked up, does not change over time and is hard to know
        |  exactly. Everyone guesses, and the closest guess wins. Say the unit in the question.
        |- WRITTEN has no options. Everyone writes the answer on paper, so ask for one name, title, place or word
        |  that these people have a fair chance of knowing. There must be only one right answer, even for someone
        |  who sees no options. Write the answer in its full, usual form, without an article.
        |
        |Rules:
        |- Make them fun for exactly these people. Prefer surprising facts that start a conversation.
        |- Only use facts about the world that can be confirmed on the web. Never ask about the guests themselves.
        |- Only use facts you are certain of. Each question has exactly one correct answer.
        |- Write the question, the answers and the explanation in natural ${languageName(brief.language)}.
        |- Use the titles and names that are common in that language. Keep tags in lower case English.
        |- Do not give the answer away in the question.
        |- In the category "music", every question is about one well-known song that the guests hear while they
        |  think. Do not name the song or the artist in the question. Only a WRITTEN question may ask for the title
        |  or the artist, and it asks for one of them, not both. In other categories, leave the song fields empty.
        |- Today is ${LocalDate.now(clock.withZone(ZoneOffset.UTC))}.
    """.trimMargin()

    /** Returns null when the draft can't be used. */
    private fun toQuestion(draft: Draft, brief: Brief): Question? {
        val category = brief.categories.find { it.equals(draft.category.trim(), ignoreCase = true) } ?: return null
        val hasSong = category == "music" && draft.songTitle.isNotBlank() && draft.songArtist.isNotBlank()
        val answer = answerOf(draft.type, draft.correctAnswer, draft.wrongAnswers, draft.unit, brief.language, draft.acceptedAnswers)
        if (draft.text.isBlank() || answer == null || draft.type !in brief.types) return null
        if (draft.type == QuestionType.MULTIPLE_CHOICE && answer.options.size != 4) return null
        if (category == "music" && !hasSong) return null

        return Question(
            id = UUID.randomUUID().toString(),
            type = draft.type,
            language = brief.language,
            category = category,
            difficulty = brief.difficulty ?: draft.difficulty,
            audience = draft.audience.takeIf { it in brief.audience.suitable } ?: brief.audience,
            tags = draft.tags.map { it.trim().lowercase() }.filter { it.isNotEmpty() }.distinct(),
            text = draft.text.trim(),
            options = answer.options,
            correctOptionId = answer.correctOptionId,
            number = answer.number,
            written = answer.written,
            explanation = draft.explanation.trim(),
            music = if (hasSong) Music(draft.songTitle, draft.songArtist, maxOf(0, draft.songStartSeconds)) else null,
            validUntil = parseDate(draft.validUntil),
            source = Source.AI,
            createdAt = clock.instant(),
        )
    }

    private fun parseDate(s: String): LocalDate? =
        try {
            LocalDate.parse(s.trim())
        } catch (_: DateTimeParseException) {
            null
        }

    private fun describe(brief: Brief, answers: List<Answer>): String {
        val players = when (brief.audience) {
            Audience.KIDS -> "children aged about 6 to 11 (use audience KIDS)"
            Audience.FAMILY -> "children and adults together (use audience KIDS or FAMILY)"
            Audience.ADULTS -> "adults (use audience FAMILY or ADULTS)"
        }
        val details = answers.filter { it.answer.isNotBlank() }.joinToString("") { "\n- ${it.question} ${it.answer}" }
        return """
            |Quiz: ${brief.title}
            |About the evening and the people: ${brief.occasion.ifBlank { "not described" }}
            |Players: $players
            |Categories: ${brief.categories.joinToString()}
            |Difficulty: ${brief.difficulty ?: "a mix of EASY, MEDIUM and HARD"}$details
        """.trimMargin()
    }

    /** What the AI needs to know to choose the question. The rest is left out, because everything sent costs money. */
    private fun offer(q: Question): String {
        val about = listOf(q.category, q.difficulty.name, q.audience.name) +
            listOfNotNull(q.tags.joinToString().ifEmpty { null }?.let { "tags: $it" })
        return "[${about.joinToString("; ")}] ${q.text}" + q.music?.let { " (song: ${it.title} by ${it.artist})" }.orEmpty()
    }

    private fun summary(q: Question) = q.text + q.music?.let { " (song: ${it.title})" }.orEmpty()

    private fun Map<String, Int>.asList() = filterValues { it > 0 }.entries.joinToString("\n") { "- ${it.key}: ${it.value}" }

    private companion object {
        const val MAX_OFFERED = 300
        const val BONUS_CHOICES = 2
    }
}

fun correctText(q: Question): String? =
    q.number?.let { "${it.value.toPlainString()} ${it.unit}".trim() }
        ?: q.written?.text
        ?: q.options.find { it.id == q.correctOptionId }?.text

class AnswerKey(
    val options: List<Option> = emptyList(),
    val correctOptionId: String? = null,
    val number: NumberAnswer? = null,
    val written: WrittenAnswer? = null,
)

/** Builds the answer part of a question from plain text, or returns null if it does not make sense for the type. */
fun answerOf(
    type: QuestionType, correct: String, wrong: List<String>, unit: String, language: String, accepted: List<String> = emptyList(),
): AnswerKey? =
    when (type) {
        QuestionType.MULTIPLE_CHOICE -> {
            val texts = (wrong + correct).map { it.trim() }
            val allDifferent = texts.none { it.isEmpty() } && texts.map { it.lowercase() }.toSet().size == texts.size
            if (texts.size in 2..4 && allDifferent) {
                val options = optionsOf(texts.shuffled())
                AnswerKey(options, options.first { it.text == correct.trim() }.id)
            } else {
                null
            }
        }
        QuestionType.TRUE_FALSE -> {
            val options = trueFalseOptions(language)
            options.find { it.id == correct.trim().lowercase() }?.let { AnswerKey(options, it.id) }
        }
        QuestionType.CLOSEST_NUMBER ->
            correct.trim().replace(',', '.').toBigDecimalOrNull()?.let { AnswerKey(number = NumberAnswer(it, unit.trim())) }
        QuestionType.WRITTEN ->
            correct.trim().takeIf { normalize(it).isNotEmpty() }?.let { AnswerKey(written = writtenAnswer(it, accepted)) }
    }

/** Leaves out accepted forms that only repeat the answer or each other. */
fun writtenAnswer(text: String, accepted: List<String>) =
    WrittenAnswer(text, (listOf(text) + accepted.map { it.trim() }.filter { it.isNotEmpty() }).distinctBy { it.lowercase() }.drop(1))

/**
 * Keeps the first questions of each category, as many as [needed] says. A question that is there under several categories
 * goes to the one with the fewest to choose from.
 */
fun List<Question>.upTo(needed: Map<String, Int>): List<Question> {
    val found = groupBy { it.category }
    val used = mutableSetOf<String>()
    val chosen = needed.keys.sortedBy { found[it].orEmpty().size }.associateWith { category ->
        found[category].orEmpty().filter { it.id !in used }.take(needed.getValue(category)).onEach { used += it.id }
    }
    return needed.keys.flatMap { chosen.getValue(it) }
}

fun languageName(code: String) = if (code == "nb") "Norwegian (bokmål)" else "English"
