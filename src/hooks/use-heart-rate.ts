import { useCallback, useEffect, useRef, useState } from 'react';

import {
  openHeartRateConnection,
  type ConnectionStatus,
  type HeartRateConnection,
  type HeartRateDevice,
} from '@/lib/heart-rate-connection';

/** A reading older than this no longer counts as live. */
const STALE_MS = 6_000;

type Session = {
  bpm: number | null;
  updatedAt: number;
  /** Stored per BPM so zone totals stay right when max HR changes. */
  secondsByBpm: Record<number, number>;
};

const EMPTY_SESSION: Session = { bpm: null, updatedAt: 0, secondsByBpm: {} };

function addReading(session: Session, bpm: number, now: number): Session {
  const { bpm: previous, updatedAt, secondsByBpm } = session;
  if (previous === null) return { ...session, bpm, updatedAt: now };

  const seconds = Math.min(now - updatedAt, STALE_MS) / 1000;
  return {
    bpm,
    updatedAt: now,
    secondsByBpm: { ...secondsByBpm, [previous]: (secondsByBpm[previous] ?? 0) + seconds },
  };
}

function useSession() {
  const [session, setSession] = useState(EMPTY_SESSION);

  useEffect(() => {
    if (session.bpm === null) return;
    const timer = setTimeout(() => setSession((s) => ({ ...s, bpm: null })), STALE_MS);
    return () => clearTimeout(timer);
  }, [session]);

  const record = useCallback((bpm: number) => {
    const now = Date.now();
    setSession((s) => addReading(s, bpm, now));
  }, []);
  const reset = useCallback(() => setSession(EMPTY_SESSION), []);

  return { bpm: session.bpm, secondsByBpm: session.secondsByBpm, record, reset };
}

export function useBluetoothHeartRate() {
  const { record, ...session } = useSession();
  const [active, setActive] = useState(false);
  const [status, setStatus] = useState<ConnectionStatus>('idle');
  const [devices, setDevices] = useState<HeartRateDevice[]>([]);
  const connection = useRef<HeartRateConnection | null>(null);

  useEffect(() => () => connection.current?.close(), []);

  function stop() {
    connection.current?.close();
    connection.current = null;
    setActive(false);
    setStatus('idle');
  }

  return {
    ...session,
    active,
    status,
    devices,
    // Opened from the tap itself: browsers only show their Bluetooth picker in response to one.
    start: () => {
      connection.current?.close();
      setDevices([]);
      setActive(true);
      connection.current = openHeartRateConnection({
        onStatus: (next) => {
          setStatus(next);
          if (next === 'idle' || next === 'denied' || next === 'unsupported') setActive(false);
        },
        onDeviceFound: (device) =>
          setDevices((list) => (list.some((d) => d.id === device.id) ? list : [...list, device])),
        onHeartRate: record,
      });
    },
    stop,
    selectDevice: (id: string) => connection.current?.connect(id),
  };
}

/** Sweeps from just below Zone 1 to just above the start of Zone 5 and back every 70 seconds. */
function simulateBpm([zone1, , , , zone5]: number[]) {
  const phase = (Date.now() / 35_000) % 2;
  const rise = phase < 1 ? phase : 2 - phase;
  const low = zone1 * 0.9;
  return Math.round(low + (zone5 * 1.06 - low) * rise);
}

export function useDemoHeartRate(zoneStarts: number[]) {
  const { record, reset, ...session } = useSession();
  const [active, setActive] = useState(false);

  useEffect(() => {
    if (!active) return;
    const timer = setInterval(() => record(simulateBpm(zoneStarts)), 1000);
    return () => clearInterval(timer);
  }, [active, zoneStarts, record]);

  return {
    ...session,
    reset,
    active,
    toggle: () => {
      reset();
      if (!active) record(simulateBpm(zoneStarts));
      setActive(!active);
    },
  };
}
