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
  const unlockCleanupRef = useRef(null)
  const [playing, setPlaying] = useState(false)
  const [awaitingUnmute, setAwaitingUnmute] = useState(false)

  const enabled = Boolean(music?.enabled && music?.src)
  const startAt = Number(music?.startAt) || 0

  /** Call play() first (keeps user-gesture token), seek is secondary. */
  const startMusic = useCallback(async () => {
    const audio = audioRef.current
    if (!audio || userPausedRef.current || videoHoldRef.current) return false

    try {
      if (startAt > 0 && audio.readyState >= 1) {
        try {
          audio.currentTime = startAt
        } catch {
          /* ignore seek errors during unlock */
        }
      }
      audio.muted = false
      await audio.play()
      wantsMusicRef.current = true
      setAwaitingUnmute(false)
      setPlaying(true)
      unlockCleanupRef.current?.()
      unlockCleanupRef.current = null
      return true
    } catch {
      setPlaying(false)
      return false
    }
  }, [startAt])

  const resumeMusic = useCallback(async () => {
    const audio = audioRef.current
    if (!audio || userPausedRef.current || videoHoldRef.current) return
    try {
      if (startAt > 0 && audio.currentTime < startAt) {
        audio.currentTime = startAt
      }
      audio.muted = false
      await audio.play()
      setPlaying(true)
    } catch {
      setPlaying(false)
    }
  }, [startAt])

  useEffect(() => {
    if (!enabled) return

    const audio = new Audio(music.src)
    audio.loop = true
    audio.preload = 'auto'
    audio.playsInline = true
    audioRef.current = audio
    userPausedRef.current = false
    wantsMusicRef.current = true

    const onLoaded = () => {
      if (startAt > 0) {
        try {
          audio.currentTime = startAt
        } catch {
          /* ignore */
        }
      }
    }

    const onEnded = () => {
      // loop=true normally handles this; keep startAt if loop resets to 0
      if (userPausedRef.current || videoHoldRef.current) return
      if (startAt > 0) audio.currentTime = startAt
    }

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
        resumeMusic()
      }
    }

    audio.addEventListener('loadedmetadata', onLoaded)
    audio.addEventListener('ended', onEnded)
    audio.addEventListener('timeupdate', onTimeUpdate)
    window.addEventListener(VIDEO_PLAYING, onVideoPlaying)
    window.addEventListener(VIDEO_STOPPED, onVideoStopped)

    // Browsers block unmuted autoplay — unlock on first real interaction
    const unlockEvents = [
      'pointerdown',
      'touchstart',
      'touchend',
      'click',
      'keydown',
      'scroll',
      'wheel',
    ]

    const unlock = () => {
      if (userPausedRef.current || videoHoldRef.current) return
      if (audioRef.current && !audioRef.current.paused) {
        unlockCleanupRef.current?.()
        unlockCleanupRef.current = null
        return
      }
      startMusic()
    }

    unlockCleanupRef.current = () => {
      unlockEvents.forEach((eventName) => {
        window.removeEventListener(eventName, unlock, true)
        document.removeEventListener(eventName, unlock, true)
      })
    }

    unlockEvents.forEach((eventName) => {
      window.addEventListener(eventName, unlock, { capture: true, passive: true })
      document.addEventListener(eventName, unlock, { capture: true, passive: true })
    })

    // Try autoplay (often blocked on Vercel/mobile); unlock covers the rest
    const tryAutoplay = async () => {
      const ok = await startMusic()
      if (ok) return

      // Fallback: muted autoplay, then unmute on first gesture
      try {
        audio.muted = true
        if (startAt > 0) audio.currentTime = startAt
        await audio.play()
        setPlaying(true)
        setAwaitingUnmute(true)
        const unmute = () => {
          if (userPausedRef.current) return
          audio.muted = false
          wantsMusicRef.current = true
          setAwaitingUnmute(false)
          setPlaying(true)
          unlockCleanupRef.current?.()
          unlockCleanupRef.current = null
        }
        unlockEvents.forEach((eventName) => {
          window.addEventListener(eventName, unmute, { capture: true, passive: true, once: true })
        })
      } catch {
        setPlaying(false)
        setAwaitingUnmute(false)
      }
    }

    if (audio.readyState >= 2) {
      tryAutoplay()
    } else {
      audio.addEventListener('canplay', tryAutoplay, { once: true })
    }
    audio.load()

    return () => {
      audio.removeEventListener('loadedmetadata', onLoaded)
      audio.removeEventListener('ended', onEnded)
      audio.removeEventListener('timeupdate', onTimeUpdate)
      audio.removeEventListener('canplay', tryAutoplay)
      window.removeEventListener(VIDEO_PLAYING, onVideoPlaying)
      window.removeEventListener(VIDEO_STOPPED, onVideoStopped)
      unlockCleanupRef.current?.()
      unlockCleanupRef.current = null
      audio.pause()
      audioRef.current = null
    }
  }, [enabled, music?.src, startAt, startMusic, resumeMusic])

  const toggle = useCallback(async () => {
    const audio = audioRef.current
    if (!audio) return

    if (playing && !awaitingUnmute) {
      userPausedRef.current = true
      wantsMusicRef.current = false
      audio.pause()
      audio.muted = false
      setAwaitingUnmute(false)
      setPlaying(false)
      return
    }

    // Includes muted-autoplay → unmute, or fully paused → start
    userPausedRef.current = false
    wantsMusicRef.current = true
    audio.muted = false
    setAwaitingUnmute(false)

    if (videoHoldRef.current) {
      setPlaying(false)
      return
    }

    try {
      if (startAt > 0 && audio.currentTime < startAt) {
        audio.currentTime = startAt
      }
      await audio.play()
      setPlaying(true)
      unlockCleanupRef.current?.()
      unlockCleanupRef.current = null
    } catch {
      setPlaying(false)
    }
  }, [playing, awaitingUnmute, startAt])

  if (!enabled) return null

  const showPlaying = playing && !awaitingUnmute

  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={showPlaying ? 'Pause background music' : 'Play background music'}
      aria-pressed={showPlaying}
      className={`fixed bottom-5 right-5 z-50 flex h-12 w-12 items-center justify-center rounded-full border shadow-sm transition-all duration-300 md:bottom-8 md:right-8 ${
        showPlaying
          ? 'border-charcoal/20 bg-charcoal text-ivory'
          : 'border-champagne bg-soft-white text-warm-gray hover:border-charcoal/30 hover:text-charcoal'
      }`}
    >
      <span className={showPlaying ? 'music-disc-spin' : undefined}>
        {showPlaying ? (
          <Music2 size={18} strokeWidth={1.5} aria-hidden="true" />
        ) : (
          <VolumeX size={18} strokeWidth={1.5} aria-hidden="true" />
        )}
      </span>
    </button>
  )
}
