export const DEFAULT_MAX_HR = 185;
export const MIN_MAX_HR = 120;
export const MAX_MAX_HR = 230;

/** Zone 1 starts at 50% of max HR and each zone spans 10%. */
export const ZONES = [
  { name: 'Warm Up', color: '#1565C0', textColor: '#FFFFFF' },
  { name: 'Endurance', color: '#047857', textColor: '#FFFFFF' },
  { name: 'Tempo', color: '#FFC107', textColor: '#000000' },
  { name: 'Threshold', color: '#FF7A00', textColor: '#000000' },
  { name: 'Anaerobic', color: '#C4122F', textColor: '#FFFFFF' },
] as const;

/** Index into ZONES, or -1 when below Zone 1. Readings above max HR count as Zone 5. */
export function getZoneIndex(bpm: number, maxHr: number) {
  const index = Math.floor((bpm * 10) / maxHr) - 5;
  return Math.max(-1, Math.min(index, ZONES.length - 1));
}

/** Lowest whole BPM that falls in the zone. */
export function getZoneStart(index: number, maxHr: number) {
  return Math.ceil((maxHr * (index + 5)) / 10);
}
