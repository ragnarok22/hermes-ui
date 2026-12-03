import { useEffect, useRef, useState } from 'react'

type Recognition = {
  lang: string
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null
  onerror: (() => void) | null
  onend: (() => void) | null
  start: () => void
  stop: () => void
  abort: () => void
}

type RecognitionWindow = Window & {
  SpeechRecognition?: new () => Recognition
  webkitSpeechRecognition?: new () => Recognition
}

export function useDictation(onWords: (text: string) => void) {
  const voice = window as RecognitionWindow
  const SpeechRecognition = voice.SpeechRecognition ?? voice.webkitSpeechRecognition
  const recognition = useRef<Recognition>(null)
  const onWordsRef = useRef(onWords)
  const [status, setStatus] = useState('')
  const [active, setActive] = useState(false)

  useEffect(() => {
    onWordsRef.current = onWords
  }, [onWords])
  useEffect(
    () => () => {
      const current = recognition.current
      if (current) {
        current.onresult = current.onerror = current.onend = null
        current.abort()
      }
    },
    [],
  )

  function toggle() {
    if (!SpeechRecognition) return
    if (recognition.current) {
      recognition.current.stop()
      return
    }

    const current = new SpeechRecognition()
    current.lang = 'en-US'
    current.onresult = (event) => {
      const transcript = event.results[0]?.[0]?.transcript.trim()
      if (transcript) onWordsRef.current(transcript)
    }
    current.onerror = () => setStatus('Dictation failed.')
    current.onend = () => {
      recognition.current = null
      setActive(false)
      setStatus((message) => (message === 'Listening…' ? '' : message))
    }

    try {
      current.start()
      recognition.current = current
      setActive(true)
      setStatus('Listening…')
    } catch {
      setStatus('Could not start dictation.')
    }
  }

  return { supported: Boolean(SpeechRecognition), active, status, toggle }
}
