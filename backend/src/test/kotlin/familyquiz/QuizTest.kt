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
        val brief = brief(listOf("norway"), count = 30)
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
        val quiz = app.withAi(brief(listOf("football"), count = 3))

        val questions = app.questions.findUsable(quiz.questionIds)
        assertThat(questions).hasSize(3).allMatch { it.audit.status == Audit.Status.VERIFIED }
        assertThat(questions).noneMatch { it.text.contains("fact 1?") }
    }

    @Test
    fun `what is done is kept when the AI fails half way`() {
        ai.failAfterChecks = 1
        val quiz = app.maker.create(brief(listOf("football"), count = 12), emptyList())

        assertThatThrownBy { app.maker.fillWithAi(quiz.id) }.isInstanceOf(AiUnavailableException::class.java)
        assertThat(app.quizzes.find(quiz.id)!!.questionIds).hasSize(9)
    }

    @Test
    fun `family questions stay out of the shared file and out of every AI prompt`() {
        val quiz = app.maker.create(brief(listOf("norway"), count = 2), emptyList())
        app.maker.addPersonal(quiz.id) { ownQuestion("Who lost Grandma Solveig's ring?") }
        val bundled = app.maker.fillFromStore(quiz.id)!!.questionIds.last()
        app.maker.edit(quiz.id, bundled) { it.copy(text = "Has Uncle Birger climbed it?") }
        app.withAi(brief(listOf("norway", "family", "football"), count = 30))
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
    fun `a comment gives a checked proposal, and the quiz changes only when it is accepted`() {
        val quiz = app.withAi(brief(listOf("football"), count = 3))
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
        val quiz = app.withAi(brief(listOf("football"), count = 1))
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
    fun `the names of the teams are never sent to the AI`() {
        val quiz = app.maker.create(brief(listOf("football"), count = 3), emptyList())
        app.maker.start(quiz.id, listOf(Team("a", "Solveig"), Team("b", "Birger")), Scoring.SHEETS)
        app.maker.fillWithAi(quiz.id)
        assertThat(ai.prompts).isNotEmpty().noneMatch { it.contains("Solveig") || it.contains("Birger") }
    }

    @Test
    fun `everything is still there after a restart`() {
        val quiz = app.fromStore(brief())
        app.maker.addPersonal(quiz.id) { ownQuestion("Mine?") }
        app.maker.setTwists(quiz.id, Twists(listOf(Interlude("film", InterludeKind.WHEEL)), wheelFields = listOf(WheelField.DARE), dare = "Dance", allIn = true))
        app.maker.start(quiz.id, TEAMS, Scoring.LIVE)
        val tiebreak = Tiebreak(TiebreakMode.SHOWDOWN, listOf("a", "b"), listOf("b"), "q")
        val withOwn = app.maker.saveGame(quiz.id, Game(
            Scoring.SHEETS, TEAMS, listOf(Point("a", "q", bonus = true)), listOf(RoundPoints("b", "film", 4)), listOf(Guess("a", "q", "2.5".toBigDecimal())), listOf("q"), listOf(tiebreak),
            listOf(Spin("film", "a", WheelField.STEAL_ONE, listOf(PointChange("a", 1), PointChange("b", -1)))), listOf(Bet("a", 2, true), Bet("b", 0)),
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
        val questions = QuestionStore(db, clock, dir, repeatAfterDays = 30)
        val quizzes = QuizStore(db, dir)
        val songs = SongLibrary(ai, "w", dir)
        val maker = QuizMaker(
            quizzes, questions, QuestionWriter(questions, ai, clock, "w"),
            QuestionChecker(ai, clock, SourceRules(listOf("example.org"), emptyList()), "c"),
            songs, SpotifyPlayer(Path.of("no-osascript")), clock,
        )

        fun fromStore(brief: Brief) = maker.fillFromStore(maker.create(brief, emptyList()).id)!!

        fun withAi(brief: Brief) = maker.fillWithAi(maker.create(brief, emptyList()).id)!!

        fun categoriesOf(quiz: Quiz) = questions.findUsable(quiz.questionIds).groupingBy { it.category }.eachCount()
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
        var failAfterChecks = Int.MAX_VALUE
        var pages = mapOf(PAGE to "Page")
        private var written = 0

        override fun <T : Any> ask(
            model: String, prompt: String, answerType: Class<T>, effort: BetaOutputConfig.Effort, maxSearches: Int, onlySite: String?,
        ): Reply<T> = synchronized(this) {
            prompts += prompt
            val value: Any = when (answerType) {
                QuestionWriter.Selection::class.java -> QuestionWriter.Selection(emptyList())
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
            category, QuestionType.TRUE_FALSE, "Is this fact ${++written}?", "true", emptyList(), emptyList(), "", "Why.",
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
