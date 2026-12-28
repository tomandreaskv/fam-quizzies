import { useEffect, useState } from 'react'
import type { Language } from './api'
import { BoardEditor } from './BoardEditor'
import { Create } from './Create'
import { Duplicates } from './Duplicates'
import { Evenings } from './Evenings'
import { Editor } from './Editor'
import { FamilyQuestion } from './FamilyQuestion'
import { Home } from './Home'
import { Play } from './Play'
import { Review } from './Review'
import { Sheets } from './Sheets'
import { Teams } from './Teams'
import { LanguageContext, TEXTS } from './texts'

/** The screen is in the address, so a reload in the middle of a quiz comes back to the same question. */
function useRoute() {
  const [hash, setHash] = useState(location.hash)
  useEffect(() => {
    const update = () => {
      setHash(location.hash)
      window.scrollTo(0, 0)
    }
    window.addEventListener('hashchange', update)
    return () => window.removeEventListener('hashchange', update)
  }, [])
  return hash.replace(/^#\/?/, '').split('/')
}

function savedLanguage(): Language {
  return localStorage.getItem('language') === 'en' ? 'en' : 'nb'
}

export function App() {
  const [screen, id, action, position] = useRoute()
  const [language, setLanguage] = useState(savedLanguage)
  const t = TEXTS[language]

  useEffect(() => {
    localStorage.setItem('language', language)
    document.documentElement.lang = language
    document.title = t.appName
  }, [language, t])

  // The play screens fill the whole TV, without the menu.
  if (screen === 'quiz' && (action === 'play' || action === 'rehearse')) {
    return (
      <LanguageContext value={language}>
        <Play key={id + action} id={id} index={Number(position) || 0} rehearsal={action === 'rehearse'} />
      </LanguageContext>
    )
  }
  const other = language === 'nb' ? 'en' : 'nb'
  return (
    <LanguageContext value={language}>
      <header className="top">
        <a href="#/">{t.appName}</a>
        <button className="link" lang={other} onClick={() => setLanguage(other)}>{other === 'en' ? 'English' : 'Norsk'}</button>
      </header>
      {screen === 'new' ? <Create />
        : screen === 'duplicates' ? <Duplicates />
        : screen === 'evenings' ? <Evenings />
        : screen === 'quiz' && action === 'family' ? <FamilyQuestion key={id} id={id} />
        : screen === 'quiz' && action === 'review' ? <Review key={id} id={id} />
        : screen === 'quiz' && action === 'board' ? <BoardEditor key={id} id={id} />
        : screen === 'quiz' && action === 'sheets' ? <Sheets key={id} id={id} />
        : screen === 'quiz' && action === 'teams' ? <Teams key={id} id={id} />
        : screen === 'quiz' && id ? <Editor key={id} id={id} />
        : <Home />}
    </LanguageContext>
  )
}
