const CONFETTI = ['#ffc629', '#ff9ec4', '#c9341e', '#2f9aa3', '#ffffff']
const PIECES = Array.from({ length: 20 }, (_, i) => ({
  left: `${(i * 37 + 4) % 100}%`,
  background: CONFETTI[i % CONFETTI.length],
  animationDelay: `${((i * 7) % 20) / 10}s`,
}))

/**
 * A jester's hat that dances across the screen and stays at the right. It lies on top without taking any presses, so
 * the quizmaster never has to wait for it.
 */
export function JokerShow() {
  return (
    <div className="joker-show" aria-hidden="true">
      {PIECES.map((style, i) => <i key={i} style={style} />)}
      <div className="joker-walk">
        <JokerHat />
      </div>
    </div>
  )
}

function JokerHat() {
  return (
    <svg className="joker-hat" viewBox="0 0 640 560">
      <g stroke="#1B1730" strokeWidth="10" strokeLinejoin="round">
        <path d="M130 450C150 330 190 250 170 190C140 130 70 170 60 330C-10 200 40 60 160 60C270 60 330 190 330 450Z" fill="#C9341E" />
        <path d="M510 450C490 330 450 250 470 190C500 130 570 170 580 330C650 200 600 60 480 60C370 60 310 190 310 450Z" fill="#2340D9" />
        <path d="M200 450C200 300 230 180 330 110C390 70 450 80 470 20C510 120 460 180 420 210C430 290 440 360 440 450Z" fill="#FFC629" />
        <path d="M325 210l34 58-34 58-34-58z" fill="#FF9EC4" />
        <path d="M325 340l24 40-24 40-24-40z" fill="#2F9AA3" />
        <rect x="92" y="424" width="456" height="92" rx="34" fill="#FFFFFF" />
        {[158, 239, 320, 401, 482].map((x, i) => (
          <path key={x} d={`M${x} 438l27 32-27 32-27-32z`} fill={i % 2 ? '#2340D9' : '#C9341E'} stroke="none" />
        ))}
        {[[60, 350], [580, 350], [474, 6]].map(([x, y]) => (
          <g key={x} className="bell">
            <circle cx={x} cy={y} r="34" fill="#FFC629" />
            <path d={`M${x - 16} ${y + 6}h32M${x} ${y + 6}v16`} fill="none" strokeWidth="8" strokeLinecap="round" />
          </g>
        ))}
      </g>
    </svg>
  )
}
