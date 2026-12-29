package familyquiz

import org.slf4j.LoggerFactory
import org.springframework.beans.factory.annotation.Value
import org.springframework.stereotype.Component
import java.io.IOException
import java.nio.file.Files
import java.nio.file.Path
import java.time.Instant
import java.time.LocalDateTime
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.zip.GZIPInputStream

/** One answer from the AI, and what it cost. It holds nothing that was asked or answered. */
data class AiCall(
    val at: Instant,
    /** Null for what is asked before there is a quiz, such as the follow-up questions. */
    val quizId: String?,
    /** What it was for, such as QuestionChecker.Findings. */
    val task: String,
    val model: String,
    val use: AiCost.Use,
    /** In US dollars with the prices at the time, or null if the price of the model was not known. */
    val dollars: Double?,
)

/** Every answer from the AI, in ai-usage.json. Kept when a quiz is deleted, since the money is spent. */
@Component
class AiUsage(@Value("\${quiz.data-dir}") dataDir: Path) {
    /** What the AI has cost in all, for each quiz, and for each kind of work. In US dollars. */
    data class Report(
        val total: Double,
        /** Newest first. Only those where the AI was used. */
        val quizzes: List<QuizCost>,
        /** For quizzes that are deleted. */
        val deleted: Double,
        val deletedCount: Int,
        val work: Map<Work, Double>,
        /** Answers that are not counted, because the price of the model is not known. */
        val withoutPrice: Int,
    )

    /** [newFromAi] is how many of the questions, also on the board, the AI wrote for this quiz. */
    data class QuizCost(val id: String, val title: String, val questions: Int, val newFromAi: Int, val dollars: Double)

    enum class Work { WRITING, CHECKING, SONGS, OTHER }

    private val log = LoggerFactory.getLogger(javaClass)
    private val file = JsonFile(Files.createDirectories(dataDir).resolve("ai-usage.json"), "calls", AiCall::class.java)

    @Volatile
    private var calls: List<AiCall> = if (file.exists()) file.read() else fromLogs(dataDir.resolve("logs"))

    fun all(): List<AiCall> = calls

    /** A quiz is worth more than its statistics, so trouble with the file never stops the AI. */
    @Synchronized
    fun add(call: AiCall) {
        calls = calls + call
        try {
            file.write(calls)
        } catch (_: IOException) {
            // Logged already, and the next call writes this one too.
        }
    }

    /** [written] counts the questions of a quiz, and those of them that the AI wrote for it. */
    fun report(quizzes: List<Quiz>, written: (Quiz) -> Pair<Int, Int>): Report {
        val calls = calls
        val byQuiz = calls.filter { it.quizId != null }.groupBy { it.quizId!! }.mapValues { (_, own) -> own.sumOf { it.dollars ?: 0.0 } }
        val costs = quizzes.mapNotNull { quiz ->
            // The quiz has its own sum, which can be higher if the logs of the first evenings are gone.
            val dollars = maxOf(quiz.aiCost, byQuiz[quiz.id] ?: 0.0)
            if (dollars == 0.0) return@mapNotNull null
            val (questions, new) = written(quiz)
            QuizCost(quiz.id, quiz.brief.title, questions, new, dollars)
        }
        val gone = (byQuiz - quizzes.map { it.id }.toSet()).filterValues { it > 0 }
        val work = calls.groupBy { workOf(it.task) }.mapValues { (_, same) -> same.sumOf { it.dollars ?: 0.0 } }
        return Report(
            total = costs.sumOf { it.dollars } + gone.values.sum() + calls.filter { it.quizId == null }.sumOf { it.dollars ?: 0.0 },
            costs, gone.values.sum(), gone.size, work, calls.count { it.dollars == null },
        )
    }

    private fun workOf(task: String) = when (task) {
        "QuestionWriter.Drafts", "QuestionWriter.Revisions", "QuestionWriter.BonusDrafts" -> Work.WRITING
        "QuestionChecker.Findings" -> Work.CHECKING
        "SongLibrary.Starts", "SongLibrary.Links" -> Work.SONGS
        else -> Work.OTHER
    }

    /** What the AI was used for before this file existed. The log has the tokens of each answer, for two weeks. */
    private fun fromLogs(dir: Path): List<AiCall> = try {
        val files = if (Files.isDirectory(dir)) Files.list(dir).use { all -> all.filter { "familyquiz.log" in it.fileName.toString() }.toList() } else emptyList()
        val lines = files.flatMap { path ->
            val stream = Files.newInputStream(path).let { if (path.toString().endsWith(".gz")) GZIPInputStream(it) else it }
            stream.bufferedReader().useLines { all -> all.filter { STARTED.containsMatchIn(it) || ANSWERED.containsMatchIn(it) }.toList() }
        }
        callsIn(lines.sorted()).also {
            if (it.isNotEmpty()) {
                file.write(it)
                log.info("Found {} answers from the AI in the logs", it.size)
            }
        }
    } catch (e: Exception) {
        log.warn("Could not read earlier use of the AI from the logs", e)
        emptyList()
    }

    companion object {
        private val TIME = DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm:ss.SSS")
        private const val START = """^(\S+ \S+) \S+ +(\S+) +\S+ +"""
        private val STARTED = Regex(START + """.+ started in the background for quiz (\S+)$""")

        // The first version did not use the cache, and did not mention it.
        private val ANSWERED = Regex(
            START + """The AI answered (\S+) in \d+ ms: model (\S+), (\d+) tokens in, (?:(\d+) to the cache, (\d+) from the cache, )?(\d+) tokens out, (\d+) web searches$""",
        )

        /** Lines in the order they were logged. Those about the same request share an id, which tells which quiz it was for. */
        fun callsIn(lines: List<String>): List<AiCall> {
            val quizOf = mutableMapOf<String, String>()
            return lines.mapNotNull { line ->
                STARTED.find(line)?.destructured?.let { (_, request, quiz) -> quizOf[request] = quiz }
                val (at, request, task, model, input, cacheWrite, cacheRead, output, searches) =
                    ANSWERED.find(line)?.destructured ?: return@mapNotNull null
                val use = AiCost.Use(input.toLong(), cacheWrite.toLongOrNull() ?: 0, cacheRead.toLongOrNull() ?: 0, output.toLong(), searches.toLong())
                val time = LocalDateTime.parse(at, TIME).atZone(ZoneId.systemDefault()).toInstant()
                AiCall(time, quizOf[request], task, model, use, AiCost.of(model, use))
            }
        }
    }
}
