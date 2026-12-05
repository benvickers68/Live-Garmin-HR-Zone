import '@/lib/local-storage';

import { useSyncExternalStore } from 'react';

import { HEART_RATE_LIMITS } from '@/constants/zones';

const listeners = new Set<() => void>();
const cache = new Map<string, number>();

function read(key: string, fallback: number) {
  let value = cache.get(key);
  if (value === undefined) {
    const saved = Number(localStorage.getItem(key));
    value = saved >= HEART_RATE_LIMITS.min && saved <= HEART_RATE_LIMITS.max ? saved : fallback;
    cache.set(key, value);
  }
  return value;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** A heart rate setting saved on the device, kept within HEART_RATE_LIMITS. */
export function useStoredHeartRate(key: string, fallback: number) {
  // The web build first renders on the server, where there's no saved value to read.
  const value = useSyncExternalStore(subscribe, () => read(key, fallback), () => fallback);

  function update(next: number) {
    const clamped = Math.max(HEART_RATE_LIMITS.min, Math.min(next, HEART_RATE_LIMITS.max));
    cache.set(key, clamped);
    localStorage.setItem(key, String(clamped));
    listeners.forEach((listener) => listener());
  }

  return [value, update] as const;
}
