/** Placeholder until set in the app. Zones are percentages of this, as on Garmin's LTHR setting. */
export const DEFAULT_LTHR = 170;
export const DEFAULT_MAX_HR = 200;
export const HEART_RATE_LIMITS = { min: 100, max: 230 };

/** Each zone starts at a percentage of LTHR and runs up to the start of the next. */
export const ZONES = [
  { name: 'Warm Up', startPercent: 67, color: '#1565C0', textColor: '#FFFFFF' },
  { name: 'Endurance', startPercent: 82, color: '#047857', textColor: '#FFFFFF' },
  { name: 'Tempo', startPercent: 92, color: '#FFC107', textColor: '#000000' },
  { name: 'Threshold', startPercent: 98, color: '#FF7A00', textColor: '#000000' },
  { name: 'Anaerobic', startPercent: 102, color: '#C4122F', textColor: '#FFFFFF' },
] as const;

/** Lowest whole BPM that falls in the zone. Whole-number maths keeps exact boundaries exact. */
export function getZoneStart(index: number, lthr: number) {
  return Math.ceil((lthr * ZONES[index].startPercent) / 100);
}

/** Index into ZONES, or -1 when below Zone 1. */
export function getZoneIndex(bpm: number, lthr: number) {
  let index = -1;
  ZONES.forEach((_, i) => {
    if (bpm >= getZoneStart(i, lthr)) index = i;
  });
  return index;
}
