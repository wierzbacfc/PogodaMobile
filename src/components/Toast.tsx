import React, { useCallback, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Icon } from './Icon';

export type ToastType = 'info' | 'success' | 'error';

export interface ToastData {
  id: string;
  message: string;
  type: ToastType;
}

export function useToast() {
  const [toasts, setToasts] = useState<ToastData[]>([]);

  const dismissToast = useCallback((id: string) => {
    setToasts(prev => prev.filter(t => t.id !== id));
  }, []);

  const showToast = useCallback(
    (message: string, type: ToastType = 'info') => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
      setToasts(prev => [...prev, { id, message, type }].slice(-3));
      setTimeout(() => dismissToast(id), 3000);
    },
    [dismissToast],
  );

  return { toasts, showToast, dismissToast };
}

const ICONS: Record<ToastType, { name: string; color: string }> = {
  info: { name: 'info', color: '#60a5fa' },
  success: { name: 'circle-check', color: '#4ade80' },
  error: { name: 'circle-alert', color: '#f87171' },
};

export function Toast({ toasts, onDismiss }: { toasts: ToastData[]; onDismiss: (id: string) => void }) {
  if (!toasts.length) return null;
  return (
    <SafeAreaView style={styles.host} pointerEvents="box-none" edges={['top']}>
      <View style={styles.list} pointerEvents="box-none">
        {toasts.map(toast => {
          const icon = ICONS[toast.type];
          return (
            <Pressable key={toast.id} onPress={() => onDismiss(toast.id)} style={styles.toast}>
              <Icon name={icon.name} size={20} color={icon.color} strokeWidth={2.2} />
              <Text style={styles.message}>{toast.message}</Text>
              <Pressable onPress={() => onDismiss(toast.id)} hitSlop={8} style={styles.close}>
                <Icon name="x" size={16} color="#a1a1aa" strokeWidth={2.2} />
              </Pressable>
            </Pressable>
          );
        })}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  host: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    zIndex: 60,
    elevation: 60,
  },
  list: {
    paddingHorizontal: 16,
    paddingTop: 8,
    gap: 8,
    width: '100%',
    maxWidth: 460,
    alignSelf: 'center',
  },
  toast: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: 12,
    backgroundColor: 'rgba(39,39,42,0.94)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.10)',
    shadowColor: '#000000',
    shadowOpacity: 0.4,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 10,
  },
  message: {
    flex: 1,
    minWidth: 0,
    fontSize: 14,
    lineHeight: 20,
    color: '#f4f4f5',
  },
  close: {
    padding: 4,
    borderRadius: 12,
  },
});
