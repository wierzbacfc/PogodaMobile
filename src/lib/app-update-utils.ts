export interface AvailableUpdate {
  version: string;
  tag: string;
  notes: string;
  apkUrl: string;
  apkSize: number;
  releaseUrl: string;
  sha256Url?: string;
  expectedSha256?: string;
}

export interface GithubAsset {
  name?: string;
  browser_download_url?: string;
  size?: number;
}

export interface GithubRelease {
  tag_name?: string;
  name?: string;
  body?: string;
  html_url?: string;
  draft?: boolean;
  prerelease?: boolean;
  assets?: GithubAsset[];
}

export function parseVersion(raw: string): number[] {
  return raw
    .trim()
    .replace(/^v/i, '')
    .split('-')[0]
    .split('.')
    .map(part => Number.parseInt(part, 10) || 0);
}

/** Returns 1 when a is newer, -1 when b is newer, 0 when equal. */
export function compareVersions(a: string, b: string): number {
  const pa = parseVersion(a);
  const pb = parseVersion(b);
  const length = Math.max(pa.length, pb.length);
  for (let i = 0; i < length; i += 1) {
    const diff = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (diff !== 0) return diff > 0 ? 1 : -1;
  }
  return 0;
}

/** Extracts a 64-character lowercase SHA-256 hex digest from a .sha256 file or release notes. */
export function parseSha256Checksum(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  const explicit = /(?:sha-?256)\s*[:=]\s*`?([a-fA-F0-9]{64})`?/i.exec(trimmed);
  if (explicit) return explicit[1].toLowerCase();
  const leading = /^([a-fA-F0-9]{64})(?:\s|$)/.exec(trimmed);
  if (leading) return leading[1].toLowerCase();
  return null;
}

export function extractUpdateFromRelease(
  release: GithubRelease | null | undefined,
  currentVersion: string,
): AvailableUpdate | null {
  if (!release || release.draft || release.prerelease || !release.tag_name) return null;
  const tag = release.tag_name.trim();
  const version = tag.replace(/^v/i, '');
  if (compareVersions(version, currentVersion) <= 0) return null;
  const assets = release.assets ?? [];
  const apk = assets.find(
    asset => (asset.name ?? '').toLowerCase().endsWith('.apk') && !!asset.browser_download_url,
  );
  if (!apk?.browser_download_url) return null;
  const apkLower = (apk.name ?? '').toLowerCase();
  const shaAsset =
    assets.find(
      asset => (asset.name ?? '').toLowerCase() === `${apkLower}.sha256` && !!asset.browser_download_url,
    ) ??
    assets.find(
      asset => (asset.name ?? '').toLowerCase().endsWith('.sha256') && !!asset.browser_download_url,
    );
  const notes = (release.body ?? '').trim();
  return {
    version,
    tag,
    notes,
    apkUrl: apk.browser_download_url,
    apkSize: apk.size ?? 0,
    releaseUrl: release.html_url ?? '',
    sha256Url: shaAsset?.browser_download_url,
    expectedSha256: parseSha256Checksum(notes) ?? undefined,
  };
}
