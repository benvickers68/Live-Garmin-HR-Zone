import 'expo-sqlite/localStorage/install';

import { useSyncExternalStore } from 'react';

import { DEFAULT_MAX_HR, MAX_MAX_HR, MIN_MAX_HR } from '@/constants/zones';

const STORAGE_KEY = 'max-heart-rate';
const listeners = new Set<() => void>();
let current: number | undefined;

function read() {
  if (current === undefined) {
    const saved = Number(localStorage.getItem(STORAGE_KEY));
    current = saved >= MIN_MAX_HR && saved <= MAX_MAX_HR ? saved : DEFAULT_MAX_HR;
  }
  return current;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function update(value: number) {
  current = Math.max(MIN_MAX_HR, Math.min(value, MAX_MAX_HR));
  localStorage.setItem(STORAGE_KEY, String(current));
  listeners.forEach((listener) => listener());
}

export function useMaxHeartRate() {
  // The web build first renders on the server, where there's no saved value to read.
  const maxHr = useSyncExternalStore(subscribe, read, () => DEFAULT_MAX_HR);
  return [maxHr, update] as const;
}
