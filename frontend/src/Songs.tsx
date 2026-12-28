import { useState } from 'react'
import type { Music, Quiz } from './api'
import { useTexts } from './texts'

const spotifyLink = (song: Music) =>
  `https://open.spotify.com/search/${encodeURIComponent(`${song.artist} ${song.title}`)}`

interface Props {
  quiz: Quiz
  locked: boolean
  onClipSeconds: (seconds: number) => void
}

/**
 * The songs of the quiz, for the quizmaster's phone. Opened on the TV, Spotify would show everyone the title. The
 * list is copied and sent as a message, because only this computer can reach the quiz server.
 */
export function Songs({ quiz, locked, onClipSeconds }: Props) {
  const t = useTexts()
  const [copied, setCopied] = useState('')
  const songs = quiz.questions.flatMap(({ question, hasAudioFile }, i) =>
    question.music ? [{ id: question.id, position: i + 1, music: question.music, hasAudioFile }] : [],
  )
  const { clipSeconds } = quiz.brief

  function copy() {
    const list = songs.filter((s) => !s.hasAudioFile)
      .map((s) => `${s.position}. ${s.music.artist}, «${s.music.title}»\n${spotifyLink(s.music)}`)
      .join('\n\n')
    navigator.clipboard.writeText(list).then(() => setCopied(t.copied), () => setCopied(t.copyFailed))
  }

  return (
    <section className="band kind-music">
      <div className="songs">
        <div>
          <h2>{t.songsTitle}</h2>
          <p>{t.songsHelp}</p>
          <div className="row">
            <button className="dark" disabled={songs.every((s) => s.hasAudioFile)} onClick={copy}>{t.copySongs}</button>
            <span role="status">{copied}</span>
          </div>
          <div className="field">
            <label htmlFor="clip">{t.clipSeconds}</label>
            <input
              key={clipSeconds}
              id="clip"
              className="number"
              type="number"
              min={5}
              max={120}
              defaultValue={clipSeconds}
              disabled={locked}
              onBlur={(e) => {
                const seconds = e.target.valueAsNumber
                if (!Number.isInteger(seconds) || seconds < 5 || seconds > 120) e.target.value = String(clipSeconds)
                else if (seconds !== clipSeconds) onClipSeconds(seconds)
              }}
            />
          </div>
        </div>
        <div>
          <ul>
            {songs.map((s) => (
              <li key={s.id}>
                <span className="position">{s.position}</span>
                <strong>{s.music.artist}, «{s.music.title}»</strong>
                {s.hasAudioFile ? <span>{t.ownFile}</span>
                  : <a href={spotifyLink(s.music)} target="_blank" rel="noreferrer">{t.findInSpotify}</a>}
              </li>
            ))}
          </ul>
          <p>{t.ownFileHelp}</p>
        </div>
      </div>
    </section>
  )
}
