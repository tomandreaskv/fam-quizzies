import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { Question } from './api'
import type { Scene } from './scene'
import { SoloContext } from './texts'

/** With `solo`, everyone plays alone, and the texts on the TV do not speak of teams. */
type Shown = Scene & { solo: boolean }

/** Between the windows of one browser, so nothing goes through the server. */
const CHANNEL = 'familyquiz-tv'
const PING_MS = 1500
/** How many pings the TV window may miss before it counts as closed. */
const MISSED = 2

type Message =
  | { from: 'control'; scene: Shown | null }
  | { from: 'control'; ping: true }
  | { from: 'tv'; state: 'new' | 'closed' | 'window' | 'fullscreen' }

export type TvState = 'closed' | 'window' | 'fullscreen'

interface TvLink {
  tv: TvState
  /** The question on the screen with its answer, for the quizmaster only. */
  question: Question | null
  show: (scene: Shown | null, question: Question | null) => void
}

const LinkContext = createContext<TvLink | null>(null)

/** Null when the quiz is played in one window. */
export const useTvLink = () => useContext(LinkContext)

/** Around the control panel. It decides what is on the TV, and answers a TV window that has just opened. */
export function TvControl({ children }: { children: ReactNode }) {
  const [tv, setTv] = useState<TvState>('closed')
  const [question, setQuestion] = useState<Question | null>(null)
  const scene = useRef<Shown | null>(null)
  const channel = useRef<BroadcastChannel | null>(null)

  useEffect(() => {
    const open = new BroadcastChannel(CHANNEL)
    const send = (message: Message) => open.postMessage(message)
    channel.current = open
    let missed = 0
    const ping = () => {
      if (missed++ >= MISSED) setTv('closed')
      send({ from: 'control', ping: true })
    }
    open.onmessage = ({ data }: MessageEvent<Message>) => {
      if (data.from !== 'tv') return
      missed = 0
      if (data.state === 'new') send({ from: 'control', scene: scene.current })
      else setTv(data.state)
    }
    send({ from: 'control', scene: scene.current })
    ping()
    const timer = setInterval(ping, PING_MS)
    return () => {
      clearInterval(timer)
      // A reload does not come here, so then the TV keeps its picture.
      send({ from: 'control', scene: null })
      open.close()
    }
  }, [])

  const link = useMemo(() => ({
    tv,
    question,
    show: (next: Shown | null, current: Question | null) => {
      scene.current = next
      setQuestion(current)
      channel.current?.postMessage({ from: 'control', scene: next } satisfies Message)
    },
  }), [tv, question])
  return <LinkContext value={link}>{children}</LinkContext>
}

/** Puts something on the TV while it is part of the control panel. Does nothing when the quiz is played in one window. */
export function OnTv({ scene, question = null }: { scene: Scene; question?: Question | null }) {
  const show = useRef(useTvLink()?.show)
  const content = JSON.stringify({ ...scene, solo: useContext(SoloContext) } satisfies Shown)
  useEffect(() => {
    show.current?.(JSON.parse(content), question)
  }, [content, question])
  return null
}

/** In the TV window. Gives what to show, or null when there is no quiz going on. */
export function useScene(fullscreen: boolean): Shown | null {
  const [scene, setScene] = useState<Shown | null>(null)
  const state = useRef<TvState>('window')
  const channel = useRef<BroadcastChannel | null>(null)

  useEffect(() => {
    const open = new BroadcastChannel(CHANNEL)
    const send = (message: Message) => open.postMessage(message)
    channel.current = open
    open.onmessage = ({ data }: MessageEvent<Message>) => {
      if (data.from !== 'control') return
      if ('ping' in data) send({ from: 'tv', state: state.current })
      else setScene(data.scene)
    }
    send({ from: 'tv', state: 'new' })
    const close = () => send({ from: 'tv', state: 'closed' })
    window.addEventListener('pagehide', close)
    return () => {
      window.removeEventListener('pagehide', close)
      open.close()
    }
  }, [])

  useEffect(() => {
    state.current = fullscreen ? 'fullscreen' : 'window'
    channel.current?.postMessage({ from: 'tv', state: state.current } satisfies Message)
  }, [fullscreen])
  return scene
}

/** With a name, so another press brings the same window back instead of opening one more. */
export const openTv = () => window.open('#/tv', CHANNEL, 'popup,width=1280,height=720')?.focus()
