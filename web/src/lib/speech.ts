export interface VoiceLike {
  name: string
  lang: string
  voiceURI: string
  /**
   * True for voices synthesised on the device, false for network voices
   * (Chrome's Google voices, Edge's Online voices). Undefined where the
   * engine does not report it. A network voice is useless where its servers
   * are unreachable — Chrome's Google voices from mainland China, for one —
   * so ranking prefers on-device voices unless the user picked one.
   */
  localService?: boolean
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
  /karen/i, /moira/i, /tessa/i, /veena/i, /fiona/i,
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

/**
 * Whether pronunciation can be offered at all. Browsers that expose no
 * speechSynthesis (Android/iOS WebViews — WeChat's included — expose none)
 * can still play the server-synthesised audio from /api/tts, so speech is
 * available wherever an <audio> element is. Gating the UI on canSpeak()
 * alone hid the pronunciation card and every 🔊 button from those users.
 */
export function hasSpeech(): boolean {
  return typeof window !== 'undefined' && (canSpeak() || typeof Audio !== 'undefined')
}

/** Same-origin pronunciation audio for browsers with no usable system voice. */
export function ttsUrl(text: string, lang: string): string {
  const accent = normalizeLang(lang) === 'en-us' ? 'en-US' : 'en-GB'
  return `/api/tts?text=${encodeURIComponent(text)}&lang=${accent}`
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

// Some mobile engines report "en_US" where desktop ones report "en-US".
function normalizeLang(lang: string): string {
  return lang.toLowerCase().replace('_', '-')
}

function scoreVoice(voice: VoiceLike, saved: string | null): number {
  const name = voice.name
  const lang = normalizeLang(voice.lang)
  let score = 0
  // An explicit saved choice still wins — if that network voice cannot be
  // reached, speak() falls back to server audio on error.
  if (saved && voice.voiceURI === saved) score += 1000
  for (const pattern of PREFERRED) if (pattern.test(name)) score += 40
  for (const pattern of DISLIKED) if (pattern.test(name)) score -= 80
  // On-device voices need no network: in mainland China the remote Google
  // voices Chrome lists can never load, so an auto-pick must not land on one
  // while a local English voice is installed.
  if (voice.localService === true) score += 120
  else if (voice.localService === false) score -= 120
  if (lang === 'en-gb') score += 12
  else if (lang === 'en-us') score += 8
  if (lang.startsWith('en')) score += 20
  return score
}

/** English voices, best first. Non-English voices are dropped. */
export function rankVoices<T extends VoiceLike>(voices: T[], saved: string | null = null): T[] {
  return voices
    .filter((voice) => normalizeLang(voice.lang).startsWith('en'))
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
let unlocked = false
let speakSeq = 0
let watchingVoices = false
const voiceListeners = new Set<(voices: SpeechSynthesisVoice[]) => void>()

function onVoicesChanged(): void {
  const voices = window.speechSynthesis.getVoices()
  if (voices.length === 0) return
  cachedVoices = voices
  for (const listener of voiceListeners) listener(voices)
}

/**
 * Some engines (mobile Safari especially) only populate getVoices() after the
 * first utterance, long after loadVoices() stopped polling, so keep listening
 * and cache whatever arrives whenever it does.
 */
function watchVoices(): void {
  if (!canSpeak() || watchingVoices) return
  watchingVoices = true
  window.speechSynthesis.addEventListener('voiceschanged', onVoicesChanged)
}

/** Fires whenever the engine reports a fresh voice list; returns an unsubscribe function. */
export function subscribeVoices(
  listener: (voices: SpeechSynthesisVoice[]) => void,
): () => void {
  if (!canSpeak()) return () => {}
  watchVoices()
  voiceListeners.add(listener)
  return () => { voiceListeners.delete(listener) }
}

export function availableVoices(): SpeechSynthesisVoice[] {
  return cachedVoices ?? (canSpeak() ? window.speechSynthesis.getVoices() : [])
}

/** getVoices() is empty until the engine has loaded them, so wait for voiceschanged. */
export function loadVoices(): Promise<SpeechSynthesisVoice[]> {
  if (!canSpeak()) return Promise.resolve([])
  watchVoices()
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
      pending = null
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

let audioEl: HTMLAudioElement | null = null

function sharedAudio(): HTMLAudioElement | null {
  if (typeof Audio === 'undefined') return null
  if (!audioEl) {
    audioEl = new Audio()
    audioEl.preload = 'auto'
  }
  return audioEl
}

// A 44-byte silent WAV: playing it inside a gesture primes the shared
// <audio> element for later server-audio playback in WebViews that gate
// media behind a user gesture, the same trick unlockSpeech uses natively.
const SILENT_WAV = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEARKwAAIhAAQAEABAAZGF0YQAAAAA='

function primeAudio(): void {
  const el = sharedAudio()
  if (!el) return
  try {
    el.src = SILENT_WAV
    const played = el.play()
    if (played) {
      void played
        .then(() => { el.pause(); el.currentTime = 0 })
        .catch(() => { /* still locked; a later tap speaks via the button handler */ })
    }
  } catch {
    // Playback stays best-effort.
  }
}

function playServerAudio(spoken: string, rate: number, lang: string, token: number): void {
  if (token !== speakSeq) return
  const el = sharedAudio()
  if (!el) return
  try {
    el.pause()
    el.src = ttsUrl(spoken, lang)
    el.playbackRate = rate
    el.currentTime = 0
    void Promise.resolve(el.play()).catch(() => { /* a blocked replay is not worth surfacing */ })
  } catch {
    // Playback stays best-effort.
  }
}

export function resetVoices(): void {
  cachedVoices = null
  pending = null
  unlocked = false
  speakSeq += 1
  if (audioEl) {
    try { audioEl.pause() } catch { /* already released */ }
    audioEl = null
  }
  if (canSpeak() && watchingVoices) {
    window.speechSynthesis.removeEventListener('voiceschanged', onVoicesChanged)
    watchingVoices = false
  }
}

export function voiceLabel(voice: VoiceLike): string {
  return `${voice.name} (${voice.lang})`
}

/**
 * Mobile engines refuse speech that is not tied to a user gesture: a speak()
 * from an effect or timer is silently dropped until something has been tapped
 * or pressed, while desktop engines happily autoplay. Speaking one silent
 * utterance from inside a gesture handler unlocks the engine for the rest of
 * the page, after which the desktop behaviour (autoplay included) works as-is.
 */
export function unlockSpeech(): void {
  if (unlocked) return
  unlocked = true
  primeAudio()
  if (!canSpeak()) return
  watchVoices()
  void loadVoices()
  const synth = window.speechSynthesis
  // Mobile Safari can leave the engine paused after a hidden tab; resume() is a no-op elsewhere.
  try { synth.resume() } catch { /* not paused - nothing to do */ }
  if (synth.speaking || synth.pending) return
  try {
    const primer = new SpeechSynthesisUtterance('')
    primer.volume = 0
    synth.speak(primer)
  } catch {
    // Playback stays best-effort; a later tap still speaks synchronously via speak().
  }
}

/** Unlock on the first tap or press anywhere, and resume if a hidden tab paused the engine. */
export function installSpeechUnlock(): () => void {
  // Runs even without speechSynthesis: WebView users get the audio prime.
  if (canSpeak()) {
    watchVoices()
    void loadVoices()
  }
  const onGesture = (): void => unlockSpeech()
  const onVisibility = (): void => {
    if (canSpeak() && document.visibilityState === 'visible') {
      try { window.speechSynthesis.resume() } catch { /* not paused - nothing to do */ }
    }
  }
  const gestures = ['pointerdown', 'touchend', 'click', 'keydown'] as const
  for (const event of gestures) window.addEventListener(event, onGesture, { passive: true })
  document.addEventListener('visibilitychange', onVisibility)
  return () => {
    for (const event of gestures) window.removeEventListener(event, onGesture)
    document.removeEventListener('visibilitychange', onVisibility)
  }
}

function buildUtterance(
  spoken: string,
  voice: SpeechSynthesisVoice | null,
  rate: number,
): SpeechSynthesisUtterance {
  const utterance = new SpeechSynthesisUtterance(spoken)
  if (voice) {
    utterance.voice = voice
    utterance.lang = voice.lang
  } else {
    utterance.lang = 'en-GB'
  }
  utterance.rate = rate
  utterance.pitch = 1
  return utterance
}

// Chrome drops an utterance queued immediately after cancel(), so give the engine a turn.
// Returns false only when speak() threw synchronously on the immediate path.
function play(utterance: SpeechSynthesisUtterance, token: number): boolean {
  const synth = window.speechSynthesis
  try { synth.resume() } catch { /* not paused - nothing to do */ }
  if (synth.speaking || synth.pending) {
    synth.cancel()
    window.setTimeout(() => {
      if (token !== speakSeq) return
      try { synth.resume() } catch { /* not paused - nothing to do */ }
      try { synth.speak(utterance) } catch { /* a dropped replay is not worth surfacing */ }
    }, 0)
    return true
  }
  try {
    synth.speak(utterance)
    return true
  } catch {
    return false
  }
}

export function speak(text: string): void {
  const spoken = sayAs(text)
  if (!spoken) return
  const settings = readSettings()
  const token = ++speakSeq
  const serverAudio = (lang: string): void => playServerAudio(spoken, settings.rate, lang, token)

  if (!canSpeak()) {
    // No Web Speech API (in-app WebViews): server audio is the only voice.
    serverAudio('en-GB')
    return
  }

  const available = availableVoices()
  if (available.length === 0) {
    // Kick off loading without awaiting it: playback must stay synchronous inside
    // gesture handlers for mobile engines to accept it, and the language fallback
    // below covers speech until real voices arrive.
    watchVoices()
    void loadVoices()
  }
  const voice = pickVoice(available, settings.voiceURI)
  if (available.length > 0 && !voice) {
    // Voices are known and none is English (e.g. only a Chinese voice is
    // installed): a language-only utterance would be read by the wrong voice
    // or not at all, so go straight to server audio.
    serverAudio('en-GB')
    return
  }

  // Language-only retry, shared by both failure paths. Its own failure means
  // the native engine cannot speak this text here at all — a network voice
  // whose servers are unreachable (mainland China) reports exactly that —
  // so fall back to server audio instead of staying silent.
  const langUtterance = buildUtterance(spoken, null, settings.rate)
  langUtterance.onerror = (event) => {
    if (event.error === 'interrupted' || event.error === 'canceled' || token !== speakSeq) return
    serverAudio('en-GB')
  }
  const retryByLanguage = (): void => { play(langUtterance, token) }

  const utterance = buildUtterance(spoken, voice, settings.rate)
  if (voice) {
    utterance.onerror = (event) => {
      // cancel()/stopSpeaking() abort the previous utterance on purpose.
      if (event.error === 'interrupted' || event.error === 'canceled' || token !== speakSeq) return
      // A voice saved on another device may not exist here (e.g. a desktop voice on a
      // phone); retry once with the default English voice picked by language.
      retryByLanguage()
    }
  } else {
    utterance.onerror = langUtterance.onerror
  }
  // Autoplay can be refused before the first user gesture; that is not an error.
  if (!play(utterance, token) && voice) {
    retryByLanguage()
  }
}

export function stopSpeaking(): void {
  speakSeq += 1 // forget any deferred replay still queued behind a cancel()
  if (canSpeak()) window.speechSynthesis.cancel()
  if (audioEl) {
    try { audioEl.pause() } catch { /* already released */ }
  }
}
