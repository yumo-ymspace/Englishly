import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  canSpeak, DEFAULT_RATE, hasSpeech, pickVoice, rankVoices, resetVoices, sayAs, speak,
  stopSpeaking, ttsUrl, voiceLabel, type VoiceLike,
} from './speech'

const voice = (name: string, lang: string): VoiceLike => ({ name, lang, voiceURI: `uri:${name}` })

describe('rankVoices', () => {
  it('drops non-English voices', () => {
    const ranked = rankVoices([voice('Ting-Ting', 'zh-CN'), voice('Daniel', 'en-GB')])
    expect(ranked.map((v) => v.name)).toEqual(['Daniel'])
  })

  it('prefers natural and neural voices over the desktop default', () => {
    const ranked = rankVoices([
      voice('Microsoft David Desktop', 'en-US'),
      voice('Microsoft Aria Online (Natural)', 'en-US'),
    ])
    expect(ranked[0]!.name).toContain('Aria')
  })

  it('keeps a saved voice first', () => {
    const saved = voice('Old Faithful', 'en-US')
    const ranked = rankVoices([voice('Google UK English Female', 'en-GB'), saved], saved.voiceURI)
    expect(ranked[0]!.name).toBe('Old Faithful')
  })

  it('accepts a voice saved by name when no id was stored', () => {
    const ranked = rankVoices([voice('Google UK English Female', 'en-GB'), voice('David', 'en-US')])
    expect(ranked[0]!.name).toBe('Google UK English Female')
  })

  it('returns an empty list when nothing is English', () => {
    expect(rankVoices([voice('Ting-Ting', 'zh-CN')])).toEqual([])
  })

  it('handles an empty voice list', () => {
    expect(rankVoices([])).toEqual([])
    expect(pickVoice([])).toBeNull()
  })

  it('prefers an on-device voice over a remote Google voice', () => {
    // Mainland-China Chrome lists Google network voices whose servers are
    // unreachable there, next to Windows' local voices. The auto-pick must
    // land on the local one or pronunciation silently never happens.
    const remoteGoogle: VoiceLike = { ...voice('Google UK English Female', 'en-GB'), localService: false }
    const localZira: VoiceLike = { ...voice('Microsoft Zira Desktop - English (United States)', 'en-US'), localService: true }
    expect(pickVoice([remoteGoogle, localZira])?.name).toContain('Zira')
  })

  it('still honours a saved voice even when it is remote', () => {
    const remoteGoogle: VoiceLike = { ...voice('Google UK English Female', 'en-GB'), localService: false }
    const localZira: VoiceLike = { ...voice('Microsoft Zira Desktop - English (United States)', 'en-US'), localService: true }
    expect(pickVoice([localZira, remoteGoogle], remoteGoogle.voiceURI)?.name).toBe(remoteGoogle.name)
  })
})

describe('ttsUrl', () => {
  it('encodes the text and maps the accent', () => {
    expect(ttsUrl('give up', 'en-US')).toBe('/api/tts?text=give%20up&lang=en-US')
    expect(ttsUrl('abandon', 'en-GB')).toBe('/api/tts?text=abandon&lang=en-GB')
    expect(ttsUrl('abandon', 'zh-CN')).toBe('/api/tts?text=abandon&lang=en-GB')
  })
})

describe('pickVoice', () => {
  it('returns the best candidate', () => {
    const best = pickVoice([voice('Microsoft David Desktop', 'en-US'), voice('Samantha', 'en-US')])
    expect(best?.name).toBe('Samantha')
  })
})

describe('sayAs', () => {
  it('spells out abbreviations a bare word cannot disambiguate', () => {
    expect(sayAs('a.m.')).toBe('A M')
    expect(sayAs('P.M.')).toBe('P M')
    expect(sayAs('etc.')).toBe('et cetera')
  })

  it('leaves ordinary words alone', () => {
    expect(sayAs('abandon')).toBe('abandon')
    expect(sayAs('  give up ')).toBe('give up')
  })

  it('expands a symbol inside a token', () => {
    expect(sayAs('&')).toBe('and')
    expect(sayAs('salt & pepper')).toBe('salt and pepper')
  })
})

describe('voiceLabel', () => {
  it('shows the name and the language', () => {
    expect(voiceLabel(voice('Aria', 'en-US'))).toBe('Aria (en-US)')
  })
})

class FakeAudio {
  static instances: FakeAudio[] = []
  src = ''
  playbackRate = 1
  currentTime = 0
  preload = ''
  playCalls = 0
  pauseCalls = 0
  constructor() { FakeAudio.instances.push(this) }
  pause(): void { this.pauseCalls++ }
  play(): Promise<void> { this.playCalls++; return Promise.resolve() }
}

class FakeUtterance {
  voice: unknown = null
  lang = ''
  rate = 1
  pitch = 1
  onerror: ((event: { error: string }) => void) | null = null
  text: string
  constructor(text: string) { this.text = text }
}

interface FakeSynth {
  speaking: boolean
  pending: boolean
  spoken: FakeUtterance[]
  getVoices: () => SpeechSynthesisVoice[]
  addEventListener: () => void
  removeEventListener: () => void
  resume: () => void
  cancel: () => void
  speak: (utterance: FakeUtterance) => void
}

function fakeSynth(voices: VoiceLike[]): FakeSynth {
  const synth: FakeSynth = {
    speaking: false,
    pending: false,
    spoken: [],
    getVoices: () => voices as unknown as SpeechSynthesisVoice[],
    addEventListener: () => {},
    removeEventListener: () => {},
    resume: () => {},
    cancel: () => {},
    speak: (utterance) => { synth.spoken.push(utterance) },
  }
  return synth
}

function stubBrowser(synth: FakeSynth | null): void {
  vi.stubGlobal('window', synth ? { speechSynthesis: synth } : {})
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {} })
  vi.stubGlobal('Audio', FakeAudio)
  vi.stubGlobal('SpeechSynthesisUtterance', FakeUtterance)
  FakeAudio.instances = []
  resetVoices()
}

describe('speak fallback', () => {
  beforeEach(() => stubBrowser(null))
  afterEach(() => {
    resetVoices()
    vi.unstubAllGlobals()
  })

  it('plays server audio when the browser has no speechSynthesis (in-app WebView)', () => {
    expect(canSpeak()).toBe(false)
    expect(hasSpeech()).toBe(true)
    speak('abandon')
    const el = FakeAudio.instances.at(-1)!
    expect(el.src).toBe('/api/tts?text=abandon&lang=en-GB')
    expect(el.playCalls).toBe(1)
    expect(el.playbackRate).toBe(DEFAULT_RATE)
  })

  it('stopSpeaking pauses the server audio', () => {
    speak('abandon')
    const el = FakeAudio.instances.at(-1)!
    const before = el.pauseCalls
    stopSpeaking()
    expect(el.pauseCalls).toBeGreaterThan(before)
  })

  it('goes straight to server audio when no English system voice exists', () => {
    const synth = fakeSynth([{ ...voice('Ting-Ting', 'zh-CN'), localService: true }])
    stubBrowser(synth)
    speak('abandon')
    expect(synth.spoken).toHaveLength(0)
    expect(FakeAudio.instances.at(-1)!.src).toBe('/api/tts?text=abandon&lang=en-GB')
  })

  it('falls back to server audio when the picked remote voice fails', () => {
    const remote = { ...voice('Google UK English Female', 'en-GB'), localService: false }
    const synth = fakeSynth([remote])
    stubBrowser(synth)
    speak('abandon')
    expect(synth.spoken).toHaveLength(1)
    // The remote Google voice cannot be synthesised (its servers are
    // unreachable): engine reports synthesis-failed, code retries by
    // language, that fails too, and server audio must take over.
    synth.spoken[0]!.onerror?.({ error: 'synthesis-failed' })
    expect(synth.spoken).toHaveLength(2)
    expect(synth.spoken[1]!.voice).toBeNull()
    synth.spoken[1]!.onerror?.({ error: 'network' })
    expect(FakeAudio.instances.at(-1)!.src).toBe('/api/tts?text=abandon&lang=en-GB')
  })
})

describe('settings defaults', () => {
  it('sits just below natural speed', () => {
    expect(DEFAULT_RATE).toBeGreaterThan(0.9)
    expect(DEFAULT_RATE).toBeLessThan(1)
  })
})
