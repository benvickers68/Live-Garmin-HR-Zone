import '@/lib/local-storage';

import { useSyncExternalStore } from 'react';

import {
  DEFAULT_ZONE_SETTINGS,
  normalizeZoneSettings,
  type ZoneSettings,
} from '@/constants/zones';

const STORAGE_KEY = 'zone-settings';
const listeners = new Set<() => void>();
let current: ZoneSettings | undefined;

function load(): ZoneSettings {
  const saved = localStorage.getItem(STORAGE_KEY);
  if (saved !== null) {
    try {
      return normalizeZoneSettings(JSON.parse(saved));
    } catch {
      return DEFAULT_ZONE_SETTINGS;
    }
  }
  // Carry over LTHR and max HR saved by the previous version.
  const lthr = Number(localStorage.getItem('lthr')) || undefined;
  const maxHr = Number(localStorage.getItem('max-hr')) || undefined;
  return normalizeZoneSettings({ ...DEFAULT_ZONE_SETTINGS, lthr, maxHr });
}

function read() {
  current ??= load();
  return current;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function update(next: ZoneSettings) {
  current = normalizeZoneSettings(next);
  localStorage.setItem(STORAGE_KEY, JSON.stringify(current));
  listeners.forEach((listener) => listener());
}

/** Zone settings saved on the device. */
export function useZoneSettings() {
  // The web build first renders on the server, where there's no saved value to read.
  const settings = useSyncExternalStore(subscribe, read, () => DEFAULT_ZONE_SETTINGS);
  return [settings, update] as const;
}
