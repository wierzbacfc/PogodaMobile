import React, { useRef, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { CommuteHours } from '../lib/cycling';

const HOUR_OPTIONS = Array.from({ length: 24 }, (_, hour) => `${String(hour).padStart(2, '0')}:00`);
const OPTION_HEIGHT = 36;

interface CommuteHoursDialogProps {
  initialHours: CommuteHours;
  onSave: (hours: CommuteHours) => void;
  onClose: () => void;
}

/**
 * RN port of the PWA CommuteHoursDialog: two hour pickers (departure / return) in a centered modal.
 */
export function CommuteHoursDialog({ initialHours, onSave, onClose }: CommuteHoursDialogProps) {
  const [departure, setDeparture] = useState(initialHours.departure);
  const [returnTime, setReturnTime] = useState(initialHours.return);
  const [openField, setOpenField] = useState<'departure' | 'return' | null>(null);
  const optionsRef = useRef<React.ComponentRef<typeof ScrollView>>(null);

  const renderField = (
    field: 'departure' | 'return',
    label: string,
    value: string,
    onPick: (v: string) => void,
  ) => {
    const open = openField === field;
    const selectedIdx = Math.max(0, HOUR_OPTIONS.indexOf(value));
    // Show the currently selected hour near the top of the list instead of 00:00.
    const initialListY = Math.max(0, selectedIdx * OPTION_HEIGHT - OPTION_HEIGHT * 2);
    return (
      <View style={styles.field}>
        <Text style={styles.fieldLabel}>{label}</Text>
        <Pressable
          onPress={() => setOpenField(prev => (prev === field ? null : field))}
          style={[styles.selectBox, open && styles.selectBoxOpen]}
          accessibilityRole="button"
          accessibilityLabel={`${label}: ${value}`}
        >
          <Text style={styles.selectText}>{value}</Text>
        </Pressable>
        {open ? (
          <ScrollView
            ref={optionsRef}
            style={styles.optionsList}
            contentOffset={{ x: 0, y: initialListY }}
            onContentSizeChange={() => optionsRef.current?.scrollTo({ y: initialListY, animated: false })}
            nestedScrollEnabled
            keyboardShouldPersistTaps="handled"
          >
            {HOUR_OPTIONS.map(option => {
              const selected = option === value;
              return (
                <Pressable
                  key={option}
                  onPress={() => {
                    onPick(option);
                    setOpenField(null);
                  }}
                  style={[styles.optionRow, selected && styles.optionRowSelected]}
                >
                  <Text style={[styles.optionText, selected && styles.optionTextSelected]}>{option}</Text>
                </Pressable>
              );
            })}
          </ScrollView>
        ) : null}
      </View>
    );
  };

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Zamknij okno godzin" />
        <View style={styles.dialog}>
          <Text style={styles.title}>Godziny dojazdów</Text>
          <View style={styles.fieldsRow}>
            {renderField('departure', 'Godzina wyjazdu', departure, setDeparture)}
            {renderField('return', 'Godzina powrotu', returnTime, setReturnTime)}
          </View>
          <View style={styles.actions}>
            <Pressable onPress={onClose} style={styles.cancelBtn}>
              <Text style={styles.cancelText}>Anuluj</Text>
            </Pressable>
            <Pressable
              onPress={() => {
                onSave({ departure, return: returnTime });
                onClose();
              }}
              style={styles.saveBtn}
            >
              <Text style={styles.saveText}>Zapisz</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.7)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 16,
  },
  dialog: {
    width: '100%',
    maxWidth: 360,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.2)',
    backgroundColor: 'rgba(9,9,11,0.97)',
    padding: 16,
    gap: 16,
  },
  title: {
    fontSize: 16,
    fontWeight: '700',
    color: '#ffffff',
  },
  fieldsRow: {
    flexDirection: 'row',
    gap: 12,
    alignItems: 'flex-start',
  },
  field: {
    flex: 1,
    minWidth: 0,
    gap: 6,
  },
  fieldLabel: {
    fontSize: 12,
    color: '#e4e4e7',
  },
  selectBox: {
    minHeight: 44,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.2)',
    backgroundColor: '#18181b',
    paddingHorizontal: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  selectBoxOpen: {
    borderColor: '#34d399',
  },
  selectText: {
    fontSize: 16,
    color: '#ffffff',
    fontVariant: ['tabular-nums'],
  },
  optionsList: {
    maxHeight: 190,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.16)',
    backgroundColor: '#18181b',
  },
  optionRow: {
    height: OPTION_HEIGHT,
    paddingHorizontal: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  optionRowSelected: {
    backgroundColor: 'rgba(52,211,153,0.18)',
  },
  optionText: {
    fontSize: 14,
    color: '#e4e4e7',
    fontVariant: ['tabular-nums'],
  },
  optionTextSelected: {
    color: '#6ee7b7',
    fontWeight: '700',
  },
  actions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 8,
  },
  cancelBtn: {
    minHeight: 44,
    borderRadius: 8,
    paddingHorizontal: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#e4e4e7',
  },
  saveBtn: {
    minHeight: 44,
    borderRadius: 8,
    backgroundColor: '#34d399',
    paddingHorizontal: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  saveText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#09090b',
  },
});
