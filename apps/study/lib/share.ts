/** What a share link carries: no votes, no names, just the headline of a reading profile. */
export interface ShareData {
  n: number;
  consistency: number | null;
  top: { label: string; direction: 'more' | 'less' }[];
}

export function encodeShare(data: ShareData): string {
  const bytes = new TextEncoder().encode(JSON.stringify(data));
  let binary = '';
  bytes.forEach((byte) => (binary += String.fromCharCode(byte)));
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** The share data from a link, or null when it is missing or malformed. */
export function decodeShare(encoded: string | undefined): ShareData | null {
  if (!encoded || encoded.length > 2000) return null;
  try {
    const binary = atob(encoded.replace(/-/g, '+').replace(/_/g, '/'));
    const data = JSON.parse(new TextDecoder().decode(Uint8Array.from(binary, (char) => char.charCodeAt(0)))) as ShareData;
    if (!Number.isFinite(data.n) || !Array.isArray(data.top)) return null;
    return {
      n: Math.max(0, Math.floor(data.n)),
      consistency: typeof data.consistency === 'number' ? Math.min(1, Math.max(0, data.consistency)) : null,
      top: data.top.slice(0, 3).map((trait) => ({
        label: String(trait.label).slice(0, 80),
        direction: trait.direction === 'less' ? 'less' : 'more',
      })),
    };
  } catch {
    return null;
  }
}
