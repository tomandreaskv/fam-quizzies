import type { Music, Player, Question } from './api'
import { songProblem, useTexts } from './texts'
import { useClip } from './useClip'

export const spotifyLink = (song: Music, trackId: string | null) =>
  trackId ? `https://open.spotify.com/track/${trackId}`
    : `https://open.spotify.com/search/${encodeURIComponent(`${song.artist} ${song.title}`)}`

interface Props {
  question: Question
  player: Player | null
  spotifyTrackId: string | null
  clipSeconds: number
}

/** Lets the quizmaster hear the song while preparing. It plays the same part as on the TV. */
export function Listen({ question: q, player, spotifyTrackId, clipSeconds }: Props) {
  const t = useTexts()
  const clip = useClip(q, player, clipSeconds)
  if (!q.music) return null
  if (!player) {
    return <a className="button" href={spotifyLink(q.music, spotifyTrackId)} target="_blank" rel="noreferrer">{t.hearInSpotify}</a>
  }
  return (
    <>
      <button disabled={clip.starting} onClick={clip.toggle}>
        {clip.starting ? t.startingSong : clip.running ? t.stopSong(clip.left ?? 0) : t.hearSong}
      </button>
      {player === 'FILE' && <audio ref={clip.audio} src={`/api/questions/${q.id}/audio`} preload="metadata" />}
      {clip.running && clip.nowPlaying && <span role="status">{t.nowPlaying(clip.nowPlaying)}</span>}
      {clip.problem && <p className="error" role="alert">{songProblem(t, clip.problem)}</p>}
    </>
  )
}
