package familyquiz

import kotlin.math.ln

/**
 * Finds questions that ask nearly the same, also in other words. A rare word such as "Inception" counts for more than a
 * common one such as "film", so [all] should be the stored questions. This runs without AI, so a question that is
 * worded in a completely different way is not found.
 */
class SameQuestion(all: Collection<Question>) {
    /** What is left of a question when the small words and the endings are gone. */
    private class Gist(
        val text: Set<String>,
        /** Names and numbers in the text. Two questions with different ones ask about different things. */
        val names: Set<String>,
        /** Each accepted answer as a set of words. Empty for true or false, since half of all those are the same. */
        val answers: List<Set<String>>,
        /** The last word of each answer that is a name, since "Munch" says as much as "Edvard Munch". */
        val lastNames: List<Set<String>>,
        /** The title and artist of the song. */
        val song: Set<String>,
    ) {
        val everything = text + answers.firstOrNull().orEmpty()
        val told = everything + song
    }

    private val gists = all.associate { it.id to gistOf(it) }
    private val questionsWith = gists.values.flatMap { it.everything }.groupingBy { it }.eachCount()

    /** The first of [among] that asks nearly the same as [q]. */
    fun find(q: Question, among: Collection<Question>): Question? {
        val gist = gists[q.id] ?: gistOf(q)
        return among.find { it.id != q.id && same(q, gist, it, gists[it.id] ?: gistOf(it)) }
    }

    /**
     * Whether both should not be used on the same evening: they ask nearly the same, play the same song, or one of them
     * gives away the answer to the other.
     */
    fun clash(a: Question, b: Question): Boolean {
        if (a.id == b.id) return true
        if (a.language != b.language) return false
        val song = normalize(a.music?.title.orEmpty())
        if (song.isNotEmpty() && song == normalize(b.music?.title.orEmpty())) return true
        val gistA = gists[a.id] ?: gistOf(a)
        val gistB = gists[b.id] ?: gistOf(b)
        return same(a, gistA, b, gistB) || givesAway(gistA, gistB) || givesAway(gistB, gistA)
    }

    /** Whether [told] mentions both the answer to [asked] and a name that [asked] is about. */
    private fun givesAway(told: Gist, asked: Gist): Boolean = (asked.answers + asked.lastNames).any { answer ->
        told.told.containsAll(answer) && (asked.names + asked.song - answer).any { it in told.told }
    }

    private fun same(a: Question, gistA: Gist, b: Question, gistB: Gist): Boolean {
        if (a.language != b.language) return false
        val sameSong = normalize(a.music?.title.orEmpty()) == normalize(b.music?.title.orEmpty())
        if (!sameSong) return false
        if (normalize(a.text) == normalize(b.text)) return true
        if ((gistA.names - gistB.text).isNotEmpty() && (gistB.names - gistA.text).isNotEmpty()) return false

        val sameAnswer = gistA.answers.any { x -> gistB.answers.any { y -> x.containsAll(y) || y.containsAll(x) } }
        if (sameAnswer && a.music != null) return true
        if (sameAnswer) {
            val shorter = minOf(weight(gistA.text), weight(gistB.text))
            if (shorter > 0 && weight(gistA.text intersect gistB.text) >= SHARED_WITH_SAME_ANSWER * shorter) return true
        }
        val shared = weight(gistA.everything intersect gistB.everything)
        return shared > 0 && shared >= SHARED_ALONE * weight(gistA.everything union gistB.everything)
    }

    private fun weight(words: Set<String>) =
        words.sumOf { ln(1 + maxOf(gists.size, 1).toDouble() / (questionsWith[it] ?: 1)) }

    private fun gistOf(q: Question): Gist {
        val words = WORD.findAll(q.text).toList()
        val names = words.filter { word ->
            val before = q.text.take(word.range.first).trimEnd()
            val startsSentence = before.isEmpty() || before.last() in ".!?:"
            word.value.first().isDigit() || (word.value.first().isUpperCase() && !startsSentence)
        }
        val answers = when {
            q.type == QuestionType.TRUE_FALSE -> emptyList()
            q.number != null -> listOf(q.number.value.stripTrailingZeros().toPlainString())
            q.written != null -> listOf(q.written.text) + q.written.accepted
            else -> listOfNotNull(q.options.find { it.id == q.correctOptionId }?.text)
        }
        return Gist(
            text = stems(words.map { it.value }),
            names = stems(names.map { it.value }),
            // An answer of small words only, such as "The Who", is kept as it is.
            answers = answers.map { answer -> stems(WORD.findAll(answer).map { it.value }.toList()).ifEmpty { setOf(normalize(answer)) } },
            lastNames = answers.map { answer -> WORD.findAll(answer).map { it.value }.toList() }
                .filter { words -> words.size > 1 && words.all { it.first().isUpperCase() } }
                .map { stems(it.takeLast(1)) }.filter { it.isNotEmpty() },
            song = stems(q.music?.let { song -> WORD.findAll("${song.title} ${song.artist}").map { it.value }.toList() }.orEmpty()),
        )
    }

    private fun stems(words: List<String>): Set<String> =
        words.map { it.lowercase() }.filter { it !in SMALL_WORDS }.map(::stem).toSet()

    /** Removes the usual endings in Norwegian and English, so "elva" and "elv" are the same word. */
    private fun stem(word: String): String =
        ENDINGS.firstOrNull { word.endsWith(it) && word.length - it.length >= 3 }?.let(word::removeSuffix) ?: word

    private companion object {
        /** With the same answer, a little more than half of the shorter question must be shared. */
        const val SHARED_WITH_SAME_ANSWER = 0.55
        const val SHARED_ALONE = 0.8

        val WORD = Regex("[\\p{L}\\p{N}]+")
        val ENDINGS = listOf("ene", "ens", "ets", "ers", "er", "en", "et", "es", "e", "a", "s")
        val SMALL_WORDS = (
            "hva hvem hvor hvilken hvilket hvilke når hvorfor hvordan mange mye heter het hete er var ble blir har hadde " +
                "en et ei den det de i på av til fra for med om som og eller at å denne dette disse sin sitt sine ved " +
                "man vi kan omtrent år året navn navnet kalles kalt slags " +
                "the a an of in on at to from for with by is was were are did do does has have had which what who whom " +
                "whose where when how many much that this it its and or about year name called"
            ).split(" ").toSet()
    }
}
