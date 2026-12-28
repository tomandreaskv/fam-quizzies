import { useEffect, useState } from 'react'
import { AnswerClock } from './AnswerClock'
import { Icon, Blocks, KindLabel } from './kind'
import { UsedSquare } from './BoardPlay'
import { DrawTeams } from './Draw'
import { JokerShow } from './Joker'
import { QuestionView } from './Round'
import type { Scene, SceneTeam } from './scene'
import type { SquareChange } from './board'
import { TeamsBar } from './ScoreBar'
import { Floating, ScoreMoment } from './ScoreMoment'
import { Sofa } from './Sofa'
import { SoloContext, useLanguage, useTexts } from './texts'
import { useScene } from './tvLink'
import { WheelDisc, WheelText } from './Wheel'

/** The window on the TV. It has nothing to press, except the click a browser needs to fill the screen. */
export function Tv() {
  const t = useTexts()
  const [full, setFull] = useState(!!document.fullscreenElement)
  /** After a reload the quiz is shown at once, with a smaller reminder. */
  const [begun, setBegun] = useState(sessionStorage.getItem('tv-begun') !== null)
  const scene = useScene(full)

  useEffect(() => {
    const update = () => setFull(!!document.fullscreenElement)
    document.addEventListener('fullscreenchange', update)
    return () => document.removeEventListener('fullscreenchange', update)
  }, [])

  const fill = () => {
    sessionStorage.setItem('tv-begun', '')
    setBegun(true)
    // If the browser refuses, the quiz is still shown in the window.
    document.documentElement.requestFullscreen({ navigationUI: 'hide' }).catch(() => {})
  }
  if (!begun) {
    return (
      <button className="stage tv-start kind-closest" onClick={fill}>
        <span className="tv-start-title">{t.tv.clickHere}</span>
        <span>{t.tv.dragFirst}</span>
      </button>
    )
  }
  return (
    <div className={full ? 'tv full' : 'tv'} onClick={full ? undefined : fill}>
      <SoloContext value={!!scene?.solo}><SceneView scene={scene} /></SoloContext>
      {!full && <button className="tv-hint dark">{t.tv.clickToFill}</button>}
    </div>
  )
}

function SceneView({ scene }: { scene: Scene | null }) {
  const t = useTexts()
  if (!scene) return <TextScene scene={{ kind: 'text', colour: 'closest', title: t.appName, text: t.tv.waiting, sofa: true }} />
  switch (scene.kind) {
    case 'text':
      return <TextScene scene={scene} />
    case 'question':
      return (
        <main className={`stage kind-${scene.colour}${scene.teams ? ' scored' : ''}`}>
          <div className="stage-top">
            <span>{scene.top}</span>
            {scene.blocks && <Blocks questions={scene.blocks.questions} current={scene.blocks.current} />}
            {scene.side && <span>{scene.side}</span>}
          </div>
          <div className="round">
            <QuestionView
              question={scene.question}
              revealed={scene.revealed}
              picked={scene.picked}
              aloud={scene.aloud}
              song={scene.song}
              below={scene.song && scene.song.left !== null && <p role="status">{scene.song.left > 0 ? t.listen : t.songOver}</p>}
            />
            <div className="stage-bottom">
              <div>
                {!scene.aloud && <KindLabel question={scene.question} />}
                {scene.bonus && <p className={`bonus on${scene.bonus.length > 70 ? ' long' : ''}`}>{scene.bonus}</p>}
                {scene.note && <p className="turn-now">{scene.note}</p>}
                {scene.change && <ScoreMoment change={scene.change} />}
              </div>
              {scene.time && <AnswerClock clock={scene.time} />}
            </div>
          </div>
          {scene.teams && <SceneTeams teams={scene.teams} answered={scene.revealed} change={scene.change} />}
        </main>
      )
    case 'standings':
      return (
        <main className="stage result kind-closest">
          <div className="result-text">
            <h1>{scene.title}</h1>
            {scene.text && <p>{scene.text}</p>}
          </div>
          <ol className="places">
            {scene.places.map(({ place, names, points }) => (
              <li key={names[0]} className={place === 1 ? 'first' : ''}>
                {names.map((name) => (
                  <div key={name} className="placed">
                    <span className="place">{place}</span>
                    <span className="team-name">{name}</span>
                    <strong>{points}</strong>
                  </div>
                ))}
              </li>
            ))}
          </ol>
        </main>
      )
    case 'wheel':
      return (
        <main className="stage result kind-closest">
          <div className="result-text">
            <WheelText {...scene} />
          </div>
          <WheelDisc segments={scene.segments} landed={scene.landed} />
        </main>
      )
    case 'draw':
      return (
        <main className="stage between kind-choice">
          <div className="round">
            <h1 key={scene.title} className="huge pop">{scene.title}</h1>
            <DrawTeams teams={scene.teams} starter={scene.starter} settled={scene.settled} />
          </div>
        </main>
      )
    case 'joker':
      return (
        <main className="stage between joker">
          <div className="round">
            <h1 className="huge">{scene.title}</h1>
            <p className="final-category">{scene.category}</p>
            <p>{scene.text}</p>
          </div>
          <JokerShow />
        </main>
      )
    case 'board': {
      const { categories, rows, teams } = scene
      return (
        <main className="stage scored board kind-choice">
          <div className="stage-top"><span>{scene.title}</span><span key={scene.side} className={teams.some((team) => team.on) ? 'turn-now' : ''}>{scene.side}</span></div>
          <div className="round">
            <div className={rows.length > 4 || categories.length > 4 ? 'board-grid tight' : 'board-grid'} style={{ gridTemplateColumns: `repeat(${categories.length}, minmax(0, 1fr))`, gridTemplateRows: `auto repeat(${rows.length}, minmax(0, 1fr))` }}>
              {categories.map((category) => <h2 key={category}>{category}</h2>)}
              {rows.flatMap((row, i) => row.map((square, column) => (
                <div key={`${i} ${column}`} className={!square ? '' : square.winner === null ? 'square' : 'square used'}>
                  {square && (square.winner === null ? square.value : <UsedSquare winner={square.winner} points={square.points} />)}
                </div>
              )))}
            </div>
          </div>
          <SceneTeams teams={teams} answered={false} />
        </main>
      )
    }
  }
}

function TextScene({ scene }: { scene: Extract<Scene, { kind: 'text' }> }) {
  if (scene.sofa) {
    return (
      <main className={`stage end kind-${scene.colour}`}>
        <div>
          <h1>{scene.title}</h1>
          <p>{scene.text}</p>
        </div>
        <Sofa />
      </main>
    )
  }
  return (
    <main className={`stage between kind-${scene.colour}`}>
      <div className="round">
        <h1 className="huge">{scene.title}</h1>
        {scene.strong && <p className="final-category">{scene.strong}</p>}
        <p>{scene.text}</p>
        {scene.limits && (
          <ul className="bet-limits">
            {scene.limits.map(({ name, text }) => <li key={name}><span className="team-name">{name}</span><strong>{text}</strong></li>)}
          </ul>
        )}
      </div>
    </main>
  )
}

/** Before the answer, a team that stands out is the one whose turn it is. Afterwards, it is one that was right. */
function SceneTeams({ teams, answered, change }: { teams: SceneTeam[]; answered: boolean; change?: SquareChange | null }) {
  const t = useTexts()
  const language = useLanguage()
  return (
    <section className="score-bar" aria-label={t.scoreboard}>
      <TeamsBar count={teams.length}>
        {teams.map((team) => (
          <div key={team.id} className="team">
            <div className={team.on ? 'shown on' : 'shown'}>
              <span className="team-name">{team.name}</span>
              {team.guess !== null && <span className="guessed">{team.guess.toLocaleString(language, { useGrouping: false, maximumFractionDigits: 10 })}</span>}
              <strong>{team.text}</strong>
              {answered && team.on && <Icon name="check" />}
              {change?.id === team.id && <Floating change={change} />}
            </div>
          </div>
        ))}
      </TeamsBar>
    </section>
  )
}
