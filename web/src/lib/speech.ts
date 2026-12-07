export interface VoiceLike {
  name: string
  lang: string
  voiceURI: string
}

export interface SpeechSettings {
  voiceURI: string | null
  rate: number
}

const STORAGE_KEY = 'englishly.speech'
export const DEFAULT_RATE = 0.95
export const MIN_RATE = 0.6
export const MAX_RATE = 1.3

// Ordered by how much they improve on a plain desktop voice.
const PREFERRED = [
  /natural/i, /neural/i, /premium/i, /enhanced/i, /siri/i, /google/i,
  /aria/i, /sonia/i, /libby/i, /samantha/i, /daniel/i, /kate/i,
]
const DISLIKED = [/desktop/i, /compact/i, /espeak/i]

// Engines read abbreviations literally ("a.m." comes out as "a dot m dot"), and a bare
// word gives no context to resolve them, so the spoken form is spelled out instead.
const SAY_AS: Record<string, string> = {
  'a.m.': 'A M',
  'p.m.': 'P M',
  'e.g.': 'for example',
  'i.e.': 'that is',
  'etc.': 'et cetera',
  'vs.': 'versus',
  'mr.': 'mister',
  'mrs.': 'missus',
  'dr.': 'doctor',
  'st.': 'saint',
  '&': 'and',
}

export function canSpeak(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window
}

export function sayAs(text: string): string {
  const trimmed = text.trim()
  const direct = SAY_AS[trimmed.toLowerCase()]
  if (direct) return direct
  return trimmed
    .split(/(\s+)/)
    .map((part) => SAY_AS[part.toLowerCase()] ?? part)
    .join('')
}

function scoreVoice(voice: VoiceLike, saved: string | null): number {
  const name = voice.name
  let score = 0
  if (saved && voice.voiceURI === saved) score += 1000
  for (const pattern of PREFERRED) if (pattern.test(name)) score += 40
  for (const pattern of DISLIKED) if (pattern.test(name)) score -= 80
  if (voice.lang === 'en-GB') score += 12
  else if (voice.lang === 'en-US') score += 8
  if (voice.lang.toLowerCase().startsWith('en')) score += 20
  return score
}

/** English voices, best first. Non-English voices are dropped. */
export function rankVoices<T extends VoiceLike>(voices: T[], saved: string | null = null): T[] {
  return voices
    .filter((voice) => voice.lang.toLowerCase().startsWith('en'))
    .map((voice) => ({ voice, score: scoreVoice(voice, saved) }))
    .sort((a, b) => b.score - a.score)
    .map((entry) => entry.voice)
}

export function pickVoice<T extends VoiceLike>(voices: T[], saved: string | null = null): T | null {
  return rankVoices(voices, saved)[0] ?? null
}

export function readSettings(): SpeechSettings {
  const fallback: SpeechSettings = { voiceURI: null, rate: DEFAULT_RATE }
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return fallback
    const parsed = JSON.parse(raw) as Partial<SpeechSettings>
    const rate = typeof parsed.rate === 'number' && Number.isFinite(parsed.rate)
      ? Math.min(MAX_RATE, Math.max(MIN_RATE, parsed.rate))
      : DEFAULT_RATE
    const voiceURI = typeof parsed.voiceURI === 'string' ? parsed.voiceURI : null
    return { voiceURI, rate }
  } catch {
    return fallback
  }
}

export function writeSettings(settings: SpeechSettings): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings))
  } catch {
    // Private mode or a full quota; the default voice is still usable.
  }
}

let cachedVoices: SpeechSynthesisVoice[] | null = null
let pending: Promise<SpeechSynthesisVoice[]> | null = null

export function availableVoices(): SpeechSynthesisVoice[] {
  return cachedVoices ?? (canSpeak() ? window.speechSynthesis.getVoices() : [])
}

/** getVoices() is empty until the engine has loaded them, so wait for voiceschanged. */
export function loadVoices(): Promise<SpeechSynthesisVoice[]> {
  if (!canSpeak()) return Promise.resolve([])
  const synth = window.speechSynthesis
  const ready = synth.getVoices()
  if (ready.length > 0) {
    cachedVoices = ready
    return Promise.resolve(ready)
  }
  if (pending) return pending

  pending = new Promise<SpeechSynthesisVoice[]>((resolve) => {
    let done = false
    let timer: ReturnType<typeof setInterval> | undefined

    const finish = (voices: SpeechSynthesisVoice[]): void => {
      if (done) return
      done = true
      if (timer) clearInterval(timer)
      synth.removeEventListener('voiceschanged', onChange)
      if (voices.length > 0) cachedVoices = voices
      resolve(voices)
    }
    const onChange = (): void => {
      const voices = synth.getVoices()
      if (voices.length > 0) finish(voices)
    }

    synth.addEventListener('voiceschanged', onChange)
    timer = setInterval(onChange, 300)
    setTimeout(() => finish(synth.getVoices()), 3000)
  })
  return pending
}

export function resetVoices(): void {
  cachedVoices = null
  pending = null
}

export function voiceLabel(voice: VoiceLike): string {
  return `${voice.name} (${voice.lang})`
}

// Chrome drops an utterance queued immediately after cancel(), so give the engine a turn.
function play(utterance: SpeechSynthesisUtterance): void {
  const synth = window.speechSynthesis
  if (synth.speaking || synth.pending) {
    synth.cancel()
    window.setTimeout(() => synth.speak(utterance), 0)
  } else {
    synth.speak(utterance)
  }
}

export function speak(text: string): void {
  if (!canSpeak()) return
  const spoken = sayAs(text)
  if (!spoken) return
  const settings = readSettings()
  const voice = pickVoice(availableVoices(), settings.voiceURI)
  const utterance = new SpeechSynthesisUtterance(spoken)
  if (voice) {
    utterance.voice = voice
    utterance.lang = voice.lang
  } else {
    utterance.lang = 'en-GB'
  }
  utterance.rate = settings.rate
  utterance.pitch = 1
  // Autoplay can be refused before the first user gesture; that is not an error.
  play(utterance)
}

export function stopSpeaking(): void {
  if (!canSpeak()) return
  window.speechSynthesis.cancel()
}
