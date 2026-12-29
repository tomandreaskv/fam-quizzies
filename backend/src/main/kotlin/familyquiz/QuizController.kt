package familyquiz

import jakarta.validation.Valid
import jakarta.validation.constraints.Max
import jakarta.validation.constraints.Min
import jakarta.validation.constraints.NotBlank
import jakarta.validation.constraints.Pattern
import jakarta.validation.constraints.Size
import org.springframework.core.io.FileSystemResource
import org.springframework.core.io.Resource
import org.springframework.http.HttpStatus
import org.springframework.http.MediaType
import org.springframework.http.MediaTypeFactory
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.DeleteMapping
import org.springframework.web.bind.annotation.ExceptionHandler
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.PutMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.ResponseStatus
import org.springframework.web.bind.annotation.RestController
import org.springframework.web.server.ResponseStatusException
import java.time.Clock
import java.time.Instant
import java.util.UUID

val DEFAULT_CATEGORIES = listOf("music", "science", "film", "norway", "sport", "geography", "history", "food", "animals")

/** Questions about the guests. They come in addition to the number of questions that was asked for. */
const val FAMILY_CATEGORY = "family"

@RestController
@RequestMapping("/api")
class QuizController(
    private val maker: QuizMaker,
    private val boards: BoardMaker,
    private val writer: QuestionWriter,
    private val quizzes: QuizStore,
    private val questions: QuestionStore,
    private val templates: FamilyTemplates,
    private val audio: AudioLibrary,
    private val songs: SongLibrary,
    private val spotify: SpotifyPlayer,
    private val clock: Clock,
    private val evenings: EveningStore,
    private val aiUsage: AiUsage,
) {
    data class QuizSummary(val id: String, val title: String, val questions: List<Outline>)

    /** Just enough to draw a question in the list of quizzes. */
    data class Outline(val id: String, val type: QuestionType, val category: String, val music: Music?)

    data class QuizView(
        val id: String,
        val brief: Brief,
        val questions: List<QuestionView>,
        /** Set when a category had too few questions, and others were used to reach the number. */
        val borrowed: QuizMaker.Borrowed?,
        val filling: QuizMaker.AiJob?,
        /** The AI at work on a new question, by the id of the one it replaces. */
        val swapping: Map<String, QuizMaker.AiJob>,
        val notes: List<Note>,
        val revising: QuizMaker.AiJob?,
        val findingSongs: QuizMaker.AiJob?,
        /** Whether this computer can play songs in Spotify. */
        val spotifyAvailable: Boolean,
        val bonuses: List<Bonus>,
        val writingBonuses: Map<String, QuizMaker.AiJob>,
        val scoring: Scoring,
        val answerSeconds: Int,
        val twists: Twists,
        val spares: List<Question>,
        val board: BoardView?,
        val fillingBoard: QuizMaker.AiJob?,
        val printedSheet: String?,
        val game: Game?,
        /** How many of the questions the AI has written since the quiz was made. */
        val newFromAi: Int,
        /** Roughly what the AI has cost for the quiz, in US dollars. */
        val aiCost: Double,
    )

    /** A stored question, how often it has been played, and the names of the quizzes that use it. */
    data class StoredQuestion(val question: Question, val timesPlayed: Int, val lastPlayedAt: Instant?, val usedIn: List<String>)

    /** Two stored questions that ask nearly the same. */
    data class SamePair(val first: PairSide, val second: PairSide)

    data class PairSide(
        val question: Question,
        /** The names of the quizzes that use it. */
        val usedIn: List<String>,
    )

    /** [held] is what is stored about the categories that lack questions, and why it is not used. */
    data class BoardView(val columns: List<ColumnView>, val allowed: Set<Board.Obstacle>, val held: List<Board.Held>, val winnerChooses: Boolean)

    data class ColumnView(val category: String, val squares: List<SquareView>)

    /**
     * The question is null if the square still needs one. [resembles] is a question in the quiz itself that asks nearly
     * the same, or where one of them gives away the answer to the other.
     */
    data class SquareView(val question: QuestionView?, val bet: Boolean, val resembles: String?)

    /** The answer is included, since the first version trusts players not to look. */
    data class QuestionView(
        val question: Question,
        /** How the quiz can play the song by itself. Null if it can't, or if there is no song. */
        val player: Player?,
        val spotifyTrackId: String?,
        /** The guests who heard it another evening. */
        val heardBy: List<String>,
        /** Whether nobody has chosen where the song should start, and the AI can suggest it. */
        val needsStart: Boolean,
    )

    enum class Player { FILE, SPOTIFY }

    data class CreateRequest(@field:Valid val brief: Brief, val answers: List<Answer> = emptyList())

    data class ArrangeRequest(
        @field:NotBlank @field:Size(max = 100) val title: String,
        @field:Min(5) @field:Max(120) val clipSeconds: Int,
        @field:Size(max = 60) val questionIds: List<String>,
    )

    data class LinkRequest(@field:Size(max = 500) val link: String)

    data class SongStartRequest(@field:Min(0) @field:Max(SongLibrary.MAX_START.toLong()) val seconds: Int)

    data class CommentRequest(@field:Size(max = 500) val comment: String)

    data class BonusRequest(
        @field:Size(max = Bonus.MAX_TEXT) val text: String = "",
        @field:Size(max = 200) val answer: String = "",
    )

    data class StartRequest(
        @field:Size(max = 10) val teams: List<@Valid Team> = emptyList(),
        val scoring: Scoring = Scoring.SHEETS,
        val test: Boolean = false,
        val solo: Boolean = false,
    )

    data class GuestsRequest(@field:Size(max = 60) val guests: List<@NotBlank @Size(max = 40) String>)

    data class EveningRequest(
        @field:NotBlank val quizId: String,
        @field:Size(max = 60) val guests: List<@NotBlank @Size(max = 40) String>,
    )

    /** [groups] are the latest guest lists, so the same people can be chosen again at once. */
    data class Guests(val names: List<String>, val groups: List<GuestGroup>)

    data class GuestGroup(val title: String, val guests: List<String>)

    data class Evenings(val evenings: List<EveningView>, val notPlayed: List<QuizName>)

    data class EveningView(val id: String, val title: String, val playedAt: Instant, val guests: List<String>, val questions: Int)

    data class QuizName(val id: String, val title: String)

    data class BoardRequest(
        @field:Size(min = 2, max = 6) val categories: List<@NotBlank @Size(max = 40) String>,
        @field:Min(2) @field:Max(5) val rows: Int,
        /** How many squares are a chance to bet. */
        @field:Min(0) @field:Max(4) val bets: Int,
    )

    data class AllowRequest(val obstacles: Set<Board.Obstacle>)

    data class BetRequest(val bet: Boolean)

    data class BoardTurnsRequest(val winnerChooses: Boolean)

    data class ScoringRequest(val scoring: Scoring)

    /** Without a countdown, [seconds] is 0. */
    data class AnswerTimeRequest(@field:Min(0) @field:Max(300) val seconds: Int)

    data class PrintedRequest(@field:NotBlank @field:Size(max = 10000) val layout: String)

    /** What the quizmaster writes, for a new question or a changed one. */
    data class OwnQuestion(
        val type: QuestionType,
        @field:NotBlank @field:Size(max = 40) val category: String,
        @field:NotBlank @field:Size(max = 500) val text: String,
        /** For true or false questions, the word true or false. */
        @field:NotBlank @field:Size(max = 200) val correctAnswer: String,
        @field:Size(max = 3) val wrongAnswers: List<@Size(max = 200) String> = emptyList(),
        @field:Size(max = 20) val acceptedAnswers: List<@Size(max = 200) String> = emptyList(),
        @field:Size(max = 40) val unit: String = "",
        @field:Size(max = 1000) val explanation: String = "",
        val music: Music? = null,
    )

    data class TemplateRequest(@field:Pattern(regexp = "nb|en") val language: String, val audience: Audience)

    @GetMapping("/categories")
    fun categories(): List<String> = (DEFAULT_CATEGORIES + questions.categories()).distinct()

    /** The name is a parameter, because it may contain a slash. */
    @DeleteMapping("/categories")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun hideCategory(@RequestParam name: String) {
        if (name in DEFAULT_CATEGORIES) throw ResponseStatusException(HttpStatus.BAD_REQUEST)
        questions.hideCategory(name)
    }

    @GetMapping("/guests")
    fun guests(): Guests {
        val used = quizzes.all().map { GuestGroup(it.brief.title, it.brief.guests) } + evenings.all().map { GuestGroup(it.title, it.guests) }
        return Guests(maker.guestNames(), used.filter { it.guests.size > 1 }.distinctBy { it.guests.toSet() }.take(3))
    }

    @PutMapping("/quizzes/{id}/guests")
    fun setGuests(@PathVariable id: String, @Valid @RequestBody body: GuestsRequest) = view(maker.setGuests(id, body.guests))

    /** The evenings, and the quizzes that have none yet. */
    @GetMapping("/evenings")
    fun evenings(): Evenings {
        val all = evenings.all()
        return Evenings(
            all.map { EveningView(it.id, it.title, it.playedAt, it.guests, it.questionIds.size) },
            quizzes.all().filter { quiz -> all.none { it.quizId == quiz.id } }.map { QuizName(it.id, it.brief.title) },
        )
    }

    @PostMapping("/evenings")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun addEvening(@Valid @RequestBody body: EveningRequest) {
        found(maker.addEvening(body.quizId, body.guests))
    }

    @PutMapping("/evenings/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun setEveningGuests(@PathVariable id: String, @Valid @RequestBody body: GuestsRequest) {
        found(maker.setEveningGuests(id, body.guests))
    }

    /** It was only a test, so the questions count as not heard. */
    @DeleteMapping("/evenings/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun forgetEvening(@PathVariable id: String) = maker.forgetEvening(id)

    /** Empties the whole play history, so every question counts as new. */
    @DeleteMapping("/evenings")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun forgetEverything() = maker.forgetEverything()

    /** Not validated, because it is asked for while the quizmaster is still filling in the form. */
    @PostMapping("/stock")
    fun stock(@RequestBody brief: Brief) =
        if (brief.types.isEmpty()) QuizMaker.Stock(emptyList(), 0) else maker.stock(brief.copy(count = brief.count.coerceIn(0, 30)))

    /** Everything that is stored, also what the quizmaster wrote about the family. It stays on this computer. */
    @GetMapping("/questions")
    fun stored(): List<StoredQuestion> {
        val used = quizzes.all().map { it.brief.title to it.usedIds() }
        return questions.all().map { (q, played) ->
            StoredQuestion(q, played?.timesPlayed ?: 0, played?.lastPlayedAt, used.filter { (_, ids) -> q.id in ids }.map { (title, _) -> title })
        }
    }

    /** What the AI has cost, so the quizmaster can see what a quiz is worth. */
    @GetMapping("/ai-costs")
    fun aiCosts(): AiUsage.Report = aiUsage.report(quizzes.all()) { quiz ->
        val asked = questions.findUsable(quiz.questionIds + quiz.board?.questionIds.orEmpty())
        asked.size to asked.count(quiz::isNew)
    }

    @GetMapping("/duplicates")
    fun duplicates(): List<SamePair> {
        val all = quizzes.all()
        fun side(q: Question) = PairSide(q, all.filter { q.id in it.usedIds() }.map { it.brief.title })
        return questions.samePairs().map { (first, second) -> SamePair(side(first), side(second)) }
    }

    /** Refused while a quiz uses the question, so nothing disappears from a saved quiz. */
    @DeleteMapping("/duplicates/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun removeDuplicate(@PathVariable id: String, @RequestParam keep: String) {
        found(questions.find(id))
        found(questions.find(keep))
        if (id == keep || quizzes.all().any { id in it.usedIds() }) throw ResponseStatusException(HttpStatus.CONFLICT)
        questions.removeSame(id, keep)
    }

    @PostMapping("/duplicates/{id}/keep-both")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun keepBoth(@PathVariable id: String, @RequestParam other: String) = questions.keepBoth(id, other)

    @GetMapping("/quizzes")
    fun list() = quizzes.all().map {
        val outline = questions.findUsable(it.questionIds).map(it::themed).map { q -> Outline(q.id, q.type, q.category, q.music) }
        QuizSummary(it.id, it.brief.title, outline)
    }

    @GetMapping("/quizzes/{id}")
    fun get(@PathVariable id: String) = view(quizzes.find(id))

    @PostMapping("/follow-ups")
    fun followUps(@Valid @RequestBody brief: Brief) = writer.followUps(brief)

    @PostMapping("/quizzes")
    fun create(@Valid @RequestBody body: CreateRequest) = view(maker.create(body.brief, body.answers))

    @PostMapping("/quizzes/{id}/fill-from-store")
    fun fillFromStore(@PathVariable id: String, @RequestParam(defaultValue = "false") anyCategory: Boolean) =
        view(if (anyCategory) maker.fillFromAnyCategory(id) else maker.fillFromStore(id))

    /** Returns at once. Read the quiz again to see how far the AI has come. */
    @PostMapping("/quizzes/{id}/fill-with-ai")
    fun fillWithAi(@PathVariable id: String) = view(maker.startFillWithAi(id))

    @PutMapping("/quizzes/{id}")
    fun arrange(@PathVariable id: String, @Valid @RequestBody body: ArrangeRequest) =
        view(maker.arrange(id, body.title, body.clipSeconds, body.questionIds))

    @DeleteMapping("/quizzes/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun delete(@PathVariable id: String) = quizzes.delete(id)

    /** Returns at once, like filling with AI. A stored question is in place already. */
    @PostMapping("/quizzes/{id}/swap/{questionId}")
    fun swap(@PathVariable id: String, @PathVariable questionId: String) = view(maker.startSwap(id, questionId))

    /** Starts from the beginning, and marks the questions as played, so they are not suggested again soon. */
    @PostMapping("/quizzes/{id}/start")
    fun start(@PathVariable id: String, @Valid @RequestBody body: StartRequest) = view(maker.start(id, body.teams, body.scoring, body.test, body.solo))

    @PutMapping("/quizzes/{id}/scoring")
    fun setScoring(@PathVariable id: String, @RequestBody body: ScoringRequest) = view(maker.setScoring(id, body.scoring))

    @PutMapping("/quizzes/{id}/answer-time")
    fun setAnswerTime(@PathVariable id: String, @Valid @RequestBody body: AnswerTimeRequest) = view(maker.setAnswerTime(id, body.seconds))

    @PutMapping("/quizzes/{id}/twists")
    fun setTwists(@PathVariable id: String, @Valid @RequestBody twists: Twists) = view(maker.setTwists(id, twists))

    @PutMapping("/quizzes/{id}/printed-sheet")
    fun sheetPrinted(@PathVariable id: String, @Valid @RequestBody body: PrintedRequest) =
        view(maker.sheetPrinted(id, body.layout))

    @PutMapping("/quizzes/{id}/game")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun saveGame(@PathVariable id: String, @Valid @RequestBody game: Game) {
        found(maker.saveGame(id, game))
    }

    @PutMapping("/quizzes/{id}/bonuses/{questionId}")
    fun addBonus(@PathVariable id: String, @PathVariable questionId: String, @Valid @RequestBody body: BonusRequest) =
        view(maker.writeOwnBonus(id, questionId, body.text.trim(), body.answer.trim()))

    @DeleteMapping("/quizzes/{id}/bonuses/{questionId}")
    fun removeBonus(@PathVariable id: String, @PathVariable questionId: String) =
        view(maker.removeBonus(id, questionId))

    /** Returns at once, like filling with AI. The text that is saved is the idea to work from. */
    @PostMapping("/quizzes/{id}/bonuses/{questionId}/write")
    fun writeBonus(@PathVariable id: String, @PathVariable questionId: String) = view(maker.startWriteBonus(id, questionId))

    @PostMapping("/quizzes/{id}/bonuses/{questionId}/accept")
    fun acceptBonus(@PathVariable id: String, @PathVariable questionId: String) = view(maker.acceptBonus(id, questionId))

    @PostMapping("/quizzes/{id}/bonuses/{questionId}/refuse")
    fun refuseBonus(@PathVariable id: String, @PathVariable questionId: String) = view(maker.refuseBonus(id, questionId))

    @PostMapping("/quizzes/{id}/spares")
    fun fillSpares(@PathVariable id: String) = view(maker.fillSpares(id))

    @DeleteMapping("/quizzes/{id}/spares/{questionId}")
    fun removeSpare(@PathVariable id: String, @PathVariable questionId: String) = view(maker.removeSpare(id, questionId))

    @PutMapping("/quizzes/{id}/board")
    fun makeBoard(@PathVariable id: String, @Valid @RequestBody body: BoardRequest) =
        view(boards.make(id, body.categories, body.rows, body.bets))

    @DeleteMapping("/quizzes/{id}/board")
    fun removeBoard(@PathVariable id: String) = view(boards.remove(id))

    /** Lets questions be used that are held back to be on the safe side, such as those that were played recently. */
    @PutMapping("/quizzes/{id}/board/allowed")
    fun allowOnBoard(@PathVariable id: String, @RequestBody body: AllowRequest) = view(boards.allow(id, body.obstacles))

    @PostMapping("/quizzes/{id}/board/fill-from-store")
    fun fillBoardFromStore(@PathVariable id: String) = view(boards.fillFromStore(id))

    /** Returns at once, like filling the quiz with AI. */
    @PostMapping("/quizzes/{id}/board/fill-with-ai")
    fun fillBoardWithAi(@PathVariable id: String) = view(boards.startFillWithAi(id))

    @PostMapping("/quizzes/{id}/board/swap/{questionId}")
    fun swapOnBoard(@PathVariable id: String, @PathVariable questionId: String) = view(boards.startSwap(id, questionId))

    @PutMapping("/quizzes/{id}/board/bets/{questionId}")
    fun setBet(@PathVariable id: String, @PathVariable questionId: String, @RequestBody body: BetRequest) =
        view(boards.setBet(id, questionId, body.bet))

    @PutMapping("/quizzes/{id}/board/turns")
    fun setBoardTurns(@PathVariable id: String, @RequestBody body: BoardTurnsRequest) =
        view(boards.setWinnerChooses(id, body.winnerChooses))

    @PostMapping("/quizzes/{id}/questions")
    fun addOwn(@PathVariable id: String, @Valid @RequestBody body: OwnQuestion) = view(
        maker.addPersonal(id) { brief ->
            apply(
                body,
                Question(
                    id = UUID.randomUUID().toString(), type = body.type, language = brief.language, category = "",
                    difficulty = brief.difficulty ?: Difficulty.MEDIUM, audience = brief.audience, text = "",
                    explanation = "", source = Source.OWN, createdAt = clock.instant(), personal = true,
                ),
            )
        },
    )

    @PutMapping("/quizzes/{id}/questions/{questionId}")
    fun edit(@PathVariable id: String, @PathVariable questionId: String, @Valid @RequestBody body: OwnQuestion) =
        view(maker.edit(id, questionId) { apply(body, it) })

    @PutMapping("/quizzes/{id}/comments/{questionId}")
    fun comment(@PathVariable id: String, @PathVariable questionId: String, @Valid @RequestBody body: CommentRequest) =
        view(maker.comment(id, questionId, body.comment.trim()))

    /** Returns at once, like filling with AI. */
    @PostMapping("/quizzes/{id}/revise")
    fun revise(@PathVariable id: String) = view(maker.startRevise(id))

    @PostMapping("/quizzes/{id}/comments/{questionId}/accept")
    fun acceptProposal(@PathVariable id: String, @PathVariable questionId: String) =
        view(maker.acceptProposal(id, questionId))

    @GetMapping("/family-templates")
    fun templates(@RequestParam language: String) = templates.all(language)

    @PostMapping("/family-templates")
    fun newTemplates(@Valid @RequestBody body: TemplateRequest) = templates.suggestNew(body.language, body.audience)

    /** Takes a wrong question out of every quiz, for good. */
    @PostMapping("/questions/{id}/reject")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun reject(@PathVariable id: String) {
        questions.update(id) {
            it.copy(audit = it.audit.copy(status = Audit.Status.REJECTED, note = "Reported as wrong by the quizmaster"))
        }
    }

    @GetMapping("/questions/{id}/audio")
    fun audio(@PathVariable id: String): ResponseEntity<Resource> {
        val path = questions.find(id)?.music?.let(audio::find) ?: return ResponseEntity.notFound().build()
        val file = FileSystemResource(path)
        val type = MediaTypeFactory.getMediaType(file).orElse(MediaType.APPLICATION_OCTET_STREAM)
        return ResponseEntity.ok().contentType(type).body(file)
    }

    @PutMapping("/questions/{id}/spotify-track")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun linkSong(@PathVariable id: String, @Valid @RequestBody body: LinkRequest) {
        val song = found(questions.find(id)?.music)
        songs.saveTrack(song, SongLibrary.trackIdOf(body.link) ?: throw ResponseStatusException(HttpStatus.BAD_REQUEST))
    }

    @PostMapping("/quizzes/{id}/find-songs")
    fun findSongs(@PathVariable id: String) = view(maker.startFindSongs(id))

    @PostMapping("/questions/{id}/spotify-play")
    fun playInSpotify(@PathVariable id: String, @RequestParam from: Int): SpotifyPlayer.Playing =
        spotify.play(found(questions.find(id)?.music?.let(songs::trackId)), from)

    @PutMapping("/questions/{id}/song-start")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun startSong(@PathVariable id: String, @Valid @RequestBody body: SongStartRequest) =
        songs.saveStart(found(questions.find(id)?.music), body.seconds)

    @PostMapping("/spotify-pause")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun pauseSpotify() = spotify.pause()

    @ExceptionHandler(SpotifyException::class)
    @ResponseStatus(HttpStatus.SERVICE_UNAVAILABLE)
    fun spotifyFailed(e: SpotifyException) = mapOf("problem" to e.problem)

    @ExceptionHandler(AiUnavailableException::class)
    @ResponseStatus(HttpStatus.SERVICE_UNAVAILABLE)
    fun aiUnavailable(e: AiUnavailableException) = mapOf("problem" to e.problem)

    private fun apply(body: OwnQuestion, q: Question): Question {
        val answer = answerOf(
            body.type, body.correctAnswer, body.wrongAnswers.filter { it.isNotBlank() }, body.unit, q.language, body.acceptedAnswers,
        ) ?: throw ResponseStatusException(HttpStatus.BAD_REQUEST)
        return q.copy(
            type = body.type,
            category = body.category.trim().lowercase(),
            text = body.text.trim(),
            options = answer.options,
            correctOptionId = answer.correctOptionId,
            number = answer.number,
            written = answer.written,
            explanation = body.explanation.trim(),
            music = body.music,
        )
    }

    private fun view(quiz: Quiz?): QuizView = found(quiz).let {
        val usable = questions.findUsable(it.questionIds).map(it::themed)
        val heard = evenings.heardBy(it.brief.guests, exceptId = maker.currentEvening(it)?.id)
        fun view(q: Question) = view(q, heard[q.id].orEmpty())
        val notes = it.notes.filter { note -> usable.any { q -> q.id == note.questionId } }
        QuizView(
            it.id, it.brief, usable.map(::view), maker.borrowed(it), maker.filling(it.id), maker.swapping(it.id) + boards.swapping(it.id), notes, maker.revising(it.id),
            maker.findingSongs(it.id), spotify.available,
            it.bonuses, maker.writingBonuses(it.id), it.scoring, it.answerSeconds, it.twists, questions.findUsable(it.spareIds), it.board?.let { board -> view(board, maker.boardClashes(it), boards.held(it), ::view) },
            boards.filling(it.id), it.printedSheet, it.game,
            usable.count(it::isNew),
            it.aiCost,
        )
    }

    private fun view(board: Board, clashes: Map<String, Question>, held: List<Board.Held>, view: (Question) -> QuestionView): BoardView {
        val usable = questions.findUsable(board.questionIds).associateBy { it.id }
        return BoardView(
            board.columns.map { column ->
                ColumnView(column.category, column.squares.map { SquareView(usable[it.questionId]?.copy(category = column.category)?.let(view), it.bet, clashes[it.questionId]?.text) })
            },
            board.allowed, held, board.winnerChooses,
        )
    }

    private fun view(q: Question, heardBy: List<String>): QuestionView {
        val trackId = q.music?.let(songs::trackId)
        val player = when {
            q.music?.let(audio::find) != null -> Player.FILE
            trackId != null && spotify.available -> Player.SPOTIFY
            else -> null
        }
        val shown = q.copy(music = q.music?.let { it.copy(startSeconds = songs.startSeconds(it)) })
        return QuestionView(shown, player, trackId, heardBy, songs.needsStart(q))
    }

    private fun <T : Any> found(value: T?): T = value ?: throw ResponseStatusException(HttpStatus.NOT_FOUND)
}
