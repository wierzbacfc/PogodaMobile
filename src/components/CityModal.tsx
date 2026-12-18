import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { searchCity } from '../lib/api';
import type { GeocodingResult, SavedLocation } from '../lib/types';

interface CityModalProps {
  visible: boolean;
  onClose: () => void;
  gpsLocation: SavedLocation;
  activeLocation: SavedLocation;
  savedCities: SavedLocation[];
  onSelectLocation: (loc: SavedLocation) => void;
  onRefreshGps: () => void;
  onAddCity: (loc: SavedLocation) => void;
  onRemoveCity: (name: string) => void;
  gpsBusy: boolean;
}

export function CityModal({
  visible,
  onClose,
  gpsLocation,
  activeLocation,
  savedCities,
  onSelectLocation,
  onRefreshGps,
  onAddCity,
  onRemoveCity,
  gpsBusy,
}: CityModalProps) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<GeocodingResult[]>([]);
  const [searching, setSearching] = useState(false);

  useEffect(() => {
    if (!visible) {
      setQuery('');
      setResults([]);
      return;
    }
  }, [visible]);

  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setResults([]);
      return;
    }
    const timer = setTimeout(async () => {
      setSearching(true);
      try {
        const list = await searchCity(trimmed);
        setResults(list);
      } catch {
        setResults([]);
      } finally {
        setSearching(false);
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [query]);

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <View style={styles.header}>
            <Text style={styles.title}>Lokalizacje</Text>
            <Pressable onPress={onClose} style={styles.closeBtn}>
              <Text style={styles.closeText}>Zamknij</Text>
            </Pressable>
          </View>

          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Wpisz miasto (np. Poznań, Gdańsk)..."
            placeholderTextColor="#71717a"
            style={styles.input}
          />

          <ScrollView style={styles.scroll} contentContainerStyle={styles.scrollContent}>
            {searching ? <ActivityIndicator color="#38bdf8" style={{ marginVertical: 12 }} /> : null}

            {results.length > 0 ? (
              <View style={styles.section}>
                <Text style={styles.sectionLabel}>Wyniki wyszukiwania</Text>
                {results.map(item => (
                  <Pressable
                    key={item.id}
                    style={styles.cityRow}
                    onPress={() => {
                      const loc: SavedLocation = {
                        name: item.name,
                        latitude: item.latitude,
                        longitude: item.longitude,
                        source: 'manual',
                        updatedAt: Date.now(),
                        admin1: item.admin1,
                        countryCode: item.country_code,
                      };
                      onAddCity(loc);
                      onSelectLocation(loc);
                      onClose();
                    }}
                  >
                    <View>
                      <Text style={styles.cityName}>{item.name}</Text>
                      <Text style={styles.citySub}>
                        {[item.admin1, item.country].filter(Boolean).join(', ')}
                      </Text>
                    </View>
                    <Text style={styles.addTag}>+ Wybierz</Text>
                  </Pressable>
                ))}
              </View>
            ) : null}

            <View style={styles.section}>
              <Text style={styles.sectionLabel}>Lokalizacja GPS (używana przez widżety)</Text>
              <Pressable
                style={[
                  styles.cityRow,
                  activeLocation.source === gpsLocation.source &&
                    activeLocation.name === gpsLocation.name &&
                    styles.cityRowActive,
                ]}
                onPress={() => {
                  onSelectLocation(gpsLocation);
                  onClose();
                }}
              >
                <View style={{ flex: 1 }}>
                  <Text style={styles.cityName}>📍 {gpsLocation.name}</Text>
                  <Text style={styles.citySub}>
                    {gpsLocation.source === 'gps'
                      ? 'Ostatnia pozycja GPS z telefonu'
                      : 'Domyślna lokalizacja (odśwież GPS)'}
                  </Text>
                </View>
                <Pressable onPress={onRefreshGps} style={styles.gpsBtn} disabled={gpsBusy}>
                  <Text style={styles.gpsBtnText}>{gpsBusy ? '...' : 'Odśwież GPS'}</Text>
                </Pressable>
              </Pressable>
            </View>

            {savedCities.length > 0 ? (
              <View style={styles.section}>
                <Text style={styles.sectionLabel}>Zapisane miasta</Text>
                {savedCities.map(city => (
                  <Pressable
                    key={`${city.name}-${city.latitude}`}
                    style={[styles.cityRow, activeLocation.name === city.name && styles.cityRowActive]}
                    onPress={() => {
                      onSelectLocation(city);
                      onClose();
                    }}
                  >
                    <View style={{ flex: 1 }}>
                      <Text style={styles.cityName}>{city.name}</Text>
                      {city.admin1 ? <Text style={styles.citySub}>{city.admin1}</Text> : null}
                    </View>
                    <Pressable onPress={() => onRemoveCity(city.name)} style={styles.removeBtn}>
                      <Text style={styles.removeText}>Usuń</Text>
                    </Pressable>
                  </Pressable>
                ))}
              </View>
            ) : null}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.68)',
    justifyContent: 'flex-end',
  },
  sheet: {
    maxHeight: '84%',
    backgroundColor: '#111827',
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.14)',
    padding: 16,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  title: {
    fontSize: 16,
    fontWeight: '800',
    color: '#ffffff',
  },
  closeBtn: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 10,
    backgroundColor: 'rgba(255,255,255,0.1)',
  },
  closeText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#e4e4e7',
  },
  input: {
    height: 44,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.16)',
    backgroundColor: 'rgba(255,255,255,0.06)',
    paddingHorizontal: 12,
    color: '#ffffff',
    fontSize: 14,
    marginBottom: 12,
  },
  scroll: {
    flexGrow: 0,
  },
  scrollContent: {
    gap: 14,
    paddingBottom: 20,
  },
  section: {
    gap: 6,
  },
  sectionLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: '#94a3b8',
    textTransform: 'uppercase',
  },
  cityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    padding: 12,
    borderRadius: 14,
    backgroundColor: 'rgba(255,255,255,0.05)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.09)',
  },
  cityRowActive: {
    borderColor: '#38bdf8',
    backgroundColor: 'rgba(56,189,248,0.14)',
  },
  cityName: {
    fontSize: 14,
    fontWeight: '700',
    color: '#ffffff',
  },
  citySub: {
    fontSize: 11,
    color: '#94a3b8',
    marginTop: 2,
  },
  addTag: {
    fontSize: 12,
    fontWeight: '700',
    color: '#38bdf8',
  },
  gpsBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
    backgroundColor: '#0284c7',
  },
  gpsBtnText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#ffffff',
  },
  removeBtn: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    backgroundColor: 'rgba(239,68,68,0.18)',
  },
  removeText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#fca5a5',
  },
});
