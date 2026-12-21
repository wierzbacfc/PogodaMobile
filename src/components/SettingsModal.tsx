import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Animated, Modal, PanResponder, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Icon } from './Icon';
import { Toast, type ToastData } from './Toast';
import type { AppUpdateState } from '../lib/use-app-update';

interface SettingsModalProps {
  visible: boolean;
  onClose: () => void;
  onRefreshAll: () => void;
  onRetryGps: () => void;
  onClearCache: () => void;
  weatherLoading: boolean;
  citiesCount: number;
  savedForecastCount: number;
  /** In-modal toast host for native, where toasts rendered on the main screen stay behind the Modal window. */
  toasts?: ToastData[];
  onDismissToast?: (id: string) => void;
  appUpdate: AppUpdateState;
  canInstallUpdate: boolean;
  onCheckUpdate: () => void;
  onInstallUpdate: () => void;
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <View style={styles.row}>
      <Text style={styles.rowLabel}>{label}</Text>
      {children}
    </View>
  );
}

export function SettingsModal({
  visible,
  onClose,
  onRefreshAll,
  onRetryGps,
  onClearCache,
  weatherLoading,
  citiesCount,
  savedForecastCount,
  toasts,
  onDismissToast,
  appUpdate,
  canInstallUpdate,
  onCheckUpdate,
  onInstallUpdate,
}: SettingsModalProps) {
  const [extraOpen, setExtraOpen] = useState(false);
  const [dragY] = useState(() => new Animated.Value(0));

  const { phase, update: availableUpdate, progress, error: updateError } = appUpdate;
  const percent = Math.round(progress * 100);
  const updateStatus =
    phase === 'checking'
      ? 'Sprawdzam...'
      : phase === 'upToDate'
        ? 'Masz najnowszą wersję'
        : phase === 'available' && availableUpdate
          ? `Dostępna ${availableUpdate.version}`
          : phase === 'downloading'
            ? `Pobieram ${percent}%`
            : phase === 'installerOpened'
              ? 'Instalator otwarty'
              : phase === 'error'
                ? 'Błąd'
                : 'Sprawdzane automatycznie';
  const updateStatusColor =
    phase === 'available'
      ? '#93c5fd'
      : phase === 'upToDate' || phase === 'installerOpened'
        ? '#4ade80'
        : phase === 'error'
          ? '#f87171'
          : '#a1a1aa';
  const showCheckButton =
    phase === 'idle' ||
    phase === 'upToDate' ||
    phase === 'error' ||
    phase === 'checking' ||
    (phase === 'available' && !canInstallUpdate);

  useEffect(() => {
    if (visible) dragY.setValue(0);
  }, [visible, dragY]);

  const dragResponder = useMemo(() => {
    const springBack = () => {
      Animated.spring(dragY, { toValue: 0, useNativeDriver: true, bounciness: 4, speed: 18 }).start();
    };
    const dismiss = () => {
      dragY.setValue(0);
      setExtraOpen(false);
      onClose();
    };
    return PanResponder.create({
      onMoveShouldSetPanResponder: (_evt, g) => g.dy > 4 && Math.abs(g.dy) > Math.abs(g.dx),
      onPanResponderMove: (_evt, g) => {
        if (g.dy > 0) dragY.setValue(g.dy);
      },
      onPanResponderRelease: (_evt, g) => {
        // dy counts from the pan grant, so 60 here is roughly the PWA's 75 px.
        if (g.dy > 60 || g.vy > 0.9) dismiss();
        else springBack();
      },
      onPanResponderTerminate: springBack,
    });
  }, [dragY, onClose]);

  const handleClose = () => {
    setExtraOpen(false);
    onClose();
  };

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={handleClose}>
      <View style={styles.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={handleClose} accessibilityLabel="Zamknij ustawienia" />
        <Animated.View style={[styles.sheet, { transform: [{ translateY: dragY }] }]} accessibilityLabel="Ustawienia">
          <View {...dragResponder.panHandlers}>
            <Pressable onPress={handleClose} style={styles.handleZone} accessibilityLabel="Zamknij">
              <View style={styles.handle} />
            </Pressable>
          </View>

          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.content}>
            <View style={styles.header}>
              <View style={styles.headerLeft}>
                <View style={styles.headerIcon}>
                  <Icon name="sliders-horizontal" size={15} color="#60a5fa" strokeWidth={2.2} />
                </View>
                <Text style={styles.heading}>Ustawienia</Text>
              </View>
              <Pressable onPress={handleClose} style={styles.closeBtn} accessibilityLabel="Zamknij">
                <Icon name="x" size={16} color="#a1a1aa" strokeWidth={2.2} />
              </Pressable>
            </View>

            <View style={styles.card}>
              <Row label="Wersja aplikacji">
                <View style={styles.versionPill}>
                  <Text style={styles.versionText}>{appUpdate.currentVersion} Android</Text>
                </View>
              </Row>
              <View style={styles.divider} />
              <Row label="Źródło prognozy">
                <Text style={styles.rowValue}>Open-Meteo API</Text>
              </Row>
            </View>

            <View style={styles.card}>
              <View style={styles.row}>
                <View style={styles.rowLabelWrap}>
                  <Icon name="download" size={13} color="#60a5fa" strokeWidth={2.2} />
                  <Text style={styles.rowLabelStrong}>Aktualizacje</Text>
                </View>
                <Text style={[styles.updateStatus, { color: updateStatusColor }]}>{updateStatus}</Text>
              </View>
              {availableUpdate?.notes && phase !== 'error' && phase !== 'installerOpened' ? (
                <Text style={styles.updateNotes} numberOfLines={2}>
                  {availableUpdate.notes.replace(/\s+/g, ' ')}
                </Text>
              ) : null}
              {phase === 'downloading' ? (
                <View style={styles.progressTrack} accessibilityLabel={`Pobieram aktualizację: ${percent}%`}>
                  <View style={[styles.progressFill, { width: `${percent}%` }]} />
                </View>
              ) : null}
              {phase === 'error' && updateError ? <Text style={styles.updateError}>{updateError}</Text> : null}
              {phase === 'installerOpened' ? (
                <Text style={styles.updateHint}>
                  Dokończ instalację w otwartym oknie Androida. Gdy system zapyta o zgodę na instalowanie aplikacji
                  z tego źródła, włącz ją dla Pogody.
                </Text>
              ) : null}
              {phase === 'available' && availableUpdate && canInstallUpdate ? (
                <Pressable
                  onPress={onInstallUpdate}
                  style={({ pressed }) => [styles.primaryBtn, pressed && { opacity: 0.85 }]}
                  accessibilityRole="button"
                  accessibilityLabel={`Pobierz i zainstaluj wersję ${availableUpdate.version}`}
                >
                  <Icon name="download" size={14} color="#93c5fd" strokeWidth={2.2} />
                  <Text style={styles.primaryBtnText}>Pobierz i zainstaluj {availableUpdate.version}</Text>
                </Pressable>
              ) : null}
              {phase === 'available' && availableUpdate && !canInstallUpdate ? (
                <Text style={styles.updateHint}>
                  Nowa wersja jest gotowa. Aktualizacja instaluje się w aplikacji na telefonie z Androidem.
                </Text>
              ) : null}
              {showCheckButton ? (
                <Pressable
                  onPress={onCheckUpdate}
                  disabled={phase === 'checking'}
                  style={({ pressed }) => [styles.updateCheckBtn, pressed && { opacity: 0.8 }]}
                  accessibilityRole="button"
                  accessibilityLabel="Sprawdź aktualizacje"
                >
                  <Icon name="refresh-cw" size={13} color="#d4d4d8" strokeWidth={2.2} />
                  <Text style={styles.updateCheckText}>
                    {phase === 'checking' ? 'Sprawdzam aktualizacje...' : 'Sprawdź aktualizacje'}
                  </Text>
                </Pressable>
              ) : null}
            </View>

            <View style={styles.card}>
              <View style={styles.row}>
                <View style={styles.rowLabelWrap}>
                  <Icon name="database" size={13} color="#60a5fa" strokeWidth={2.2} />
                  <Text style={styles.rowLabelStrong}>Pamięć podręczna</Text>
                </View>
                <Text style={styles.rowValueSmall}>
                  {savedForecastCount} z {citiesCount} · prognoza offline
                </Text>
              </View>
              <View style={styles.divider} />
              <Pressable onPress={() => setExtraOpen(v => !v)} style={styles.row} accessibilityRole="button">
                <Text style={styles.extraSummary}>Czynności dodatkowe</Text>
                <Icon name={extraOpen ? 'chevron-up' : 'chevron-down'} size={14} color="#a1a1aa" strokeWidth={2.2} />
              </Pressable>
              {extraOpen ? (
                <Pressable
                  onPress={() => {
                    onClearCache();
                    onClose();
                  }}
                  style={({ pressed }) => [styles.clearBtn, pressed && { opacity: 0.8 }]}
                >
                  <Text style={styles.clearBtnText}>Wyczyść pamięć podręczną pogody</Text>
                </Pressable>
              ) : null}
            </View>

            <View style={styles.actions}>
              <Pressable
                onPress={() => {
                  onRefreshAll();
                  onClose();
                }}
                style={({ pressed }) => [styles.primaryBtn, pressed && { opacity: 0.85 }]}
              >
                {weatherLoading ? (
                  <ActivityIndicator size="small" color="#93c5fd" />
                ) : (
                  <Icon name="refresh-cw" size={14} color="#93c5fd" strokeWidth={2.2} />
                )}
                <Text style={styles.primaryBtnText}>Odśwież wszystkie dane</Text>
              </Pressable>

              <Pressable
                onPress={() => {
                  onRetryGps();
                  onClose();
                }}
                style={({ pressed }) => [styles.secondaryBtn, pressed && { opacity: 0.85 }]}
              >
                <Icon name="navigation-2" size={13} color="#60a5fa" strokeWidth={2.2} />
                <Text style={styles.secondaryBtnText}>Zaktualizuj pozycję GPS</Text>
              </Pressable>
            </View>
          </ScrollView>
        </Animated.View>
        {Platform.OS !== 'web' && toasts && onDismissToast ? <Toast toasts={toasts} onDismiss={onDismissToast} /> : null}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.70)',
    justifyContent: 'flex-end',
  },
  sheet: {
    maxHeight: '88%',
    width: '100%',
    maxWidth: 420,
    alignSelf: 'center',
    backgroundColor: 'rgba(24,24,27,0.97)',
    borderTopLeftRadius: 32,
    borderTopRightRadius: 32,
    borderTopWidth: 1,
    borderColor: 'rgba(255,255,255,0.15)',
    paddingTop: 4,
    shadowColor: '#000000',
    shadowOpacity: 0.8,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: -10 },
    elevation: 24,
  },
  handleZone: {
    alignSelf: 'center',
    paddingVertical: 8,
    paddingHorizontal: 40,
  },
  handle: {
    width: 48,
    height: 6,
    borderRadius: 3,
    backgroundColor: 'rgba(161,161,170,0.8)',
  },
  content: {
    paddingHorizontal: 20,
    paddingBottom: 24,
    gap: 16,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: 8,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255,255,255,0.10)',
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  headerIcon: {
    width: 28,
    height: 28,
    borderRadius: 12,
    backgroundColor: 'rgba(59,130,246,0.15)',
    borderWidth: 1,
    borderColor: 'rgba(96,165,250,0.30)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  heading: {
    fontSize: 16,
    fontWeight: '700',
    color: '#ffffff',
    letterSpacing: -0.3,
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(255,255,255,0.05)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.10)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  card: {
    gap: 10,
    padding: 12,
    borderRadius: 16,
    backgroundColor: 'rgba(255,255,255,0.03)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.05)',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  rowLabel: {
    fontSize: 12,
    fontWeight: '500',
    color: '#a1a1aa',
  },
  rowLabelWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  rowLabelStrong: {
    fontSize: 12,
    fontWeight: '500',
    color: '#d4d4d8',
  },
  rowValue: {
    fontSize: 12,
    fontWeight: '600',
    color: '#d4d4d8',
  },
  rowValueSmall: {
    fontSize: 11,
    fontWeight: '600',
    color: '#d4d4d8',
  },
  versionPill: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
    backgroundColor: 'rgba(59,130,246,0.10)',
    borderWidth: 1,
    borderColor: 'rgba(96,165,250,0.20)',
  },
  versionText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#60a5fa',
  },
  updateStatus: {
    fontSize: 11,
    fontWeight: '600',
  },
  updateNotes: {
    fontSize: 11,
    lineHeight: 16,
    color: '#a1a1aa',
  },
  progressTrack: {
    height: 6,
    borderRadius: 3,
    overflow: 'hidden',
    backgroundColor: 'rgba(255,255,255,0.08)',
  },
  progressFill: {
    height: '100%',
    borderRadius: 3,
    backgroundColor: '#60a5fa',
  },
  updateError: {
    fontSize: 11,
    lineHeight: 16,
    color: '#fca5a5',
  },
  updateHint: {
    fontSize: 11,
    lineHeight: 16,
    color: '#a1a1aa',
  },
  updateCheckBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 9,
    borderRadius: 14,
    backgroundColor: 'rgba(255,255,255,0.04)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.10)',
  },
  updateCheckText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#d4d4d8',
  },
  divider: {
    height: 1,
    backgroundColor: 'rgba(255,255,255,0.05)',
  },
  extraSummary: {
    fontSize: 11,
    color: '#d4d4d8',
  },
  clearBtn: {
    paddingVertical: 8,
    borderRadius: 12,
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.04)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.05)',
  },
  clearBtnText: {
    fontSize: 11,
    fontWeight: '500',
    color: '#d4d4d8',
  },
  actions: {
    gap: 8,
    paddingTop: 2,
  },
  primaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 11,
    borderRadius: 16,
    backgroundColor: 'rgba(37,99,235,0.20)',
    borderWidth: 1,
    borderColor: 'rgba(59,130,246,0.30)',
  },
  primaryBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#93c5fd',
  },
  secondaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 11,
    borderRadius: 16,
    backgroundColor: 'rgba(255,255,255,0.05)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.10)',
  },
  secondaryBtnText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#e4e4e7',
  },
});
