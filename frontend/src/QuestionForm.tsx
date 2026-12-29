import { useEffect, useRef, useState } from 'react'
import { api, QUESTION_TYPES, type Brief, type FamilyTemplate, type OwnQuestion, type Question } from './api'
import { Choice } from './Choice'
import { Status } from './Status'
import { categoryName, useTexts } from './texts'
import { useTask } from './useTask'

const BLANK = '___'
const TEMPLATES_AT_ONCE = 6
const MAX_ACCEPTED = 20

interface Props {
  /** Left out for a new question. */
  question?: Question
  brief: Brief
  busy: boolean
  onSave: (question: OwnQuestion) => void
  onCancel: () => void
}

function start(q?: Question) {
  const wrong = q?.type === 'MULTIPLE_CHOICE' ? q.options.filter((o) => o.id !== q.correctOptionId).map((o) => o.text) : []
  return {
    type: q?.type ?? ('MULTIPLE_CHOICE' as const),
    category: q?.category ?? 'family',
    text: q?.text ?? '',
    correct: q?.number ? String(q.number.value) : q?.written ? q.written.text : (q?.options.find((o) => o.id === q.correctOptionId)?.text ?? ''),
    isTrue: q?.type !== 'TRUE_FALSE' || q.correctOptionId === 'true',
    wrong: [0, 1, 2].map((i) => wrong[i] ?? ''),
    accepted: q?.written?.accepted.join('\n') ?? '',
    unit: q?.number?.unit ?? '',
    explanation: q?.explanation ?? '',
    songTitle: q?.music?.title ?? '',
    songArtist: q?.music?.artist ?? '',
  }
}

/** The quizmaster's own question. Nothing written here is sent to the AI. */
export function QuestionForm({ question, brief, busy, onSave, onCancel }: Props) {
  const t = useTexts()
  const [form, setForm] = useState(() => start(question))
  const text = useRef<HTMLTextAreaElement>(null)
  const [picks, setPicks] = useState(0)
  const change = (part: Partial<typeof form>) => setForm({ ...form, ...part })

  // Marks the first blank after a template is picked, so typing replaces it.
  useEffect(() => {
    const at = text.current?.value.indexOf(BLANK) ?? -1
    if (picks === 0 || at < 0) return
    text.current!.focus()
    text.current!.setSelectionRange(at, at + BLANK.length)
  }, [picks])

  function pick(template: FamilyTemplate) {
    change({ type: template.type, text: template.text, unit: template.unit })
    setPicks(picks + 1)
  }

  const blanks = form.text.split(BLANK).length - 1
  const wrong = form.wrong.map((w) => w.trim()).filter(Boolean)
  const correct = form.correct.trim()
  const answers = [correct, ...wrong].map((a) => a.toLowerCase())
  const accepted = form.accepted.split('\n').map((a) => a.trim()).filter(Boolean)
  const answerReady = {
    TRUE_FALSE: true,
    CLOSEST_NUMBER: /^-?\d+([.,]\d+)?$/.test(correct),
    WRITTEN: /[\p{L}\p{N}]/u.test(correct) && accepted.length <= MAX_ACCEPTED,
    MULTIPLE_CHOICE: correct !== '' && wrong.length > 0 && new Set(answers).size === answers.length,
  }[form.type]
  const songReady = !form.songTitle.trim() === !form.songArtist.trim()
  const ready = !busy && form.text.trim() !== '' && blanks === 0 && answerReady && songReady

  function save() {
    const title = form.songTitle.trim()
    const artist = form.songArtist.trim()
    const sameSong = question?.music?.title === title && question.music.artist === artist
    onSave({
      type: form.type,
      category: form.category,
      text: form.text,
      correctAnswer: form.type === 'TRUE_FALSE' ? String(form.isTrue) : correct,
      wrongAnswers: form.type === 'MULTIPLE_CHOICE' ? wrong : [],
      acceptedAnswers: form.type === 'WRITTEN' ? accepted : [],
      unit: form.type === 'CLOSEST_NUMBER' ? form.unit : '',
      explanation: form.explanation,
      music: title ? { title, artist, startSeconds: sameSong ? question!.music!.startSeconds : 0 } : null,
    })
  }

  return (
    <form
      className="question-form"
      onSubmit={(e) => {
        e.preventDefault()
        if (ready) save()
      }}
    >
      {question ? (
        <p className="soft">{question.personal ? t.familyPrivacy : t.editCopy}</p>
      ) : (
        <>
          <Templates brief={brief} onPick={pick} />
          <Choice
            label={t.categoryOf}
            value={form.category}
            options={['family', ...brief.categories.filter((c) => c !== 'family')].map((value) => ({ value, text: categoryName(t, value) }))}
            onChange={(category) => change({ category })}
          />
        </>
      )}
      <Choice
        label={t.types}
        value={form.type}
        options={QUESTION_TYPES.map((value) => ({ value, text: t.type[value] }))}
        onChange={(type) => change({ type })}
      />
      <div className="field">
        <label htmlFor="q-text">{form.type === 'TRUE_FALSE' ? t.statementText : t.questionText}</label>
        <textarea id="q-text" className="question-text" ref={text} rows={2} maxLength={500} value={form.text} onChange={(e) => change({ text: e.target.value })} />
        {blanks > 0 && <p className="soft" role="status">{t.blanksLeft(blanks)}</p>}
      </div>
      {form.type === 'TRUE_FALSE' ? (
        <Choice
          label={t.correctAnswer}
          value={String(form.isTrue)}
          options={[{ value: 'true', text: t.isTrue }, { value: 'false', text: t.isFalse }]}
          onChange={(v) => change({ isTrue: v === 'true' })}
        />
      ) : (
        <div className="field">
          <label htmlFor="q-correct">{form.type === 'CLOSEST_NUMBER' ? t.correctNumber : t.correctAnswer}</label>
          <input
            id="q-correct"
            maxLength={200}
            inputMode={form.type === 'CLOSEST_NUMBER' ? 'decimal' : 'text'}
            value={form.correct}
            onChange={(e) => change({ correct: e.target.value })}
          />
        </div>
      )}
      {form.type === 'MULTIPLE_CHOICE' && (
        <div className="two">
          {form.wrong.map((value, i) => (
            <div className="field" key={i}>
              <label htmlFor={`q-wrong-${i}`}>{t.wrongAnswer} {i + 1}</label>
              <input
                id={`q-wrong-${i}`}
                maxLength={200}
                value={value}
                onChange={(e) => change({ wrong: form.wrong.map((w, j) => (j === i ? e.target.value : w)) })}
              />
            </div>
          ))}
        </div>
      )}
      {form.type === 'WRITTEN' && (
        <div className="field">
          <label htmlFor="q-accepted">{t.acceptedAnswers}</label>
          <textarea id="q-accepted" rows={3} maxLength={1000} value={form.accepted} aria-describedby="q-accepted-help" onChange={(e) => change({ accepted: e.target.value })} />
          <p id="q-accepted-help" className="soft">{t.acceptedHelp}</p>
        </div>
      )}
      {form.type === 'CLOSEST_NUMBER' && (
        <div className="field">
          <label htmlFor="q-unit">{t.unit}</label>
          <input id="q-unit" maxLength={40} value={form.unit} onChange={(e) => change({ unit: e.target.value })} />
        </div>
      )}
      <div className="field">
        <label htmlFor="q-explanation">{t.explanation}</label>
        <input id="q-explanation" maxLength={1000} value={form.explanation} onChange={(e) => change({ explanation: e.target.value })} />
      </div>
      <div className="two">
        <div className="field">
          <label htmlFor="q-song">{t.songTitle}</label>
          <input id="q-song" maxLength={200} value={form.songTitle} onChange={(e) => change({ songTitle: e.target.value })} />
        </div>
        <div className="field">
          <label htmlFor="q-artist">{t.songArtist}</label>
          <input id="q-artist" maxLength={200} value={form.songArtist} onChange={(e) => change({ songArtist: e.target.value })} />
        </div>
      </div>
      <div className="row">
        <button className="primary big" disabled={!ready}>{t.save}</button>
        <button type="button" className="link" onClick={onCancel}>{t.cancel}</button>
      </div>
    </form>
  )
}

function Templates({ brief, onPick }: { brief: Brief; onPick: (template: FamilyTemplate) => void }) {
  const t = useTexts()
  const { busy, problem, run } = useTask()
  const [templates, setTemplates] = useState<FamilyTemplate[]>([])
  const [from, setFrom] = useState(0)

  useEffect(() => {
    run(t.loading, async () => setTemplates(await api.templates(brief.language)))
    // Only when the form opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [brief.language])

  const suggestMore = () =>
    run(t.writingTemplates, async () => {
      const added = await api.newTemplates(brief.language, brief.audience)
      setTemplates([...added, ...templates])
      setFrom(0)
    })

  return (
    <fieldset>
      <legend>{t.templates}</legend>
      <div className="pills">
        {templates.slice(from, from + TEMPLATES_AT_ONCE).map((template) => (
          <button type="button" className="template" key={template.id} onClick={() => onPick(template)}>{template.text}</button>
        ))}
      </div>
      <div className="row">
        {templates.length > TEMPLATES_AT_ONCE && (
          <button type="button" className="link" onClick={() => setFrom(from + TEMPLATES_AT_ONCE < templates.length ? from + TEMPLATES_AT_ONCE : 0)}>
            {t.otherTemplates}
          </button>
        )}
        <button type="button" className="link" disabled={!!busy} onClick={suggestMore}>{t.aiTemplates}</button>
      </div>
      <Status busy={busy} problem={problem} />
    </fieldset>
  )
}
