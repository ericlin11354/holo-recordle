/**
 * The songs the game can pick from.
 *
 * Each song is a folder in src/songs holding one MP3 per layer:
 *   src/songs/<song-id>/drums.mp3, electronic-beats.mp3, other.mp3, vocals.mp3
 * Vite finds the folders at build time, so adding a folder adds a song.
 *
 * Each folder is paired with its title in src/songs/song-names.txt: the folder
 * name and the title must be the same once both are lowercased with spaces
 * and symbols removed ("red-heart" pairs with "RED HEART"). To set a title
 * by hand instead, put it in src/songs/<song-id>/title.txt.
 */
import { normalize } from './fuzzyMatch'
import songNamesText from './songs/song-names.txt?raw'

export const LAYER_IDS = ['drums', 'electronic-beats', 'other', 'vocals'] as const
export type LayerId = (typeof LAYER_IDS)[number]

export interface Song {
  /** The folder name, e.g. "red-heart". */
  id: string
  /** The official title, e.g. "RED HEART". */
  title: string
  /** URL of each layer's MP3. */
  stems: Record<LayerId, string>
}

const files = import.meta.glob<string>('./songs/*/*.mp3', {
  eager: true,
  import: 'default',
})

// Hand-set titles: "./songs/<song-id>/title.txt" -> its text.
const titleFiles = import.meta.glob<string>('./songs/*/title.txt', {
  eager: true,
  query: '?raw',
  import: 'default',
})

const SONG_NAMES = songNamesText
  .split(/\r?\n/)
  .map((line) => line.trim())
  .filter((line) => line !== '')

function findTitle(id: string): string {
  const handSet = titleFiles[`./songs/${id}/title.txt`]?.trim()
  if (handSet) return handSet
  const title = SONG_NAMES.find((name) => normalize(name) === normalize(id))
  if (title) return title
  console.warn(
    `Song "${id}" matches no title in song-names.txt; using the folder name. ` +
      `Rename the folder or add src/songs/${id}/title.txt.`,
  )
  return id
}

function collectSongs(): Song[] {
  const folders = new Map<string, Partial<Record<LayerId, string>>>()
  for (const [path, url] of Object.entries(files)) {
    // "./songs/red-heart/drums.mp3" -> folder "red-heart", layer "drums"
    const [, , folder, file] = path.split('/')
    const layer = file.replace(/\.mp3$/, '')
    if (!(LAYER_IDS as readonly string[]).includes(layer)) continue
    const stems = folders.get(folder) ?? {}
    stems[layer as LayerId] = url
    folders.set(folder, stems)
  }

  const songs: Song[] = []
  for (const [id, stems] of folders) {
    const missing = LAYER_IDS.filter((layer) => !stems[layer])
    if (missing.length > 0) {
      console.warn(`Skipping song "${id}": missing ${missing.join(', ')}.mp3`)
      continue
    }
    songs.push({ id, title: findTitle(id), stems: stems as Record<LayerId, string> })
  }
  return songs
}

export const SONGS = collectSongs()

/** Every song once, in a random order: one round of the game. */
export function shuffledSongs(): Song[] {
  if (SONGS.length === 0) {
    throw new Error('No complete song folders found in src/songs')
  }
  const songs = [...SONGS]
  // Fisher-Yates shuffle.
  for (let i = songs.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[songs[i], songs[j]] = [songs[j], songs[i]]
  }
  return songs
}
