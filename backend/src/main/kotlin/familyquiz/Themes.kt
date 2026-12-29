package familyquiz

/**
 * Finds stored questions about a theme, also when they are stored under another category. The quizmaster writes themes
 * in Norwegian or English, while the tags are in English.
 */
object Themes {
    private val DECADE = Regex("(?:19)?(\\d0|20\\d0)\\s*-?\\s*(?:s|tallet|talls|åra|årene)")

    private val GROUPS = """
        music, musikk
        science, vitenskap, naturvitenskap, naturfag
        film, filmer, films, movies, movie, kino
        norway, norge, norsk, norske
        space, rom, rommet, romfart, verdensrommet, universet, astronomi, astronomy, planeter, planets
        animals, animal, dyr, dyreliv, dyreriket, wildlife, nature, natur, naturen, dyr og natur, animals and nature
        plants, planter, botanikk
        human body, body, kropp, kroppen, menneskekroppen, anatomi, anatomy
        biology, biologi
        chemistry, kjemi
        physics, fysikk
        medicine, medisin, helse, health
        geology, geologi
        earth, jorda, jorden, jordkloden
        history, historie, norgeshistorie
        archaeology, arkeologi
        geography, geografi
        inventions, oppfinnelser, oppfinnere
        technology, teknologi, tech, data
        literature, litteratur, bøker, books
        art, kunst, kunsthistorie
        theatre, theater, teater
        sport, sports, idrett
        football, fotball, soccer
        skiing, ski, langrenn, vintersport, winter sports
        olympics, ol, de olympiske leker
        food, mat, mat og drikke, food and drink
        travel, reise, reiser
        christmas, jul, jula, julen
        new year, nyttår, nyttårsaften, new years eve
        easter, påske, påsken
        animation, animasjon, tegnefilm, tegnefilmer, animasjonsfilm, animasjonsfilmer, cartoons
        comedy, komedie, komedier, humor, humour
        film music, filmmusikk, soundtracks
        music videos, musikkvideoer
        directors, regissører
        actors, skuespillere
        science fiction, sci-fi, scifi
        oscars, oscar, oscarutdelingen
        eurovision, melodi grand prix, mgp, grand prix
        dance, dans
        politics, politikk
        war, krig, krigen
        tv, tv-serier, tv series, serier
        games, spill, dataspill, video games, gaming
        60s, sekstitallet
        70s, syttitallet
        80s, åttitallet
        90s, nittitallet
        mountains, fjell, fjellet, fjelltur, fjellturer
        birds, fugler, fugl
        fish, fisk, fisker, fiske, fisking, fishing
        pets, kjæledyr
        insects, insekter
        plants, blomster, hage, hagearbeid
        oceans, havet, hav
        volcanoes, vulkaner
        cities, byer, storbyer
        flags, flagg
        capitals, hovedsteder
        trains, tog
        royals, kongelige, kongehuset, kongefamilien
        vikings, vikinger, vikingtiden
        middle ages, middelalderen
        europe, europa
        africa, afrika
        usa, amerika
        france, frankrike
        cycling, sykling, sykkel
        swimming, svømming
        ice hockey, ishockey, hockey
        athletics, friidrett
        table tennis, bordtennis
        martial arts, kampsport
        norwegian food, norsk mat
        chocolate, sjokolade
        cheese, ost
        drinks, drikke
        fruit, frukt
        vegetables, grønnsaker
        spices, krydder
    """.trimIndent().lines().map { line -> line.split(", ").map(::key).toSet() }

    /** Themes that find the questions in their group, but are narrower than the built-in category there. */
    private val NARROWER = setOf("norgeshistorie")

    private val SEPARATOR = Regex("\\s*[,/&+]\\s*|\\s+(?:og|and)\\s+")

    /** The built-in category that means the same as [name], or the name itself in lower case. */
    fun canonical(name: String): String {
        val lower = name.trim().lowercase()
        if (key(lower) in NARROWER) return lower
        val same = GROUPS.find { key(lower) in it } ?: return lower
        return DEFAULT_CATEGORIES.find { key(it) in same } ?: lower
    }

    /**
     * Whether a question belongs to a theme. The category music only has questions that were written for a song, so
     * nothing else is put there.
     */
    fun covers(theme: String, q: Question): Boolean {
        if (theme == q.category) return true
        if (theme == "music") return false
        val subjects = subjects(q)
        return (theme.split(SEPARATOR) + theme).filter { it.isNotBlank() }.any { part ->
            names(part).any { it in subjects } || (part.length >= MIN_IN_TEXT && mentions(q, part))
        }
    }

    /** The word and everything that means the same, in the form that [subjects] has. */
    fun names(word: String): Set<String> {
        val key = key(word)
        return GROUPS.filter { key in it }.flatten().toSet() + key
    }

    fun subjects(q: Question): Set<String> = (q.tags + q.category.split(SEPARATOR) + q.category).map(::key).toSet()

    /** Whether the text or the song has the theme as whole words, such as "Toy Story" or "ABBA". */
    private fun mentions(q: Question, part: String): Boolean {
        val words = Regex("(?<![\\p{L}\\p{N}])${Regex.escape(part)}(?![\\p{L}\\p{N}])", RegexOption.IGNORE_CASE)
        return listOfNotNull(q.text, q.music?.title, q.music?.artist).any { words.containsMatchIn(it) }
    }

    /** The same key for "80-tallet", "1980s" and "80s". */
    private fun key(s: String): String {
        val lower = s.trim().lowercase()
        return DECADE.matchEntire(lower)?.let { it.groupValues[1] + "s" } ?: normalize(lower)
    }

    private const val MIN_IN_TEXT = 4
}
