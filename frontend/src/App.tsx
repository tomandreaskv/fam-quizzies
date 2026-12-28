import { useEffect, useState } from 'react'
import type { Language } from './api'
import { Create } from './Create'
import { Editor } from './Editor'
import { Home } from './Home'
import { Play } from './Play'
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

  return (
    <LanguageContext value={language}>
      <div className="page">
        <header>
          <a className="logo" href="#/">{t.appName}</a>
          <button className="quiet" lang={language === 'nb' ? 'en' : 'nb'} onClick={() => setLanguage(language === 'nb' ? 'en' : 'nb')}>
            {language === 'nb' ? 'English' : 'Norsk'}
          </button>
        </header>
        <main>
          {screen === 'new' ? <Create />
            : screen === 'quiz' && action === 'play' ? <Play key={id} id={id} index={Number(position) || 0} />
            : screen === 'quiz' && id ? <Editor key={id} id={id} />
            : <Home />}
        </main>
      </div>
    </LanguageContext>
  )
}
