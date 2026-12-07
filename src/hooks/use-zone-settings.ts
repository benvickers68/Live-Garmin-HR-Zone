import '@/lib/local-storage';

import { useSyncExternalStore } from 'react';

import {
  DEFAULT_ZONE_SETTINGS,
  normalizeZoneSettings,
  type ZoneSettings,
} from '@/constants/zones';

const STORAGE_KEY = 'zone-settings';
const SET_UP_KEY = 'zone-setup-done';
const listeners = new Set<() => void>();
let current: ZoneSettings | undefined;
let setUp: boolean | undefined;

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

/** Read once, so editing settings during setup doesn't end it. */
function readSetUp() {
  // Anyone who saved settings before first-run setup existed has already set up.
  setUp ??= localStorage.getItem(SET_UP_KEY) !== null || localStorage.getItem(STORAGE_KEY) !== null;
  return setUp;
}

function finishSetUp() {
  setUp = true;
  localStorage.setItem(SET_UP_KEY, '1');
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function update(next: ZoneSettings) {
  readSetUp();
  current = normalizeZoneSettings(next);
  localStorage.setItem(STORAGE_KEY, JSON.stringify(current));
  listeners.forEach((listener) => listener());
}

/**
 * Zone settings saved on the device. `isSetUp` stays false until `finishSetUp` is called,
 * which is how the app knows to ask for zones on first launch.
 */
export function useZoneSettings() {
  // The web build first renders on the server, where there's no saved value to read.
  const settings = useSyncExternalStore(subscribe, read, () => DEFAULT_ZONE_SETTINGS);
  const isSetUp = useSyncExternalStore(subscribe, readSetUp, () => true);
  return { settings, update, isSetUp, finishSetUp };
}
