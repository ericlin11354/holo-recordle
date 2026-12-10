import { useEffect, useEffectEvent, useMemo, useState, type SubmitEvent } from 'react'
import { isFuzzyMatch } from './fuzzyMatch'
import { shuffledSongs, type LayerId, type Song } from './songs'
import { useStemPlayer, type Stem } from './useStemPlayer'
import './App.css'

// How quickly a song was guessed: named after the last layer that had joined.
type Speed = 'Fast' | 'Normal' | 'Slow' | 'Larper'

// The layer buttons, top to bottom. Drums play from the start; each other
// layer joins at `startsAt` seconds, in sync. A correct guess made once a
// layer has joined (and before the next one) earns that layer's `speed`.
// Emoji stand in for the illustrated icons until image files are added.
const LAYERS: { id: LayerId; label: string; icon: string; startsAt: number; speed: Speed }[] = [
  { id: 'drums', label: 'Drums', icon: '🥁', startsAt: 0, speed: 'Fast' },
  { id: 'electronic-beats', label: 'Electronic Beats', icon: '💻', startsAt: 10, speed: 'Normal' },
  { id: 'other', label: 'Other', icon: '🎵', startsAt: 20, speed: 'Slow' },
  { id: 'vocals', label: 'Vocals', icon: '🎤', startsAt: 30, speed: 'Larper' },
]

// The speed of a correct guess made `seconds` into the song.
function speedAt(seconds: number): Speed {
  return LAYERS.findLast((layer) => seconds >= layer.startsAt)?.speed ?? 'Fast'
}

// Seconds counted down after a correct guess before the next song loads.
const NEXT_SONG_COUNTDOWN = 3

// A song's stems, each tagged with the id of the layer button it belongs to.
function stemsOf(song: Song): (Stem & { layer: LayerId })[] {
  return LAYERS.map((layer) => ({
    layer: layer.id,
    url: song.stems[layer.id],
    startsAt: layer.startsAt,
  }))
}

// Guesses that count as correct: the full title, and for a title with a
// " * " subtitle, the part before it ("I'm Your Treasure Box").
function answersFor(title: string) {
  const main = title.split(' * ')[0]
  return main === title ? [title] : [title, main]
}

// 75.4 seconds -> "1:15"
function formatTime(seconds: number) {
  const whole = Math.floor(seconds)
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`
}

function Logo() {
  return (
    <h1 className="logo">
      <span className="logo-top">hololive</span>{' '}
      <span className="logo-bottom">RECORDS</span>
    </h1>
  )
}

/**
 * One round: every song once, in a random order. Skip and a correct guess move
 * on to the next song; after the last one, the final score is shown.
 */
function App() {
  const [order, setOrder] = useState(shuffledSongs)
  const [index, setIndex] = useState(0)
  // The speed of each correct guess this round.
  const [correctSpeeds, setCorrectSpeeds] = useState<Speed[]>([])
  const correctCount = correctSpeeds.length

  function nextSong(speed: Speed | null) {
    if (speed) setCorrectSpeeds((speeds) => [...speeds, speed])
    setIndex((i) => i + 1)
  }

  function playAgain() {
    setOrder(shuffledSongs())
    setIndex(0)
    setCorrectSpeeds([])
  }

  if (index >= order.length) {
    return (
      <main className="panel">
        <Logo />
        <section className="final-score" aria-live="polite">
          <h2>Final score</h2>
          <p className="final-number">
            {correctCount} / {order.length}
          </p>
          <p>
            You guessed {correctCount} of {order.length}{' '}
            {order.length === 1 ? 'song' : 'songs'} correctly.
          </p>
          <table className="speed-breakdown">
            <caption>Correct guesses by speed</caption>
            <tbody>
              {LAYERS.map((layer) => (
                <tr key={layer.speed}>
                  <th scope="row">{layer.speed}</th>
                  <td className="speed-when">
                    {layer.icon} {layer.label} playing
                  </td>
                  <td className="speed-count">
                    {correctSpeeds.filter((speed) => speed === layer.speed).length}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <button type="button" className="action play-again" onClick={playAgain}>
            Play again
          </button>
        </section>
      </main>
    )
  }

  return (
    <Game
      song={order[index]}
      songNumber={index + 1}
      songCount={order.length}
      onNext={nextSong}
    />
  )
}

interface GameProps {
  song: Song
  /** 1 for the first song of the round. */
  songNumber: number
  songCount: number
  /**
   * Called when the player moves on: after a correct guess, with its speed,
   * or with null after Skip.
   */
  onNext: (speed: Speed | null) => void
}

function Game({ song, songNumber, songCount, onNext }: GameProps) {
  const stems = useMemo(() => stemsOf(song), [song])
  // Each song starts by itself once the browser allows sound.
  const player = useStemPlayer(stems, { autoPlay: true })
  const { playing, currentTime, duration } = player
  const [volume, setVolume] = useState(1)
  const [guess, setGuess] = useState('')
  const [result, setResult] = useState<'correct' | 'wrong' | null>(null)
  // Speed of the correct guess, kept until the countdown moves on.
  const [guessSpeed, setGuessSpeed] = useState<Speed | null>(null)
  // Seconds left before the next song, after a correct guess; null otherwise.
  const [countdown, setCountdown] = useState<number | null>(null)

  function submitGuess(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault()
    if (guess.trim() === '' || countdown !== null) return
    if (answersFor(song.title).some((answer) => isFuzzyMatch(guess, answer))) {
      setResult('correct')
      setGuessSpeed(speedAt(currentTime))
      setCountdown(NEXT_SONG_COUNTDOWN)
    } else {
      setResult('wrong')
    }
  }

  function moveOn(speed: Speed | null) {
    setGuess('')
    setResult(null)
    setGuessSpeed(null)
    setCountdown(null)
    onNext(speed)
  }

  const finishCountdown = useEffectEvent(() => moveOn(guessSpeed))

  // Tick the countdown once a second; at the end, move on to the next song.
  useEffect(() => {
    if (countdown === null) return
    const timer = setTimeout(() => {
      if (countdown > 1) {
        setCountdown(countdown - 1)
      } else {
        finishCountdown()
      }
    }, 1000)
    return () => clearTimeout(timer)
  }, [countdown])

  function changeVolume(value: number) {
    setVolume(value)
    player.setVolume(value)
  }

  // A layer is audible once playback has passed the time its stem joins.
  function isAudible(layerId: LayerId) {
    const stem = stems.find((s) => s.layer === layerId)
    return playing && stem !== undefined && currentTime >= stem.startsAt
  }

  return (
    <main className="panel">
      <header className="top-bar">
        <p className="song-counter" aria-label={`Song ${songNumber} of ${songCount}`}>
          Song {songNumber} / {songCount}
        </p>
        <Logo />
      </header>

      <section className="layers" aria-label="Song layers">
        {LAYERS.map((layer) => (
          <button
            key={layer.id}
            type="button"
            className={isAudible(layer.id) ? 'layer is-playing' : 'layer'}
          >
            <span className="layer-icon" aria-hidden="true">
              {layer.icon}
            </span>
            {layer.label}
          </button>
        ))}
      </section>

      <div className="progress">
        <progress
          value={currentTime}
          max={duration || 1}
          aria-label="Song progress"
        />
        <span className="timestamp">
          {formatTime(currentTime)} / {formatTime(duration)}
        </span>
      </div>
      <div className="player">
        <button
          type="button"
          className="play"
          onClick={player.toggle}
          disabled={!player.loaded}
          aria-label={playing ? 'Pause' : 'Play'}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d={playing ? 'M6 5h4v14H6zM14 5h4v14h-4z' : 'M8 5v14l11-7z'} />
          </svg>
        </button>
        <label className="volume">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M3 9v6h4l5 5V4L7 9H3zm13.5 3A4.5 4.5 0 0 0 14 8v8a4.5 4.5 0 0 0 2.5-4z" />
          </svg>
          <input
            type="range"
            min={0}
            max={1}
            step={0.01}
            value={volume}
            onChange={(e) => changeVolume(Number(e.target.value))}
            aria-label="Volume"
          />
        </label>
      </div>

      <p className={`guess-result ${result ?? ''}`} role="status">
        {result === 'correct' && `Correct! It's ${song.title}.`}
        {countdown !== null && (
          <span className="countdown">
            {' '}
            {songNumber === songCount ? 'Final score' : 'Next song'} in {countdown}…
          </span>
        )}
        {result === 'wrong' && 'Not quite, try again.'}
      </p>

      <form className="actions" onSubmit={submitGuess}>
        <input
          type="text"
          className="guess"
          value={guess}
          onChange={(e) => {
            setGuess(e.target.value)
            setResult(null)
          }}
          placeholder="Song name"
          aria-label="Guess the song name"
          autoComplete="off"
          disabled={countdown !== null}
        />
        <button type="submit" className="action" disabled={countdown !== null}>
          Guess
        </button>
        <button type="button" className="action" onClick={() => moveOn(null)}>
          Skip
        </button>
      </form>
    </main>
  )
}

export default App
