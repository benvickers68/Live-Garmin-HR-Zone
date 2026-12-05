export const ZONES = [
  { name: 'Warm Up', color: '#1565C0', textColor: '#FFFFFF' },
  { name: 'Endurance', color: '#047857', textColor: '#FFFFFF' },
  { name: 'Tempo', color: '#FFC107', textColor: '#000000' },
  { name: 'Threshold', color: '#FF7A00', textColor: '#000000' },
  { name: 'Anaerobic', color: '#C4122F', textColor: '#FFFFFF' },
] as const;

/** The same choices as Garmin's "Based on" heart rate zone setting. */
export type ZoneMethod = 'maxHr' | 'hrr' | 'lthr' | 'bpm';

export const ZONE_METHODS: Record<ZoneMethod, { label: string; intensity: string }> = {
  maxHr: { label: 'Max HR', intensity: '% of max' },
  hrr: { label: 'HRR', intensity: '% HRR' },
  lthr: { label: 'LTHR', intensity: '% of LTHR' },
  bpm: { label: 'BPM', intensity: '% of max' },
};

export type ZoneSettings = {
  method: ZoneMethod;
  maxHr: number;
  restingHr: number;
  lthr: number;
  /** Where each zone starts, per method: a percentage, or BPM for 'bpm'. */
  starts: Record<ZoneMethod, number[]>;
};

export const LIMITS = {
  maxHr: { min: 100, max: 230 },
  restingHr: { min: 30, max: 100 },
  lthr: { min: 80, max: 220 },
  percent: { min: 1, max: 150 },
  bpm: { min: 30, max: 230 },
};

export const DEFAULT_ZONE_SETTINGS: ZoneSettings = {
  method: 'lthr',
  maxHr: 200,
  restingHr: 60,
  lthr: 170,
  starts: {
    maxHr: [50, 60, 70, 80, 90],
    hrr: [50, 60, 70, 80, 90],
    lthr: [67, 82, 92, 98, 102],
    bpm: [100, 120, 140, 160, 180],
  },
};

const clamp = (value: number, { min, max }: { min: number; max: number }) =>
  Math.max(min, Math.min(Math.round(value), max));

function isValidStarts(starts: unknown, method: ZoneMethod): starts is number[] {
  const range = method === 'bpm' ? LIMITS.bpm : LIMITS.percent;
  return (
    Array.isArray(starts) &&
    starts.length === ZONES.length &&
    starts.every(
      (value, i) =>
        Number.isInteger(value) &&
        value >= range.min &&
        value <= range.max &&
        (i === 0 || value > starts[i - 1])
    )
  );
}

/** Turns saved or edited settings into a valid set, falling back to defaults piece by piece. */
export function normalizeZoneSettings(input: unknown): ZoneSettings {
  const raw = (typeof input === 'object' && input !== null ? input : {}) as Partial<ZoneSettings>;
  const base = DEFAULT_ZONE_SETTINGS;
  const num = (value: unknown, fallback: number) =>
    typeof value === 'number' && Number.isFinite(value) ? value : fallback;

  const maxHr = clamp(num(raw.maxHr, base.maxHr), LIMITS.maxHr);
  const restingHr = clamp(num(raw.restingHr, base.restingHr), {
    min: LIMITS.restingHr.min,
    max: Math.min(LIMITS.restingHr.max, maxHr - 20),
  });
  const starts = { ...base.starts };
  for (const method of Object.keys(starts) as ZoneMethod[]) {
    const saved = raw.starts?.[method];
    if (isValidStarts(saved, method)) starts[method] = [...saved];
  }

  return {
    method: raw.method && raw.method in ZONE_METHODS ? raw.method : base.method,
    maxHr,
    restingHr,
    lthr: clamp(num(raw.lthr, base.lthr), LIMITS.lthr),
    starts,
  };
}

/**
 * The lowest whole BPM in each zone. Whole-number maths keeps exact boundaries exact,
 * so a zone starting at 82% of 100 starts at 82, not 83.
 */
export function getZoneStartsBpm({ method, maxHr, restingHr, lthr, starts }: ZoneSettings) {
  return starts[method].map((start) => {
    switch (method) {
      case 'maxHr':
        return Math.ceil((maxHr * start) / 100);
      case 'hrr':
        return Math.ceil((restingHr * 100 + (maxHr - restingHr) * start) / 100);
      case 'lthr':
        return Math.ceil((lthr * start) / 100);
      case 'bpm':
        return start;
    }
  });
}

/** Index into ZONES, or -1 when below Zone 1. */
export function getZoneIndex(bpm: number, startsBpm: number[]) {
  let index = -1;
  startsBpm.forEach((start, i) => {
    if (bpm >= start) index = i;
  });
  return index;
}

/** The percentage shown under the BPM. Rounded down so it always agrees with the zone. */
export function getIntensity(bpm: number, { method, maxHr, restingHr, lthr }: ZoneSettings) {
  const percent =
    method === 'hrr'
      ? ((bpm - restingHr) * 100) / (maxHr - restingHr)
      : method === 'lthr'
        ? (bpm * 100) / lthr
        : (bpm * 100) / maxHr;
  return `${Math.max(0, Math.floor(percent))}${ZONE_METHODS[method].intensity}`;
}

/** Moves one zone's start, keeping zones in order. */
export function setZoneStart(settings: ZoneSettings, index: number, value: number): ZoneSettings {
  const current = settings.starts[settings.method];
  const range = settings.method === 'bpm' ? LIMITS.bpm : LIMITS.percent;
  const next = [...current];
  next[index] = clamp(value, {
    min: index === 0 ? range.min : current[index - 1] + 1,
    max: index === current.length - 1 ? range.max : current[index + 1] - 1,
  });
  return { ...settings, starts: { ...settings.starts, [settings.method]: next } };
}
