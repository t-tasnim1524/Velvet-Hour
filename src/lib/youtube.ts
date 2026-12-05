export function extractYouTubeId(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  if (/^[a-zA-Z0-9_-]{11}$/.test(trimmed)) return trimmed;
  try {
    const url = new URL(trimmed);
    const host = url.hostname.toLowerCase();
    const isYouTubeHost =
      host === 'youtu.be' ||
      host === 'youtube.com' ||
      host.endsWith('.youtube.com') ||
      host.endsWith('.youtube-nocookie.com');

    if (!isYouTubeHost) return null;

    if (host === 'youtu.be') {
      const id = url.pathname.replace(/^\/+/, '').slice(0, 11);
      return /^[a-zA-Z0-9_-]{11}$/.test(id) ? id : null;
    }

    if (url.searchParams.has('v')) {
      const id = url.searchParams.get('v')?.slice(0, 11) ?? '';
      return /^[a-zA-Z0-9_-]{11}$/.test(id) ? id : null;
    }

    const embedMatch = url.pathname.match(
      /\/(embed|shorts|live)\/([a-zA-Z0-9_-]{11})/
    );
    if (embedMatch) return embedMatch[2];
  } catch {
    return null;
  }
  return null;
}

export function buildYouTubeThumbnailUrl(videoId: string): string {
  return `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
}

export function buildCanonicalYouTubeUrl(videoId: string): string {
  return `https://www.youtube.com/watch?v=${videoId}`;
}
