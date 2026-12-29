import { useEffect, useRef, useState, type MouseEvent } from 'react'
import type { Language } from './api'
import { BoardEditor } from './BoardEditor'
import { Costs } from './Costs'
import { Create } from './Create'
import { Duplicates } from './Duplicates'
import { Evenings } from './Evenings'
import { Editor } from './Editor'
import { FamilyQuestion } from './FamilyQuestion'
import { Home } from './Home'
import { Play, type PlayMode } from './Play'
import { Questions } from './Questions'
import { Review } from './Review'
import { Sheets } from './Sheets'
import { Teams } from './Teams'
import { LanguageContext, TEXTS } from './texts'
import { Tv } from './Tv'
import { TvControl } from './tvLink'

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

const DOUBLE_CLICK_MS = 500

/** The next screen has its button in the same place, so a double click would skip a question. */
function useSinglePress() {
  const last = useRef(-DOUBLE_CLICK_MS)
  return (e: MouseEvent) => {
    if (!(e.target as Element).closest('.next')) return
    if (e.timeStamp - last.current < DOUBLE_CLICK_MS) {
      e.preventDefault()
      e.stopPropagation()
    } else {
      last.current = e.timeStamp
    }
  }
}

function savedLanguage(): Language {
  return localStorage.getItem('language') === 'en' ? 'en' : 'nb'
}

export function App() {
  const [screen, id, action, position] = useRoute()
  const [language, setLanguage] = useState(savedLanguage)
  const t = TEXTS[language]
  const singlePress = useSinglePress()

  useEffect(() => {
    localStorage.setItem('language', language)
    document.documentElement.lang = language
    document.title = t.appName
  }, [language, t])

  // The play screens fill the whole TV, without the menu.
  if (screen === 'tv') return <LanguageContext value={language}><Tv /></LanguageContext>
  if (screen === 'quiz' && (action === 'play' || action === 'control' || action === 'rehearse')) {
    const play = <Play key={id + action} id={id} index={Number(position) || 0} mode={action satisfies PlayMode} />
    return (
      <LanguageContext value={language}>
        <div onClickCapture={singlePress}>{action === 'control' ? <TvControl>{play}</TvControl> : play}</div>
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
        : screen === 'questions' ? <Questions />
        : screen === 'costs' ? <Costs />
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
