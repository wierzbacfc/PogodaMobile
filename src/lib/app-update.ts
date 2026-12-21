import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Application from 'expo-application';
import * as FileSystem from 'expo-file-system/legacy';
import * as IntentLauncher from 'expo-intent-launcher';
import { Platform } from 'react-native';
import appConfig from '../../app.json';

/** Public GitHub API of this app's repository; the newest published (non-draft, non-prerelease) release wins. */
export const RELEASES_API_URL = 'https://api.github.com/repos/wierzbacfc/PogodaMobile/releases/latest';
export const AUTO_UPDATE_CHECK_INTERVAL_MS = 6 * 60 * 60 * 1000;

const LAST_CHECK_KEY = 'pogoda_mobile:update_last_check:v1';
const UPDATE_FILE_NAME = 'Pogoda-Android-update.apk';
const CHECK_TIMEOUT_MS = 12_000;

export interface AvailableUpdate {
  version: string;
  tag: string;
  notes: string;
  apkUrl: string;
  apkSize: number;
  releaseUrl: string;
}

interface GithubAsset {
  name?: string;
  browser_download_url?: string;
  size?: number;
}

interface GithubRelease {
  tag_name?: string;
  name?: string;
  body?: string;
  html_url?: string;
  draft?: boolean;
  prerelease?: boolean;
  assets?: GithubAsset[];
}

export function canInstallUpdates(): boolean {
  return Platform.OS === 'android';
}

/** On Android this is the version baked into the installed APK, so it changes only after a real install. */
export function getCurrentAppVersion(): string {
  if (Platform.OS !== 'web') {
    const native = Application.nativeApplicationVersion;
    if (native) return native;
  }
  return (appConfig as { expo?: { version?: string } }).expo?.version ?? '0.0.0';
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

/** Checks GitHub Releases for an APK newer than the installed version. Returns null when up to date. */
export async function fetchAvailableUpdate(currentVersion = getCurrentAppVersion()): Promise<AvailableUpdate | null> {
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), CHECK_TIMEOUT_MS) : null;
  try {
    const response = await fetch(RELEASES_API_URL, {
      headers: { Accept: 'application/vnd.github+json' },
      signal: controller?.signal,
    });
    if (!response.ok) throw new Error(`GitHub API HTTP ${response.status}`);
    const release = (await response.json()) as GithubRelease;
    if (!release || release.draft || release.prerelease || !release.tag_name) return null;
    const tag = release.tag_name.trim();
    const version = tag.replace(/^v/i, '');
    if (compareVersions(version, currentVersion) <= 0) return null;
    const apk = (release.assets ?? []).find(
      asset => (asset.name ?? '').toLowerCase().endsWith('.apk') && !!asset.browser_download_url,
    );
    if (!apk?.browser_download_url) return null;
    return {
      version,
      tag,
      notes: (release.body ?? '').trim(),
      apkUrl: apk.browser_download_url,
      apkSize: apk.size ?? 0,
      releaseUrl: release.html_url ?? '',
    };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export async function loadLastUpdateCheck(): Promise<number> {
  try {
    const raw = await AsyncStorage.getItem(LAST_CHECK_KEY);
    const value = raw ? Number(raw) : 0;
    return Number.isFinite(value) ? value : 0;
  } catch {
    return 0;
  }
}

export async function saveLastUpdateCheck(at: number): Promise<void> {
  try {
    await AsyncStorage.setItem(LAST_CHECK_KEY, String(at));
  } catch {
    // Checking again next launch is harmless.
  }
}

/**
 * Downloads the release APK into the app's private storage and hands it to Android's package installer.
 * Android always asks the user to confirm the installation and requires the "install unknown apps"
 * permission for this app; the first future update also relies on this being the same signing key.
 */
export async function downloadAndOpenInstaller(
  update: AvailableUpdate,
  onProgress?: (fraction: number) => void,
): Promise<void> {
  if (Platform.OS !== 'android') {
    throw new Error('Aktualizacje można zainstalować tylko w aplikacji na Androidzie.');
  }
  const baseDir = FileSystem.documentDirectory;
  if (!baseDir) throw new Error('Brak dostępu do pamięci aplikacji.');

  const fileUri = `${baseDir}${UPDATE_FILE_NAME}`;
  const cleanup = () => FileSystem.deleteAsync(fileUri, { idempotent: true }).catch(() => undefined);
  await cleanup();

  const download = FileSystem.createDownloadResumable(update.apkUrl, fileUri, {}, progress => {
    const total = progress.totalBytesExpectedToWrite;
    if (total > 0) onProgress?.(Math.max(0, Math.min(1, progress.totalBytesWritten / total)));
  });

  let result: Awaited<ReturnType<typeof download.downloadAsync>>;
  try {
    result = await download.downloadAsync();
  } catch {
    await cleanup();
    throw new Error('Nie udało się pobrać aktualizacji. Sprawdź połączenie z internetem i spróbuj ponownie.');
  }
  if (!result || result.status !== 200) {
    await cleanup();
    throw new Error('Nie udało się pobrać aktualizacji. Spróbuj ponownie.');
  }

  if (update.apkSize > 0) {
    const info = await FileSystem.getInfoAsync(fileUri);
    const size = info.exists && 'size' in info ? info.size : 0;
    if (size && size !== update.apkSize) {
      await cleanup();
      throw new Error('Pobrany plik jest niekompletny. Spróbuj ponownie.');
    }
  }

  let contentUri: string;
  try {
    contentUri = await FileSystem.getContentUriAsync(fileUri);
  } catch {
    await cleanup();
    throw new Error('Nie udało się przygotować pliku aktualizacji do instalacji.');
  }

  try {
    await IntentLauncher.startActivityAsync('android.intent.action.VIEW', {
      data: contentUri,
      type: 'application/vnd.android.package-archive',
      flags: 1, // FLAG_GRANT_READ_URI_PERMISSION
    });
  } catch {
    throw new Error('Nie udało się otworzyć instalatora Androida.');
  }
}
