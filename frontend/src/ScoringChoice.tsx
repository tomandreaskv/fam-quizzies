import { SCORINGS, type Quiz, type Scoring } from './api'
import { Choice } from './Choice'
import { useTexts } from './texts'

/** When the answers come. It holds for the evening and for the rehearsal. */
export function ScoringChoice({ quiz, onChange }: { quiz: Quiz; onChange: (scoring: Scoring) => void }) {
  const t = useTexts()
  return (
    <div>
      <Choice
        label={t.scoringTitle}
        value={quiz.scoring}
        options={SCORINGS.map((value) => ({ value, text: t.scoring[value] }))}
        onChange={onChange}
      />
      <p className="soft scoring-help">
        {t.scoringHelp[quiz.scoring]}{' '}
        {quiz.scoring !== 'LIVE' && <a href={`#/quiz/${quiz.id}/sheets`}>{t.printSheets}</a>}
      </p>
    </div>
  )
}
