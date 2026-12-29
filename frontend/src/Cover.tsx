import type { ReactNode } from 'react'
import { Art } from './Art'
import type { Cover as CoverScene } from './scene'

/** Short titles fill the screen. Long words and long titles still fit beside the drawing. */
function titleSize(title: string) {
  const longestWord = Math.max(...title.split(/\s+/).map((word) => word.length))
  const forLength = title.length <= 14 ? 200 : title.length <= 28 ? 140 : title.length <= 60 ? 104 : 78
  return Math.max(60, Math.min(forLength, 1700 / longestWord))
}

/** Enough room for who is on each team, as long as there are not too many. */
const MOST_WITH_MEMBERS = 6

/** A screen without a question: the welcome, a new category, handing in the sheets. The same on the TV as in the control panel. */
export function Cover({ cover: { colour, art, label, title, text, rounds, parts, teams }, children }: { cover: CoverScene; children?: ReactNode }) {
  // The sofa stands on the floor, so the buttons can't be under it.
  const onSofa = art === 'sofa'
  return (
    <main className={`stage cover kind-${colour}`} key={title}>
      {(label || rounds) && (
        <div className="stage-top">
          <span>{label}</span>
          {rounds && (
            <div className="blocks" aria-hidden="true">
              {rounds.colours.map((c, i) => <div key={i} className={`kind-${c}${i === rounds.current ? ' current' : i < rounds.current ? ' played' : ''}`} />)}
            </div>
          )}
        </div>
      )}
      <div className="round">
        <div className="cover-main">
          <div className="cover-text">
            <h1 style={{ fontSize: `calc(${titleSize(title)} * var(--u))` }}>{title}</h1>
            <p>{text}</p>
            {parts && <ul className="cover-parts">{parts.map((part) => <li key={part.name} className={`kind-${part.colour}`}>{part.name}</li>)}</ul>}
            {teams && teams.length > 0 && (
              <ul className={`cover-teams${teams.length > MOST_WITH_MEMBERS ? ' many' : ''}`}>
                {teams.map((team, i) => (
                  <li key={i}>
                    <span className="team-name">{team.name}</span>
                    {team.members && teams.length <= MOST_WITH_MEMBERS && <span className="cover-members">{team.members}</span>}
                  </li>
                ))}
              </ul>
            )}
            {onSofa && children && <div className="cover-buttons">{children}</div>}
          </div>
          <Art name={art} />
        </div>
        {!onSofa && children && <div className="stage-bottom"><div /><div>{children}</div></div>}
      </div>
    </main>
  )
}
