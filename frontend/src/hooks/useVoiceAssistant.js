import { useCallback, useEffect, useRef, useState } from 'react'

export function useVoiceAssistant() {
  const [listening, setListening] = useState(false)
  const [speakingId, setSpeakingId] = useState('')
  const [voiceLang, setVoiceLang] = useState('fr-FR')
  const [voiceError, setVoiceError] = useState('')
  const recognitionRef = useRef(null)

  const sttSupported =
    typeof window !== 'undefined' &&
    Boolean(window.SpeechRecognition || window.webkitSpeechRecognition)
  const ttsSupported =
    typeof window !== 'undefined' && 'speechSynthesis' in window

  const stopListening = useCallback(() => {
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop()
      } catch {}
      recognitionRef.current = null
    }
    setListening(false)
  }, [])

  const startListening = useCallback(
    (onTranscript) => {
      if (!sttSupported) {
        setVoiceError('Voice input is not supported in this browser. Use Chrome, Edge, or Brave.')
        return
      }
      setVoiceError('')
      stopListening()

      const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition
      const recognition = new SpeechRecognition()
      recognition.lang = voiceLang
      recognition.interimResults = true
      recognition.continuous = false

      recognition.onstart = () => setListening(true)
      recognition.onend = () => {
        setListening(false)
        recognitionRef.current = null
      }
      recognition.onerror = (event) => {
        if (event.error !== 'aborted' && event.error !== 'no-speech') {
          setVoiceError(`Microphone error: ${event.error}`)
        }
        setListening(false)
      }
      recognition.onresult = (event) => {
        let transcript = ''
        for (let i = 0; i < event.results.length; i += 1) {
          transcript += event.results[i][0].transcript
        }
        if (transcript.trim() && onTranscript) {
          onTranscript(transcript.trim())
        }
      }

      recognitionRef.current = recognition
      try {
        recognition.start()
      } catch {
        setListening(false)
      }
    },
    [sttSupported, stopListening, voiceLang]
  )

  const stopSpeaking = useCallback(() => {
    if (ttsSupported) {
      window.speechSynthesis.cancel()
    }
    setSpeakingId('')
  }, [ttsSupported])

  const speak = useCallback(
    (id, text) => {
      if (!ttsSupported || !text) return
      if (speakingId === id) {
        stopSpeaking()
        return
      }
      window.speechSynthesis.cancel()
      const utterance = new SpeechSynthesisUtterance(String(text).slice(0, 2500))
      utterance.lang = voiceLang
      utterance.rate = 1.02
      utterance.onend = () => setSpeakingId('')
      utterance.onerror = () => setSpeakingId('')
      setSpeakingId(id)
      window.speechSynthesis.speak(utterance)
    },
    [speakingId, stopSpeaking, ttsSupported, voiceLang]
  )

  useEffect(() => {
    return () => {
      stopListening()
      if (ttsSupported) window.speechSynthesis.cancel()
    }
  }, [stopListening, ttsSupported])

  return {
    listening,
    speakingId,
    voiceLang,
    setVoiceLang,
    voiceError,
    sttSupported,
    ttsSupported,
    startListening,
    stopListening,
    speak,
    stopSpeaking,
  }
}
