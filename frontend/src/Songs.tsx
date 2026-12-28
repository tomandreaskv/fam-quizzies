import { useState } from 'react'
import { api, type Music, type Quiz } from './api'
import { Listen, spotifyLink } from './Listen'
import { clock, SongStart } from './SongStart'
import { Status } from './Status'
import { useTexts } from './texts'

interface Props {
  quiz: Quiz
  locked: boolean
  onClipSeconds: (seconds: number) => void
  onChange: (work: () => Promise<Quiz>) => void
}

/**
 * The songs of the quiz. On a Mac the quiz plays them in Spotify, once each has a link to the right track. Elsewhere
 * the quizmaster plays them on a phone, because Spotify on the TV would show everyone the title.
 */
export function Songs({ quiz, locked, onClipSeconds, onChange }: Props) {
  const t = useTexts()
  const [copied, setCopied] = useState('')
  const songs = quiz.questions.flatMap(({ question, player, spotifyTrackId, needsStart }, i) =>
    question.music ? [{ question, music: question.music, position: i + 1, player, spotifyTrackId, needsStart }] : [],
  )
  const { clipSeconds } = quiz.brief
  const mac = quiz.spotifyAvailable
  const searching = quiz.findingSongs?.running ?? false
  const missing = songs.filter((s) => !s.player)
  const canSearch = mac && missing.some((s) => !s.question.personal)
  const needStart = songs.some((s) => s.needsStart)

  function copy() {
    const list = songs.filter((s) => s.player !== 'FILE')
      .map((s) => `${s.position}. ${s.music.artist}, «${s.music.title}» (${t.startsAt(clock(s.music.startSeconds))})\n${spotifyLink(s.music, s.spotifyTrackId)}`)
      .join('\n\n')
    navigator.clipboard.writeText(list).then(() => setCopied(t.copied), () => setCopied(t.copyFailed))
  }

  return (
    <section className="band kind-music">
      <div className="songs">
        <div>
          <h2>{mac ? t.songsTitleMac : t.songsTitle}</h2>
          <p>{mac ? t.songsHelpMac : t.songsHelp}</p>
          <p>{t.startHelp}</p>
          {mac && missing.length > 0 && <p><strong>{t.songsMissing(missing.length)}</strong></p>}
          <div className="row">
            {(canSearch || needStart) && (
              <button className="dark" disabled={locked || searching} onClick={() => onChange(() => api.findSongs(quiz.id))}>
                {searching ? t.findingSongs : canSearch ? t.findSongs : t.findStarts}
              </button>
            )}
            <button className={mac ? 'link' : 'dark'} disabled={songs.every((s) => s.player === 'FILE')} onClick={copy}>{t.copySongs}</button>
            <span role="status">{copied}</span>
          </div>
          <Status busy={null} problem={quiz.findingSongs?.problem ?? null} />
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
              <li key={s.question.id}>
                <span className="position">{s.position}</span>
                <strong>{s.music.artist}, «{s.music.title}»</strong>
                {s.player === 'FILE' ? (
                  <div className="tools">
                    <span>{t.ownFile}</span>
                    <Listen question={s.question} player={s.player} spotifyTrackId={null} clipSeconds={clipSeconds} />
                  </div>
                ) : mac ? (
                  <MacSong
                    key={s.spotifyTrackId}
                    song={s}
                    clipSeconds={clipSeconds}
                    locked={locked}
                    onLink={(link) => onChange(async () => { await api.linkSong(s.question.id, link); return api.quiz(quiz.id) })}
                  />
                ) : <a href={spotifyLink(s.music, s.spotifyTrackId)} target="_blank" rel="noreferrer">{t.findInSpotify}</a>}
                <SongStart
                  key={`${s.player} ${s.spotifyTrackId}`}
                  question={s.question}
                  player={s.player}
                  disabled={locked}
                  onSave={(seconds) => onChange(async () => { await api.startSongAt(s.question.id, seconds); return api.quiz(quiz.id) })}
                />
              </li>
            ))}
          </ul>
          <p>{t.ownFileHelp}</p>
        </div>
      </div>
    </section>
  )
}

const TRACK_LINK = '\\s*(https://open\\.spotify\\.com/(intl-[a-z\\-]+/)?track/|spotify:track:)[A-Za-z0-9]{22}(\\?.*)?\\s*'

function MacSong({ song, clipSeconds, locked, onLink }: {
  song: Quiz['questions'][number] & { music: Music }
  clipSeconds: number
  locked: boolean
  onLink: (link: string) => void
}) {
  const t = useTexts()
  const [changing, setChanging] = useState(!song.player)
  const [link, setLink] = useState('')
  if (!changing) {
    return (
      <div className="tools">
        <Listen question={song.question} player={song.player} spotifyTrackId={song.spotifyTrackId} clipSeconds={clipSeconds} />
        <button disabled={locked} onClick={() => setChanging(true)}>{t.wrongSong}</button>
      </div>
    )
  }
  return (
    <form className="song-link" onSubmit={(e) => { e.preventDefault(); onLink(link) }}>
      <a href={spotifyLink(song.music, null)} target="_blank" rel="noreferrer">{t.findInSpotify}</a>
      <input
        required
        pattern={TRACK_LINK}
        title={t.songLinkHelp}
        aria-label={t.songLink}
        placeholder={t.songLink}
        value={link}
        onChange={(e) => setLink(e.target.value)}
      />
      <button disabled={locked}>{t.saveLink}</button>
      {song.player && <button type="button" onClick={() => setChanging(false)}>{t.cancel}</button>}
    </form>
  )
}
