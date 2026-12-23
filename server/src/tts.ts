export type TtsAccent = 'GB' | 'US';

export interface TtsAudio {
  audio: Buffer;
  contentType: string;
}

type FetchImpl = typeof fetch;

const TIMEOUT_MS = 5_000;

// Youdao's dictionary pronunciation endpoint: built for single words and short
// phrases, no API key, and served by a mainland-China provider so it is
// reachable from the same networks the app's mainland-China users are on.
export function youdaoTtsUrl(text: string, accent: TtsAccent): string {
  const type = accent === 'US' ? 2 : 1;
  return `https://dict.youdao.com/dictvoice?audio=${encodeURIComponent(text)}&type=${type}`;
}

// Google Translate TTS, as the fallback when Youdao cannot answer. The server
// fetches it, so it does not matter that google.com is unreachable from
// mainland-China browsers: audio reaches the browser from this origin instead.
export function googleTtsUrl(text: string, accent: TtsAccent): string {
  const tl = accent === 'US' ? 'en' : 'en-GB';
  return `https://translate.google.com/translate_tts?ie=UTF-8&client=tw-ob&q=${encodeURIComponent(text)}&tl=${tl}`;
}

async function fetchAudio(url: string, fetchImpl: FetchImpl): Promise<TtsAudio | null> {
  const res = await fetchImpl(url, {
    headers: { 'User-Agent': 'Mozilla/5.0 (Englishly pronunciation)' },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) return null;
  const contentType = res.headers.get('content-type') ?? 'audio/mpeg';
  // An upstream error page served as HTML must not be handed to an <audio> tag.
  if (!contentType.includes('audio') && !contentType.includes('octet-stream')) return null;
  const audio = Buffer.from(await res.arrayBuffer());
  if (audio.length === 0) return null;
  return { audio, contentType };
}

/**
 * Synthesise `text` with the first upstream that answers with audio, or null
 * when every upstream fails. Hosts are fixed here, never derived from the
 * request, so this cannot be used as an open proxy.
 */
export async function fetchTtsAudio(
  text: string,
  accent: TtsAccent,
  fetchImpl: FetchImpl = fetch,
): Promise<TtsAudio | null> {
  for (const url of [youdaoTtsUrl(text, accent), googleTtsUrl(text, accent)]) {
    try {
      const result = await fetchAudio(url, fetchImpl);
      if (result) return result;
    } catch {
      // Timed out or unreachable: try the next upstream.
    }
  }
  return null;
}

const MAX_CACHE_ENTRIES = 1024;
const cache = new Map<string, TtsAudio>();

export function resetTtsCache(): void {
  cache.clear();
}

/** Cached synthesis: a study session replays the same headwords constantly. */
export async function cachedTtsAudio(
  text: string,
  accent: TtsAccent,
  fetchImpl: FetchImpl = fetch,
): Promise<TtsAudio | null> {
  const key = `${accent}:${text.toLowerCase()}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const result = await fetchTtsAudio(text, accent, fetchImpl);
  if (!result) return null;
  if (cache.size >= MAX_CACHE_ENTRIES) cache.delete(cache.keys().next().value!);
  cache.set(key, result);
  return result;
}
