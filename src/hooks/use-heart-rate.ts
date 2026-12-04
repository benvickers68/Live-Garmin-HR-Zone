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

  useEffect(() => {
    if (!active) return;
    const current = openHeartRateConnection({
      onStatus: (next) => {
        setStatus(next);
        if (next === 'denied' || next === 'unsupported') setActive(false);
      },
      onDeviceFound: (device) =>
        setDevices((list) => (list.some((d) => d.id === device.id) ? list : [...list, device])),
      onHeartRate: record,
    });
    connection.current = current;
    return () => current.close();
  }, [active, record]);

  return {
    ...session,
    active,
    status,
    devices,
    start: () => {
      setDevices([]);
      setActive(true);
    },
    stop: () => {
      setActive(false);
      setStatus('idle');
    },
    selectDevice: (id: string) => connection.current?.connect(id),
  };
}

/** Sweeps from 45% to 100% of max HR and back every 70 seconds. */
function simulateBpm(maxHr: number) {
  const phase = (Date.now() / 35_000) % 2;
  const rise = phase < 1 ? phase : 2 - phase;
  return Math.round(maxHr * (0.45 + 0.55 * rise));
}

export function useDemoHeartRate(maxHr: number) {
  const { record, reset, ...session } = useSession();
  const [active, setActive] = useState(false);

  useEffect(() => {
    if (!active) return;
    const timer = setInterval(() => record(simulateBpm(maxHr)), 1000);
    return () => clearInterval(timer);
  }, [active, maxHr, record]);

  return {
    ...session,
    reset,
    active,
    toggle: () => {
      reset();
      if (!active) record(simulateBpm(maxHr));
      setActive(!active);
    },
  };
}
