import 'expo-sqlite/localStorage/install';

import { useState } from 'react';

import { DEFAULT_MAX_HR, MAX_MAX_HR, MIN_MAX_HR } from '@/constants/zones';

const STORAGE_KEY = 'max-heart-rate';

function load() {
  // localStorage doesn't exist while the web build renders on the server.
  const saved = Number(globalThis.localStorage?.getItem(STORAGE_KEY));
  return saved >= MIN_MAX_HR && saved <= MAX_MAX_HR ? saved : DEFAULT_MAX_HR;
}

export function useMaxHeartRate() {
  const [maxHr, setMaxHr] = useState(load);

  function update(value: number) {
    const next = Math.max(MIN_MAX_HR, Math.min(value, MAX_MAX_HR));
    setMaxHr(next);
    localStorage.setItem(STORAGE_KEY, String(next));
  }

  return [maxHr, update] as const;
}
