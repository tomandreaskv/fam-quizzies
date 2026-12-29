package familyquiz

import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import java.nio.file.Path
import java.time.Instant

class SameQuestionTest {
    private val bundled = JsonFile(Path.of("unused"), "questions", Question::class.java)
        .parse(javaClass.getResource("/bundled-questions.json")!!.readBytes())

    @Test
    fun `finds the same question in other words`() {
        for ((new, stored) in listOf(
            written("Hvilken elv er den lengste i Norge?", "Glomma") to "nb-norway-02",
            written("Hvem er regissøren bak filmen Inception?", "Nolan") to "nb-film-09",
            written("Hvem har malt «Skrik»?", "Edvard Munch") to "nb-norway-15",
            written("Når kom Flåklypa Grand Prix på kino?", "1975") to "nb-film-13",
            written("Hva er navnet på snømannen i filmen Frost?", "Olaf") to "nb-film-24",
            written("Which planet lies closest to the Sun?", "Mercury", "en") to "en-science-01",
            written("Fra hvilken film kjenner vi denne låta?", "Toy Story").copy(music = Music("You've Got a Friend in Me", "Randy Newman")) to "nb-music-10",
        )) assertThat(find(new)?.id).`as`(new.text).isEqualTo(stored)
    }

    @Test
    fun `keeps different questions with the same answer or nearly the same words`() {
        for (new in listOf(
            written("Hvem regisserte E.T. fra 1982?", "Steven Spielberg"),
            written("Hvor mange Oscar-statuetter vant Ben-Hur?", "11"),
            written("Hvilken planet er minst i solsystemet?", "Merkur"),
            written("Hva heter Norges høyeste fjell?", "Galdhøpiggen"),
            written("Hvem spiller Rose i Titanic fra 1997?", "Kate Winslet"),
            written("Hva heter onkelen til Simba i Løvenes konge?", "Scar"),
            written("Hvor ligger Eidsvollsbygningen?", "Eidsvoll"),
            written("Hvilken film kommer denne sangen fra?", "Toy Story").copy(music = Music("Another Song", "Randy Newman")),
        )) assertThat(find(new)?.text).`as`(new.text).isNull()
    }

    @Test
    fun `two questions clash if one gives away the answer to the other, or they play the same song`() {
        val same = SameQuestion(bundled)
        val song = written("Hvem synger denne?", "a-ha").copy(id = "song", music = Music("Take On Me", "a-ha"))
        for ((one, other) in listOf(
            written("Hvem spiller Jack i Titanic?", "Leonardo DiCaprio") to written("I hvilken film om et skip spiller DiCaprio?", "Titanic"),
            written("Hvilket band hadde en hit med Take On Me?", "a-ha") to song,
            written("Hvilket år kom denne sangen?", "1985").copy(music = Music("Take on me", "a-ha")) to song,
            written("Hvem har malt «Skrik»?", "Edvard Munch") to written("Hvor ble Skrik av Munch stjålet i 1994?", "Nasjonalgalleriet"),
        )) {
            assertThat(same.clash(one, other.copy(id = "other"))).`as`(one.text).isTrue()
            assertThat(same.clash(other.copy(id = "other"), one)).`as`(other.text).isTrue()
        }
        for ((one, other) in listOf(
            written("Hvem har malt «Skrik»?", "Edvard Munch") to written("Hvilket år ble Edvard Munch født?", "1863"),
            written("Hvem regisserte Jaws?", "Steven Spielberg") to written("Hvem regisserte E.T.?", "Steven Spielberg"),
            written("Hva er hovedstaden i Peru?", "Lima") to written("Hva er hovedstaden i Chile?", "Santiago"),
        )) assertThat(same.clash(one, other.copy(id = "other"))).`as`(one.text).isFalse()
    }

    @Test
    fun `no bundled questions ask the same`() {
        for (q in bundled) assertThat(find(q)?.id).`as`(q.id).isNull()
    }

    @Test
    fun `a theme is recognised in both languages, but nothing is put under music`() {
        fun about(theme: String) = bundled.filter { it.language == "nb" && Themes.covers(theme, it) }.map { it.id }

        assertThat(about("jul")).containsExactlyInAnyOrder("nb-music-17", "nb-film-16", "nb-film-21")
        assertThat(about("80-tallet")).isNotEmpty().isEqualTo(about("1980s"))
        assertThat(about("toy story")).contains("nb-film-01", "nb-film-26")
        assertThat(about("dyr og planter")).contains("nb-science-02", "nb-science-04")
        assertThat(about("fotball")).isNotEmpty().allMatch { it.startsWith("nb-sport") }
        assertThat(about("strikking")).isEmpty()
        assertThat(about("music")).allMatch { it.startsWith("nb-music") }
        assertThat(listOf(" Musikk", "Norge", "Dyr og natur", "Norgeshistorie", "Fotball").map(Themes::canonical))
            .containsExactly("music", "norway", "animals", "norgeshistorie", "fotball")
    }

    private fun find(q: Question) = bundled.filter { it.language == q.language }.let { SameQuestion(it).find(q, it) }

    private fun written(text: String, answer: String, language: String = "nb") = Question(
        id = "new", type = QuestionType.WRITTEN, language = language, category = "x", difficulty = Difficulty.EASY,
        audience = Audience.FAMILY, text = text, written = WrittenAnswer(answer), explanation = "", source = Source.AI, createdAt = Instant.EPOCH,
    )
}
