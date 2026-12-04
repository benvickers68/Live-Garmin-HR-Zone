import { PermissionsAndroid, Platform } from 'react-native';
import { BleErrorCode, BleManager, State, type Device, type Subscription } from 'react-native-ble-plx';

const HEART_RATE_SERVICE = '0000180d-0000-1000-8000-00805f9b34fb';
const HEART_RATE_MEASUREMENT = '00002a37-0000-1000-8000-00805f9b34fb';
const CONNECT_TIMEOUT_MS = 15_000;
// Android blocks apps that start more than 5 scans in 30 seconds.
const RETRY_DELAY_MS = 5_000;

export type ConnectionStatus =
  | 'idle'
  | 'scanning'
  | 'connecting'
  | 'connected'
  | 'reconnecting'
  | 'bluetooth-off'
  | 'location-off'
  | 'denied'
  | 'unsupported';

export type HeartRateDevice = { id: string; name: string };

type Callbacks = {
  onStatus: (status: ConnectionStatus) => void;
  onDeviceFound: (device: HeartRateDevice) => void;
  onHeartRate: (bpm: number) => void;
};

export type HeartRateConnection = {
  connect: (deviceId: string) => void;
  close: () => void;
};

async function requestAndroidPermissions() {
  if (Platform.OS !== 'android') return true;

  const { PERMISSIONS, RESULTS } = PermissionsAndroid;
  const isAndroid12 = Number(Platform.Version) >= 31;
  const required = isAndroid12
    ? [PERMISSIONS.BLUETOOTH_SCAN, PERMISSIONS.BLUETOOTH_CONNECT]
    : [PERMISSIONS.ACCESS_FINE_LOCATION];
  // Android 12+ ignores a fine location request that doesn't also ask for coarse.
  // Heart rate works there without location, so a refusal doesn't block connecting.
  const optional = isAndroid12
    ? [PERMISSIONS.ACCESS_FINE_LOCATION, PERMISSIONS.ACCESS_COARSE_LOCATION]
    : [];

  const results = await PermissionsAndroid.requestMultiple([...required, ...optional]);
  return required.every((permission) => results[permission] === RESULTS.GRANTED);
}

/** Decodes a Heart Rate Measurement: bit 0 of the flags byte selects 8 or 16-bit BPM. */
function parseHeartRate(base64: string) {
  const data = atob(base64);
  const is16Bit = (data.charCodeAt(0) & 1) === 1;
  return is16Bit ? data.charCodeAt(1) | (data.charCodeAt(2) << 8) : data.charCodeAt(1);
}

/**
 * Scans for heart rate monitors and streams readings from the one passed to `connect`.
 * If that monitor drops out, it is reconnected when it's next seen, until `close` is called.
 */
export function openHeartRateConnection(callbacks: Callbacks): HeartRateConnection {
  let manager: BleManager | undefined;
  let closed = false;
  let targetId: string | undefined;
  let linked = false; // connecting or connected
  let retryTimer: ReturnType<typeof setTimeout> | undefined;
  let stateSubscription: Subscription | undefined;
  let deviceSubscriptions: Subscription[] = [];

  const ignore = () => {};

  function scan() {
    clearTimeout(retryTimer);
    if (!manager || closed || linked) return;
    callbacks.onStatus(targetId ? 'reconnecting' : 'scanning');

    manager
      .startDeviceScan([HEART_RATE_SERVICE], null, (error, device) => {
        if (closed || linked) return;
        if (error) {
          if (error.errorCode === BleErrorCode.LocationServicesDisabled) {
            callbacks.onStatus('location-off');
          }
          // Bluetooth being switched off is handled by the state listener.
          if (error.errorCode !== BleErrorCode.BluetoothPoweredOff) retry();
        } else if (device) {
          found(device);
        }
      })
      .catch(ignore);

    // A watch already paired with the phone may not show up in a scan.
    manager
      .connectedDevices([HEART_RATE_SERVICE])
      .then((devices) => devices.forEach(found))
      .catch(ignore);
  }

  function retry() {
    clearTimeout(retryTimer);
    retryTimer = setTimeout(scan, RETRY_DELAY_MS);
  }

  function found(device: Device) {
    if (closed || linked) return;
    if (device.id === targetId) {
      connect(device.id);
    } else {
      callbacks.onDeviceFound({
        id: device.id,
        name: device.localName ?? device.name ?? 'Heart rate monitor',
      });
    }
  }

  async function connect(deviceId: string) {
    if (!manager || closed || linked) return;
    linked = true;
    targetId = deviceId;
    clearTimeout(retryTimer);
    callbacks.onStatus('connecting');

    try {
      await manager.stopDeviceScan();
      if (closed) return;
      const device = await manager.connectToDevice(deviceId, { timeout: CONNECT_TIMEOUT_MS });
      await device.discoverAllServicesAndCharacteristics();
      if (closed) return;

      deviceSubscriptions = [
        device.onDisconnected(dropped),
        device.monitorCharacteristicForService(
          HEART_RATE_SERVICE,
          HEART_RATE_MEASUREMENT,
          (error, characteristic) => {
            if (closed) return;
            if (error) {
              dropped();
            } else if (characteristic?.value) {
              const bpm = parseHeartRate(characteristic.value);
              // Monitors send 0 while they have no skin contact.
              if (bpm > 0) callbacks.onHeartRate(bpm);
            }
          }
        ),
      ];
      callbacks.onStatus('connected');
    } catch {
      dropped();
    }
  }

  function unlink() {
    linked = false;
    deviceSubscriptions.forEach((subscription) => subscription.remove());
    deviceSubscriptions = [];
    if (targetId) manager?.cancelDeviceConnection(targetId).catch(ignore);
  }

  function dropped() {
    if (closed || !linked) return;
    unlink();
    callbacks.onStatus('reconnecting');
    retry();
  }

  function handleState(state: State) {
    if (closed) return;
    if (state === State.PoweredOn) {
      scan();
    } else if (state === State.PoweredOff) {
      if (linked) unlink();
      clearTimeout(retryTimer);
      callbacks.onStatus('bluetooth-off');
    } else if (state === State.Unauthorized) {
      callbacks.onStatus('denied');
    } else if (state === State.Unsupported) {
      callbacks.onStatus('unsupported');
    }
  }

  async function start() {
    callbacks.onStatus('scanning');
    const granted = await requestAndroidPermissions();
    if (closed) return;
    if (!granted) {
      callbacks.onStatus('denied');
      return;
    }
    try {
      // Throws where the native module is missing, such as Expo Go and web.
      manager = new BleManager();
    } catch {
      callbacks.onStatus('unsupported');
      return;
    }
    stateSubscription = manager.onStateChange(handleState, true);
  }

  start();

  return {
    connect,
    close() {
      closed = true;
      clearTimeout(retryTimer);
      stateSubscription?.remove();
      manager?.stopDeviceScan().catch(ignore);
      unlink();
    },
  };
}
