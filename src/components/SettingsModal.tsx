import React, { useState } from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import appConfig from '../../app.json';
import { Icon } from './Icon';

interface SettingsModalProps {
  visible: boolean;
  onClose: () => void;
  onRefreshAll: () => void;
  onRetryGps: () => void;
  onClearCache: () => void;
  weatherLoading: boolean;
  citiesCount: number;
  savedForecastCount: number;
}

const APP_VERSION = (appConfig as { expo?: { version?: string } }).expo?.version ?? '1.0.0';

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
}: SettingsModalProps) {
  const [extraOpen, setExtraOpen] = useState(false);

  const handleClose = () => {
    setExtraOpen(false);
    onClose();
  };

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={handleClose}>
      <View style={styles.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={handleClose} accessibilityLabel="Zamknij ustawienia" />
        <View style={styles.sheet} accessibilityLabel="Ustawienia">
          <Pressable onPress={handleClose} style={styles.handleZone} accessibilityLabel="Zamknij">
            <View style={styles.handle} />
          </Pressable>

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
                  <Text style={styles.versionText}>{APP_VERSION} Android</Text>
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
        </View>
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
