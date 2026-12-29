package familyquiz

/**
 * What the quizmaster has written about the people and the evening, as a list of subjects. It puts the stored questions
 * that match best first, without the AI. It only knows the words in [Themes], the tags and the names of artists, so it
 * does not understand the text the way the AI does. Nothing here is logged, because the description is private.
 */
class Wishes private constructor(private val wanted: Set<Set<String>>, private val unwanted: Set<Set<String>>) {

    /**
     * Those that match come first, and those about something unwanted come last. The rest keep their order. Each wish
     * counts less for every question in the same category that already meets it, so one wish does not push out another.
     */
    fun sort(questions: List<Question>): List<Question> {
        if (wanted.isEmpty() && unwanted.isEmpty()) return questions
        val (last, others) = questions.partition { q -> matches(unwanted, q).isNotEmpty() }
        val (matching, rest) = others.map { it to matches(wanted, it) }.partition { (_, met) -> met.isNotEmpty() }
        val left = matching.toMutableList()
        val used = mutableMapOf<Pair<String, Set<String>>, Int>()
        val first = List(left.size) {
            val best = left.maxBy { (q, met) -> met.sumOf { 1.0 / (1 + (used[q.category to it] ?: 0)) } }
            left.remove(best)
            best.second.forEach { used.merge(best.first.category to it, 1, Int::plus) }
            best.first
        }
        return first + rest.map { it.first } + last
    }

    private fun matches(wishes: Set<Set<String>>, q: Question): List<Set<String>> {
        val subjects = Themes.subjects(q) + listOfNotNull(q.music?.artist?.let(::normalize))
        return wishes.filter { names -> names.any { it in subjects } }
    }

    companion object {
        /** The answers count too. After a question about what to avoid, the answer is something they do not want. */
        fun of(occasion: String, answers: List<Answer> = emptyList()): Wishes {
            val wanted = mutableSetOf<Set<String>>()
            val unwanted = mutableSetOf<Set<String>>()
            read(occasion, false, wanted, unwanted)
            for (a in answers) read(a.answer, words(a.question).any { it in AVOID }, wanted, unwanted)
            return Wishes(wanted - unwanted, unwanted)
        }

        private fun read(text: String, avoid: Boolean, wanted: MutableSet<Set<String>>, unwanted: MutableSet<Set<String>>) {
            // "70- og 80-tallet" is two decades.
            val whole = text.lowercase().replace(Regex("(\\d0)-(?=[\\s,])"), "$1-tallet")
            for (sentence in whole.split(Regex("[.!?;:\\n]|\\b(?:men|but)\\b"))) {
                val words = words(sentence)
                var against = avoid
                var justRefused = false
                words.forEachIndexed { i, word ->
                    val next = words.getOrNull(i + 1)
                    if (word in AVOID || (word in NOT && next !in NOT_A_REFUSAL)) {
                        against = true
                        justRefused = word in NOT
                    } else if (word !in FILLERS) {
                        // In "ikke liker sport" the refusal stands, but "hater sport, elsker musikk" turns.
                        if (word in LIKE && !justRefused) against = avoid
                        justRefused = false
                    }
                    // "Norsk familie" says who they are, and not that they want questions about Norway.
                    if (word in NATIONALITY && next in PEOPLE) return@forEachIndexed
                    for (length in 1..minOf(MAX_WORDS, words.size - i)) {
                        val phrase = words.subList(i, i + length).joinToString(" ")
                        if (phrase !in AMBIGUOUS) (if (against) unwanted else wanted) += Themes.names(phrase)
                    }
                }
            }
        }

        private fun words(text: String) = Regex("[\\p{L}\\p{N}'’-]+").findAll(text.lowercase()).map { it.value }.toList()

        private const val MAX_WORDS = 4
        private val NOT = setOf("ikke", "ingen", "aldri", "uten", "not", "no", "never", "without", "don't", "don’t", "doesn't", "doesn’t")
        private val NOT_A_REFUSAL = setOf("bare", "minst", "only", "least")
        private val AVOID = setOf("unngå", "unngås", "hater", "misliker", "avoid", "hate", "hates", "dislike", "dislikes")
        private val LIKE = setOf("liker", "elsker", "glad", "glade", "digger", "gjerne", "like", "likes", "love", "loves", "enjoy")
        private val FILLERS = setOf("så", "er", "veldig", "særlig", "spesielt", "helt", "really", "very", "that")
        private val NATIONALITY = setOf("norsk", "norske", "norwegian")
        private val PEOPLE = setOf("familie", "familien", "gjeng", "gjengen", "venner", "gjester", "folk", "family", "friends", "guests")

        /** Everyday words that also name a theme. "Rom" is usually a room, and "spill" is usually the quiz itself. */
        private val AMBIGUOUS = setOf("rom", "rommet", "data", "spill", "games", "art", "action")
    }
}
