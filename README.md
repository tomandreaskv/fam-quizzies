# Familiequiz

Make a quiz for a specific evening and group of people, look it over, and play it later. The screens and the questions
are in Norwegian by default, and also available in English.

1. Describe the evening and choose categories, players and types of question. Drag the bar under "Fordeling" to give some
   categories more questions than others.
2. The AI asks a few follow-up questions, picks stored questions that fit, and writes new ones.
3. A second AI checks every new question against web sources.
4. You reorder, swap, edit or remove questions, and add your own about the family.
5. Comment on questions, in the editor or while you rehearse alone. The AI suggests new versions, which go through the same check, and you
   accept or refuse each one.
6. Play the saved quiz, with or without points. This needs no AI.

The backend is Kotlin with Spring Boot, built with Gradle, and the frontend is React with TypeScript.

## Run it

You need Java 21 and Node 22, or [only Docker or Podman](#in-a-container).

For the AI, copy `backend/.env.example` to `backend/.env` and write your key after `ANTHROPIC_API_KEY=`. Git ignores
`.env`. You can also sign in with `ant auth login` instead of using a key
([ant CLI](https://platform.claude.com/docs/en/cli-sdks-libraries/cli/quickstart)).

```sh
cp backend/.env.example backend/.env   # Windows: copy backend\.env.example backend\.env
cd frontend && npm install && npm run build
cd ../backend && ./gradlew bootRun   # Windows: gradlew.bat bootRun
```

Open http://127.0.0.1:8080. Without a key, or without credit, you can still make and play whole quizzes from the stored questions and your own.

The AI uses credit from the [Claude Console](https://platform.claude.com/spending/billing). Claude Max, Ultra and Team plans
[include some each month](https://platform.claude.com/docs/en/about-claude/api-credits-for-subscribers), but you have to link it
to your Console organization first. The app says so when the credit is used up.

Only the backend talks to the AI, so the key never reaches the browser. Claude Opus 5.6 needs 30-day data retention on
the Anthropic account. Each new question uses up to three web searches, which cost extra.

Claude Sonnet 5.6 writes the questions, because it costs half as much for each token, and Claude Opus 5.6 checks the
answers. Change `QUIZ_AI_MODEL` and `QUIZ_AI_CHECKER_MODEL` in `backend/.env` to use other models, and restart. The editor
shows roughly what the AI has cost for each quiz, and [What the AI has cost](#what-the-ai-has-cost) has the statistics. The [Claude Console](https://platform.claude.com/spending/billing) has the real amount.

### In a container

With Docker or Podman you need neither Java nor Node, so this is the easy way to run the quiz on another computer.

```sh
docker compose up --build   # Podman: podman compose up --build
```

Open http://127.0.0.1:8080, and press Ctrl+C to stop. The first build downloads everything and takes a few minutes. After
that the quiz starts without internet if you leave out `--build`.

- Your quizzes, family questions and audio files are in `backend/data`, and the key is in `backend/.env`. Neither is built
  into the image. Copy them yourself to use the same quizzes on another computer, since git ignores both.
- The quiz can't control Spotify from a container, not even on a Mac. Use your own audio files, or play the songs from your
  phone. For Spotify on a Mac, run the quiz directly as described above.
- Stop the quiz here before you start it the other way. Both use port 8080 and the same files.

### While you develop

While you work on the frontend, keep the backend running and use `npm run dev`. Run the tests with `./gradlew test`
in `backend` and `npm test` in `frontend`.

### What the AI has cost

"Se hva AI-en har kostet" on the front page shows the cost in all, for each quiz and for each new question, and how much
goes to writing and to checking. Deleted quizzes are still counted. Below is a calculator for what the AI would cost if you
made quizzes for others. It starts with your own cost for a new question.

The app saves the tokens and searches of each answer from the AI. The first time it starts with this version, it reads
what you used before from the log, which goes two weeks back. The prices are in `AiCost.kt`, so update them if they change.

#### Comparing checkers

The check costs the most. To see if a cheaper checker is good enough, stop the app and run this in `backend`:

```sh
./gradlew bootRun --args='--quiz.compare-checkers=true'
```

Three checkers get the same twelve questions: Opus 5.6 as today, Opus 5.6 that thinks less, and Sonnet 5.6. Eight of the
questions are right and should pass. Four have a mistake and should be stopped. The report shows what each checker cost and
got wrong, and is saved in `backend/data/checker-comparison.txt`. It uses real credit, and starts no more checks once it has
cost 5 dollars. No quiz or question is changed. To use another checker afterwards, change `QUIZ_AI_CHECKER_MODEL` or
`QUIZ_AI_CHECKER_EFFORT` in `backend/.env`.

## Stored questions first

The AI writes only the questions that are not already stored. While you fill in a new quiz, you see how many you have.

- Music, science, film, Norway, sport, geography, history, food and drink, and animals and nature are built in, each with
  Norwegian questions that work without the AI. If you had made one of them yourself, it is now one with the built-in one,
  with its questions and quizzes.
- A theme also finds questions stored under other categories, by their tags and by the words in the question. So "romfart"
  gets the questions about space that are stored under science. The quiz shows them under the theme you chose.
- If that is not enough for a theme of your own, or if you have described the people, the AI chooses among the stored
  questions first. That is one small request without web searches.
- Say who will be there, and they do not get questions they have heard before. See [who has heard what](#who-has-heard-what).
- Without guests, questions played in the last 30 days are left out, unless you choose "Også nylig spilte".
- Choose "Minst halvparten nye" for a mix, or "Lag bare nye" to get only new questions.

"Se alle spørsmålene" on the front page lists everything that is stored, with answers. Search it, or choose a category, what has
never been played, or what should be checked again. The list only shows questions in the language you use the app in.

A new question that asks nearly the same as a stored one, also in other words, is dropped before the check, which is the
part that costs the most. The comparison is done without AI, so it misses questions that are worded in a completely
different way. If some of the questions you have already look alike, the front page links to a list where you choose which
to keep. A question that is used in a saved quiz can't be removed there. When the AI changes a question after your comment,
the new version replaces the old one, unless another quiz uses it.

## Who has heard what

When you start a quiz, the app saves who was there and which questions they heard. Next time, new guests can get questions
that others have heard, and the same guests get others. Choose the guests when you make the quiz, in the editor, or just
before you start. One press chooses the same people as last time.

Before the quiz starts you choose whether to play individually or in teams. The people you ticked are the players, or you put
them on teams, one by one or at random. You can write more names there, and they count as having heard the questions too. Up to
10 teams or players can take part. The people on a team are only shown on this screen.
When everyone plays alone, the screens and the sheets speak of players instead of teams. Those texts are in `soloTexts.ts`.

- You can also use questions that only some of the guests have heard. Those that the fewest have heard are used first.
- The editor marks the questions someone has heard, so you can swap them. Swapping follows the same rule.
- The dress rehearsal does not count. Tick "Dette er bare en test" when you try the quiz for real, or remove the evening
  afterwards under "Spilte quizer" on the front page. There you can also empty the whole history, so every question counts
  as new. The questions, the quizzes and the names of the guests are kept.
- There you can also add who was there for quizzes you played before, and correct the list.

The names are in `backend/data` only. They are never sent to the AI or logged.

## How an answer is checked

- The checker sees the question but not which answer the writer marked. It searches the web and answers by itself.
- Both must arrive at the same single answer.
- The checker judges who is behind each source, and ignores the unreliable ones.
- The backend then applies its own rules. A source must be a page the search really returned. One page on a trusted site
  is enough, and other sites need two different ones that agree. Blocked sites never count.

The trusted and blocked sites are `quiz.trusted-sites` and `quiz.blocked-sites` in
[application.properties](backend/src/main/resources/application.properties). The editor links to the sources, because no
check is perfect.

## Questions without options

With "Skriv svaret" the teams write the answer themselves, such as a name or the title of a song. Nothing is typed into the
app. The answer sheet has a line to write on, and the answer key also lists other forms that give a point, such as just the
last name. To remove the options from a question you already have, edit it and choose this type. The right answer is kept.

## The TV window and the control panel

When you start a quiz, choose how to show it. "TV-vindu og kontrollpanel" uses two windows of the same browser:

- **The control panel** (`#/quiz/<id>/control/0`) stays on your own screen. Here you go to the next question, start and stop
  songs, show answers, enter points, and run the wheel, the board, the final and tie-breaks. Beside the screen you see the
  answer, the song, the bonus, what comes next and the standings.
- **The TV window** (`#/tv`) shows only the quiz, with nothing to press. It never gets an answer, a song title or a hidden
  bonus before you show it. While you enter points, it says that you are counting.

Extend the desktop to the TV, do not mirror it. Press "Åpne TV-vinduet", drag the new window to the TV and click in it once.
It then fills the whole screen without the address bar, which a browser only allows after a click. On a Mac, keep
"Displays have separate Spaces" on in System Settings, Desktop & Dock. Otherwise your own screen goes black.

The quiz opens with a welcome screen that shows its name, the categories and who is playing. Press "Vi begynner" when everyone is ready.
Each category then has a screen of its own with a drawing, and the quizmaster's own categories share one. Without answer sheets,
those screens only come when the questions are sorted by category.

You can reload either window without losing your place. After reloading the TV window, click in it again for full screen.
Until the TV window is open, the control panel hides the answer behind a button.

With one screen, or if you mirror it, choose "Alt i ett vindu". Then the buttons are on the same screen as the questions.

### Colours

The colours are chosen to work for people who are colour blind or see poorly. All text on a coloured background meets WCAG AA (4.5 to 1),
and `test/colours.test.ts` checks it. The test also simulates the three kinds of colour blindness on the wheel of fortune. Never let a colour
be the only sign of something: give it a word, a symbol or a different shape too.

## Points, bonus and tie-breaks

Choose when the answers come, in the editor or when you write the teams. The dress rehearsal follows the same order:

- **Answer sheets, after each category.** This is what you get if you choose nothing. Say how many teams there are, and print them all at once, one for each
  team and category. The sheets show the numbers, but not the
  questions. The quiz is played one category at a time, and the answers come when the sheets are handed in. Under each
  answer you press the teams that were right, and the quiz adds up the category. In closest wins you can write their numbers,
  and the quiz finds the closest. You can also skip the marking and write one total per team. A written total counts instead
  of the marks. There is an answer key to print too.
- **Answer sheets, at the very end.** All the categories are asked first. Then the answers and points come one category at a
  time. There are no standings along the way, so nothing can come between the categories.
- **No sheets, after each question.** The answer comes at once, and you press the ones who were right.

Tick "Nedtelling for å skrive svaret" in the same place to give the teams a limited time for each answer, 30 seconds unless you
change it. The clock is large on the TV, turns red for the last five seconds, and then asks them to put down their pens. It
starts when the question appears, or when the song is over. You can stop it, add ten seconds or drop it for a question. It never
moves on or shows an answer by itself, and it goes on where it was after a reload. It is also there in the final, in tie-breaks and
in the dress rehearsal, but not on the Jeopardy board, where the teams answer aloud.

When the answers come at the very end, you can print one sheet per category or one sheet for the whole quiz. The answer key has
the same layout.

Printing the sheets puts the questions in order by category. If the quiz changes afterwards, you are told to print again.
The standings are saved as you go, so a reload loses nothing.

Tick "Bonus" on a question in the editor if it has a chance of an extra point, such as naming the artist too. It counts
only when you turn it on during the quiz, with the star that is on every question. Nothing on the TV or the answer sheets
gives a bonus away before that. Every line on the sheets has the same extra field, and only the answer key shows where the bonuses are.

Write what you have in mind for a bonus, and the AI makes a question and an answer of it, with the same check against web
sources as other questions. You accept or refuse it. You can also write both yourself, without AI, and on family questions
that is the only way, since nothing from those is sent. The answer to the bonus is in the answer key.

There are two extras you can turn on for a quiz, under the questions in the editor:

- **Something between the categories.** You choose which transitions have a wheel of fortune or a Jeopardy board. It comes
  with the standings after that category, and the new standings are shown before the next one. The team in last place spins the wheel, or one is drawn if
  several share it. You choose the fields and the dares, and a spin can be skipped or undone. The board has [its own section](#jeopardy-board).
- **All or nothing.** The last question becomes a final. The teams see the category, bet some of their points in secret, and
  then get the question. A right answer adds the bet, and a wrong one takes it. Everyone may bet at least 2 points. The
  final has a sheet of its own.

If it is a tie, choose between two ways to settle it. In a showdown the closest guess wins, and in last one standing a
wrong answer puts you out. They use stored questions that are not in the quiz. You can look them over in the editor.

## Jeopardy board

Choose the board for one or more transitions, and follow the link there to make it. You choose the categories, the number of
rows and how many hidden jokers there are. The board is filled with stored questions that are not in the quiz, easy at
the top and hard at the bottom. The AI can write and check questions for the squares that are still empty, and you can swap
any of them beforehand.

The board never gets a question that is like one in the quiz, its bonuses or the tie-breaks. That means one that asks nearly
the same, plays the same song or gives away the answer. The quiz does not get one that is like a square either. This works
without the AI, but it can miss a question in completely different words. If you change a question by hand so that it is like
a square, the editor and the board tell you, and you can swap the square.

If a square stays empty, the board shows how many stored questions there are about the category, and why they are not used.
You can let it use those that were played recently, that you swapped out, that are true or false, or that are made for
another age group. "Closest wins", unchecked questions and those that are like one in the quiz are never used.

- The first time the board opens, the quiz draws which team starts. You can also press the team that goes first yourself. A
  reload does not draw again.
- In the board editor you choose who gets the next square: the teams take turns, or whoever was right chooses, as in
  Jeopardy. If nobody was right, the turn goes on to the next team in line.
- The team that chose the square answers aloud first. The other teams may give another answer before you show the right
  one. Then press the first team that was right. A square gives as many points as its row, and a wrong answer costs nothing.
- Behind a joker, only the team that found it answers. A jester's hat dances across the screen, and the team bets up to all its points, or up to the value of the bottom row
  if it has fewer. A wrong answer takes the bet, but never below zero.
- When a team gets or loses points, the screen shows how many, the new total and the change of place.
- Press a used square to correct the points. The board remembers the used squares, so it can come back later in the quiz.

## Family questions

Choose a template such as "Hvem i familien har en gang ___?" and fill in the blanks. What you write is kept on your
computer, never sent to the AI, and never used in another quiz. The same goes for a stored question that you edit.

The description of the evening, your follow-up answers and your comments on shared questions are sent to the AI, so leave
names and private details out. Comments on your own questions are never sent.

## Files

The app searches an in-memory database (H2). It is loaded from `backend/data` at startup, and every change is written back.
Git ignores the whole folder.

| File | Contents |
|---|---|
| `questions.json` | Shared questions, both bundled and from the AI |
| `private-questions.json` | Your own questions, in the same format |
| `quizzes.json` | Saved quizzes, which point to questions by id, with the teams and points from the latest time |
| `play-history.json` | When each question was played |
| `evenings.json` | Each evening a quiz was played, with the names of the guests and the questions they heard |
| `guests.json` | Names of guests from before you emptied the history |
| `ai-usage.json` | The model, tokens, searches and cost of each answer from the AI, but nothing it was asked or answered |
| `family-templates.json` | Templates the AI has added |
| `spotify-tracks.json` | For each song, the Spotify link and where it starts, found by the AI or chosen by you |
| `removed-questions.json` | Questions you removed because another asks the same. To get one back, move it to `questions.json` while the quiz is stopped |
| `kept-pairs.json` | Questions that look alike, where you chose to keep both |
| `hidden-categories.json` | Categories you removed. Their questions are kept, and using the name again brings it back |

`questions.json` can be used in other apps. Each file has a `schemaVersion`, and a question looks like this:

```json
{
  "id": "nb-norway-02",
  "type": "MULTIPLE_CHOICE",
  "language": "nb",
  "translationOf": null,
  "category": "norway",
  "difficulty": "EASY",
  "audience": "FAMILY",
  "tags": ["geography"],
  "text": "Hva heter Norges lengste elv?",
  "options": [{ "id": "a", "text": "Tana" }, { "id": "b", "text": "Glomma" }],
  "correctOptionId": "b",
  "number": null,
  "written": null,
  "explanation": "Glomma er 621 kilometer lang.",
  "music": null,
  "validUntil": null,
  "source": "BUNDLED",
  "createdAt": "2026-12-28T00:00:00Z",
  "personal": false,
  "audit": {
    "status": "VERIFIED",
    "checkedAt": "2026-12-28T00:00:00Z",
    "sources": ["https://en.wikipedia.org/wiki/Glomma"],
    "note": null
  }
}
```

`TRUE_FALSE` questions have the option ids `true` and `false`. `CLOSEST_NUMBER` questions have
`"number": { "value": 2469, "unit": "meter" }` instead of options. `WRITTEN` questions have
`"written": { "text": "Edvard Munch", "accepted": ["Munch"] }`.

## Log

The terminal shows what the backend does, and the same lines are saved in `backend/data/logs/familyquiz.log`. Old files are
kept for two weeks. You see each request, each call to the AI with time and tokens, why questions were rejected, what
changed in the in-memory database, which JSON file was saved, and when Spotify was started and stopped.

Lines about the same request share an eight-character id, also when the work goes on in the background. Search for it to
follow one request from start to end:

```sh
grep 1a2b3c4d backend/data/logs/familyquiz.log
```

For more details, set `QUIZ_LOG_LEVEL=DEBUG` in `backend/.env` and restart. The API key, family questions, comments, team
names and the description of the evening are never logged. DEBUG also shows the text of questions the check rejected.

## Music

Put your own files in `backend/data/audio`, named `Artist - Title.mp3` (m4a, ogg, wav and flac work too). The quiz stops
them by itself after the number of seconds you choose.

Songs start roughly where the chorus begins. The times come from the AI, so listen to each song and adjust it: press the
time next to the song in the editor, or use the slider in the dress rehearsal, and press "Start her" when the song is where
you want it. The choice is kept for that song in every quiz. Drag to 0:00 to use the intro instead.

On a Mac, the quiz can also start and stop songs in your own Spotify app. Each song needs a link to its track. The stored
songs have one, the AI finds the rest with a web search, and you can paste a link yourself. Listen to every song in the
editor before the evening. The first time, macOS asks whether the quiz may control Spotify. If you say no, turn it on
under System Settings, Privacy & Security, Automation. Spotify comes to the front when a song starts, and its
window shows the title. The quiz hides it and gives the focus back to the browser, but it can be visible for a moment. So
extend the desktop to the TV instead of mirroring it, with the [TV window](#the-tv-window-and-the-control-panel) on the TV
and Spotify on the Mac's own screen. The quiz
uses the scripting built into macOS and the Spotify app ([spotify.js](backend/src/main/resources/spotify.js)).

The quiz turns down Spotify's own volume while the song loads and moves to its start point, and fades it in when it plays evenly.
It takes a second or two from you press the button until you hear the song. If Spotify's volume should ever stay at zero, turn it up
in Spotify before the next song.

While a song plays, the quiz checks that Spotify does not start it over, and moves it back to where it should be if it does.
The terminal then shows a line with `SpotifyPlayer` and "While the song played".

On other computers, play the songs from your own phone. The editor lists them with links and start times to copy and send
to yourself, and the quiz only counts down.

The quiz does not use Spotify's Web API, because the [Spotify Developer Policy](https://developer.spotify.com/policy) says
"Do not create a game, including trivia quizzes". The policy does not mention scripting the app on your own Mac.

## Limits of this version

- The server only listens on this computer, since there is no login and AI requests cost money.
- The answers are sent to the browser with the questions, so a player could look them up.
