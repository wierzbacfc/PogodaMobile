import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import {
  AUTO_UPDATE_CHECK_INTERVAL_MS,
  canInstallUpdates,
  downloadAndOpenInstaller,
  fetchAvailableUpdate,
  getCurrentAppVersion,
  loadLastUpdateCheck,
  saveLastUpdateCheck,
  type AvailableUpdate,
} from './app-update';

export type UpdatePhase =
  | 'idle'
  | 'checking'
  | 'upToDate'
  | 'available'
  | 'downloading'
  | 'installerOpened'
  | 'error';

export interface AppUpdateState {
  phase: UpdatePhase;
  currentVersion: string;
  update: AvailableUpdate | null;
  /** 0..1 while downloading. */
  progress: number;
  error: string | null;
}

const INITIAL_STATE: AppUpdateState = {
  phase: 'idle',
  currentVersion: '0.0.0',
  update: null,
  progress: 0,
  error: null,
};

/**
 * Watches GitHub Releases for a newer APK: silently on launch and when returning to the app
 * (at most every 6 hours), and on demand from Settings. Installation is one tap away.
 */
export function useAppUpdate() {
  const [state, setState] = useState<AppUpdateState>(() => ({
    ...INITIAL_STATE,
    currentVersion: getCurrentAppVersion(),
  }));
  const stateRef = useRef(state);
  stateRef.current = state;
  const busyRef = useRef(false);
  const lastCheckRef = useRef(0);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    setState(prev => ({ ...prev, currentVersion: getCurrentAppVersion() }));
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const check = useCallback(async (manual: boolean) => {
    if (busyRef.current) return;
    busyRef.current = true;
    if (manual) {
      setState(prev => ({ ...prev, phase: 'checking', error: null }));
    }
    try {
      const update = await fetchAvailableUpdate(getCurrentAppVersion());
      const now = Date.now();
      lastCheckRef.current = now;
      await saveLastUpdateCheck(now);
      if (!mountedRef.current) return;
      setState(prev => {
        if (!manual && !update && prev.phase === 'idle') {
          return prev;
        }
        return {
          ...prev,
          phase: update ? 'available' : 'upToDate',
          currentVersion: getCurrentAppVersion(),
          update: update ?? null,
          progress: 0,
          error: null,
        };
      });
    } catch {
      if (!mountedRef.current) return;
      setState(prev => {
        if (!manual) {
          // Background check failed (offline, GitHub hiccup): keep whatever we knew before.
          return prev;
        }
        return {
          ...prev,
          phase: 'error',
          error: prev.update && canInstallUpdates()
            ? 'Nie udało się ponownie sprawdzić aktualizacji.'
            : 'Nie udało się sprawdzić aktualizacji. Sprawdź połączenie z internetem.',
        };
      });
    } finally {
      busyRef.current = false;
    }
  }, []);

  const install = useCallback(async () => {
    if (busyRef.current) return;
    const target = stateRef.current.update;
    if (!target) return;
    if (!canInstallUpdates()) {
      setState(prev => ({
        ...prev,
        phase: 'error',
        error: 'Aktualizację można zainstalować tylko w aplikacji na telefonie z Androidem.',
      }));
      return;
    }
    busyRef.current = true;
    setState(prev => ({ ...prev, phase: 'downloading', progress: 0, error: null }));
    try {
      await downloadAndOpenInstaller(target, fraction => {
        if (mountedRef.current) setState(prev => ({ ...prev, progress: fraction }));
      });
      if (mountedRef.current) setState(prev => ({ ...prev, phase: 'installerOpened', progress: 1 }));
    } catch (error) {
      if (mountedRef.current) {
        setState(prev => ({
          ...prev,
          phase: 'error',
          error: error instanceof Error && error.message ? error.message : 'Nie udało się zainstalować aktualizacji.',
        }));
      }
    } finally {
      busyRef.current = false;
    }
  }, []);

  // Silent check on launch (deferred so startup paints cleanly), then on foreground resume.
  useEffect(() => {
    let cancelled = false;
    let startupTimer: ReturnType<typeof setTimeout> | null = null;
    startupTimer = setTimeout(() => {
      startupTimer = null;
      (async () => {
        const last = await loadLastUpdateCheck();
        if (cancelled) return;
        lastCheckRef.current = last;
        if (Date.now() - last > AUTO_UPDATE_CHECK_INTERVAL_MS) void check(false);
      })();
    }, 3_500);
    const sub = AppState.addEventListener('change', next => {
      if (next !== 'active') return;
      if (stateRef.current.phase === 'installerOpened' && !busyRef.current) {
        // User came back from the Android installer; allow retrying or re-checking.
        setState(prev => ({ ...prev, phase: 'available', progress: 0 }));
        return;
      }
      if (!busyRef.current && Date.now() - lastCheckRef.current > AUTO_UPDATE_CHECK_INTERVAL_MS) {
        void check(false);
      }
    });
    return () => {
      cancelled = true;
      if (startupTimer) clearTimeout(startupTimer);
      sub.remove();
    };
  }, [check]);

  return {
    state,
    canInstall: canInstallUpdates(),
    check: useCallback(() => void check(true), [check]),
    install: useCallback(() => void install(), [install]),
  };
}
