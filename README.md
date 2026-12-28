# Family Quiz

Pick a category, answer the questions, and let AI write more when the stored ones run out.
The backend is Java 21 with Spring Boot, and the frontend is React with TypeScript.

## Run it

You need Java 21 and Node 22.

```sh
ant auth login   # or set ANTHROPIC_API_KEY, ant CLI: https://platform.claude.com/docs/en/cli-sdks-libraries/cli/quickstart
cd frontend && npm install && npm run build
cd ../backend && ./mvnw spring-boot:run
```

Open http://127.0.0.1:8080. The bundled questions work without an AI sign-in.

While you work on the frontend, keep the backend running and use `npm run dev`. Run the tests with `./mvnw test`.

## Questions

The first start copies 36 questions into `backend/data/questions.json`. Each one has metadata:

| Field | Used for |
|---|---|
| `difficulty`, `audience`, `language`, `tags` | Matching what the player asked for |
| `timesUsed`, `lastUsedAt` | A question played in the last 30 days counts as used up |
| `validUntil` | Dropping facts that go out of date |
| `flagged` | Set by "This question is wrong", and never used again |
| `verifiedAt`, `sources` | When the second AI confirmed the answer, and the pages it used |
| `source`, `createdAt` | Telling bundled questions (`seed`) from AI ones (`ai`) |

If fewer unplayed questions match than the player asked for, the AI asks a few follow-up questions and writes only the
missing ones, plus a few spares.

A second AI then checks every new question before it is saved:

1. It gets the question and the options, but not which one the writer marked as correct.
2. It searches the web and works out the answer itself.
3. The question is saved only if both agree on exactly one answer and a page from the search confirms it.

Rejected questions are logged and dropped, and the writer gets one more try if too few pass. The sources are shown after
each answer. This makes mistakes much less likely, but not impossible. The 36 bundled questions have not been through
this check.

The writer and the checker are set by `quiz.ai-model` and `quiz.ai-checker-model` in `application.properties`. The
check uses up to two web searches per question, which cost extra on the Anthropic account. Claude Opus 5.6 needs 30-day data retention on the
Anthropic account.

## Music

Put your own files in `backend/data/audio`, named `Artist - Title.mp3` (m4a, ogg, wav and flac work too). The quiz starts
and stops them by itself.

For other songs, a button searches for the song in Spotify and the quiz shows a timer. You press play and pause in
Spotify. The quiz does not control Spotify because the
[Spotify Developer Policy](https://developer.spotify.com/policy) says "Do not create a game, including trivia quizzes".

## Limits of this version

- The server only listens on this computer, since there is no login and AI requests cost money.
- Answers are sent to the browser with the questions, so a player could look them up.
