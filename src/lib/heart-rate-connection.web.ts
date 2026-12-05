import type { HeartRateConnection } from './heart-rate-connection';

export type { ConnectionStatus, HeartRateConnection, HeartRateDevice } from './heart-rate-connection';

const RETRY_DELAY_MS = 3_000;

// Web Bluetooth isn't in TypeScript's DOM types yet, so describe the parts used here.
type Characteristic = EventTarget & {
  value?: DataView;
  startNotifications(): Promise<Characteristic>;
};
type GattServer = {
  connected: boolean;
  connect(): Promise<GattServer>;
  disconnect(): void;
  getPrimaryService(service: string): Promise<{
    getCharacteristic(characteristic: string): Promise<Characteristic>;
  }>;
};
type BluetoothDevice = EventTarget & { id: string; name?: string; gatt?: GattServer };
type Bluetooth = {
  requestDevice(options: { filters: { services: string[] }[] }): Promise<BluetoothDevice>;
};

type Callbacks = Parameters<typeof import('./heart-rate-connection').openHeartRateConnection>[0];

/** Decodes a Heart Rate Measurement: bit 0 of the flags byte selects 8 or 16-bit BPM. */
function parseHeartRate(data: DataView) {
  return (data.getUint8(0) & 1) === 1 ? data.getUint16(1, true) : data.getUint8(1);
}

/**
 * Browser version: the browser's own picker chooses the monitor, so this must be
 * called straight from a tap. Reconnects to the same monitor if it drops out.
 */
export function openHeartRateConnection(callbacks: Callbacks): HeartRateConnection {
  const bluetooth = (globalThis.navigator as { bluetooth?: Bluetooth } | undefined)?.bluetooth;
  let closed = false;
  let connecting = false;
  let device: BluetoothDevice | undefined;
  let characteristic: Characteristic | undefined;
  let retryTimer: ReturnType<typeof setTimeout> | undefined;

  function onMeasurement(event: Event) {
    const { value } = event.target as Characteristic;
    const bpm = value ? parseHeartRate(value) : 0;
    // Monitors send 0 while they have no skin contact.
    if (!closed && bpm > 0) callbacks.onHeartRate(bpm);
  }

  async function connect() {
    if (closed || connecting || !device?.gatt) return;
    connecting = true;
    try {
      const server = await device.gatt.connect();
      const service = await server.getPrimaryService('heart_rate');
      // Reconnecting can return the same object, so never listen to it twice.
      characteristic?.removeEventListener('characteristicvaluechanged', onMeasurement);
      characteristic = await service.getCharacteristic('heart_rate_measurement');
      characteristic.addEventListener('characteristicvaluechanged', onMeasurement);
      await characteristic.startNotifications();
      if (closed) {
        server.disconnect();
      } else {
        callbacks.onStatus('connected');
      }
    } catch {
      dropped();
    } finally {
      connecting = false;
    }
  }

  function dropped() {
    if (closed) return;
    callbacks.onStatus('reconnecting');
    clearTimeout(retryTimer);
    retryTimer = setTimeout(connect, RETRY_DELAY_MS);
  }

  if (!bluetooth) {
    callbacks.onStatus('unsupported');
  } else {
    callbacks.onStatus('scanning');
    bluetooth
      .requestDevice({ filters: [{ services: ['heart_rate'] }] })
      .then((chosen) => {
        if (closed) return;
        device = chosen;
        device.addEventListener('gattserverdisconnected', dropped);
        callbacks.onStatus('connecting');
        connect();
      })
      .catch((error: Error) => {
        if (closed) return;
        // NotFoundError means the picker was closed without choosing anything.
        callbacks.onStatus(error.name === 'NotFoundError' ? 'idle' : 'unsupported');
      });
  }

  return {
    // The browser's picker replaces the in-app device list.
    connect: (_deviceId: string) => {},
    close() {
      closed = true;
      clearTimeout(retryTimer);
      characteristic?.removeEventListener('characteristicvaluechanged', onMeasurement);
      device?.removeEventListener('gattserverdisconnected', dropped);
      device?.gatt?.disconnect();
    },
  };
}

