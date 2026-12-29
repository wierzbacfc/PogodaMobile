import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Application from 'expo-application';
import { File as ExpoFile } from 'expo-file-system';
import * as FileSystem from 'expo-file-system/legacy';
import * as IntentLauncher from 'expo-intent-launcher';
import { Platform } from 'react-native';
import appConfig from '../../app.json';
import { fetchJsonWithTimeout, fetchTextWithTimeout } from './api';
import {
  compareVersions,
  extractUpdateFromRelease,
  parseSha256Checksum,
  parseVersion,
  type AvailableUpdate,
  type GithubRelease,
} from './app-update-utils';

export { compareVersions, extractUpdateFromRelease, parseSha256Checksum, parseVersion, type AvailableUpdate };

/** Public GitHub API of this app's repository; the newest published (non-draft, non-prerelease) release wins. */
export const RELEASES_API_URL = 'https://api.github.com/repos/wierzbacfc/PogodaMobile/releases/latest';
export const AUTO_UPDATE_CHECK_INTERVAL_MS = 6 * 60 * 60 * 1000;

const LAST_CHECK_KEY = 'pogoda_mobile:update_last_check:v1';
const UPDATE_FILE_NAME = 'Pogoda-Android-update.apk';
const CHECK_TIMEOUT_MS = 12_000;
const CHECKSUM_TIMEOUT_MS = 10_000;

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

/** Checks GitHub Releases for an APK newer than the installed version. Returns null when up to date. */
export async function fetchAvailableUpdate(currentVersion = getCurrentAppVersion()): Promise<AvailableUpdate | null> {
  const response = await fetchJsonWithTimeout<GithubRelease>(RELEASES_API_URL, CHECK_TIMEOUT_MS, {
    headers: { Accept: 'application/vnd.github+json' },
  });
  if (!response.ok || !response.data) throw new Error(`GitHub API HTTP ${response.status}`);
  return extractUpdateFromRelease(response.data, currentVersion);
}

async function resolveExpectedSha256(update: AvailableUpdate): Promise<string | null> {
  if (update.expectedSha256) return update.expectedSha256.toLowerCase();
  if (!update.sha256Url) return null;
  const res = await fetchTextWithTimeout(update.sha256Url, CHECKSUM_TIMEOUT_MS);
  if (!res.ok || res.data === null) {
    throw new Error('Nie udało się pobrać sumy kontrolnej aktualizacji. Spróbuj ponownie.');
  }
  const checksum = parseSha256Checksum(res.data);
  if (!checksum) {
    throw new Error('Nieprawidłowy format sumy kontrolnej aktualizacji.');
  }
  return checksum;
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
 * Downloads the release APK into the app's private storage, verifies size and SHA-256 (when published),
 * and hands it to Android's package installer.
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

  const expectedSha256Promise = resolveExpectedSha256(update);

  const download = FileSystem.createDownloadResumable(update.apkUrl, fileUri, {}, progress => {
    const total = progress.totalBytesExpectedToWrite;
    if (total > 0) onProgress?.(Math.max(0, Math.min(1, progress.totalBytesWritten / total)));
  });

  let result: Awaited<ReturnType<typeof download.downloadAsync>>;
  try {
    result = await download.downloadAsync();
  } catch {
    await expectedSha256Promise.catch(() => null);
    await cleanup();
    throw new Error('Nie udało się pobrać aktualizacji. Sprawdź połączenie z internetem i spróbuj ponownie.');
  }
  if (!result || result.status !== 200) {
    await expectedSha256Promise.catch(() => null);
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

  let expectedSha256: string | null = null;
  try {
    expectedSha256 = await expectedSha256Promise;
  } catch (err) {
    await cleanup();
    throw err instanceof Error
      ? err
      : new Error('Nie udało się zweryfikować sumy kontrolnej aktualizacji.');
  }
  if (expectedSha256) {
    let actualSha256: string;
    try {
      actualSha256 = (await new ExpoFile(fileUri).digest('SHA-256')).toLowerCase();
    } catch {
      await cleanup();
      throw new Error('Nie udało się policzyć sumy kontrolnej pobranego pliku.');
    }
    if (actualSha256 !== expectedSha256) {
      await cleanup();
      throw new Error('Suma kontrolna pobranego pliku aktualizacji nie zgadza się. Spróbuj ponownie.');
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
