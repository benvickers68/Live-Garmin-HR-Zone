import { StyleSheet, Text, View } from 'react-native';

import { PillButton } from '@/components/pill-button';
import {
  getZoneStartsBpm,
  setZoneStart,
  ZONE_METHODS,
  ZONES,
  type ZoneMethod,
  type ZoneSettings,
} from '@/constants/zones';

function Stepper({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number;
  onChange: (value: number) => void;
}) {
  return (
    <View style={styles.stepper}>
      <View style={styles.stepperHeader}>
        <Text style={styles.label}>{label}</Text>
        <Text style={styles.stepperValue}>{value}</Text>
      </View>
      <View style={styles.row}>
        {[-5, -1, 1, 5].map((step) => (
          <PillButton
            key={step}
            label={step > 0 ? `+${step}` : `−${-step}`}
            accessibilityLabel={`${step > 0 ? 'Increase' : 'Decrease'} ${label} by ${Math.abs(step)}`}
            onPress={() => onChange(value + step)}
          />
        ))}
      </View>
    </View>
  );
}

/** Mirrors Garmin's heart rate zone settings: what zones are based on, and where each starts. */
export function ZoneSettingsForm({
  settings,
  onChange,
}: {
  settings: ZoneSettings;
  onChange: (settings: ZoneSettings) => void;
}) {
  const { method, maxHr } = settings;
  const starts = settings.starts[method];
  const startsBpm = getZoneStartsBpm(settings);
  const unit = method === 'bpm' ? '' : '%';

  return (
    <View style={styles.form}>
      <Text style={styles.label}>Zones based on</Text>
      <View style={styles.row}>
        {(Object.keys(ZONE_METHODS) as ZoneMethod[]).map((option) => (
          <View key={option} style={styles.segment}>
            <PillButton
              compact
              label={ZONE_METHODS[option].label}
              selected={option === method}
              onPress={() => onChange({ ...settings, method: option })}
            />
          </View>
        ))}
      </View>

      <Stepper
        label="Max heart rate"
        value={maxHr}
        onChange={(value) => onChange({ ...settings, maxHr: value })}
      />
      {method === 'hrr' && (
        <Stepper
          label="Resting heart rate"
          value={settings.restingHr}
          onChange={(value) => onChange({ ...settings, restingHr: value })}
        />
      )}
      {method === 'lthr' && (
        <Stepper
          label="Lactate threshold (LTHR)"
          value={settings.lthr}
          onChange={(value) => onChange({ ...settings, lthr: value })}
        />
      )}

      <Text style={styles.label}>Where each zone starts</Text>
      {ZONES.map((zone, i) => {
        const start = startsBpm[i];
        const end = i === ZONES.length - 1 ? maxHr : startsBpm[i + 1] - 1;
        return (
          <View key={zone.name} style={styles.zoneRow}>
            <View style={[styles.swatch, { backgroundColor: zone.color }]} />
            <View style={styles.zoneText}>
              <Text style={styles.zoneName}>
                Z{i + 1} {zone.name}
              </Text>
              <Text style={styles.zoneRange}>
                {end > start ? `${start}–${end}` : `${start}+`} bpm
              </Text>
            </View>
            <PillButton
              compact
              label="−"
              accessibilityLabel={`Lower zone ${i + 1} start`}
              onPress={() => onChange(setZoneStart(settings, i, starts[i] - 1))}
            />
            <Text style={styles.zoneValue}>
              {starts[i]}
              {unit}
            </Text>
            <PillButton
              compact
              label="+"
              accessibilityLabel={`Raise zone ${i + 1} start`}
              onPress={() => onChange(setZoneStart(settings, i, starts[i] + 1))}
            />
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  form: {
    gap: 16,
  },
  label: {
    flex: 1,
    color: '#D5D8DC',
    fontSize: 17,
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 6,
  },
  segment: {
    flex: 1,
  },
  stepper: {
    gap: 8,
  },
  stepperHeader: {
    flexDirection: 'row',
    alignItems: 'baseline',
  },
  stepperValue: {
    color: '#FFFFFF',
    fontSize: 40,
    fontWeight: '900',
    fontVariant: ['tabular-nums'],
  },
  zoneRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  swatch: {
    width: 16,
    height: 16,
    borderRadius: 8,
  },
  zoneText: {
    flex: 1,
  },
  zoneName: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '700',
  },
  zoneRange: {
    color: '#D5D8DC',
    fontSize: 14,
    fontVariant: ['tabular-nums'],
  },
  zoneValue: {
    minWidth: 50,
    color: '#FFFFFF',
    fontSize: 20,
    fontWeight: '800',
    textAlign: 'center',
    fontVariant: ['tabular-nums'],
  },
});
