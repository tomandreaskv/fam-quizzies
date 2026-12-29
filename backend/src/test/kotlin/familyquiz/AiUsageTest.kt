package familyquiz

import org.assertj.core.api.Assertions.assertThat
import org.assertj.core.api.Assertions.within
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.io.TempDir
import java.nio.file.Files
import java.nio.file.Path
import java.time.Instant
import java.util.zip.GZIPOutputStream

class AiUsageTest {
    @TempDir
    lateinit var dir: Path

    @Test
    fun `earlier use is found in the logs once, also in packed ones and in the first format`() {
        val logs = Files.createDirectories(dir.resolve("logs"))
        GZIPOutputStream(Files.newOutputStream(logs.resolve("familyquiz.log.2026-12-28.0.gz"))).bufferedWriter().use {
            it.write(
                """
                2026-12-28 15:00:00.000 INFO  aaaaaaaa ClaudeGateway   The AI answered QuestionWriter.FollowUps in 900 ms: model claude-opus-5-6, 1000 tokens in, 500 tokens out, 0 web searches
                2026-12-28 15:01:00.000 INFO  bbbbbbbb QuizMaker       Fill with AI started in the background for quiz q1
                2026-12-28 15:02:00.000 INFO  bbbbbbbb ClaudeGateway   The AI answered QuestionChecker.Findings in 90000 ms: model claude-opus-5-6, 100000 tokens in, 10000 tokens out, 5 web searches
                """.trimIndent() + "\n",
            )
        }
        Files.writeString(
            logs.resolve("familyquiz.log"),
            "2026-12-29 10:00:00.000 INFO  cccccccc QuizMaker       Swap question started in the background for quiz q2\n" +
                "2026-12-29 10:00:01.000 INFO           QuizMaker       Something else\n" +
                "2026-12-29 10:01:00.000 INFO  cccccccc ClaudeGateway   The AI answered QuestionWriter.Drafts in 5 ms: model claude-sonnet-5-6, 10 tokens in, 20 to the cache, 30 from the cache, 40 tokens out, 0 web searches\n",
        )

        val calls = AiUsage(dir).all()
        assertThat(calls.map { it.quizId }).containsExactly(null, "q1", "q2")
        assertThat(calls[1].dollars).isCloseTo(0.4 + 0.2 + 0.05, within(1e-9))
        assertThat(calls[2].use).isEqualTo(AiCost.Use(10, 20, 30, 40, 0))
        // The second time they come from the file.
        assertThat(AiUsage(dir).all()).isEqualTo(calls)
    }

    @Test
    fun `the report counts deleted quizzes, what belongs to no quiz, and older sums`() {
        val usage = AiUsage(dir)
        fun add(quizId: String?, task: String, dollars: Double?) = usage.add(AiCall(NOW, quizId, task, "m", AiCost.Use(), dollars))
        add(null, "QuestionWriter.FollowUps", 0.01)
        add("a", "QuestionWriter.Drafts", 0.10)
        add("a", "QuestionChecker.Findings", 0.30)
        add("gone", "QuestionChecker.Findings", 0.20)
        add("a", "QuestionChecker.Findings", null)

        val report = usage.report(listOf(quiz("a", 0.4), quiz("old", 1.0), quiz("free", 0.0))) { 10 to 4 }
        assertThat(report.total).isCloseTo(1.61, within(1e-9))
        assertThat(report.quizzes.map { it.id }).containsExactly("a", "old")
        assertThat(report.quizzes.first().dollars).isCloseTo(0.4, within(1e-9))
        assertThat(report.deleted to report.deletedCount).isEqualTo(0.20 to 1)
        assertThat(report.work.getValue(AiUsage.Work.CHECKING)).isCloseTo(0.5, within(1e-9))
        assertThat(report.withoutPrice).isEqualTo(1)
    }

    private fun quiz(id: String, cost: Double) = Quiz(
        id, Brief(id, "", listOf("music"), Audience.FAMILY, null, "nb", QuestionType.entries, 10), aiCost = cost, createdAt = NOW,
    )

    private companion object {
        val NOW: Instant = Instant.parse("2026-12-29T12:00:00Z")
    }
}
