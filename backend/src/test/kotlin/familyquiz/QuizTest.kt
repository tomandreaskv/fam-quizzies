package familyquiz

import com.anthropic.models.beta.messages.BetaOutputConfig
import org.assertj.core.api.Assertions.assertThat
import org.assertj.core.api.Assertions.assertThatThrownBy
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.io.TempDir
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.jdbc.datasource.embedded.EmbeddedDatabaseBuilder
import org.springframework.jdbc.datasource.embedded.EmbeddedDatabaseType
import java.nio.file.Files
import java.nio.file.Path
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.time.ZoneOffset

/** Runs the real stores and quiz maker, with a scripted AI. */
class QuizTest {
    @TempDir
    lateinit var dir: Path

    private val ai = ScriptedAi()
    private val app by lazy { App(NOW) }

    @Test
    fun `bundled Norwegian questions fill a family quiz without AI, spread over the categories`() {
        val quiz = app.fromStore(brief(listOf("music", "science", "film", "norway"), count = 20))

        assertThat(app.categoriesOf(quiz)).isEqualTo(mapOf("music" to 5, "science" to 5, "film" to 5, "norway" to 5))
        assertThat(ai.prompts).isEmpty()
    }

    @Test
    fun `the quizmaster decides how many questions each category gets, from the store and from the AI`() {
        val shares = mapOf("music" to 12, "science" to 4, "film" to 3, "norway" to 1)
        val brief = brief(shares.keys.toList(), count = 20).copy(shares = shares)

        val stored = app.fromStore(brief)
        assertThat(app.categoriesOf(stored)).isEqualTo(shares)
        assertThat(app.maker.stock(brief).categories.map { it.wanted }).containsExactly(12, 4, 3, 1)
        assertThat(app.maker.stock(brief).categories).allMatch { it.available >= it.stored }

        // What is taken out comes back in the same category.
        val music = stored.questionIds.first { app.questions.find(it)!!.category == "music" }
        app.quizzes.update(stored.id) { it.copy(questionIds = it.questionIds - music) }
        assertThat(app.categoriesOf(app.maker.fillFromStore(stored.id)!!)).isEqualTo(shares)

        val written = app.withAi(brief(listOf("knitting", "music"), count = 6).copy(shares = mapOf("knitting" to 5, "music" to 1), reuse = Reuse.NONE))
        assertThat(app.categoriesOf(written)).isEqualTo(mapOf("knitting" to 5, "music" to 1))
    }

    @Test
    fun `the categories come in the chosen order, and new questions join their own category`() {
        fun orderOf(quiz: Quiz) = app.questions.findUsable(quiz.questionIds).map { quiz.themed(it).category }
        val quiz = app.fromStore(brief(listOf("norway", "music", "film"), count = 6))
        assertThat(orderOf(quiz)).containsExactly("norway", "norway", "music", "music", "film", "film")

        // The quizmaster plays film first, and takes out all the music and one about Norway.
        val (norway, _, film) = quiz.questionIds.chunked(2)
        app.maker.arrange(quiz.id, "Test", 20, film + norway.take(1))
        assertThat(orderOf(app.maker.fillFromStore(quiz.id)!!)).containsExactly("film", "film", "norway", "norway", "music", "music")

        app.maker.addPersonal(quiz.id) { ownQuestion("Uncle Ola has a boat.") }
        assertThat(orderOf(app.quizzes.find(quiz.id)!!).last()).isEqualTo("family")

        val written = app.withAi(brief(listOf("football", "music"), count = 14).copy(reuse = Reuse.NONE))
        assertThat(orderOf(written).zipWithNext().count { (a, b) -> a != b }).isEqualTo(1)
    }

    @Test
    fun `shares are divided over any number of questions, and are the same for all without a choice`() {
        val brief = brief(listOf("music", "film", "norway"), count = 10)
        assertThat(brief.split()).isEqualTo(mapOf("music" to 4, "film" to 3, "norway" to 3))
        val chosen = brief.copy(shares = mapOf("music" to 7, "film" to 2, "norway" to 1))
        assertThat(chosen.split()).isEqualTo(mapOf("music" to 7, "film" to 2, "norway" to 1))
        assertThat(chosen.split(5).values.sum()).isEqualTo(5)
        assertThat(chosen.split(0).values).containsOnly(0)
        assertThat(brief(listOf("Romfart"), count = 3).copy(shares = mapOf("Romfart" to 3)).canonical().split().values).containsExactly(3)
    }

    @Test
    fun `categories without stored questions can be filled from others, and an edited question still counts`() {
        val quiz = app.fromStore(brief(listOf("lofoten", "norway"), count = 12))
        assertThat(app.categoriesOf(quiz)).isEqualTo(mapOf("norway" to 12))
        assertThat(app.maker.borrowed(quiz)).isEqualTo(QuizMaker.Borrowed(listOf(QuizMaker.Borrowed.Short("lofoten", 0, 6)), listOf("norway")))
        assertThat(app.maker.borrowed(app.fromStore(brief(listOf("music", "norway"), count = 6)))).isNull()

        // The other categories are used only when the quizmaster asks for it.
        val few = app.fromStore(brief(listOf("lofoten"), count = 5))
        assertThat(few.questionIds).isEmpty()
        assertThat(app.maker.borrowed(few)).isNull()

        val big = app.maker.fillFromAnyCategory(app.fromStore(brief(listOf("lofoten"), count = 25)).id)!!
        assertThat(big.questionIds).hasSize(25).doesNotHaveDuplicates()
        app.maker.edit(big.id, big.questionIds.first()) { it.copy(text = "My own words") }
        app.maker.addPersonal(big.id) { ownQuestion("Uncle Ola has a boat.") }
        assertThat(app.maker.fillFromAnyCategory(big.id)!!.questionIds).hasSize(26)
        assertThat(ai.prompts).isEmpty()
    }

    @Test
    fun `every bundled question has a source and an answer`() {
        for (q in listOf("nb", "en").flatMap { app.questions.candidates(brief(language = it, audience = Audience.ADULTS), emptyList()) }) {
            assertThat(q.audit.sources).`as`(q.id).isNotEmpty()
            when (q.type) {
                QuestionType.CLOSEST_NUMBER -> assertThat(q.number).`as`(q.id).isNotNull()
                QuestionType.WRITTEN -> assertThat(q.written).`as`(q.id).isNotNull()
                else -> assertThat(q.options.map { it.id }).`as`(q.id).contains(q.correctOptionId)
            }
        }
    }

    @Test
    fun `played questions are not suggested again until the repeat period has passed`() {
        val brief = brief(listOf("space"), count = 30)
        val first = app.fromStore(brief)
        app.questions.markPlayed(first.questionIds)

        assertThat(app.fromStore(brief).questionIds).isEmpty()
        assertThat(App(NOW + Duration.ofDays(31)).fromStore(brief).questionIds).hasSameSizeAs(first.questionIds)
    }

    @Test
    fun `the brief narrows what is suggested`() {
        fun found(brief: Brief) = app.questions.candidates(brief, emptyList())

        assertThat(found(brief(audience = Audience.KIDS))).isNotEmpty().allMatch { it.audience == Audience.KIDS }
        assertThat(found(brief(types = listOf(QuestionType.CLOSEST_NUMBER)))).isNotEmpty().allMatch { it.number != null }
        assertThat(found(brief(language = "en"))).isNotEmpty().allMatch { it.language == "en" }
    }

    @Test
    fun `AI fills the gaps with checked questions only`() {
        ai.accept = { !it.contains("fact 1?") }
        val quiz = app.withAi(brief(listOf("knitting"), count = 3))

        val questions = app.questions.findUsable(quiz.questionIds)
        assertThat(questions).hasSize(3).allMatch { it.audit.status == Audit.Status.VERIFIED }
        assertThat(questions).noneMatch { it.text.contains("fact 1?") }

        // The spare that was written waits until one is rejected, because the check costs the most.
        val checked = ai.prompts.filter { it.contains("You check quiz questions") }.map { Regex("^Question \\d+:", RegexOption.MULTILINE).findAll(it).count() }
        assertThat(checked).containsExactly(3, 1)
        assertThat(ai.prompts.count { it.contains("You write quiz questions") }).isEqualTo(1)
    }

    @Test
    fun `what is done is kept when the AI fails half way`() {
        ai.failAfterChecks = 1
        val quiz = app.maker.create(brief(listOf("knitting"), count = 12), emptyList())

        assertThatThrownBy { app.maker.fillWithAi(quiz.id) }.isInstanceOf(AiUnavailableException::class.java)
        assertThat(app.quizzes.find(quiz.id)!!.questionIds).hasSize(8)
    }

    @Test
    fun `the AI is not used when there are enough stored questions`() {
        val quiz = app.withAi(brief(count = 20))
        assertThat(quiz.questionIds).hasSize(20)

        app.maker.start(quiz.id, emptyList(), Scoring.SHEETS)
        assertThat(app.maker.stock(brief(count = 120)).playedRecently).isPositive()
        val again = app.withAi(brief(listOf("norway"), count = 16).copy(reuse = Reuse.PLAYED_TOO))
        assertThat(again.questionIds).hasSize(16)
        assertThat(ai.prompts).isEmpty()

        val new = app.withAi(brief(count = 2).copy(reuse = Reuse.NONE))
        assertThat(new.questionIds).hasSize(2).allMatch { app.questions.find(it)!!.source == Source.AI }
    }

    @Test
    fun `new guests get questions that others have heard, and those who were there do not`() {
        val norway = brief(listOf("norway"), count = 16)
        fun left(vararg guests: String, reuse: Reuse = Reuse.UNPLAYED) =
            app.questions.candidates(norway.copy(guests = guests.toList(), reuse = reuse, categories = listOf("norway")), emptyList()).filter { it.id.startsWith("nb-norway") }.size

        val quiz = app.fromStore(norway.copy(count = 10, guests = listOf("Kari", "Ola")))
        app.maker.start(quiz.id, emptyList(), Scoring.SHEETS)

        assertThat(left("Per")).isEqualTo(16)
        assertThat(left("Kari", "Per")).isEqualTo(6)
        assertThat(left("Kari", "Per", reuse = Reuse.PLAYED_TOO)).isEqualTo(16)
        assertThat(left("Kari", "Ola", reuse = Reuse.PLAYED_TOO)).isEqualTo(6)
        assertThat(left()).isEqualTo(6)
        val later = App(NOW + Duration.ofDays(400))
        assertThat(later.questions.heard(norway.copy(guests = listOf("Kari", "Per"))).bySome).isEqualTo(10)
        assertThat(later.questions.heard(norway.copy(guests = listOf("Kari", "Ola"))).byEveryone).isEqualTo(10)

        val swapped = app.maker.create(norway.copy(guests = listOf("kari ")), emptyList())
        assertThat(swapped.brief.guests).containsExactly("Kari")
        assertThat(app.maker.fillFromStore(swapped.id)!!.questionIds).doesNotContainAnyElementsOf(quiz.questionIds)
        assertThat(ai.prompts).isEmpty()
    }

    @Test
    fun `a test does not count, and an evening can be taken back or get its guests later`() {
        val quiz = app.fromStore(brief(listOf("norway"), count = 5))
        val id = quiz.questionIds.first()
        app.maker.start(quiz.id, TEAMS, Scoring.LIVE, test = true)
        assertThat(app.evenings.all()).isEmpty()
        assertThat(app.questions.lastPlayed(quiz.questionIds)).isNull()

        app.maker.start(quiz.id, TEAMS, Scoring.LIVE)
        val started = app.maker.start(quiz.id, TEAMS, Scoring.LIVE)!!
        val spare = started.spareIds.first()
        app.maker.saveGame(quiz.id, started.game!!.copy(usedSpareIds = listOf(spare)))
        assertThat(app.evenings.all().single().questionIds).containsExactlyElementsOf(quiz.questionIds + spare)
        app.maker.setGuests(quiz.id, listOf("Kari"))
        assertThat(App(NOW).evenings.heardBy(listOf("Per", "Kari"))[id]).containsExactly("Kari")

        app.maker.forgetEvening(app.evenings.all().single().id)
        assertThat(app.questions.lastPlayed(quiz.questionIds + spare)).isNull()
        app.questions.markPlayed(quiz.questionIds)
        assertThat(app.questions.heard(brief(listOf("norway")).copy(guests = listOf("Per"))).unknown).isEqualTo(5)
        app.maker.addEvening(quiz.id, listOf("Kari", " "))
        assertThat(app.questions.heard(brief(listOf("norway")).copy(guests = listOf("Per"))).unknown).isZero()
        assertThat(app.evenings.heardBy(listOf("Kari"))).containsKey(id)
    }

    @Test
    fun `whoever heard an edited question has heard the stored one`() {
        val quiz = app.fromStore(brief(listOf("norway"), count = 16).copy(guests = listOf("Kari")))
        app.maker.edit(quiz.id, "nb-norway-02") { it.copy(text = "Hva heter den lengste elva i Norge, folkens?") }
        app.maker.start(quiz.id, emptyList(), Scoring.SHEETS)
        assertThat(app.evenings.heardBy(listOf("Kari"))).containsKey("nb-norway-02")
    }

    @Test
    fun `half of the questions are new when the quizmaster asks for it, and the guests are never sent to the AI`() {
        val half = brief(count = 10).copy(reuse = Reuse.HALF, guests = listOf("Solveig", "Birger"))
        assertThat(app.maker.stock(half).categories.sumOf { it.stored }).isEqualTo(5)
        val quiz = app.withAi(half)
        assertThat(app.questions.findUsable(quiz.questionIds).count(quiz::isNew)).isEqualTo(5)
        assertThat(app.categoriesOf(quiz).values).allMatch { it in 2..3 }
        app.maker.start(quiz.id, emptyList(), Scoring.SHEETS)
        app.withAi(half.copy(occasion = "Party", reuse = Reuse.PLAYED_TOO))
        assertThat(ai.prompts).isNotEmpty().noneMatch { it.contains("Solveig") || it.contains("Birger") }
    }

    @Test
    fun `a theme gets stored questions from other categories, and keeps its own name in the quiz`() {
        val quiz = app.fromStore(brief(listOf("Romfart", "Norge", "ABBA"), count = 9))
        assertThat(quiz.brief.categories).containsExactly("romfart", "norway", "abba")
        // There are only two about ABBA, so one of the others gives one more.
        assertThat(app.categoriesOf(quiz)).containsEntry("abba", 2).containsOnlyKeys("romfart", "norway", "abba")
        assertThat(quiz.questionIds).hasSize(9)
        assertThat(app.maker.stock(quiz.brief).categories.map { it.stored }).containsExactly(3, 3, 2)

        val space = quiz.questionIds.first { quiz.themes[it] == "romfart" }
        assertThat(app.questions.find(space)!!).matches { it.category != "romfart" && "space" in it.tags }
        val swapped = app.maker.swap(quiz.id, space)!!
        assertThat(app.categoriesOf(swapped)).isEqualTo(app.categoriesOf(quiz))
        assertThat(App(NOW).quizzes.find(quiz.id)).isEqualTo(swapped)

        val both = app.fromStore(brief(listOf("science", "romfart"), count = 10))
        assertThat(app.categoriesOf(both)).isEqualTo(mapOf("science" to 5, "romfart" to 5))

        val board = app.boards.make(quiz.id, listOf("dyr", "film"), rows = 3, bets = 0)!!.board!!
        assertThat(board.columns[0].squares.mapNotNull { it.questionId }).isNotEmpty()
        assertThat(ai.prompts).isEmpty()
    }

    @Test
    fun `the AI sees what each stored question is about and who it suits, so it can choose by the description`() {
        ai.picks = { prompt ->
            Regex("^(\\d+)\\. \\[music; .*tags: [^]]*70s", RegexOption.MULTILINE).findAll(prompt)
                .map { QuestionWriter.Pick(it.groupValues[1].toInt(), "music") }.toList()
        }
        val quiz = app.withAi(brief(listOf("music"), count = 2).copy(occasion = "They love music from the 70s."))

        assertThat(app.questions.findUsable(quiz.questionIds)).hasSize(2).allMatch { "70s" in it.tags }
        assertThat(ai.prompts.single()).contains(
            "They love music from the 70s.",
            "[music; EASY; FAMILY; tags: pop, 70s, eurovision] Med hvilken annen sang vant denne gruppa Eurovision i 1974? (song: Dancing Queen by ABBA)",
        )
    }

    @Test
    fun `without AI the stored questions that match the description come first, and nothing else changes`() {
        val brief = brief(listOf("music", "geography"), count = 10).copy(occasion = "Norsk familie. De eldste liker musikk fra 70-tallet, men ikke Queen.")
        repeat(5) {
            val quiz = app.fromStore(brief)
            assertThat(app.categoriesOf(quiz)).isEqualTo(mapOf("music" to 5, "geography" to 5))
            val music = app.questions.findUsable(quiz.questionIds).filter { it.category == "music" }
            assertThat(music.map { it.music!!.artist }).doesNotContain("Queen")
            val seventies = app.questions.candidates(brief, emptyList()).filter { "70s" in it.tags && it.music?.artist != "Queen" }
            assertThat(music).containsAll(seventies.take(5))
        }
        // Without a match it is as random as before.
        val plain = brief.copy(occasion = "Vi er sju stykker hjemme hos oss.")
        assertThat(List(8) { app.fromStore(plain).questionIds.toSet() }.distinct().size).isGreaterThan(1)
        assertThat(ai.prompts).isEmpty()
    }

    @Test
    fun `the AI finds stored questions about a theme before it writes new ones`() {
        ai.picks = { prompt ->
            val fitting = Regex("^(\\d+)\\. .*(?:Nemo|Shrek|Simba)", RegexOption.MULTILINE).findAll(prompt)
            fitting.map { QuestionWriter.Pick(it.groupValues[1].toInt(), "Eventyr") }.toList() +
                QuestionWriter.Pick(999, "eventyr") + QuestionWriter.Pick(1, "unknown")
        }
        val quiz = app.withAi(brief(listOf("eventyr"), count = 4))

        assertThat(app.categoriesOf(quiz)).isEqualTo(mapOf("eventyr" to 4))
        assertThat(ai.prompts).hasSize(1)
    }

    @Test
    fun `a question that asks the same as a stored one is neither checked nor stored`() {
        ai.type = QuestionType.WRITTEN
        ai.texts += listOf("I hvilken by ligger Holmenkollen?", "Hvilken by finner du Holmenkollen i?")
        val quiz = app.withAi(brief(listOf("knitting"), count = 1))
        assertThat(app.questions.findUsable(quiz.questionIds).map { it.text }).containsExactly("I hvilken by ligger Holmenkollen?")
        assertThat(ai.prompts.last()).contains("Question 1: I hvilken").doesNotContain("Question 2")

        ai.texts += "Hva heter byen der Holmenkollen ligger?"
        app.withAi(brief(listOf("knitting"), count = 2).copy(reuse = Reuse.NONE))
        assertThat(ai.prompts.last()).contains("You check quiz questions").doesNotContain("Holmenkollen")
        assertThat(Files.readString(dir.resolve("questions.json")).split("Holmenkollen")).hasSize(2)
    }

    @Test
    fun `the quizmaster chooses which of two similar questions to keep, and the other never comes back`() {
        assertThat(app.questions.samePairs()).isEmpty()
        app.questions.update("nb-norway-02") { it.copy(text = "Hvilken innsjø er størst i Norge?", options = optionsOf(listOf("Mjøsa")), correctOptionId = "a") }
        assertThat(app.questions.samePairs().single().toList().map { it.id }).containsExactly("nb-norway-02", "nb-norway-13")

        app.questions.markPlayed(listOf("nb-norway-13"))
        app.questions.removeSame("nb-norway-13", keptId = "nb-norway-02")
        val restarted = App(NOW)
        assertThat(restarted.questions.find("nb-norway-13")).isNull()
        assertThat(restarted.questions.samePairs()).isEmpty()
        assertThat(restarted.questions.candidates(brief(listOf("norway")), emptyList()).map { it.id }).doesNotContain("nb-norway-02")
        assertThat(Files.readString(dir.resolve("removed-questions.json"))).contains("nb-norway-13")
    }

    @Test
    fun `the list of stored questions has everything, and how often each was played`() {
        val quiz = app.fromStore(brief(listOf("music"), count = 2))
        val (played, wrong) = quiz.questionIds
        app.questions.markPlayed(listOf(played))
        app.questions.markPlayed(listOf(played))
        app.questions.update(wrong) { it.copy(audit = it.audit.copy(status = Audit.Status.REJECTED)) }
        app.maker.addPersonal(quiz.id) { ownQuestion("Uncle Ola has a boat.") }

        val all = app.questions.all()
        assertThat(all.single { (q, _) -> q.id == played }.second?.timesPlayed).isEqualTo(2)
        assertThat(all.mapNotNull { (_, history) -> history }).hasSize(1)
        assertThat(all.map { (q, _) -> q.id }).contains(wrong)
        assertThat(all.count { (q, _) -> q.personal }).isEqualTo(1)
    }

    @Test
    fun `a pair that the quizmaster wants to keep is not shown again`() {
        app.questions.update("nb-norway-02") { it.copy(text = "Hva heter den største innsjøen i Norge?", options = optionsOf(listOf("Mjøsa")), correctOptionId = "a") }
        assertThat(app.questions.samePairs()).hasSize(1)
        app.questions.keepBoth("nb-norway-13", "nb-norway-02")
        assertThat(App(NOW).questions.samePairs()).isEmpty()
    }

    @Test
    fun `a changed question replaces the old one, unless another quiz uses it`() {
        val old = app.questions.find("nb-norway-02")!!
        fun revised(text: String) = old.copy(id = "new", text = text)

        assertThat(app.questions.addRevision(old.id, revised("Hvilken elv er lengst i Norge?"), keepOld = false)!!.id).isEqualTo(old.id)
        assertThat(app.questions.addRevision(old.id, revised("Hva er navnet på Norges lengste elv?"), keepOld = true)!!.id).isEqualTo("new")
        assertThat(app.questions.find(old.id)!!.text).isEqualTo("Hvilken elv er lengst i Norge?")
    }

    @Test
    fun `family questions stay out of the shared file and out of every AI prompt`() {
        val quiz = app.maker.create(brief(listOf("norway"), count = 2), emptyList())
        app.maker.addPersonal(quiz.id) { ownQuestion("Who lost Grandma Solveig's ring?") }
        val bundled = app.maker.fillFromStore(quiz.id)!!.questionIds.last()
        app.maker.edit(quiz.id, bundled) { it.copy(text = "Has Uncle Birger climbed it?") }
        app.withAi(brief(listOf("norway", "family", "knitting"), count = 30))
        app.maker.swap(quiz.id, app.quizzes.find(quiz.id)!!.questionIds[1])

        assertThat(ai.prompts).isNotEmpty().noneMatch { it.contains("Solveig") || it.contains("Birger") }
        assertThat(Files.readString(dir.resolve("questions.json"))).doesNotContain("Solveig", "Birger")
        assertThat(Files.readString(dir.resolve("private-questions.json"))).contains("Solveig", "Birger")
        assertThat(app.questions.find(bundled)!!.audit.status).isEqualTo(Audit.Status.VERIFIED)
    }

    @Test
    fun `swap keeps the place and does not bring the old question back`() {
        val quiz = app.fromStore(brief(listOf("film"), count = 5))
        val old = quiz.questionIds[2]
        val swapped = app.maker.swap(quiz.id, old)!!

        assertThat(swapped.questionIds).hasSize(5).doesNotContain(old)
        assertThat(swapped.questionIds - quiz.questionIds.toSet()).containsExactly(swapped.questionIds[2])
        assertThat(app.maker.arrange(quiz.id, "T", 10, emptyList())!!.removedIds).contains(old)
    }

    @Test
    fun `a swap is ready at once when a stored question fits, and else the AI works on it in the background`() {
        val stored = app.fromStore(brief(listOf("film"), count = 2))
        assertThat(app.maker.startSwap(stored.id, stored.questionIds[0])!!.questionIds).doesNotContain(stored.questionIds[0])
        assertThat(app.maker.swapping(stored.id)).isEmpty()

        val quiz = app.withAi(brief(listOf("knitting"), count = 1))
        val old = quiz.questionIds.single()
        val others = app.questions.candidates(quiz.brief, quiz.questionIds).map { it.id }
        app.quizzes.update(quiz.id) { it.copy(removedIds = others) }
        ai.accept = { false }
        app.maker.startSwap(quiz.id, old)
        val deadline = System.nanoTime() + 5_000_000_000
        while (app.maker.swapping(quiz.id)[old]?.running != false && System.nanoTime() < deadline) Thread.sleep(10)
        assertThat(app.maker.swapping(quiz.id)[old]).isEqualTo(QuizMaker.AiJob(running = false, AiProblem.NONE_PASSED))
        assertThat(app.quizzes.find(quiz.id)!!.questionIds).containsExactly(old)

        val steps = mutableListOf<QuizMaker.AiStep>()
        ai.accept = { true }
        assertThat(app.maker.swap(quiz.id, old) { steps += it }!!.questionIds).hasSize(1).doesNotContain(old)
        assertThat(steps).containsExactly(QuizMaker.AiStep.WRITING, QuizMaker.AiStep.CHECKING)
    }

    @Test
    fun `a comment gives a checked proposal, and the quiz changes only when it is accepted`() {
        val quiz = app.withAi(brief(listOf("knitting"), count = 3))
        val (first, second, third) = quiz.questionIds
        app.maker.comment(quiz.id, first, "Too easy")
        app.maker.comment(quiz.id, second, "Same text, please")
        app.maker.comment(quiz.id, third, "Make it a bad one")
        ai.accept = { !it.contains("bad") }

        val revised = app.maker.revise(quiz.id)!!
        assertThat(revised.questionIds).isEqualTo(quiz.questionIds)
        assertThat(revised.notes.map { it.failed }).containsExactly(false, false, true)
        assertThat(revised.notes[0].proposal!!.audit.status).isEqualTo(Audit.Status.VERIFIED)

        app.maker.acceptProposal(quiz.id, first)
        val accepted = app.maker.acceptProposal(quiz.id, second)!!
        assertThat(accepted.questionIds).hasSize(3).doesNotContain(first).endsWith(second, third)
        assertThat(accepted.notes.map { it.questionId }).containsExactly(third)
        assertThat(app.questions.find(first)).isNotNull()
        assertThat(app.questions.find(second)!!.explanation).isEqualTo("Checked.")
    }

    @Test
    fun `comments on personal questions are never sent to the AI`() {
        val quiz = app.maker.create(brief(listOf("norway"), count = 1), emptyList())
        app.maker.addPersonal(quiz.id) { ownQuestion("Who lost Solveig's ring?") }
        val shared = app.maker.fillFromStore(quiz.id)!!.questionIds.last()
        app.maker.comment(quiz.id, "own-Who lost Solveig's ring?", "It was Birger")
        app.maker.comment(quiz.id, shared, "Too hard")

        val revised = app.maker.revise(quiz.id)!!

        assertThat(ai.prompts).isNotEmpty().noneMatch { it.contains("Solveig") || it.contains("Birger") }
        assertThat(revised.notes.map { it.proposal != null }).containsExactly(false, true)
    }

    @Test
    fun `every built-in category can fill a quiz and a board without AI`() {
        for (category in DEFAULT_CATEGORIES) {
            val quiz = app.fromStore(brief(listOf(category), count = if (category == "norway") 16 else 20))
            assertThat(app.categoriesOf(quiz)).isEqualTo(mapOf(category to quiz.brief.count))
        }
        val all = app.fromStore(brief(DEFAULT_CATEGORIES, count = 27))
        assertThat(app.categoriesOf(all)).isEqualTo(DEFAULT_CATEGORIES.associateWith { 3 })
        val board = app.boards.make(all.id, DEFAULT_CATEGORIES.takeLast(5), rows = 4, bets = 0)!!.board!!
        assertThat(board.questionIds).hasSize(20)
        assertThat(ai.prompts).isEmpty()
    }

    @Test
    fun `an own category that has become built-in keeps its questions and quizzes, and is there once`() {
        val quiz = app.fromStore(brief(listOf("geography", "food"), count = 6))
        val (first, second) = quiz.questionIds
        app.questions.update(first) { it.copy(category = "geografi") }
        app.questions.update(second) { it.copy(category = "norgeshistorie") }
        app.questions.hideCategory("mat")
        app.quizzes.update(quiz.id) { q ->
            q.copy(
                brief = q.brief.copy(categories = listOf("geografi", "mat og drikke"), shares = mapOf("geografi" to 4, "mat og drikke" to 2)),
                themes = mapOf(second to "geografi"),
                twists = Twists(interludes = listOf(Interlude("geografi", InterludeKind.WHEEL))),
                board = Board(listOf(Board.Column("dyr", listOf(Board.Square())))),
                game = Game(
                    teams = TEAMS, roundPoints = listOf(RoundPoints("a", "geografi", 3)),
                    sheetMarks = listOf(SheetMark("b", "mat", first)), spins = listOf(Spin("geografi", "a", WheelField.DARE, emptyList())),
                ),
            )
        }

        val restarted = App(NOW)
        assertThat(restarted.questions.categories()).contains("geography", "food", "norgeshistorie").doesNotContain("geografi")
        assertThat(restarted.questions.find(first)!!.category).isEqualTo("geography")
        val kept = restarted.quizzes.find(quiz.id)!!
        assertThat(kept.questionIds).isEqualTo(quiz.questionIds)
        assertThat(kept.brief.shares).isEqualTo(mapOf("geography" to 4, "food" to 2))
        assertThat(kept.brief.categories).containsExactly("geography", "food")
        assertThat(kept.themes).isEqualTo(mapOf(second to "geography"))
        assertThat(kept.twists.interludes.single().afterCategory).isEqualTo("geography")
        assertThat(kept.board!!.columns.single().category).isEqualTo("animals")
        assertThat(kept.game!!.roundPoints).containsExactly(RoundPoints("a", "geography", 3))
        assertThat(kept.game!!.sheetMarks.single().category).isEqualTo("food")
        assertThat(kept.game!!.spins.single().afterCategory).isEqualTo("geography")
    }

    @Test
    fun `a removed category leaves saved quizzes alone, and comes back when it is used again`() {
        val quiz = app.withAi(brief(listOf("lofoten"), count = 2))
        app.questions.hideCategory("lofoten")

        val restarted = App(NOW)
        assertThat(restarted.questions.categories()).isNotEmpty().doesNotContain("lofoten")
        assertThat(restarted.questions.findUsable(quiz.questionIds)).hasSize(2)

        restarted.maker.create(brief(listOf("Lofoten")), emptyList())
        assertThat(restarted.questions.categories()).contains("lofoten")
    }

    @Test
    fun `a song is linked only to a page that was found and is about that song, and personal songs are not looked up`() {
        ai.pages = mapOf(
            "https://open.spotify.com/track/${"a".repeat(22)}" to "Song 1 - song and lyrics by Artist",
            "https://open.spotify.com/track/${"b".repeat(22)}" to "Something else - song and lyrics by Artist",
        )
        fun song(n: Int) = Music("Song $n", "Artist")
        app.songs.findMissingTracks(listOf(song(1), song(2), song(3)))
        assertThat(listOf(song(1), song(2), song(3)).map { App(NOW).songs.trackId(it) }).containsExactly("a".repeat(22), null, null)

        val quiz = app.maker.create(brief(), emptyList())
        app.maker.addPersonal(quiz.id) { ownQuestion("Our song?").copy(music = Music("Solveig's waltz", "Birger")) }
        app.maker.startFindSongs(quiz.id)
        while (app.maker.findingSongs(quiz.id)!!.running) Thread.sleep(5)
        assertThat(ai.prompts).hasSize(1).noneMatch { it.contains("Solveig") }
    }

    @Test
    fun `a song starts where the quizmaster chose, then where it is known to be good, then where the AI says`() {
        val bundled = Music("Dancing Queen", "ABBA")
        assertThat(app.songs.startSeconds(bundled)).isGreaterThan(0)

        fun question(n: Int, start: Int = 0) = ownQuestion("Q$n").copy(personal = false, music = Music("Song $n", "Artist", start))
        val questions = listOf(question(1), question(2, start = 33), question(3), ownQuestion("Ours").copy(music = Music("Solveig", "B")))
        app.songs.saveStart(questions[2].music!!, 0)
        app.songs.findMissingStarts(questions)

        assertThat(questions.map { App(NOW).songs.startSeconds(it.music!!) }).containsExactly(50, 33, 0, 0)
        assertThat(ai.prompts.single()).contains("Song 1").doesNotContain("Song 2\"", "Song 3\"", "Solveig")
        app.songs.saveTrack(questions[0].music!!, "a".repeat(22))
        assertThat(app.songs.startSeconds(questions[0].music!!)).isEqualTo(50)
    }

    @Test
    fun `only links to a Spotify track are accepted`() {
        val id = "0GjEhVFGZW8afUYGChu3Rr"
        for (link in listOf("https://open.spotify.com/track/$id?si=abc", " https://open.spotify.com/intl-no/track/$id", "spotify:track:$id")) {
            assertThat(SongLibrary.trackIdOf(link)).`as`(link).isEqualTo(id)
        }
        for (link in listOf("", "https://open.spotify.com/album/$id", "https://evil.example/track/$id", "spotify:track:$id\"; quit", "$id")) {
            assertThat(SongLibrary.trackIdOf(link)).`as`(link).isNull()
        }
    }

    @Test
    fun `spares for a tie-break are not in the quiz, and used ones are not kept for the next evening`() {
        val quiz = app.fromStore(brief(count = 20))
        val started = app.maker.start(quiz.id, TEAMS, Scoring.LIVE)!!
        val spares = app.questions.findUsable(started.spareIds)

        assertThat(started.spareIds).doesNotContainAnyElementsOf(quiz.questionIds)
        assertThat(spares).noneMatch { it.music != null }
        for (mode in TiebreakMode.entries) assertThat(spares.count { it.type in mode.types }).isEqualTo(mode.spares)
        assertThat(app.maker.fillSpares(quiz.id)!!.spareIds).isEqualTo(started.spareIds)

        val used = started.spareIds.first()
        app.maker.saveGame(quiz.id, started.game!!.copy(usedSpareIds = listOf(used)))
        val again = app.maker.start(quiz.id, TEAMS, Scoring.LIVE)!!
        assertThat(again.spareIds).doesNotContain(used)
        assertThat(again.game).isEqualTo(Game(Scoring.LIVE, TEAMS))
        assertThat(app.questions.candidates(brief(count = 20), emptyList()).map { it.id }).doesNotContain(used)
    }

    @Test
    fun `children get family questions when there are too few of their own`() {
        val quiz = app.maker.create(brief(audience = Audience.KIDS), emptyList())
        val spares = app.questions.findUsable(app.maker.fillSpares(quiz.id)!!.spareIds)
        assertThat(spares.filter { it.type == QuestionType.CLOSEST_NUMBER }).hasSize(4).allMatch { it.audience == Audience.FAMILY }
    }

    @Test
    fun `a bonus follows an edited question, and goes away with a swapped one`() {
        val quiz = app.fromStore(brief(listOf("film"), count = 3))
        val (first, second) = quiz.questionIds
        app.maker.writeOwnBonus(quiz.id, first, "Name the director too", "")
        app.maker.writeOwnBonus(quiz.id, second, "", "")

        val edited = app.maker.edit(quiz.id, first) { it.copy(text = "New text?") }!!
        assertThat(edited.bonuses).containsExactly(Bonus(edited.questionIds[0], "Name the director too"), Bonus(second))
        assertThat(app.maker.swap(quiz.id, second)!!.bonuses).hasSize(1)
    }

    @Test
    fun `the AI turns an idea into a checked bonus, which counts only when it is accepted`() {
        val quiz = app.withAi(brief(listOf("knitting"), count = 1))
        val id = quiz.questionIds.single()
        app.maker.writeOwnBonus(quiz.id, id, "the year", "")
        ai.accept = { !it.startsWith("the year 1?") }

        val proposed = app.maker.proposeBonus(quiz.id, id)!!.bonuses.single()
        assertThat(proposed.text).isEqualTo("the year")
        assertThat(proposed.proposal!!.text).isEqualTo("the year 2?")
        assertThat(ai.prompts.last()).contains(app.questions.find(id)!!.text)

        val accepted = app.maker.acceptBonus(quiz.id, id)!!.bonuses.single()
        assertThat(accepted).isEqualTo(Bonus(id, "the year 2?", WrittenAnswer("Oslo", listOf("Christiania")), listOf(PAGE)))
        assertThat(App(NOW).quizzes.find(quiz.id)!!.bonuses).containsExactly(accepted)
        assertThat(app.maker.writeOwnBonus(quiz.id, id, "the year 2?", "Bergen")!!.bonuses.single().sources).isEmpty()

        ai.accept = { false }
        assertThat(app.maker.proposeBonus(quiz.id, id)!!.bonuses.single()).isEqualTo(Bonus(id, "the year 2?", WrittenAnswer("Bergen"), failed = true))
    }

    @Test
    fun `a bonus on a personal question is never sent to the AI`() {
        val quiz = app.maker.create(brief(listOf("norway"), count = 1), emptyList())
        val id = app.maker.addPersonal(quiz.id) { ownQuestion("Who lost Solveig's ring?") }!!.questionIds.single()
        app.maker.writeOwnBonus(quiz.id, id, "Where did Birger find it?", "In the cake")
        app.maker.startWriteBonus(quiz.id, id)
        app.maker.proposeBonus(quiz.id, id)

        assertThat(ai.prompts).isEmpty()
        assertThat(app.maker.writingBonuses(quiz.id)).isEmpty()
        assertThat(app.quizzes.find(quiz.id)!!.bonuses.single().answer).isEqualTo(WrittenAnswer("In the cake"))
    }

    @Test
    fun `a board gets unused questions that get harder downwards, and the quiz does not take them back`() {
        val quiz = app.fromStore(brief(count = 8))
        val board = app.boards.make(quiz.id, listOf("Film ", "science"), rows = 3, bets = 2)!!.board!!

        assertThat(board.columns.map { it.category }).containsExactly("film", "science")
        for (column in board.columns) {
            val questions = app.questions.findUsable(column.squares.mapNotNull { it.questionId })
            assertThat(questions).hasSize(3).allMatch { it.type in Board.TYPES }
            assertThat(questions.map { it.difficulty }).isSorted()
        }
        assertThat(board.questionIds).doesNotContainAnyElementsOf(quiz.questionIds)
        assertThat(board.columns.map { it.squares.first().bet }).containsOnly(false)
        assertThat(board.columns.flatMap { it.squares }.count { it.bet }).isEqualTo(2)
        assertThat(app.maker.start(quiz.id, TEAMS, Scoring.SHEETS)!!.spareIds).doesNotContainAnyElementsOf(board.questionIds)
    }

    @Test
    fun `the board and the quiz never get questions that are like each other`() {
        // Every stored film question gets a twin in other words, as if both were there before the check was made.
        val films = app.questions.candidates(brief(listOf("film"), audience = Audience.ADULTS), emptyList()) +
            app.questions.candidates(brief(listOf("film")), emptyList())
        val file = JsonFile(dir.resolve("questions.json"), "questions", Question::class.java)
        file.write(films.distinctBy { it.id }.map { it.copy(id = "twin-${it.id}", text = "Vet du dette? ${it.text}") })
        val app = App(NOW)
        fun original(id: String) = id.removePrefix("twin-")

        val quiz = app.fromStore(brief(listOf("film"), count = 6))
        val board = app.boards.make(quiz.id, listOf("film", "science"), rows = 4, bets = 0)!!.board!!
        assertThat(board.columns[0].squares.mapNotNull { it.questionId }).hasSize(4)
        val swappedBoard = app.boards.swap(quiz.id, board.questionIds.first())!!
        val swapped = app.maker.swap(quiz.id, swappedBoard.questionIds.first())!!
        val started = app.maker.start(quiz.id, TEAMS, Scoring.SHEETS)!!

        val onBoard = started.board!!.questionIds.map(::original)
        assertThat(onBoard).doesNotHaveDuplicates().doesNotContainAnyElementsOf(swapped.questionIds.map(::original))
        assertThat(started.spareIds.map(::original)).isNotEmpty().doesNotContainAnyElementsOf(onBoard + swapped.questionIds.map(::original))
        assertThat(app.maker.boardClashes(started)).isEmpty()
    }

    @Test
    fun `a square that a changed question or a bonus is like is pointed out, and can be swapped without AI`() {
        val quiz = app.fromStore(brief(listOf("norway"), count = 2))
        val board = app.boards.make(quiz.id, listOf("film", "science"), rows = 3, bets = 0)!!.board!!
        val (first, second) = board.questionIds.mapNotNull(app.questions::find)
        assertThat(app.maker.boardClashes(app.quizzes.find(quiz.id)!!)).isEmpty()

        app.maker.edit(quiz.id, quiz.questionIds[0]) { second.copy(id = it.id, text = "Hei! ${second.text}") }
        app.maker.writeOwnBonus(quiz.id, quiz.questionIds[1], first.text, correctText(first)!!)
        assertThat(app.maker.boardClashes(app.quizzes.find(quiz.id)!!).keys).containsExactlyInAnyOrder(first.id, second.id)

        app.boards.swap(quiz.id, first.id)
        val after = app.boards.swap(quiz.id, second.id)!!
        assertThat(after.board!!.questionIds).hasSize(6)
        assertThat(app.maker.boardClashes(after)).isEmpty()
        assertThat(ai.prompts).isEmpty()
    }

    @Test
    fun `a board that is empty because of test plays tells why, and fills up when that is allowed or forgotten`() {
        val all = app.questions.forBoard("film", brief()).map { it.first.id }
        app.questions.markPlayed(all)
        val quiz = app.maker.create(brief(listOf("norway"), count = 2), emptyList())
        app.maker.setGuests(quiz.id, listOf("Kari"))
        val empty = app.boards.make(quiz.id, listOf("film", "science"), rows = 4, bets = 0)!!
        assertThat(empty.board!!.columns[0].squares.mapNotNull { it.questionId }).isEmpty()

        val held = app.boards.held(empty)
        assertThat(held.map { it.category }).containsOnly("film")
        assertThat(held.sumOf { it.count }).isEqualTo(all.size)
        assertThat(held.filter { it.obstacles == setOf(Board.Obstacle.HEARD) }.sumOf { it.count }).isGreaterThan(4)
        assertThat(held.map { it.obstacles }).contains(setOf(Board.Obstacle.NUMBER), setOf(Board.Obstacle.HEARD, Board.Obstacle.TRUE_FALSE))

        val allowed = app.boards.allow(quiz.id, setOf(Board.Obstacle.HEARD, Board.Obstacle.NUMBER))!!
        assertThat(allowed.board!!.allowed).containsExactly(Board.Obstacle.HEARD)
        val film = app.questions.findUsable(allowed.board!!.columns[0].squares.mapNotNull { it.questionId })
        assertThat(film).hasSize(4).allMatch { it.type in Board.TYPES }
        assertThat(app.boards.held(allowed)).isEmpty()

        app.maker.setGuests(quiz.id, listOf("Kari", "Per"))
        val teams = listOf(Team("a", "North", members = listOf("Kari")), Team("b", "South", members = listOf("Per")))
        val evening = app.maker.start(quiz.id, teams, Scoring.SHEETS)!!
        assertThat(app.evenings.find(evening.eveningId)!!.guests).containsExactly("Kari", "Per")
        assertThat(App(NOW).quizzes.find(quiz.id)!!.game!!.teams).isEqualTo(teams)
        assertThat(app.maker.start(quiz.id, TEAMS, Scoring.SHEETS, solo = true)!!.game!!.solo).isTrue()
        app.maker.setGuests(quiz.id, listOf("Per"))
        assertThat(app.evenings.find(evening.eveningId)!!.guests).containsExactly("Per")
        app.maker.setGuests(quiz.id, emptyList())
        app.maker.setEveningGuests(evening.eveningId!!, listOf("Per"))
        val before = app.quizzes.find(quiz.id)
        app.maker.forgetEverything()

        val restarted = App(NOW)
        assertThat(restarted.evenings.all()).isEmpty()
        assertThat(restarted.questions.lastPlayed(all)).isNull()
        assertThat(restarted.maker.guestNames()).containsExactly("Per")
        assertThat(restarted.quizzes.find(quiz.id)).isEqualTo(before)
        val fresh = restarted.maker.create(brief(listOf("norway")), emptyList())
        assertThat(restarted.boards.make(fresh.id, listOf("film", "science"), rows = 4, bets = 0)!!.board!!.questionIds).hasSize(8)
    }

    @Test
    fun `questions kept for a tie-break give way to the board, and those in the quiz never do`() {
        val quiz = app.fromStore(brief(listOf("norway"), count = 30))
        val spares = app.maker.fillSpares(quiz.id)!!.spareIds
        assertThat(spares).isNotEmpty()
        val made = app.boards.make(quiz.id, listOf("norway", "film", "science"), rows = 5, bets = 0)!!
        val after = app.boards.allow(quiz.id, Board.Obstacle.entries.toSet())!!

        assertThat(made.board!!.columns.drop(1).flatMap { it.squares }).allMatch { it.questionId != null }
        assertThat(after.board!!.questionIds).doesNotContainAnyElementsOf(quiz.questionIds).doesNotContainAnyElementsOf(after.spareIds)
        assertThat(app.boards.held(made).flatMap { it.obstacles }).contains(Board.Obstacle.IN_USE).doesNotContain(Board.Obstacle.HEARD)
        assertThat(app.maker.boardClashes(after)).isEmpty()
        assertThat(ai.prompts).isEmpty()
    }

    @Test
    fun `AI fills only the empty squares of a board, and keeps the rest`() {
        ai.type = QuestionType.WRITTEN
        val quiz = app.maker.create(brief(listOf("film")), emptyList())
        val before = app.boards.make(quiz.id, listOf("film", "knitting"), rows = 4, bets = 1)!!.board!!
        assertThat(before.columns[1].squares.mapNotNull { it.questionId }).isEmpty()

        val after = app.boards.fillWithAi(quiz.id)!!.board!!
        assertThat(after.columns[0]).isEqualTo(before.columns[0])
        assertThat(after.columns[1].squares.map { it.bet }).isEqualTo(before.columns[1].squares.map { it.bet })
        assertThat(after.columns[1].squares.map { app.questions.find(it.questionId!!)!!.difficulty })
            .containsExactly(Difficulty.EASY, Difficulty.EASY, Difficulty.MEDIUM, Difficulty.HARD)
    }

    @Test
    fun `a rejected question on the board is replaced, and a swap keeps the square and its bet`() {
        val quiz = app.maker.create(brief(listOf("film")), emptyList())
        val board = app.boards.make(quiz.id, listOf("film", "science"), rows = 3, bets = 0)!!.board!!
        val (first, second) = board.questionIds
        app.questions.update(first) { it.copy(audit = Audit(Audit.Status.REJECTED)) }
        val filled = app.boards.fillFromStore(quiz.id)!!.board!!
        assertThat(filled.questionIds).hasSize(6).doesNotContain(first).containsAll(board.questionIds - first)

        app.boards.setBet(quiz.id, second, true)
        val swapped = app.boards.swap(quiz.id, second)!!
        assertThat(swapped.board!!.columns[0].squares[1].bet).isTrue()
        assertThat(swapped.board!!.questionIds).hasSize(6).doesNotContain(second)
        assertThat(swapped.removedIds).contains(second)

        assertThat(swapped.board!!.winnerChooses).isFalse()
        app.boards.setWinnerChooses(quiz.id, true)
        assertThat(app.boards.make(quiz.id, listOf("film", "science"), rows = 3, bets = 0)!!.board!!.winnerChooses).isTrue()
    }

    @Test
    fun `only the opened squares of a board count as played`() {
        val quiz = app.maker.create(brief(listOf("film")), emptyList())
        val ids = app.boards.make(quiz.id, listOf("film", "science"), rows = 3, bets = 0)!!.board!!.questionIds
        app.maker.start(quiz.id, TEAMS, Scoring.SHEETS)
        app.maker.saveGame(quiz.id, Game(teams = TEAMS, boardTurns = listOf(BoardTurn(ids[0], "a", "b", 1))))

        val fresh = app.questions.candidates(brief(), emptyList()).map { it.id }
        assertThat(fresh).doesNotContain(ids[0]).containsAll(ids.drop(1))
    }

    @Test
    fun `the names of the teams are never sent to the AI`() {
        val quiz = app.maker.create(brief(listOf("knitting"), count = 3), emptyList())
        app.maker.start(quiz.id, listOf(Team("a", "Solveig"), Team("b", "Birger")), Scoring.SHEETS)
        app.maker.fillWithAi(quiz.id)
        assertThat(ai.prompts).isNotEmpty().noneMatch { it.contains("Solveig") || it.contains("Birger") }
    }

    @Test
    fun `a single dare from an earlier version is still read`() {
        fun daresIn(json: String) = fileJson.readValue(json, Twists::class.java).dares
        assertThat(daresIn("""{"dare": "Dance"}""")).containsExactly("Dance")
        assertThat(daresIn("""{"dares": ["Dance", "Sing"]}""")).containsExactly("Dance", "Sing")
    }

    @Test
    fun `everything is still there after a restart`() {
        val quiz = app.fromStore(brief())
        app.maker.addPersonal(quiz.id) { ownQuestion("Mine?") }
        app.boards.make(quiz.id, listOf("film", "norway"), rows = 4, bets = 1)
        app.maker.setScoring(quiz.id, Scoring.SHEETS_AT_END)
        app.maker.setAnswerTime(quiz.id, 45)
        app.maker.setTwists(quiz.id, Twists(listOf(Interlude("film", InterludeKind.WHEEL)), wheelFields = listOf(WheelField.DARE), dares = listOf("Dance", "Sing"), allIn = true))
        app.maker.start(quiz.id, TEAMS, Scoring.LIVE)
        val tiebreak = Tiebreak(TiebreakMode.SHOWDOWN, listOf("a", "b"), listOf("b"), "q")
        val withOwn = app.maker.saveGame(quiz.id, Game(
            Scoring.SHEETS, TEAMS, listOf(Point("a", "q", bonus = true)), listOf(RoundPoints("b", "film", 4)), listOf(Guess("a", "q", "2.5".toBigDecimal())), listOf("q"), listOf(tiebreak),
            listOf(Spin("film", "a", WheelField.STEAL_ONE, listOf(PointChange("a", 1), PointChange("b", -1)))), listOf(Bet("a", 2, true), Bet("b", 0)),
            boardTurns = listOf(BoardTurn("q", "a", "a", -2, bet = 3)), boardStarter = "b",
            sheetMarks = listOf(SheetMark("a", "film", "q", bonus = true)),
        ))!!
        app.questions.markPlayed(quiz.questionIds)
        app.questions.update("nb-film-01") { it.copy(audit = Audit(Audit.Status.REJECTED)) }

        val restarted = App(NOW)

        assertThat(restarted.quizzes.find(quiz.id)).isEqualTo(withOwn)
        assertThat(restarted.questions.findUsable(withOwn.questionIds)).isEqualTo(app.questions.findUsable(withOwn.questionIds))
        assertThat(restarted.questions.find("nb-film-01")!!.audit.status).isEqualTo(Audit.Status.REJECTED)
        assertThat(restarted.questions.candidates(brief(), emptyList()).map { it.id }).doesNotContainAnyElementsOf(quiz.questionIds)
    }

    @Test
    fun `answers are built for each type, and nonsense is refused`() {
        assertThat(answerOf(QuestionType.TRUE_FALSE, "True", emptyList(), "", "nb")!!.correctOptionId).isEqualTo("true")
        assertThat(answerOf(QuestionType.CLOSEST_NUMBER, "24,5", emptyList(), "km", "nb")!!.number).isEqualTo(NumberAnswer("24.5".toBigDecimal(), "km"))
        assertThat(answerOf(QuestionType.WRITTEN, " Edvard Munch ", emptyList(), "", "nb", listOf("Munch", "edvard munch", " ", "munch"))!!.written)
            .isEqualTo(WrittenAnswer("Edvard Munch", listOf("Munch")))
        assertThat(answerOf(QuestionType.WRITTEN, "?", emptyList(), "", "nb")).isNull()
        assertThat(answerOf(QuestionType.CLOSEST_NUMBER, "many", emptyList(), "", "nb")).isNull()
        assertThat(answerOf(QuestionType.MULTIPLE_CHOICE, "Oslo", listOf("oslo "), "", "nb")).isNull()
        assertThat(answerOf(QuestionType.MULTIPLE_CHOICE, "Oslo", emptyList(), "", "nb")).isNull()
    }

    private inner class App(now: Instant) {
        private val clock = Clock.fixed(now, ZoneOffset.UTC)
        private val db = JdbcClient.create(
            EmbeddedDatabaseBuilder().setType(EmbeddedDatabaseType.H2).generateUniqueName(true).addScript("schema.sql").build(),
        )
        val evenings = EveningStore(dir)
        val questions = QuestionStore(db, clock, evenings, dir, repeatAfterDays = 30)
        val quizzes = QuizStore(db, dir)
        val songs = SongLibrary(ai, "w", dir)
        private val writer = QuestionWriter(questions, ai, clock, "w")
        private val checker = QuestionChecker(ai, clock, SourceRules(listOf("example.org"), emptyList()), "c")
        val maker = QuizMaker(
            quizzes, questions, writer, checker, songs, SpotifyPlayer(Path.of("no-osascript")), clock, evenings,
        )

        val boards = BoardMaker(maker, quizzes, questions)

        fun fromStore(brief: Brief) = maker.fillFromStore(maker.create(brief, emptyList()).id)!!

        fun withAi(brief: Brief) = maker.fillWithAi(maker.create(brief, emptyList()).id)!!

        fun categoriesOf(quiz: Quiz) = questions.findUsable(quiz.questionIds).map(quiz::themed).groupingBy { it.category }.eachCount()
    }

    private fun ownQuestion(text: String) = Question(
        id = "own-$text", type = QuestionType.TRUE_FALSE, language = "nb", category = "family", difficulty = Difficulty.EASY,
        audience = Audience.FAMILY, text = text, options = trueFalseOptions("nb"), correctOptionId = "true",
        explanation = "", source = Source.OWN, createdAt = NOW, personal = true,
    )

    /** Writes as many true statements as asked for, and confirms those that [accept] likes. */
    private class ScriptedAi : ClaudeGateway() {
        val prompts = mutableListOf<String>()
        var accept: (String) -> Boolean = { true }
        var type = QuestionType.TRUE_FALSE
        var failAfterChecks = Int.MAX_VALUE
        var picks: (String) -> List<QuestionWriter.Pick> = { emptyList() }

        /** What it writes, before it goes on to facts with numbers. */
        val texts = ArrayDeque<String>()
        var pages = mapOf(PAGE to "Page")
        private var written = 0

        override fun <T : Any> ask(
            model: String, prompt: String, answerType: Class<T>, effort: BetaOutputConfig.Effort, maxSearches: Int, onlySite: String?,
        ): Reply<T> = synchronized(this) {
            prompts += prompt
            val value: Any = when (answerType) {
                QuestionWriter.Selection::class.java -> QuestionWriter.Selection(emptyList(), picks(prompt))
                QuestionWriter.Drafts::class.java -> {
                    if (written > 0 && failAfterChecks < Int.MAX_VALUE) throw AiUnavailableException(AiProblem.BUSY)
                    QuestionWriter.Drafts(
                        Regex("^- (.+): (\\d+)$", RegexOption.MULTILINE).findAll(prompt).toList().flatMap { match ->
                            List(match.groupValues[2].toInt()) { draft(match.groupValues[1]) }
                        },
                    )
                }
                SongLibrary.Starts::class.java -> SongLibrary.Starts(List(4) { SongLibrary.Start(it + 1, 50) })
                SongLibrary.Links::class.java -> SongLibrary.Links(
                    pages.keys.mapIndexed { i, url -> SongLibrary.Link(i + 1, url) } +
                        SongLibrary.Link(3, "https://open.spotify.com/track/${"c".repeat(22)}"),
                )
                QuestionWriter.BonusDrafts::class.java -> {
                    val idea = Regex("idea for the bonus: (.+)").find(prompt)!!.groupValues[1]
                    QuestionWriter.BonusDrafts(List(2) { QuestionWriter.BonusDraft("$idea ${it + 1}?", "Oslo", listOf("Christiania")) })
                }
                QuestionWriter.Revisions::class.java -> QuestionWriter.Revisions(
                    Regex("^Question (\\d+): (.+)\\n(?:.+\\n)+?Comment from the quizmaster: (.+)$", RegexOption.MULTILINE)
                        .findAll(prompt).map {
                            val (number, text, comment) = it.destructured
                            val new = draft(Regex("Category: (.+)").find(it.value)!!.groupValues[1])
                            val newText = if (comment.startsWith("Same text")) text else "$comment ${new.text}"
                            QuestionWriter.Revision(number.toInt(), new.copy(text = newText))
                        }.toList(),
                )
                else -> QuestionChecker.Findings(
                    Regex("^Question (\\d+): (.+)$", RegexOption.MULTILINE).findAll(prompt).map {
                        QuestionChecker.Finding(
                            it.groupValues[1].toInt(), listOf("true"), "", listOf("Oslo", "Christiania"), accept(it.groupValues[2]), "Checked.", listOf(QuestionChecker.RatedSource(PAGE, "", true)), "",
                        )
                    }.toList(),
                )
            }
            Reply(answerType.cast(value), pages)
        }

        private fun draft(category: String) = QuestionWriter.Draft(
            category, type, texts.removeFirstOrNull() ?: "Is this fact ${++written}?", if (type == QuestionType.WRITTEN) "Oslo" else "true", emptyList(), emptyList(), "", "Why.",
            Difficulty.EASY, Audience.FAMILY, emptyList(), "", if (category == "music") "Song $written" else "", "Artist", 0,
        )
    }

    private companion object {
        val NOW: Instant = Instant.parse("2027-01-01T12:00:00Z")
        val TEAMS = listOf(Team("a", "Team A"), Team("b", "Team B", adjustment = 1))
        const val PAGE = "https://example.org/page"

        fun brief(
            categories: List<String> = listOf("music", "science", "film", "norway"),
            count: Int = 10,
            language: String = "nb",
            audience: Audience = Audience.FAMILY,
            types: List<QuestionType> = QuestionType.entries,
        ) = Brief("Test", "", categories, audience, null, language, types, count)
    }
}
