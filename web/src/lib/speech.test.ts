import { describe, expect, it } from 'vitest'
import { DEFAULT_RATE, pickVoice, rankVoices, sayAs, voiceLabel, type VoiceLike } from './speech'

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

describe('settings defaults', () => {
  it('sits just below natural speed', () => {
    expect(DEFAULT_RATE).toBeGreaterThan(0.9)
    expect(DEFAULT_RATE).toBeLessThan(1)
  })
})
