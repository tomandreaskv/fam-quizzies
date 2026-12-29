package familyquiz

import org.slf4j.LoggerFactory
import org.springframework.stereotype.Service
import java.time.Clock
import java.time.Duration
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap

/** Builds and changes saved quizzes. Playing one needs no AI. */
@Service
class QuizMaker(
    private val quizzes: QuizStore,
    private val questions: QuestionStore,
    private val writer: QuestionWriter,
    private val checker: QuestionChecker,
    private val songs: SongLibrary,
    private val spotify: SpotifyPlayer,
    private val clock: Clock,
    private val evenings: EveningStore,
) {
    /** What the AI is doing now. The screens have a text for each, in every language. */
    enum class AiStep { CHOOSING, WRITING, CHECKING }

    /** How it goes with a longer AI job. A [problem] means that it stopped early. */
    data class AiJob(val running: Boolean, val problem: AiProblem? = null, val step: AiStep? = null)

    /**
     * How many questions a quiz can get from the store. [playedRecently] more would be there without the repeat period.
     * [heard] is null if the brief has no guests.
     */
    data class Stock(val categories: List<Category>, val playedRecently: Int, val heard: QuestionStore.Heard? = null) {
        /** [available] is how many it could get at most, if the others left the ones they share. */
        data class Category(val category: String, val wanted: Int, val stored: Int, val available: Int)
    }

    private val log = LoggerFactory.getLogger(javaClass)
    private val fillings = ConcurrentHashMap<String, AiJob>()
    private val revisions = ConcurrentHashMap<String, AiJob>()
    private val songSearches = ConcurrentHashMap<String, AiJob>()

    /** By the id of the quiz and of the question, so several bonuses can be written at the same time. */
    private val bonusJobs = ConcurrentHashMap<Pair<String, String>, AiJob>()

    /** By the id of the quiz and of the question that is replaced. */
    private val swaps = ConcurrentHashMap<Pair<String, String>, AiJob>()

    fun filling(id: String): AiJob? = fillings[id]

    /** By the id of the question that is replaced. */
    fun swapping(id: String): Map<String, AiJob> = swaps.ofQuiz(id)

    fun revising(id: String): AiJob? = revisions[id]

    /** By the id of the question. */
    fun writingBonuses(id: String): Map<String, AiJob> = bonusJobs.ofQuiz(id)

    fun findingSongs(id: String): AiJob? = songSearches[id]

    /** Prepares the songs too, so the quizmaster does not have to ask for it. */
    fun startFillWithAi(id: String): Quiz? = runJob("Fill with AI", fillings, id, id) { report ->
        fillWithAi(id, report).also { startFindSongs(id) }
    }

    /**
     * Finds where to start each song, and its Spotify track if Spotify can play here. Leaves out personal questions,
     * since nothing from those is sent to the AI.
     */
    fun startFindSongs(id: String): Quiz? = runJob("Find songs", songSearches, id, id) {
        quizzes.find(id)?.also { quiz ->
            val shared = questions.findUsable(quiz.questionIds + quiz.board?.questionIds.orEmpty()).filter { !it.personal }
            songs.findMissingStarts(shared)
            if (spotify.available) songs.findMissingTracks(shared.mapNotNull { it.music })
        }
    }

    fun startRevise(id: String): Quiz? = runJob("Revise", revisions, id, id) { report -> revise(id, report) }

    /**
     * Runs the job in the background, because it can take longer than a browser waits for an answer. The job reports
     * each step, so the quizmaster can see what is going on.
     */
    fun <K : Any> runJob(name: String, jobs: ConcurrentHashMap<K, AiJob>, key: K, id: String, job: (report: (AiStep) -> Unit) -> Quiz?): Quiz? {
        val quiz = quizzes.find(id) ?: return null
        val before = jobs.put(key, AiJob(running = true))
        if (before?.running == true) return quiz
        val work = withRequestId {
            val start = System.nanoTime()
            log.info("{} started in the background for quiz {}", name, id)
            val problem = try {
                AiCost.track(id, { dollars -> quizzes.update(id) { it.copy(aiCost = it.aiCost + dollars) } }) {
                    job { step -> jobs[key] = AiJob(running = true, step = step) }
                }
                log.info("{} finished for quiz {} in {} ms", name, id, millisSince(start))
                null
            } catch (e: AiUnavailableException) {
                log.warn("{} stopped for quiz {} after {} ms: {}", name, id, millisSince(start), e.problem)
                e.problem
            } catch (e: Exception) {
                log.error("{} failed for quiz {} after {} ms", name, id, millisSince(start), e)
                AiProblem.NO_ANSWER
            }
            jobs[key] = AiJob(running = false, problem)
        }
        Thread.startVirtualThread(work)
        return quiz
    }

    /** Saves an empty quiz. It is filled in a second step, so nothing the quizmaster typed is lost if the AI fails. */
    fun create(brief: Brief, answers: List<Answer>): Quiz {
        val canonical = brief.canonical()
        questions.showCategories(canonical.categories)
        return quizzes.add(
            Quiz(
                UUID.randomUUID().toString(), canonical.copy(guests = sameSpelling(brief.guests)), answers,
                createdAt = clock.instant(),
            ),
        )
    }

    /** What the guests are asked in the quiz itself. A bonus counts together with the question it belongs to. */
    fun askedIn(quiz: Quiz): List<Question> {
        val usable = questions.findUsable(quiz.questionIds)
        val bonuses = quiz.bonuses.mapNotNull { bonus ->
            val main = usable.find { it.id == bonus.questionId }?.takeIf { bonus.text.isNotBlank() } ?: return@mapNotNull null
            main.copy(
                id = "bonus-${main.id}", type = QuestionType.WRITTEN, text = "${main.text} ${correctText(main)}. ${bonus.text}",
                options = emptyList(), correctOptionId = null, number = null, written = bonus.answer,
            )
        }
        return usable + bonuses
    }

    private fun onBoard(quiz: Quiz): List<Question> = questions.findUsable(quiz.board?.questionIds.orEmpty())

    /** Stored questions that the quiz itself can't get, also because they are too like one on the board. */
    fun takenForQuiz(quiz: Quiz): Set<String> = quiz.takenIds().toSet() + questions.clashingIds(onBoard(quiz))

    /**
     * What will be asked, or has been, that evening. The questions kept for a tie-break are not in it until they are
     * shown, because the quiz finds new ones when it starts.
     */
    fun inUse(quiz: Quiz): List<Question> =
        askedIn(quiz) + onBoard(quiz) + questions.findUsable(quiz.game?.usedSpareIds.orEmpty())

    /** Takes out those kept for a tie-break that are the same as [chosen], or too like them. */
    fun withoutSpares(quiz: Quiz, chosen: List<Question>): Quiz {
        val clashing = questions.clashingIds(chosen) - quiz.game?.usedSpareIds.orEmpty().toSet()
        return quiz.copy(spareIds = quiz.spareIds.filter { it !in clashing })
    }

    /** Stored questions that the board can't get, also because they are too like another one that evening. */
    fun takenForBoard(quiz: Quiz): Set<String> =
        quiz.takenIds().toSet() + questions.clashingIds(askedIn(quiz) + onBoard(quiz) + questions.findUsable(quiz.spareIds))

    /** The squares that are too like something in the quiz itself, which happens when either is changed by hand. */
    fun boardClashes(quiz: Quiz): Map<String, Question> = questions.clashes(onBoard(quiz), askedIn(quiz))

    /**
     * Adds stored questions until the quiz has as many as asked for, or there are no more that fit. If one of the
     * categories runs out, the others give more.
     */
    fun fillFromStore(id: String): Quiz? {
        val quiz = quizzes.find(id) ?: return null
        val candidates = questions.candidates(quiz.brief, takenForQuiz(quiz), quiz.answers)
        val filled = append(id, candidates.upTo(needed(quiz))) ?: return null
        return fillFrom(filled, quiz.brief.categories)
    }

    /** For when the categories of the quiz do not have enough stored questions together, and the AI can't write more. */
    fun fillFromAnyCategory(id: String): Quiz? {
        val quiz = fillFromStore(id) ?: return null
        return fillFrom(quiz, (quiz.brief.categories + DEFAULT_CATEGORIES + questions.categories()).distinct())
    }

    /** Fills what is still missing, whichever of the [categories] it comes from. */
    private fun fillFrom(quiz: Quiz, categories: List<String>): Quiz? {
        val missing = needed(quiz).values.sum()
        if (missing == 0) return quiz
        val candidates = questions.candidates(quiz.brief.copy(categories = categories), takenForQuiz(quiz), quiz.answers)
        return append(quiz.id, candidates.distinctBy { it.id }.take(missing))
    }

    /** Where a full quiz got fewer questions than the quizmaster chose, and which categories the rest came from. */
    fun borrowed(quiz: Quiz): Borrowed? {
        if (needed(quiz).values.sum() > 0) return null
        val split = quiz.brief.split()
        val have = questions.findUsable(quiz.questionIds).map(quiz::themed).map { it.category }
            .filter { it != FAMILY_CATEGORY }.groupingBy { it }.eachCount()
        val short = split.filter { (category, n) -> (have[category] ?: 0) < n }.map { (category, n) -> Borrowed.Short(category, have[category] ?: 0, n) }
        val from = have.filter { (category, n) -> n > (split[category] ?: 0) }.keys.toList()
        return if (short.isEmpty() || from.isEmpty()) null else Borrowed(short, from)
    }

    data class Borrowed(val short: List<Short>, val from: List<String>) {
        data class Short(val category: String, val have: Int, val wanted: Int)
    }

    /** What a quiz with this brief can get from the store, in the order of the categories. */
    fun stock(form: Brief): Stock {
        val brief = form.canonical()
        val categories = brief.categories
        val wanted = brief.split()
        val fromStore = when (brief.reuse) {
            Reuse.UNPLAYED, Reuse.PLAYED_TOO -> wanted
            Reuse.HALF -> brief.split(brief.count / 2)
            Reuse.NONE -> emptyMap()
        }
        fun stored(reuse: Reuse) =
            questions.candidates(brief.copy(reuse = reuse), emptyList()).upTo(fromStore).groupingBy { it.category }.eachCount()

        val stored = stored(brief.reuse)
        val available = questions.candidates(brief, emptyList()).groupingBy { it.category }.eachCount()
        val alsoPlayed = if (brief.reuse == Reuse.UNPLAYED && brief.guests.isEmpty()) stored(Reuse.PLAYED_TOO) else stored
        return Stock(
            categories.map { Stock.Category(it, wanted.getValue(it), stored[it] ?: 0, available[it] ?: 0) },
            alsoPlayed.values.sum() - stored.values.sum(),
            if (brief.guests.isEmpty()) null else questions.heard(brief),
        )
    }

    /**
     * Finds stored questions, so that the AI writes only the rest. The AI is asked to choose among them if it knows
     * something about the people, or if there may be some about an own theme under another category.
     */
    fun chooseStored(brief: Brief, answers: List<Answer>, takenIds: Collection<String>, needed: Map<String, Int>): List<Question> {
        if (brief.reuse == Reuse.NONE || needed.values.sum() == 0) return emptyList()
        val candidates = questions.candidates(brief, takenIds, answers)
        val enough = candidates.upTo(needed)
        val short = needed.filter { (category, n) -> category !in DEFAULT_CATEGORIES && enough.count { it.category == category } < n }
        val others = if (short.isEmpty()) emptyList() else questions.others(brief, takenIds, answers)
        val knowsThePeople = brief.occasion.isNotBlank() || answers.any { it.answer.isNotBlank() }
        if (others.isEmpty() && !knowsThePeople) return enough
        return writer.select(brief, answers, candidates, others, needed)
            .also { log.info("{} stored questions chosen, and {} were wanted", it.size, needed.values.sum()) }
    }

    /**
     * Lets the AI choose stored questions that suit the crowd, then writes and checks new ones for the rest. Each
     * round is saved, so a failure on the way keeps what is done.
     */
    fun fillWithAi(id: String, report: (AiStep) -> Unit = {}): Quiz? {
        var quiz = quizzes.find(id) ?: return null
        if (needed(quiz).values.sum() == 0) return quiz
        report(AiStep.CHOOSING)
        quiz = append(id, chooseStored(quiz.brief, quiz.answers, takenForQuiz(quiz), neededFromStore(quiz))) ?: return null

        val pile = Pile()
        val maxRounds = Math.ceilDiv(needed(quiz).values.sum(), WRITE_AT_ONCE) + EXTRA_ROUNDS
        for (round in 1..maxRounds) {
            val needed = needed(quiz)
            if (needed.values.sum() == 0) break
            val stored = writeAndCheck(quiz.brief, quiz.answers, portion(needed), pile, report)
            log.info("Round {}: {} new questions stored, {} written ones are left", round, stored.size, pile.waiting.size)
            val taken = takenForQuiz(quizzes.find(id) ?: return null)
            val fits = stored.filter { it.id !in taken }
            quiz = append(id, fits.upTo(needed)) ?: return null
        }
        if (quiz.questionIds.isEmpty()) throw AiUnavailableException(AiProblem.NONE_PASSED)
        return quiz
    }

    /** What the AI has written so far in one job. */
    class Pile {
        /** Not checked yet. */
        var waiting = emptyList<Question>()
        val rejected = mutableListOf<Question>()
    }

    /**
     * Stores new questions that have passed the check, at most [wanted] in each category. The AI writes a spare in each
     * category, since that costs little. The check costs the most, so a spare waits in the [pile] until it is needed.
     */
    fun writeAndCheck(
        brief: Brief, answers: List<Answer>, wanted: Map<String, Int>, pile: Pile, report: (AiStep) -> Unit,
    ): List<Question> {
        val have = pile.waiting.upTo(wanted).groupingBy { it.category }.eachCount()
        val short = wanted.mapValues { (category, n) -> n - (have[category] ?: 0) }.filterValues { it > 0 }
        if (short.isNotEmpty()) {
            report(AiStep.WRITING)
            val written = writer.write(brief, answers, short.mapValues { it.value + 1 }, pile.rejected + pile.waiting)
            pile.waiting = questions.withoutKnown(pile.waiting + written)
            pile.rejected += written - pile.waiting.toSet()
        }
        report(AiStep.CHECKING)
        val batch = pile.waiting.upTo(wanted)
        pile.waiting -= batch.toSet()
        val stored = questions.addNew(checker.check(batch))
        pile.rejected += batch.filter { q -> stored.none { it.id == q.id } }
        return stored
    }

    /** Puts a stored question in the same place at once if one fits. Otherwise the AI writes one in the background. */
    fun startSwap(id: String, questionId: String): Quiz? =
        swapFromStore(id, questionId) ?: runJob("Swap question", swaps, id to questionId, id) { swap(id, questionId, it) }

    /** Puts another question of the same category in the same place. The AI writes one if no stored question fits. */
    fun swap(id: String, questionId: String, report: (AiStep) -> Unit = {}): Quiz? {
        swapFromStore(id, questionId)?.let { return it }
        val quiz = quizzes.find(id) ?: return null
        val old = questions.find(questionId)?.takeIf { !it.personal }?.let(quiz::themed) ?: return null
        val brief = quiz.brief.copy(categories = listOf(old.category))
        return replace(id, questionId, writeForSwap(brief, quiz.answers, old, report) { takenForQuiz(quizzes.find(id) ?: quiz) })
    }

    /** One at a time, so two swaps never choose the same question. Returns null if no stored question fits. */
    @Synchronized
    private fun swapFromStore(id: String, questionId: String): Quiz? {
        val quiz = quizzes.find(id)?.takeIf { questionId in it.questionIds } ?: return null
        val old = questions.find(questionId)?.takeIf { !it.personal }?.let(quiz::themed) ?: return null
        val found = questions.candidates(quiz.brief.copy(categories = listOf(old.category)), takenForQuiz(quiz), quiz.answers).firstOrNull()
        return found?.let { replace(id, questionId, it) }
    }

    /** Adds a question the quizmaster wrote, or returns null if there is no such quiz. */
    fun addPersonal(id: String, write: (Brief) -> Question): Quiz? {
        val quiz = quizzes.find(id) ?: return null
        return append(id, questions.addNew(listOf(write(quiz.brief))))
    }

    /**
     * Changes a question. The quizmaster's own are changed in place. Any other is kept as it was, and this quiz gets
     * a personal copy, because the new text may be about the guests and has not been checked.
     */
    fun edit(id: String, questionId: String, change: (Question) -> Question): Quiz? {
        val quiz = quizzes.find(id)?.takeIf { questionId in it.questionIds } ?: return null
        val old = questions.find(questionId) ?: return null
        if (old.personal) {
            questions.update(questionId, change)
            return comment(id, questionId, "")
        }
        val copy = change(old).copy(
            id = UUID.randomUUID().toString(), translationOf = null, personal = true, source = Source.OWN,
            createdAt = clock.instant(), audit = Audit(),
        )
        val added = questions.addNew(listOf(copy)).firstOrNull() ?: return quiz
        return replace(id, questionId, added, keepBonus = true)
    }

    /** Saves what the quizmaster wants changed. An empty comment removes it, with any proposal from the AI. */
    fun comment(id: String, questionId: String, comment: String): Quiz? = quizzes.update(id) { q ->
        val before = q.notes.find { it.questionId == questionId }
        when {
            comment == before?.comment || questionId !in q.questionIds -> q
            comment.isBlank() -> q.withoutNote(questionId)
            else -> q.withoutNote(questionId).let { it.copy(notes = it.notes + Note(questionId, comment)) }
        }
    }

    /**
     * Lets the AI change the questions that have a comment, and checks the new versions like any other question. The
     * quiz stays as it is until the quizmaster accepts them. Comments on personal questions are never sent.
     */
    fun revise(id: String, report: (AiStep) -> Unit = {}): Quiz? {
        val quiz = quizzes.find(id) ?: return null
        val comments = quiz.notes.filter { it.proposal == null && it.questionId in quiz.questionIds }
            .mapNotNull { note -> questions.find(note.questionId)?.takeIf { !it.personal }?.let { it to note.comment } }
        for (batch in comments.chunked(WRITE_AT_ONCE)) {
            report(AiStep.WRITING)
            val written = writer.revise(quiz.brief, quiz.answers, batch)
            report(AiStep.CHECKING)
            val passed = checker.check(written.values.toList()).associateBy { it.id }
            val board = onBoard(quizzes.find(id) ?: return null)
            val results = batch.associate { (old, comment) ->
                val proposal = written[old.id]?.let { passed[it.id] }
                    ?.takeIf { new -> questions.sameAs(new, exceptId = old.id) == null && questions.clashes(listOf(new), board).isEmpty() }
                Note(old.id, comment) to Note(old.id, comment, proposal, failed = proposal == null)
            }
            log.info("{} comments sent, {} new versions passed the check", batch.size, results.values.count { !it.failed })
            // A comment that was changed in the meantime no longer matches, and waits for the next time.
            quizzes.update(id) { q -> q.copy(notes = q.notes.map { results[it.copy(failed = false)] ?: it }) }
        }
        return quizzes.find(id)
    }

    fun acceptProposal(id: String, questionId: String): Quiz? {
        val quiz = quizzes.find(id) ?: return null
        val proposal = quiz.notes.find { it.questionId == questionId }?.proposal ?: return quiz
        val usedElsewhere = quizzes.all().any { it.id != id && questionId in it.usedIds() }
        val stored = questions.addRevision(questionId, proposal, keepOld = usedElsewhere) ?: return quiz
        if (stored.id == questionId) return comment(id, questionId, "")
        val category = quiz.themes[questionId] ?: stored.category
        return replace(id, questionId, stored.copy(category = category), keepBonus = true)
    }

    /** Marks a question as a chance of extra points. What the AI confirmed no longer counts if the text is changed. */
    fun writeOwnBonus(id: String, questionId: String, text: String, answer: String): Quiz? {
        val before = quizzes.find(id)?.bonuses?.find { it.questionId == questionId }
        if (before != null && before.text == text && before.answer?.text.orEmpty() == answer) return quizzes.find(id)
        val written = if (answer.isEmpty()) null else WrittenAnswer(answer)
        return setBonus(id, questionId, Bonus(questionId, text, written))
    }

    fun removeBonus(id: String, questionId: String): Quiz? = setBonus(id, questionId, null)

    /** Lets the AI write and check a bonus question. Never for a personal question, since nothing from it is sent. */
    fun startWriteBonus(id: String, questionId: String): Quiz? {
        if (questions.find(questionId)?.personal != false) return quizzes.find(id)
        return runJob("Write bonus", bonusJobs, id to questionId, id) { proposeBonus(id, questionId, it) }
    }

    fun proposeBonus(id: String, questionId: String, report: (AiStep) -> Unit = {}): Quiz? {
        val quiz = quizzes.find(id) ?: return null
        val main = questions.find(questionId)?.takeIf { !it.personal } ?: return quiz
        val bonus = quiz.bonuses.find { it.questionId == questionId } ?: return quiz
        report(AiStep.WRITING)
        val written = writer.writeBonus(quiz.brief, quiz.answers, main, bonus.text)
        report(AiStep.CHECKING)
        // The checker needs the question it belongs to, or a bonus such as "Who directed it?" means nothing.
        val proposal = written.firstNotNullOfOrNull { w ->
            val whole = "${w.text} (This is a bonus to the question \"${main.text}\", where the answer is \"${correctText(main)}\".)"
            checker.check(listOf(w.copy(text = whole))).firstOrNull()?.copy(text = w.text)
        }
        // If the quizmaster has written something else in the meantime, that is what counts.
        return updateBonus(id, questionId) {
            if (it.text != bonus.text || it.answer != bonus.answer) it else it.copy(proposal = proposal, failed = proposal == null)
        }
    }

    fun acceptBonus(id: String, questionId: String): Quiz? = updateBonus(id, questionId) { bonus ->
        bonus.proposal?.let { Bonus(questionId, it.text, it.written, it.audit.sources) } ?: bonus
    }

    fun refuseBonus(id: String, questionId: String): Quiz? =
        updateBonus(id, questionId) { it.copy(proposal = null, failed = false) }

    private fun updateBonus(id: String, questionId: String, change: (Bonus) -> Bonus): Quiz? =
        quizzes.update(id) { q -> q.copy(bonuses = q.bonuses.map { if (it.questionId == questionId) change(it) else it }) }

    /** Sets or takes away the bonus of a question in the quiz. */
    private fun setBonus(id: String, questionId: String, bonus: Bonus?): Quiz? = quizzes.update(id) { q ->
        if (questionId !in q.questionIds) q
        else q.copy(bonuses = q.bonuses.filter { it.questionId != questionId } + listOfNotNull(bonus))
    }

    /**
     * Finds stored questions for a tie-break until there are enough unused ones of each kind. Any category will do,
     * and there are no songs, so a round goes quickly.
     */
    fun fillSpares(id: String): Quiz? {
        val categories = (DEFAULT_CATEGORIES + questions.categories()).distinct()
        return quizzes.update(id) { quiz ->
            val used = quiz.game?.usedSpareIds.orEmpty()
            val clashing = questions.clashingIds(askedIn(quiz) + onBoard(quiz))
            val fitting = quiz.copy(spareIds = quiz.spareIds.filter { it in used || it !in clashing })
            TiebreakMode.entries.fold(fitting) { q, mode ->
                val unused = questions.findUsable(q.spareIds - q.game?.usedSpareIds.orEmpty().toSet())
                val missing = maxOf(0, mode.spares - unused.count { it.type in mode.types })
                val brief = q.brief.copy(categories = categories, types = mode.types, difficulty = null)
                // There are few questions for children only, so family questions make up the rest.
                val found = listOf(brief, brief.copy(audience = Audience.FAMILY))
                    .flatMap { questions.candidates(it, q.takenIds() + clashing) }
                    .filter { it.music == null }.distinctBy { it.id }
                q.copy(spareIds = q.spareIds + found.take(missing).map { it.id })
            }
        }
    }

    fun removeSpare(id: String, questionId: String): Quiz? = quizzes.update(id) { q ->
        if (questionId !in q.spareIds) q
        else q.copy(spareIds = q.spareIds - questionId, removedIds = q.removedIds + questionId)
    }

    /**
     * Starts the quiz from the beginning, with no points. Without teams there is no scoreboard. The questions count as
     * heard by the guests, unless it is only a [test].
     */
    fun start(id: String, teams: List<Team>, scoring: Scoring, test: Boolean = false, solo: Boolean = false): Quiz? {
        val quiz = quizzes.update(id) { q ->
            val used = q.game?.usedSpareIds.orEmpty()
            q.copy(
                game = if (teams.isEmpty()) null else Game(scoring, teams, solo = solo),
                spareIds = q.spareIds - used.toSet(),
                removedIds = (q.removedIds + used).distinct(),
            )
        } ?: return null
        val evening = if (test) null else remember(quiz, currentEvening(quiz), quiz.questionIds)
        val started = quizzes.update(id) { it.copy(eveningId = evening?.id) }
        return if (teams.isEmpty()) started else fillSpares(id)
    }

    /** The evening the quiz is being played. A new start soon after belongs to the same one. */
    fun currentEvening(quiz: Quiz): Evening? =
        evenings.find(quiz.eveningId)?.takeIf { it.playedAt > clock.instant() - SAME_EVENING }

    /** Saves that the guests have heard the questions. Goes on with [evening] if there is one. */
    private fun remember(quiz: Quiz, evening: Evening?, ids: List<String>): Evening {
        val before = evening ?: Evening(UUID.randomUUID().toString(), quiz.id, quiz.brief.title, clock.instant())
        val new = (ids + sharedVersions(ids)).distinct() - before.questionIds.toSet()
        questions.markPlayed(new)
        return evenings.save(before.copy(title = quiz.brief.title, guests = quiz.brief.guests, questionIds = before.questionIds + new))
    }

    /** An edited question is a personal copy. Whoever has heard it has heard the stored one that asks the same. */
    private fun sharedVersions(ids: List<String>): List<String> =
        ids.mapNotNull(questions::find).filter { it.personal }.mapNotNull { questions.sameAs(it, exceptId = it.id)?.id }

    /** Changes who is there, also for the evening that is going on. */
    fun setGuests(id: String, guests: List<String>): Quiz? {
        val names = sameSpelling(guests)
        val quiz = quizzes.update(id) { it.copy(brief = it.brief.copy(guests = names)) } ?: return null
        currentEvening(quiz)?.let { evenings.save(it.copy(guests = names)) }
        return quiz
    }

    /** Everyone who has been a guest, or will be. */
    fun guestNames(): List<String> =
        (evenings.names() + quizzes.all().flatMap { it.brief.guests }).distinct().sortedBy { it.lowercase() }

    /** "kari" is the same guest as "Kari". */
    private fun sameSpelling(guests: List<String>): List<String> {
        val known = guestNames().associateBy { it.lowercase() }
        return guests.map { it.trim() }.filter { it.isNotEmpty() }.distinctBy { it.lowercase() }.map { known[it.lowercase()] ?: it }
    }

    /** For a quiz that was played before the app asked who was there. */
    fun addEvening(quizId: String, guests: List<String>): Evening? {
        val quiz = quizzes.find(quizId) ?: return null
        val shown = quiz.questionIds + quiz.game?.usedSpareIds.orEmpty() + quiz.game?.boardTurns.orEmpty().map { it.questionId }
        val ids = (shown + sharedVersions(shown)).distinct()
        return evenings.save(
            Evening(
                UUID.randomUUID().toString(), quizId, quiz.brief.title, questions.lastPlayed(ids) ?: quiz.createdAt,
                sameSpelling(guests), ids, inHistory = false,
            ),
        )
    }

    fun setEveningGuests(id: String, guests: List<String>): Evening? =
        evenings.find(id)?.let { evenings.save(it.copy(guests = sameSpelling(guests))) }

    /** Everything so far was only tests. The questions, the quizzes and the names of the guests are kept. */
    fun forgetEverything() {
        evenings.clear()
        questions.clearHistory()
    }

    /** It was only a test, so nobody has heard the questions. */
    fun forgetEvening(id: String) {
        val evening = evenings.find(id) ?: return
        evenings.delete(id)
        if (evening.inHistory) questions.unmarkPlayed(evening.questionIds)
    }

    fun setScoring(id: String, scoring: Scoring): Quiz? = quizzes.update(id) { it.copy(scoring = scoring) }

    fun setAnswerTime(id: String, seconds: Int): Quiz? = quizzes.update(id) { it.copy(answerSeconds = seconds) }

    fun setTwists(id: String, twists: Twists): Quiz? = quizzes.update(id) { it.copy(twists = twists) }

    fun sheetPrinted(id: String, layout: String): Quiz? = quizzes.update(id) { it.copy(printedSheet = layout) }

    fun saveGame(id: String, game: Game): Quiz? {
        val before = quizzes.find(id) ?: return null
        val spares = game.usedSpareIds.filter { it in before.spareIds } - before.game?.usedSpareIds.orEmpty().toSet()
        val onBoard = before.board?.questionIds.orEmpty()
        val opened = game.boardTurns.map { it.questionId } - before.game?.boardTurns.orEmpty().map { it.questionId }.toSet()
        val shown = spares + opened.filter { it in onBoard }
        val evening = evenings.find(before.eveningId)
        if (evening != null && shown.isNotEmpty()) remember(before, evening, shown)
        return quizzes.update(id) { it.copy(game = game) }
    }

    private fun replace(id: String, oldId: String, new: Question, keepBonus: Boolean = false): Quiz? =
        quizzes.update(id) { q ->
            q.withoutNote(oldId).withThemes(listOf(new)).copy(
                questionIds = q.questionIds.map { if (it == oldId) new.id else it },
                removedIds = q.removedIds + oldId,
                bonuses = q.bonuses.mapNotNull {
                    if (it.questionId != oldId) it else if (keepBonus) it.copy(questionId = new.id) else null
                },
            )
        }

    private fun Quiz.withoutNote(questionId: String) = copy(notes = notes.filter { it.questionId != questionId })

    /** Writes a checked question to use instead of [old]. New ones that are in [taken] once they are stored can't be used. */
    fun writeForSwap(brief: Brief, answers: List<Answer>, old: Question, report: (AiStep) -> Unit, taken: () -> Set<String>): Question {
        report(AiStep.WRITING)
        val written = writer.write(brief, answers, mapOf(old.category to SWAP_CHOICES), listOf(old))
        report(AiStep.CHECKING)
        // One at a time, because the check costs the most and the first one is usually good enough.
        return questions.withoutKnown(written).firstNotNullOfOrNull { q ->
            val stored = questions.addNew(checker.check(listOf(q))).firstOrNull()
            stored?.takeIf { it.id !in taken() }
        }
            ?: throw AiUnavailableException(AiProblem.NONE_PASSED)
    }

    /** Saves the quizmaster's own order. Questions that are no longer listed count as removed. */
    fun arrange(id: String, title: String, clipSeconds: Int, questionIds: List<String>): Quiz? =
        quizzes.update(id) { q ->
            q.copy(
                brief = q.brief.copy(title = title, clipSeconds = clipSeconds),
                questionIds = questionIds.distinct(),
                removedIds = (q.removedIds + q.questionIds).distinct() - questionIds.toSet(),
                themes = q.themes.filterKeys { it in questionIds },
                notes = q.notes.filter { it.questionId in questionIds },
                bonuses = q.bonuses.filter { it.questionId in questionIds },
            )
        }

    /** Each question goes last in its category. A category that is new to the quiz gets the place it has in the brief. */
    fun append(id: String, added: List<Question>): Quiz? = quizzes.update(id) { old ->
        val quiz = old.withThemes(added)
        val categories = questions.findUsable(old.questionIds).associate { it.id to quiz.themed(it).category }.toMutableMap()
        val ids = old.questionIds.toMutableList()
        for (q in added.filter { it.id !in old.questionIds }.distinctBy { it.id }) {
            val place = quiz.brief.categories.indexOf(q.category)
            val before = ids.indexOfLast { categories[it] == q.category }.takeIf { it >= 0 }
                ?: ids.indexOfLast { quiz.brief.categories.indexOf(categories[it]) in 0..<place }.takeIf { it >= 0 }
            val at = when {
                before != null -> before + 1
                place >= 0 -> ids.indexOfFirst { quiz.brief.categories.indexOf(categories[it]) > place }.takeIf { it >= 0 } ?: ids.size
                else -> ids.size
            }
            ids.add(at, q.id)
            categories[q.id] = q.category
        }
        quiz.copy(questionIds = ids)
    }

    /** Remembers the category of each question in this quiz, if it is stored under another. */
    private fun Quiz.withThemes(added: List<Question>) = copy(
        themes = themes - added.map { it.id }.toSet() +
            added.filter { questions.find(it.id)?.category != it.category }.associate { it.id to it.category },
    )

    /** How many more questions each category should get, so that the quiz ends up divided as the quizmaster chose. */
    private fun needed(quiz: Quiz): Map<String, Int> {
        val used = questions.findUsable(quiz.questionIds).filter { it.category != FAMILY_CATEGORY }.map(quiz::themed)
        return missing(quiz.brief.split(), quiz.brief.count - used.size, used.groupingBy { it.category }.eachCount())
    }

    /** Like [needed], but at most half of the quiz is stored questions if the quizmaster asked for that. */
    private fun neededFromStore(quiz: Quiz): Map<String, Int> {
        val needed = needed(quiz)
        if (quiz.brief.reuse != Reuse.HALF) return needed
        val stored = questions.findUsable(quiz.questionIds).filter { !it.personal && !quiz.isNew(it) }.map(quiz::themed)
        val half = missing(quiz.brief.split(quiz.brief.count / 2), quiz.brief.count / 2 - stored.size, stored.groupingBy { it.category }.eachCount())
        return needed.mapValues { (category, n) -> minOf(n, half.getValue(category)) }
    }

    /** Divides [count] more questions, one at a time to the category that is furthest from what it should have. */
    private fun missing(split: Map<String, Int>, count: Int, inCategory: Map<String, Int>): Map<String, Int> {
        val needed = split.mapValues { 0 }.toMutableMap()
        repeat(maxOf(0, count)) {
            val furthest = needed.keys.maxBy { split.getValue(it) - (inCategory[it] ?: 0) - needed.getValue(it) }
            needed.merge(furthest, 1, Int::plus)
        }
        return needed
    }

    /** The first [WRITE_AT_ONCE] of what is needed. */
    private fun portion(needed: Map<String, Int>): Map<String, Int> {
        var left = WRITE_AT_ONCE
        return needed.mapValues { (_, n) -> minOf(n, left).also { left -= it } }
            .filterValues { it > 0 }
    }

    private companion object {
        const val WRITE_AT_ONCE = 8
        val SAME_EVENING: Duration = Duration.ofHours(12)
        const val EXTRA_ROUNDS = 3
        const val SWAP_CHOICES = 2
    }
}

/** The jobs of one quiz, by the id of the question. */
fun Map<Pair<String, String>, QuizMaker.AiJob>.ofQuiz(id: String): Map<String, QuizMaker.AiJob> =
    filterKeys { it.first == id }.mapKeys { it.key.second }
