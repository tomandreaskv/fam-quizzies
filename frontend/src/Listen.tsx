import type { Music, Question } from './api'
import { useTexts } from './texts'
import { useClip } from './useClip'

export const spotifyLink = (song: Music) =>
  `https://open.spotify.com/search/${encodeURIComponent(`${song.artist} ${song.title}`)}`

interface Props {
  question: Question
  hasAudioFile: boolean
  clipSeconds: number
}

/** Lets the quizmaster hear the song while preparing. An own file plays the same part as on the TV. */
export function Listen({ question: q, hasAudioFile, clipSeconds }: Props) {
  const t = useTexts()
  const clip = useClip(q.music, hasAudioFile, clipSeconds)
  if (!q.music) return null
  if (!hasAudioFile) {
    return <a className="button" href={spotifyLink(q.music)} target="_blank" rel="noreferrer">{t.hearInSpotify}</a>
  }
  return (
    <>
      <button onClick={clip.toggle}>{clip.running ? t.stopSong(clip.left ?? 0) : t.hearSong}</button>
      <audio ref={clip.audio} src={`/api/questions/${q.id}/audio`} preload="metadata" />
      {clip.failed && <span className="error" role="alert">{t.fileFailed}</span>}
    </>
  )
}
