import { useEffect, useState } from 'react'
import { api, type Category } from './api'

export function CategoryPicker({ onPick }: { onPick: (category: string) => void }) {
  const [categories, setCategories] = useState<Category[]>([])
  const [own, setOwn] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    api.categories().then(setCategories, (e: Error) => setError(e.message))
  }, [])

  return (
    <section>
      <h1>Pick a category</h1>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <div className="categories">
        {categories.map((c) => (
          <button key={c.name} className="category" onClick={() => onPick(c.name)}>
            <strong>{c.name}</strong>
            <span>{c.questions} questions</span>
          </button>
        ))}
      </div>
      <form
        className="own"
        onSubmit={(e) => {
          e.preventDefault()
          if (own.trim()) onPick(own.trim().toLowerCase())
        }}
      >
        <label htmlFor="own">Or type your own, and the AI writes the questions</label>
        <div className="row">
          <input id="own" value={own} maxLength={40} placeholder="Football" onChange={(e) => setOwn(e.target.value)} />
          <button disabled={!own.trim()}>Choose</button>
        </div>
      </form>
    </section>
  )
}
