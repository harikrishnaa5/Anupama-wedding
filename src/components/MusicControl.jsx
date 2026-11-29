import { useCallback, useEffect, useRef, useState } from 'react'
import { Music2, VolumeX } from 'lucide-react'
import wedding from '../config/wedding'
import { VIDEO_PLAYING, VIDEO_STOPPED } from '../lib/musicBridge'

export default function MusicControl() {
  const { music } = wedding
  const audioRef = useRef(null)
  const userPausedRef = useRef(false)
  const videoHoldRef = useRef(false)
  const wantsMusicRef = useRef(true)
  const [playing, setPlaying] = useState(false)

  const enabled = Boolean(music?.enabled && music?.src)
  const startAt = Number(music?.startAt) || 0

  const ensureStartOffset = (audio) => {
    if (!audio || startAt <= 0) return
    try {
      if (audio.currentTime < startAt) audio.currentTime = startAt
    } catch {
      /* ignore */
    }
  }

  /** Must be called from a user gesture when autoplay is blocked. */
  const playUnmuted = useCallback(() => {
    const audio = audioRef.current
    if (!audio || userPausedRef.current || videoHoldRef.current) return false

    audio.muted = false
    ensureStartOffset(audio)

    const result = audio.play()
    if (result !== undefined) {
      result
        .then(() => {
          wantsMusicRef.current = true
          setPlaying(true)
        })
        .catch(() => setPlaying(false))
    } else {
      wantsMusicRef.current = true
      setPlaying(true)
    }
    return true
  }, [startAt])

  useEffect(() => {
    if (!enabled) return

    const audio = new Audio(music.src)
    audio.loop = true
    audio.preload = 'auto'
    audio.muted = false
    audio.setAttribute('playsinline', 'true')
    audioRef.current = audio
    userPausedRef.current = false
    wantsMusicRef.current = true

    const onLoaded = () => ensureStartOffset(audio)

    const onTimeUpdate = () => {
      if (userPausedRef.current || videoHoldRef.current || audio.paused) return
      if (startAt > 0 && audio.currentTime > 0 && audio.currentTime < startAt - 0.05) {
        audio.currentTime = startAt
      }
    }

    const onVideoPlaying = () => {
      videoHoldRef.current = true
      audio.pause()
      setPlaying(false)
    }

    const onVideoStopped = () => {
      videoHoldRef.current = false
      if (wantsMusicRef.current && !userPausedRef.current) {
        playUnmuted()
      }
    }

    audio.addEventListener('loadedmetadata', onLoaded)
    audio.addEventListener('timeupdate', onTimeUpdate)
    window.addEventListener(VIDEO_PLAYING, onVideoPlaying)
    window.addEventListener(VIDEO_STOPPED, onVideoStopped)

    // First page interaction starts sound (Chrome/Safari block true autoplay)
    const gestureEvents = ['pointerdown', 'touchstart', 'click', 'keydown']

    const onGesture = () => {
      if (userPausedRef.current || videoHoldRef.current) return
      if (!audio.paused && !audio.muted) {
        gestureEvents.forEach((evt) => {
          window.removeEventListener(evt, onGesture, true)
        })
        return
      }
      playUnmuted()
      gestureEvents.forEach((evt) => {
        window.removeEventListener(evt, onGesture, true)
      })
    }

    gestureEvents.forEach((evt) => {
      window.addEventListener(evt, onGesture, { capture: true, passive: true })
    })

    const tryAutoplay = () => {
      ensureStartOffset(audio)
      audio.muted = false
      audio
        .play()
        .then(() => {
          wantsMusicRef.current = true
          setPlaying(true)
          gestureEvents.forEach((evt) => {
            window.removeEventListener(evt, onGesture, true)
          })
        })
        .catch(() => {
          // Expected on Vercel/mobile — first tap/click will start music
          setPlaying(false)
        })
    }

    if (audio.readyState >= 2) tryAutoplay()
    else audio.addEventListener('canplay', tryAutoplay, { once: true })
    audio.load()

    return () => {
      audio.removeEventListener('loadedmetadata', onLoaded)
      audio.removeEventListener('timeupdate', onTimeUpdate)
      audio.removeEventListener('canplay', tryAutoplay)
      window.removeEventListener(VIDEO_PLAYING, onVideoPlaying)
      window.removeEventListener(VIDEO_STOPPED, onVideoStopped)
      gestureEvents.forEach((evt) => {
        window.removeEventListener(evt, onGesture, true)
      })
      audio.pause()
      audioRef.current = null
    }
  }, [enabled, music?.src, startAt, playUnmuted])

  const toggle = useCallback(() => {
    const audio = audioRef.current
    if (!audio) return

    if (playing) {
      userPausedRef.current = true
      wantsMusicRef.current = false
      audio.pause()
      setPlaying(false)
      return
    }

    userPausedRef.current = false
    wantsMusicRef.current = true
    if (videoHoldRef.current) return
    playUnmuted()
  }, [playing, playUnmuted])

  if (!enabled) return null

  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={playing ? 'Pause background music' : 'Play background music'}
      aria-pressed={playing}
      className={`fixed bottom-5 right-5 z-50 flex h-12 w-12 items-center justify-center rounded-full border shadow-sm transition-all duration-300 md:bottom-8 md:right-8 ${
        playing
          ? 'border-charcoal/20 bg-charcoal text-ivory'
          : 'border-champagne bg-soft-white text-warm-gray hover:border-charcoal/30 hover:text-charcoal'
      }`}
    >
      <span className={playing ? 'music-disc-spin' : undefined}>
        {playing ? (
          <Music2 size={18} strokeWidth={1.5} aria-hidden="true" />
        ) : (
          <VolumeX size={18} strokeWidth={1.5} aria-hidden="true" />
        )}
      </span>
    </button>
  )
}
