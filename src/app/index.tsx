import { activateKeepAwakeAsync, useKeepAwake } from 'expo-keep-awake';
import type { Metadata } from 'expo-router/server';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useMemo, useState } from 'react';
import {
  Linking,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import Animated from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';

import { MaxContentWidth, Spacing } from '@/constants/theme';
import { PillButton as Button } from '@/components/pill-button';
import { ZoneSettingsForm } from '@/components/zone-settings-form';
import {
  getIntensity,
  getZoneIndex,
  getZoneStartsBpm,
  ZONE_METHODS,
  ZONES,
} from '@/constants/zones';
import { useBluetoothHeartRate, useDemoHeartRate } from '@/hooks/use-heart-rate';
import { useZoneSettings } from '@/hooks/use-zone-settings';
import type { ConnectionStatus } from '@/lib/heart-rate-connection';

/** The web version's page title and description, written into its static HTML. */
export function generateMetadata(): Metadata {
  return {
    title: 'ZoneGlance',
    description: 'Live heart rate zones from your watch or chest strap, readable at a glance.',
  };
}

const KEEP_AWAKE_TAG = 'heart-rate-monitor';
const isWeb = Platform.OS === 'web';

const RESTING = { name: 'Below Zone 1', color: '#101214', textColor: '#FFFFFF' };

const STATUS_TEXT: Record<ConnectionStatus, { title: string; hint: string }> = {
  idle: {
    title: 'Ready to connect',
    hint: 'Turn on heart rate broadcasting on your watch, or put on your chest strap, then tap Connect.',
  },
  scanning: {
    title: 'Searching…',
    hint: isWeb
      ? 'Choose your monitor in the pop-up. A watch appears once it is broadcasting heart rate.'
      : 'Your monitor appears here. A watch appears once it is broadcasting heart rate.',
  },
  connecting: { title: 'Connecting…', hint: 'Keep your monitor close to the phone.' },
  connected: { title: 'Waiting for heart rate', hint: 'Check your watch or strap is snug against your skin.' },
  reconnecting: {
    title: 'Reconnecting…',
    hint: 'Check your monitor is nearby and still broadcasting.',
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
  zoneStarts,
  zoneIndex,
}: {
  secondsByBpm: Record<number, number>;
  zoneStarts: number[];
  zoneIndex: number;
}) {
  const totals = ZONES.map(() => 0);
  for (const [bpm, seconds] of Object.entries(secondsByBpm)) {
    const index = getZoneIndex(Number(bpm), zoneStarts);
    if (index >= 0) totals[index] += seconds;
  }
  // Bars are scaled to the zone with the most time, so it always fills the chart.
  const longest = Math.max(...totals);

  return (
    <View style={styles.summary}>
      {ZONES.map((zone, i) => {
        // Any time at all shows at least a sliver, so it isn't mistaken for none.
        const height = longest > 0 && totals[i] > 0 ? Math.max((totals[i] / longest) * 100, 4) : 0;
        return (
          <View
            key={zone.name}
            accessible
            accessibilityLabel={`Zone ${i + 1}, ${formatTime(totals[i])}`}
            style={[styles.summaryColumn, i === zoneIndex && styles.summaryColumnActive]}>
            <Text style={styles.summaryTime} numberOfLines={1} adjustsFontSizeToFit>
              {formatTime(totals[i])}
            </Text>
            <View style={styles.summaryPlot}>
              <View style={[styles.summaryBar, { height: `${height}%`, backgroundColor: zone.color }]} />
            </View>
            <Text style={styles.summaryLabel}>Z{i + 1}</Text>
          </View>
        );
      })}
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

  const { width, height } = useWindowDimensions();
  const {
    settings: zoneSettings,
    update: setZoneSettings,
    isSetUp: zonesSetUp,
    finishSetUp,
  } = useZoneSettings();
  // Kept stable between renders so the demo's timer isn't restarted every second.
  const zoneStarts = useMemo(() => getZoneStartsBpm(zoneSettings), [zoneSettings]);
  const [settingsOpen, setSettingsOpen] = useState(false);
  // On first launch, ask for zones before anything else.
  const isFirstRun = !zonesSetUp;

  function closeSettings() {
    if (isFirstRun) {
      // Save even unchanged defaults, so they're kept if the defaults change later.
      setZoneSettings(zoneSettings);
      finishSetUp();
    }
    setSettingsOpen(false);
  }
  const monitor = useBluetoothHeartRate();
  const demo = useDemoHeartRate(zoneStarts);

  // The watch keeps recording in the background while the demo is showing.
  const source = demo.active ? demo : monitor;
  const { bpm } = source;
  const zoneIndex = bpm === null ? -1 : getZoneIndex(bpm, zoneStarts);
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
      <StatusBar style={zone.textColor === '#000000' ? 'dark' : 'light'} />
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.toolbar}>
          <Button
            label={demo.active ? 'Demo on' : 'Demo'}
            selected={demo.active}
            onPress={demo.toggle}
          />
          <Button
            label={`Zones ${ZONE_METHODS[zoneSettings.method].label}`}
            accessibilityLabel="Heart rate zone settings"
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
                {getIntensity(bpm, zoneSettings)}
              </Text>
            </>
          )}
        </View>

        <ZoneSummary secondsByBpm={source.secondsByBpm} zoneStarts={zoneStarts} zoneIndex={zoneIndex} />
      </SafeAreaView>

      <Modal
        visible={settingsOpen || isFirstRun}
        transparent
        animationType="fade"
        onRequestClose={closeSettings}>
        <ScrollView
          style={styles.modalBackdrop}
          contentContainerStyle={styles.modalBackdropContent}>
          <View style={styles.modalCard}>
            {isFirstRun && (
              <View style={styles.welcome}>
                <Text style={styles.welcomeTitle}>Set up your heart rate zones</Text>
                <Text style={styles.welcomeText}>
                  Match them to your watch&apos;s settings. On a Garmin, they&apos;re in Garmin Connect:
                  tap your profile, then Garmin Devices › your watch › User Settings › Heart Rate &
                  Power Zones. You can change them later with the Zones button.
                </Text>
              </View>
            )}
            <ZoneSettingsForm settings={zoneSettings} onChange={setZoneSettings} />
            <Text style={styles.disclaimer}>
              ZoneGlance is for fitness use only. It isn&apos;t a medical device and shouldn&apos;t be
              used to diagnose or monitor any health condition.
            </Text>
            {!isFirstRun && <Button label="Reset time in zone" onPress={source.reset} />}
            {monitor.active && <Button label="Disconnect monitor" onPress={monitor.stop} />}
            <Button label={isFirstRun ? 'Save zones' : 'Done'} selected onPress={closeSettings} />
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
    paddingTop: isWeb ? Spacing.three : Spacing.two,
    paddingBottom: Spacing.three,
  },
  toolbar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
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
    flexDirection: 'row',
    gap: Spacing.half,
    padding: Spacing.two,
    borderRadius: Spacing.four,
    backgroundColor: '#000000',
  },
  summaryColumn: {
    flex: 1,
    alignItems: 'center',
    gap: Spacing.one,
    paddingVertical: Spacing.two,
    borderRadius: Spacing.three,
  },
  summaryColumnActive: {
    backgroundColor: '#2A2D31',
  },
  summaryPlot: {
    width: '64%',
    height: 88,
    justifyContent: 'flex-end',
    // The baseline every bar grows from, visible even before any time is recorded.
    borderBottomWidth: 2,
    borderBottomColor: '#5A5F66',
  },
  summaryBar: {
    borderTopLeftRadius: 4,
    borderTopRightRadius: 4,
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
  welcome: {
    gap: Spacing.two,
  },
  welcomeTitle: {
    color: '#FFFFFF',
    fontSize: 26,
    fontWeight: '800',
  },
  welcomeText: {
    color: '#D5D8DC',
    fontSize: 16,
    lineHeight: 22,
  },
  disclaimer: {
    color: '#A0A4AA',
    fontSize: 13,
    lineHeight: 18,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.7)',
  },
  modalBackdropContent: {
    flexGrow: 1,
    justifyContent: 'center',
    padding: Spacing.three,
  },
  modalCard: {
    width: '100%',
    maxWidth: 420,
    alignSelf: 'center',
    gap: Spacing.three,
    padding: Spacing.three + Spacing.one,
    borderRadius: Spacing.four,
    backgroundColor: '#101214',
  },







});
