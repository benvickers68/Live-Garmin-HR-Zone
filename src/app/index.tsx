import { activateKeepAwakeAsync, useKeepAwake } from 'expo-keep-awake';
import { useIsFocused } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import {
  Linking,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import Animated from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BottomTabInset, MaxContentWidth, Spacing } from '@/constants/theme';
import {
  DEFAULT_LTHR,
  DEFAULT_MAX_HR,
  getZoneIndex,
  getZoneStart,
  ZONES,
} from '@/constants/zones';
import { useBluetoothHeartRate, useDemoHeartRate } from '@/hooks/use-heart-rate';
import { useStoredHeartRate } from '@/hooks/use-stored-number';
import type { ConnectionStatus } from '@/lib/heart-rate-connection';

const KEEP_AWAKE_TAG = 'heart-rate-monitor';
const isWeb = Platform.OS === 'web';

const RESTING = { name: 'Below Zone 1', color: '#101214', textColor: '#FFFFFF' };

const STATUS_TEXT: Record<ConnectionStatus, { title: string; hint: string }> = {
  idle: {
    title: 'Ready to connect',
    hint: 'Turn on Broadcast Heart Rate on your watch, then tap Connect.',
  },
  scanning: {
    title: 'Searching…',
    hint: isWeb
      ? 'Choose your watch in the pop-up. It appears once Broadcast Heart Rate is on.'
      : 'Your watch appears here once Broadcast Heart Rate is on.',
  },
  connecting: { title: 'Connecting…', hint: 'Keep your watch close to the phone.' },
  connected: { title: 'Waiting for heart rate', hint: 'Check your watch is snug on your wrist.' },
  reconnecting: {
    title: 'Reconnecting…',
    hint: 'Check your watch is nearby and still broadcasting.',
  },
  'bluetooth-off': { title: 'Bluetooth is off', hint: 'Turn it on to continue.' },
  'location-off': {
    title: 'Location is off',
    hint: 'This version of Android needs it on to find Bluetooth devices.',
  },
  denied: { title: 'Bluetooth access needed', hint: 'Allow it in Settings, then tap Connect.' },
  unsupported: {
    title: 'Bluetooth unavailable',
    hint: isWeb
      ? 'Open this page in Chrome on a computer, or in the Bluefy browser on iPhone. Demo mode works anywhere.'
      : 'Use a development build on a real phone. Demo mode works anywhere.',
  },
};

function formatTime(totalSeconds: number) {
  const seconds = Math.floor(totalSeconds);
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = String(seconds % 60).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
}

function Button({
  label,
  onPress,
  selected = false,
  accessibilityLabel,
}: {
  label: string;
  onPress: () => void;
  selected?: boolean;
  accessibilityLabel?: string;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ selected }}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        selected && styles.buttonSelected,
        pressed && styles.pressed,
      ]}>
      <Text style={[styles.buttonText, selected && styles.buttonTextSelected]}>{label}</Text>
    </Pressable>
  );
}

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
        <Text style={styles.modalZoneName}>{label}</Text>
        <Text style={styles.stepperValue}>{value}</Text>
      </View>
      <View style={styles.modalRow}>
        {[-5, -1, 1, 5].map((step) => (
          <Button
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

function ConnectionPanel({ monitor }: { monitor: ReturnType<typeof useBluetoothHeartRate> }) {
  const { title, hint } = STATUS_TEXT[monitor.status];
  const canChoose = monitor.status === 'scanning' || monitor.status === 'reconnecting';

  return (
    <View style={styles.panel}>
      <Text style={styles.panelTitle}>{title}</Text>
      <Text style={styles.panelHint}>{hint}</Text>
      {canChoose &&
        monitor.devices.map((device) => (
          <Button
            key={device.id}
            label={device.name}
            onPress={() => monitor.selectDevice(device.id)}
          />
        ))}
      {monitor.status === 'denied' && (
        <Button label="Open Settings" onPress={() => Linking.openSettings()} />
      )}
      {monitor.active ? (
        <Button label="Cancel" onPress={monitor.stop} />
      ) : (
        <Button label="Connect" selected onPress={monitor.start} />
      )}
    </View>
  );
}

function ZoneSummary({
  secondsByBpm,
  lthr,
  zoneIndex,
}: {
  secondsByBpm: Record<number, number>;
  lthr: number;
  zoneIndex: number;
}) {
  const totals = ZONES.map(() => 0);
  for (const [bpm, seconds] of Object.entries(secondsByBpm)) {
    const index = getZoneIndex(Number(bpm), lthr);
    if (index >= 0) totals[index] += seconds;
  }

  return (
    <View style={styles.summary}>
      <View style={styles.summaryBar}>
        {ZONES.map((zone, i) => (
          <View key={zone.name} style={{ flex: totals[i], backgroundColor: zone.color }} />
        ))}
      </View>
      <View style={styles.summaryRow}>
        {ZONES.map((zone, i) => (
          <View
            key={zone.name}
            accessible
            accessibilityLabel={`Zone ${i + 1}, ${formatTime(totals[i])}`}
            style={[styles.summaryCell, i === zoneIndex && styles.summaryCellActive]}>
            <View style={[styles.summarySwatch, { backgroundColor: zone.color }]} />
            <Text style={styles.summaryLabel}>Z{i + 1}</Text>
            <Text style={styles.summaryTime} numberOfLines={1} adjustsFontSizeToFit>
              {formatTime(totals[i])}
            </Text>
          </View>
        ))}
      </View>
    </View>
  );
}

export default function HomeScreen() {
  useKeepAwake(KEEP_AWAKE_TAG);

  // Browsers drop the keep-awake lock whenever the page is hidden, so take it back on return.
  useEffect(() => {
    if (!isWeb) return;
    const reactivate = () => {
      if (document.visibilityState === 'visible') {
        activateKeepAwakeAsync(KEEP_AWAKE_TAG).catch(() => {});
      }
    };
    document.addEventListener('visibilitychange', reactivate);
    return () => document.removeEventListener('visibilitychange', reactivate);
  }, []);

  const isFocused = useIsFocused();
  const { width, height } = useWindowDimensions();
  const [lthr, setLthr] = useStoredHeartRate('lthr', DEFAULT_LTHR);
  const [maxHr, setMaxHr] = useStoredHeartRate('max-hr', DEFAULT_MAX_HR);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const monitor = useBluetoothHeartRate();
  const demo = useDemoHeartRate(lthr);

  // The watch keeps recording in the background while the demo is showing.
  const source = demo.active ? demo : monitor;
  const { bpm } = source;
  const zoneIndex = bpm === null ? -1 : getZoneIndex(bpm, lthr);
  const zone = zoneIndex >= 0 ? ZONES[zoneIndex] : RESTING;
  const textColor = { color: zone.textColor };
  // Sized so three digits fill the width between the side paddings.
  const bpmSize = Math.min((width - Spacing.three * 2) * 0.48, height * 0.32);

  return (
    <Animated.View
      style={[
        styles.screen,
        {
          backgroundColor: zone.color,
          transitionProperty: 'backgroundColor',
          transitionDuration: 600,
        },
      ]}>
      {isFocused && <StatusBar style={zone.textColor === '#000000' ? 'dark' : 'light'} />}
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.toolbar}>
          <Button
            label={demo.active ? 'Demo on' : 'Demo'}
            selected={demo.active}
            onPress={demo.toggle}
          />
          <Button
            label={`LTHR ${lthr}`}
            accessibilityLabel={`Settings. Lactate threshold heart rate ${lthr}`}
            onPress={() => setSettingsOpen(true)}
          />
        </View>

        <View style={styles.center}>
          {bpm === null ? (
            <ConnectionPanel monitor={monitor} />
          ) : (
            <>
              <View style={[styles.badge, { backgroundColor: zone.textColor }]}>
                <Text style={[styles.badgeText, { color: zone.color }]}>
                  {zoneIndex >= 0 ? `ZONE ${zoneIndex + 1} · ${zone.name}` : zone.name}
                </Text>
              </View>
              <Text
                accessibilityLabel={`${bpm} beats per minute`}
                allowFontScaling={false}
                numberOfLines={1}
                adjustsFontSizeToFit
                style={[styles.bpm, textColor, { fontSize: bpmSize, lineHeight: bpmSize * 1.1 }]}>
                {bpm}
              </Text>
              <Text style={[styles.bpmUnit, textColor]}>BPM</Text>
              <Text style={[styles.percent, textColor]}>
                {Math.floor((bpm * 100) / lthr)}% of LTHR
              </Text>
            </>
          )}
        </View>

        <ZoneSummary secondsByBpm={source.secondsByBpm} lthr={lthr} zoneIndex={zoneIndex} />
      </SafeAreaView>

      <Modal
        visible={settingsOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setSettingsOpen(false)}>
        <ScrollView
          style={styles.modalBackdrop}
          contentContainerStyle={styles.modalBackdropContent}>
          <View style={styles.modalCard}>
            <Stepper label="Lactate threshold (LTHR)" value={lthr} onChange={setLthr} />
            <Stepper label="Max heart rate" value={maxHr} onChange={setMaxHr} />
            <View style={styles.modalZones}>
              {ZONES.map((z, i) => {
                const start = getZoneStart(i, lthr);
                const isLast = i === ZONES.length - 1;
                const end = isLast ? maxHr : getZoneStart(i + 1, lthr) - 1;
                return (
                  <View key={z.name} style={styles.modalZone}>
                    <View style={[styles.summarySwatch, { backgroundColor: z.color }]} />
                    <Text style={styles.modalZoneName}>{z.name}</Text>
                    <Text style={styles.summaryTime}>
                      {isLast && end <= start ? `${start}+` : `${start}–${end}`}
                    </Text>
                  </View>
                );
              })}
            </View>
            <Button label="Reset time in zone" onPress={source.reset} />
            {monitor.active && <Button label="Disconnect monitor" onPress={monitor.stop} />}
            <Button label="Done" selected onPress={() => setSettingsOpen(false)} />
          </View>
        </ScrollView>
      </Modal>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  safeArea: {
    flex: 1,
    width: '100%',
    maxWidth: MaxContentWidth,
    alignSelf: 'center',
    paddingHorizontal: Spacing.three,
    // The web tab bar floats over the top of the page.
    paddingTop: isWeb ? Spacing.six + Spacing.three : Spacing.two,
    paddingBottom: BottomTabInset + Spacing.three,
  },
  toolbar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  button: {
    minHeight: 48,
    paddingHorizontal: Spacing.three,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#2A2D31',
  },
  buttonSelected: {
    backgroundColor: '#FFFFFF',
  },
  buttonText: {
    color: '#FFFFFF',
    fontSize: 17,
    fontWeight: '700',
  },
  buttonTextSelected: {
    color: '#000000',
  },
  pressed: {
    opacity: 0.7,
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badge: {
    paddingHorizontal: Spacing.four,
    paddingVertical: Spacing.two,
    borderRadius: 32,
  },
  badgeText: {
    fontSize: 24,
    fontWeight: '800',
  },
  bpm: {
    fontWeight: '900',
    fontVariant: ['tabular-nums'],
    includeFontPadding: false,
  },
  bpmUnit: {
    fontSize: 24,
    fontWeight: '800',
  },
  percent: {
    marginTop: Spacing.two,
    fontSize: 36,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  panel: {
    alignSelf: 'stretch',
    gap: Spacing.three,
  },
  panelTitle: {
    color: '#FFFFFF',
    fontSize: 34,
    fontWeight: '800',
    textAlign: 'center',
  },
  panelHint: {
    color: '#D5D8DC',
    fontSize: 18,
    textAlign: 'center',
  },
  summary: {
    padding: Spacing.three,
    gap: Spacing.two,
    borderRadius: Spacing.four,
    backgroundColor: '#000000',
  },
  summaryBar: {
    height: 16,
    flexDirection: 'row',
    borderRadius: 8,
    overflow: 'hidden',
    backgroundColor: '#2A2D31',
  },
  summaryRow: {
    flexDirection: 'row',
  },
  summaryCell: {
    flex: 1,
    alignItems: 'center',
    gap: Spacing.half,
    paddingVertical: Spacing.two,
    borderRadius: Spacing.two,
  },
  summaryCellActive: {
    backgroundColor: '#2A2D31',
  },
  summarySwatch: {
    width: 16,
    height: 16,
    borderRadius: 8,
  },
  summaryLabel: {
    color: '#D5D8DC',
    fontSize: 14,
    fontWeight: '700',
  },
  summaryTime: {
    color: '#FFFFFF',
    fontSize: 17,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.7)',
  },
  modalBackdropContent: {
    flexGrow: 1,
    justifyContent: 'center',
    padding: Spacing.four,
  },
  modalCard: {
    width: '100%',
    maxWidth: 420,
    alignSelf: 'center',
    gap: Spacing.three,
    padding: Spacing.four,
    borderRadius: Spacing.four,
    backgroundColor: '#101214',
  },
  stepper: {
    gap: Spacing.two,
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
  modalRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  modalZones: {
    gap: Spacing.two,
  },
  modalZone: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  modalZoneName: {
    flex: 1,
    color: '#FFFFFF',
    fontSize: 17,
  },
});
