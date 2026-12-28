import type { ReactNode } from 'react'
import { isLofoten } from './kind'
import { Sofa } from './Sofa'

const INK = '#1B1730'
const [BLUE, RED, YELLOW, PINK, TEAL, WHITE] = ['#2340D9', '#BE2E19', '#FFC629', '#FF9EC4', '#006D77', '#FFFFFF']

export type ArtName = 'sofa' | 'record' | 'planet' | 'film' | 'mountains' | 'lofoten' | 'house' | 'cards' | 'sheets' | 'tally' | 'podium'

const ART_OF: Record<string, ArtName> = { music: 'record', science: 'planet', film: 'film', norway: 'mountains', family: 'house' }

/** The drawing for a category. The quizmaster's own categories share one, except Lofoten. */
export const artOf = (category: string): ArtName => ART_OF[category] ?? (isLofoten(category) ? 'lofoten' : 'cards')

/**
 * Flat drawings in the colours of the quiz, for the screens without a question. A drawing can get any background, so
 * whatever touches it needs an outline.
 */
export function Art({ name }: { name: ArtName }) {
  if (name === 'sofa') return <Sofa />
  return <svg className={`art ${name}`} aria-hidden="true" viewBox="0 0 600 600">{ART[name]}</svg>
}

/** A sheet of paper with lines to write on. */
const paper = (transform: string, marks: ReactNode = null) => (
  <g transform={transform}>
    <rect x="-125" y="-165" width="250" height="330" rx="16" fill={WHITE} stroke={INK} strokeWidth="8" />
    <rect x="-95" y="-135" width="120" height="26" rx="8" fill={YELLOW} />
    {[-70, -20, 30, 80, 130].map((y) => <path key={y} d={`M-60 ${y}H95`} stroke="#C9C5D8" strokeWidth="7" strokeLinecap="round" />)}
    {[-78, -28, 22, 72, 122].map((y) => <circle key={y} cx="-84" cy={y + 4} r="8" fill={INK} />)}
    {marks}
  </g>
)

const gull = (transform: string) => (
  <g transform={transform}>
    <path d="M0 14C-22-26-66-34-104-10C-70-10-40 4-22 30zM0 14C22-26 66-34 104-10C70-10 40 4 22 30z" fill={WHITE} stroke={INK} strokeWidth="9" strokeLinejoin="round" />
    <path d="M-104-10C-92-18-80-22-68-23L-62-8C-76-12-90-12-104-10zM104-10C92-18 80-22 68-23L62-8C76-12 90-12 104-10z" fill={INK} />
    <ellipse cx="0" cy="24" rx="24" ry="19" fill={WHITE} stroke={INK} strokeWidth="9" />
    <path d="M-8 26h16l-8 16z" fill={YELLOW} stroke={INK} strokeWidth="5" strokeLinejoin="round" />
    <circle cx="-9" cy="18" r="3.5" fill={INK} /><circle cx="9" cy="18" r="3.5" fill={INK} />
  </g>
)

const fish = (transform: string, colour: string) => (
  <g transform={transform}>
    <path d="M58 0L104-32Q92 0 104 32z" fill={colour} stroke={INK} strokeWidth="10" strokeLinejoin="round" />
    <path d="M-80 0Q-10-62 66 0Q-10 62-80 0z" fill={colour} stroke={INK} strokeWidth="10" strokeLinejoin="round" />
    <path d="M-28-28q20 28 0 56" fill="none" stroke={INK} strokeWidth="7" strokeLinecap="round" />
    <circle cx="-48" cy="-6" r="6" fill={INK} />
  </g>
)

const pencil = (
  <>
    <path d="M0 0l56-30h232a12 12 0 0 1 12 12v36a12 12 0 0 1-12 12H56z" fill="none" stroke={INK} strokeWidth="14" strokeLinejoin="round" />
    <path d="M0 0l56-30v60z" fill="#F3D9B1" />
    <path d="M0 0l20-11v22z" fill={INK} />
    <path d="M56-30h190v60H56z" fill={YELLOW} />
    <path d="M56-10h190v20H56z" fill="#E5AC0C" />
    <path d="M246-30h24v60h-24z" fill="#C9C5D8" />
    <path d="M270-30h18a12 12 0 0 1 12 12v36a12 12 0 0 1-12 12h-18z" fill={RED} />
  </>
)

/** Four strokes and one across, and then two more. */
const TALLY = ['M150 230V350', 'M195 230V350', 'M240 230V350', 'M285 230V350', 'M125 335L310 245', 'M380 230V350', 'M425 230V350']

const ART: Record<Exclude<ArtName, 'sofa'>, ReactNode> = {
  record: (
    <>
      <g className="turning">
        <circle cx="280" cy="320" r="240" fill={INK} />
        {[130, 155, 180, 205].map((r) => <circle key={r} cx="280" cy="320" r={r} fill="none" stroke="#3B3458" strokeWidth="4" />)}
        <path d="M280 320L370 118A221 221 0 0 1 462 195Z" fill="#4A426C" opacity=".7" />
        <path d="M280 320L190 522A221 221 0 0 1 98 445Z" fill="#4A426C" opacity=".7" />
        <circle cx="280" cy="320" r="100" fill={YELLOW} />
        <path d="M230 285a62 62 0 0 1 100 0" fill="none" stroke={INK} strokeWidth="10" strokeLinecap="round" />
        <circle cx="280" cy="320" r="16" fill={INK} />
      </g>
      <circle cx="540" cy="70" r="40" fill={WHITE} stroke={INK} strokeWidth="10" />
      <path d="M540 70L500 330L405 420" fill="none" stroke={INK} strokeWidth="42" strokeLinejoin="round" strokeLinecap="round" />
      <path d="M540 70L500 330L405 420" fill="none" stroke={WHITE} strokeWidth="24" strokeLinejoin="round" strokeLinecap="round" />
      <path d="M432 372l28 30-62 58-36-38z" fill={RED} />
      <g className="floating-up"><path d="M60 150V60l70-18v90" fill="none" stroke={INK} strokeWidth="14" strokeLinejoin="round" /><ellipse cx="42" cy="152" rx="24" ry="18" fill={INK} /><ellipse cx="112" cy="134" rx="24" ry="18" fill={INK} /></g>
    </>
  ),
  planet: (
    <>
      {[[70, 90, 12], [520, 80, 16], [560, 330, 10], [90, 440, 14], [330, 40, 9]].map(([x, y, r]) => <circle key={x} className="twinkle" cx={x} cy={y} r={r} fill={WHITE} stroke={INK} strokeWidth="5" />)}
      <circle cx="290" cy="270" r="165" fill="#E8801A" />
      <path d="M136 210q150 60 308 0a165 165 0 0 1 10 40q-160 66-328 0a165 165 0 0 1 10-40z" fill="#A8480C" />
      <path d="M150 358q140 40 280 0a165 165 0 0 1-30 36q-110 26-220 0a165 165 0 0 1-30-36z" fill="#A8480C" />
      <circle cx="290" cy="270" r="165" fill="none" stroke={INK} strokeWidth="12" />
      <path d="M128 226C10 262-20 330 60 350C170 378 420 320 520 240C580 190 540 158 440 170" fill="none" stroke={INK} strokeWidth="44" strokeLinecap="round" />
      <path d="M128 226C10 262-20 330 60 350C170 378 420 320 520 240C580 190 540 158 440 170" fill="none" stroke={PINK} strokeWidth="26" strokeLinecap="round" />
      <g className="floating-up">
        <path d="M430 390h70M446 392v60l-62 104a22 22 0 0 0 19 34h124a22 22 0 0 0 19-34l-62-104v-60" fill={WHITE} stroke={INK} strokeWidth="12" strokeLinejoin="round" strokeLinecap="round" />
        <path d="M420 516h90l28 48a10 10 0 0 1-9 14H401a10 10 0 0 1-9-14z" fill={RED} />
        <circle cx="448" cy="546" r="9" fill={WHITE} /><circle cx="486" cy="534" r="7" fill={WHITE} />
      </g>
    </>
  ),
  film: (
    <>
      <rect x="50" y="250" width="440" height="290" rx="22" fill={INK} />
      <path d="M90 330h230M90 390h150M90 450h190" stroke={WHITE} strokeWidth="16" strokeLinecap="round" />
      <rect x="50" y="196" width="440" height="66" fill={WHITE} stroke={INK} strokeWidth="10" />
      {[80, 190, 300, 410].map((x) => <path key={x} d={`M${x} 262l40-66h50l-40 66z`} fill={INK} />)}
      <g className="clapper">
        <rect x="50" y="126" width="440" height="66" rx="8" fill={WHITE} stroke={INK} strokeWidth="10" />
        {[80, 190, 300, 410].map((x) => <path key={x} d={`M${x} 126l40 66h50l-40-66z`} fill={INK} />)}
      </g>
      <circle cx="66" cy="194" r="16" fill={YELLOW} />
      <g>
        {[[420, 352], [466, 330], [512, 346], [552, 370], [440, 382], [494, 378]].map(([x, y]) => <circle key={x} cx={x} cy={y} r="32" fill="#FFF1C9" stroke={INK} strokeWidth="7" />)}
        <path d="M386 384h196l-26 196H412z" fill={WHITE} stroke={INK} strokeWidth="10" strokeLinejoin="round" />
        <path d="M424 388h38l6 188h-32zM506 388h38l-12 188h-32z" fill={RED} />
      </g>
    </>
  ),
  mountains: (
    <>
      <circle className="rising" cx="430" cy="170" r="84" fill={YELLOW} stroke={INK} strokeWidth="10" />
      <path d="M0 440L190 110L330 350L400 250L600 440Z" fill={INK} />
      <path d="M190 110L128 218l40-16 26 34 32-30 26 12z" fill={WHITE} />
      <path d="M400 250l-34 50 26-8 20 18 22-22z" fill={WHITE} />
      <path d="M0 440L190 110L330 350L400 250L600 440" fill="none" stroke={INK} strokeWidth="10" strokeLinejoin="round" />
      <path d="M0 430h600v110a30 30 0 0 1-30 30H30a30 30 0 0 1-30-30z" fill={TEAL} stroke={INK} strokeWidth="10" strokeLinejoin="round" />
      <path d="M60 480h90M230 520h120M420 476h70" stroke={WHITE} strokeWidth="12" strokeLinecap="round" opacity=".7" />
      <path d="M330 430q130-70 270-40v50H330z" fill="#0B6B3A" />
      <path d="M396 330h120v84H396z" fill={RED} stroke={INK} strokeWidth="8" />
      <path d="M380 336l76-60 76 60z" fill={WHITE} stroke={INK} strokeWidth="8" strokeLinejoin="round" />
      <path d="M442 366h30v48h-30z" fill={WHITE} />
      <path d="M560 400V230" stroke={INK} strokeWidth="22" strokeLinecap="round" />
      <path d="M560 400V230" stroke={WHITE} strokeWidth="8" strokeLinecap="round" />
      <g className="flag"><path d="M560 232h-96v62h96z" fill={RED} stroke={INK} strokeWidth="8" /><path d="M522 232v62M560 263h-96" stroke={WHITE} strokeWidth="18" /><path d="M522 232v62M560 263h-96" stroke={BLUE} strokeWidth="9" /></g>
    </>
  ),
  lofoten: (
    <>
      <path d="M0 420L40 300L78 330L170 70L236 236L262 200L330 420Z" fill={INK} />
      <path d="M250 420L318 236L344 262L418 126L486 290L512 262L600 420Z" fill={INK} />
      <path d="M170 70L236 236L262 200L330 420H212L186 270L204 190zM418 126L486 290L512 262L600 420H470L436 300L448 220z" fill="#4A426C" />
      <path d="M170 70L122 206l30-20 20 34 24-40 22 12zM418 126L374 206l28-12 18 30 22-32 14 12z" fill={WHITE} />
      <path d="M0 420L40 300L78 330L170 70L236 236L262 200L293 302L318 236L344 262L418 126L486 290L512 262L600 420" fill="none" stroke={INK} strokeWidth="10" strokeLinejoin="round" />
      <path d="M0 416h600v128a30 30 0 0 1-30 30H30a30 30 0 0 1-30-30z" fill={TEAL} stroke={INK} strokeWidth="10" strokeLinejoin="round" />
      <path d="M396 400v52M446 400v52M496 400v52" stroke={INK} strokeWidth="12" strokeLinecap="round" />
      <path d="M380 326h132v80H380z" fill={RED} stroke={INK} strokeWidth="9" />
      <path d="M362 332l84-62 84 62z" fill={WHITE} stroke={INK} strokeWidth="9" strokeLinejoin="round" />
      <path d="M400 352h34v30h-34zM462 352h28v50h-28z" fill={WHITE} />
      <path d="M300 462h70M480 490h70M30 548h60" stroke={WHITE} strokeWidth="12" strokeLinecap="round" opacity=".7" />
      <g className="leaping">{fish('translate(170 498) rotate(-4)', YELLOW)}</g>
      {fish('translate(385 528) scale(-0.5 0.5)', PINK)}
      <g className="floating-up">{gull('translate(300 70) rotate(-6)')}</g>
      <g className="floating-up" style={{ animationDelay: '-1.6s' }}>{gull('translate(530 60) scale(0.62) rotate(8)')}</g>
    </>
  ),
  house: (
    <>
      <path d="M420 90h60v130h-60z" fill={INK} />
      <path d="M90 260h420v290H90z" fill={WHITE} />
      <path d="M40 280L300 60l260 220z" fill={RED} stroke={INK} strokeWidth="12" strokeLinejoin="round" />
      <path d="M130 330h110v100H130zM360 330h110v100H360z" fill={YELLOW} stroke={INK} strokeWidth="10" />
      <path d="M185 330v100M130 380h110M415 330v100M360 380h110" stroke={INK} strokeWidth="8" />
      <path d="M256 550V390h88v160z" fill={TEAL} stroke={INK} strokeWidth="10" />
      <circle cx="326" cy="476" r="8" fill={YELLOW} />
      <path className="beating" d="M300 222c-60-40-46-84-18-84 12 0 18 10 18 16 0-6 6-16 18-16 28 0 42 44-18 84z" fill={PINK} />
      <path d="M20 550h560" stroke={INK} strokeWidth="14" strokeLinecap="round" />
    </>
  ),
  cards: (
    <>
      <rect x="70" y="150" width="270" height="370" rx="30" fill={PINK} stroke={INK} strokeWidth="10" transform="rotate(-14 205 335)" />
      <rect x="260" y="150" width="270" height="370" rx="30" fill={BLUE} stroke={INK} strokeWidth="10" transform="rotate(12 395 335)" />
      <g className="floating-up">
        <rect x="160" y="100" width="280" height="390" rx="30" fill={WHITE} stroke={INK} strokeWidth="10" />
        <path d="M236 236c0-40 30-66 66-66s66 24 66 60c0 48-62 50-62 100" fill="none" stroke={RED} strokeWidth="36" strokeLinecap="round" />
        <circle cx="306" cy="398" r="24" fill={RED} />
      </g>
    </>
  ),
  sheets: (
    <>
      {paper('translate(210 330) rotate(-14)')}
      {paper('translate(390 330) rotate(11)')}
      <g className="handed-in">
        {paper('translate(300 280)', <path d="M-52-84c14-24 26-24 24-6s16 14 28-6 22-6 14 8 22 8 34-6M-52-34c20-20 34-14 30 0s26 6 40-6M-52 16c10-20 30-20 26-2s30 6 44-6 20-4 24 0" fill="none" stroke={BLUE} strokeWidth="9" strokeLinecap="round" />)}
      </g>
      <g transform="translate(395 470) rotate(-38)">{pencil}</g>
    </>
  ),
  tally: (
    <>
      <rect x="50" y="120" width="500" height="340" rx="28" fill={WHITE} stroke={INK} strokeWidth="12" />
      <path d="M50 148a28 28 0 0 1 28-28h444a28 28 0 0 1 28 28v36H50z" fill={INK} />
      {[110, 160, 210].map((x, i) => <circle key={x} cx={x} cy="152" r="12" fill={[RED, YELLOW, PINK][i]} />)}
      <g fill="none" stroke={RED} strokeWidth="18" strokeLinecap="round">
        {TALLY.map((d, i) => <path key={d} className="stroke" pathLength={1} d={d} style={{ animationDelay: `${0.5 + i * 0.45}s` }} />)}
      </g>
      <g transform="translate(400 420) rotate(-32)"><g className="scribbling">{pencil}</g></g>
    </>
  ),
  podium: (
    <>
      <path d="M40 420h170v140H40z" fill={BLUE} stroke={INK} strokeWidth="12" strokeLinejoin="round" />
      <path d="M390 460h170v100H390z" fill={PINK} stroke={INK} strokeWidth="12" strokeLinejoin="round" />
      <path d="M210 350h180v210H210z" fill={RED} stroke={INK} strokeWidth="12" strokeLinejoin="round" />
      <g fontSize="84" fontWeight="800" textAnchor="middle"><text x="125" y="520" fill={WHITE}>2</text><text x="300" y="480" fill={WHITE}>1</text><text x="475" y="542" fontSize="72" fill={INK}>3</text></g>
      <g className="floating-up">
        <path d="M222 100h-62c0 72 24 102 82 102M378 100h62c0 72-24 102-82 102" fill="none" stroke={INK} strokeWidth="18" strokeLinecap="round" />
        <path d="M210 70h180c0 110-24 170-72 182v34h40v28H242v-28h40v-34c-48-12-72-72-72-182z" fill={WHITE} stroke={INK} strokeWidth="12" strokeLinejoin="round" />
        <path d="M300 98l17 36 39 5-29 27 8 39-35-19-35 19 8-39-29-27 39-5z" fill={RED} />
      </g>
    </>
  ),
}
