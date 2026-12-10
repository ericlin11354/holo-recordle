import { useCallback, useEffect, useEffectEvent, useRef, useState } from 'react'

// On iPhone and iPad, Web Audio is muted by the ringer switch unless the page
// says its sound is media playback (Safari 16.4+; ignored elsewhere).
const audioSession = (navigator as Navigator & { audioSession?: { type: string } }).audioSession
if (audioSession) audioSession.type = 'playback'

/** One stem of a song, and how many seconds into the song it becomes audible. */
export interface Stem {
  url: string
  startsAt: number
}

/**
 * Plays the stems of one song in lockstep through the Web Audio API.
 *
 * Every stem is started on the same tick of the audio clock, so they always
 * sit on the same timestamp; a stem stays silent until its `startsAt` time.
 * Pass a stable array (a constant, or memoized): a new array loads those stems
 * in place of the old ones and starts again from 0:00.
 *
 * With `autoPlay`, the stems start playing as soon as they have loaded, if the
 * browser allows sound yet: browsers block it until the person has clicked or
 * typed on the page, so until then the player waits, paused, for play.
 */
export function useStemPlayer(stems: readonly Stem[], { autoPlay = false } = {}) {
  const contextRef = useRef<AudioContext | null>(null)
  const volumeRef = useRef<GainNode | null>(null)
  // Last volume set, so it carries over to the next set of stems.
  const volumeLevelRef = useRef(1)
  const buffersRef = useRef<AudioBuffer[]>([])
  const sourcesRef = useRef<AudioBufferSourceNode[]>([])
  // Audio-clock time at which the song's 0:00 is (or would have been) heard.
  const zeroAtRef = useRef(0)
  // Where to resume from while paused.
  const offsetRef = useRef(0)

  const [loaded, setLoaded] = useState(false)
  const [playing, setPlaying] = useState(false)
  const [currentTime, setCurrentTime] = useState(0)
  const [duration, setDuration] = useState(0)

  // New stems: start over from a stopped, not-yet-loaded player.
  const [loadedStems, setLoadedStems] = useState(stems)
  if (loadedStems !== stems) {
    setLoadedStems(stems)
    setLoaded(false)
    setPlaying(false)
    setCurrentTime(0)
    setDuration(0)
  }

  const stopSources = useCallback(() => {
    for (const source of sourcesRef.current) source.stop()
    sourcesRef.current = []
  }, [])

  const play = useCallback(() => {
    const context = contextRef.current
    const volume = volumeRef.current
    if (!context || !volume || buffersRef.current.length === 0) return
    void context.resume()

    const offset = offsetRef.current
    // One shared start time, slightly ahead, so every stem begins together.
    const startAt = context.currentTime + 0.05
    sourcesRef.current = buffersRef.current.map((buffer, i) => {
      const source = context.createBufferSource()
      source.buffer = buffer
      const gain = context.createGain()
      const silentFor = stems[i].startsAt - offset
      if (silentFor > 0) {
        gain.gain.setValueAtTime(0, context.currentTime)
        gain.gain.setValueAtTime(1, startAt + silentFor)
      }
      source.connect(gain).connect(volume)
      source.start(startAt, offset)
      return source
    })
    zeroAtRef.current = startAt - offset
    setPlaying(true)
  }, [stems])

  const pause = useCallback(() => {
    const context = contextRef.current
    if (!context) return
    const position = Math.max(0, context.currentTime - zeroAtRef.current)
    offsetRef.current = position
    stopSources()
    setCurrentTime(position)
    setPlaying(false)
  }, [stopSources])

  // Autoplay, once the page may make sound (navigator.userActivation is
  // missing in a few older browsers: try anyway there).
  const playIfAllowed = useEffectEvent(() => {
    if (autoPlay && navigator.userActivation?.hasBeenActive !== false) play()
  })

  // Load the stems: a new audio context for each set.
  useEffect(() => {
    const context = new AudioContext()
    const volume = context.createGain()
    volume.gain.value = volumeLevelRef.current
    volume.connect(context.destination)
    contextRef.current = context
    volumeRef.current = volume
    sourcesRef.current = []
    offsetRef.current = 0
    let cancelled = false

    Promise.all(
      stems.map(async (stem) => {
        const response = await fetch(stem.url)
        return context.decodeAudioData(await response.arrayBuffer())
      }),
    )
      .then((buffers) => {
        if (cancelled) return
        buffersRef.current = buffers
        setDuration(Math.max(...buffers.map((buffer) => buffer.duration)))
        setLoaded(true)
        playIfAllowed()
      })
      .catch((error: unknown) => {
        if (!cancelled) console.error('Could not load the song stems', error)
      })

    return () => {
      cancelled = true
      void context.close()
    }
  }, [stems])

  const toggle = useCallback(() => {
    if (playing) pause()
    else play()
  }, [playing, pause, play])

  const setVolume = useCallback((value: number) => {
    volumeLevelRef.current = value
    if (volumeRef.current) volumeRef.current.gain.value = value
  }, [])

  // While playing, follow the audio clock for the progress bar and stop at the end.
  useEffect(() => {
    if (!playing) return
    let frame = 0
    const tick = () => {
      const context = contextRef.current
      if (!context) return
      const position = Math.max(0, context.currentTime - zeroAtRef.current)
      if (position >= duration) {
        stopSources()
        offsetRef.current = 0
        setCurrentTime(duration)
        setPlaying(false)
        return
      }
      setCurrentTime(position)
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [playing, duration, stopSources])

  return { loaded, playing, currentTime, duration, toggle, setVolume }
}
