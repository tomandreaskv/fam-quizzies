package familyquiz

/** Roughly what the AI costs, from https://platform.claude.com/docs/en/about-claude/pricing as of December 2026. */
object AiCost {
    /** US dollars for a million tokens. */
    private data class Price(val input: Double, val cacheWrite: Double, val cacheRead: Double, val output: Double)

    private val OPUS = Price(4.0, 5.0, 0.20, 20.0)
    private val SONNET = Price(2.0, 2.5, 0.10, 10.0)
    private val PRICES = mapOf(
        "claude-opus-5-6" to OPUS, "claude-opus-5-5" to OPUS, "claude-sonnet-5-6" to SONNET, "claude-sonnet-5-5" to SONNET,
    )
    private const val SEARCH = 0.01

    // Inherited, because questions are checked on several threads at once.
    private val current = InheritableThreadLocal<Job>()

    private class Job(val quizId: String?, val onCost: (Double) -> Unit)

    data class Use(
        val input: Long = 0, val cacheWrite: Long = 0, val cacheRead: Long = 0, val output: Long = 0, val searches: Long = 0,
    ) {
        operator fun plus(other: Use) = Use(
            input + other.input, cacheWrite + other.cacheWrite, cacheRead + other.cacheRead, output + other.output, searches + other.searches,
        )
    }

    /** In US dollars, or null if the price of the model is not known. */
    fun of(model: String, use: Use): Double? = PRICES[model]?.let {
        (use.input * it.input + use.cacheWrite * it.cacheWrite + use.cacheRead * it.cacheRead + use.output * it.output) / 1_000_000 +
            use.searches * SEARCH
    }

    /** Gives [onCost] the cost of each answer from the AI during the work, which is for one quiz, or for none. */
    fun <T> track(quizId: String?, onCost: (Double) -> Unit, work: () -> T): T {
        current.set(Job(quizId, onCost))
        return try {
            work()
        } finally {
            current.remove()
        }
    }

    fun add(dollars: Double) {
        current.get()?.onCost?.invoke(dollars)
    }

    /** The quiz that the AI works for now, or null if there is none yet. */
    fun quizId(): String? = current.get()?.quizId
}
