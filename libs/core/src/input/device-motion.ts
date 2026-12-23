import { computed, type ReadonlySignal, signal } from '@preact/signals-core';

import type { Scope } from '../reactive/scope';

import { listen } from './listen';

type Acceleration = Readonly<DeviceMotionEventAcceleration>;
type Rotation = Readonly<DeviceMotionEventRotationRate>;

/** Whether the browser exposes motion sensors and has granted access. */
export type MotionPermission = 'unsupported' | 'prompt' | 'granted' | 'denied';

/**
 * Motion and orientation readings published during the input phase. Readings start at null.
 * The view owns its sensor listeners and removes them on disposal.
 */
export type DeviceMotion = {
  /** Latest linear acceleration in m/s². */
  readonly acceleration: ReadonlySignal<Acceleration | null>;
  /** Latest acceleration including gravity in m/s². */
  readonly accelerationIncludingGravity: ReadonlySignal<Acceleration | null>;
  /** Latest angular velocity in degrees per second. */
  readonly rotationRate: ReadonlySignal<Rotation | null>;
  /** Latest orientation angles in degrees. */
  readonly orientation: ReadonlySignal<Rotation | null>;
  /** Whether the browser exposes a motion or orientation event constructor. */
  readonly isSupported: boolean;
  /** Whether this view is listening to the sensors. */
  readonly isActive: ReadonlySignal<boolean>;
  /** Current browser permission state. */
  readonly permission: ReadonlySignal<MotionPermission>;
  /** Requests access and resolves to whether it was granted. Call from a native user gesture where required. */
  readonly requestPermission: () => Promise<boolean>;
  /** Starts listening if supported and granted. Safe to call repeatedly. Returns whether listening. */
  readonly start: () => boolean;
  /** Stops listeners and drops unpublished samples, keeping the latest published readings. */
  readonly stop: () => void;
};

type PermissionSensor = { requestPermission: () => Promise<string> };

function requiresPermission(sensor: unknown): sensor is PermissionSensor {
  return (
    sensor !== null &&
    (typeof sensor === 'function' || typeof sensor === 'object') &&
    'requestPermission' in sensor &&
    typeof sensor.requestPermission === 'function'
  );
}

export function createDeviceMotion(
  view: (Window & typeof globalThis) | null,
  scope: Scope,
  enqueue: (publish: () => void) => void,
): DeviceMotion {
  const motion = view?.DeviceMotionEvent;
  const orientationSensor = view?.DeviceOrientationEvent;
  const isSupported = Boolean(motion ?? orientationSensor);
  const sensors: unknown[] = [motion, orientationSensor];
  const permissionSensors = sensors.filter(requiresPermission);
  const acceleration = signal<Acceleration | null>(null);
  const accelerationIncludingGravity = signal<Acceleration | null>(null);
  const rotationRate = signal<Rotation | null>(null);
  const orientation = signal<Rotation | null>(null);
  const isActive = signal(false);
  const permission = signal<MotionPermission>('unsupported');
  let listeners: Scope | undefined;
  let pendingPermission: Promise<boolean> | undefined;

  if (isSupported) {
    permission.value = permissionSensors.length > 0 ? 'prompt' : 'granted';
  }

  async function resolvePermission(): Promise<boolean> {
    let granted = false;

    try {
      const permissions = await Promise.all(permissionSensors.map(async (sensor) => sensor.requestPermission()));

      granted = permissions.every((status) => status === 'granted');
    } catch {
      // Permission APIs can reject if the caller lacks a user gesture.
    }

    if (scope.disposed) {
      return false;
    }

    permission.value = granted ? 'granted' : 'denied';

    return granted;
  }

  function requestPermission(): Promise<boolean> {
    if (scope.disposed || !isSupported || permission.peek() === 'granted') {
      return Promise.resolve(!scope.disposed && isSupported);
    }

    return (pendingPermission ??= resolvePermission().finally(() => {
      pendingPermission = undefined;
    }));
  }

  function start(): boolean {
    if (!view || scope.disposed || permission.peek() !== 'granted') {
      return false;
    }

    if (listeners) {
      return true;
    }

    const session = scope.createChild();

    listeners = session;
    listen(session, view, 'devicemotion', (event: DeviceMotionEvent) => {
      const { acceleration: linear, accelerationIncludingGravity: gravity, rotationRate: rate } = event;
      const nextLinear = linear && { x: linear.x, y: linear.y, z: linear.z };
      const nextGravity = gravity && { x: gravity.x, y: gravity.y, z: gravity.z };
      const nextRate = rate && { alpha: rate.alpha, beta: rate.beta, gamma: rate.gamma };

      enqueue(() => {
        if (session.disposed) {
          return;
        }

        acceleration.value = nextLinear;
        accelerationIncludingGravity.value = nextGravity;
        rotationRate.value = nextRate;
      });
    });
    listen(session, view, 'deviceorientation', (event: DeviceOrientationEvent) => {
      const { alpha, beta, gamma } = event;

      enqueue(() => {
        if (!session.disposed) {
          orientation.value = { alpha, beta, gamma };
        }
      });
    });
    isActive.value = true;

    return true;
  }

  function stop(): void {
    listeners?.dispose();
    listeners = undefined;
    isActive.value = false;
  }

  scope.onDestroy(stop);

  return {
    acceleration: computed(() => acceleration.value),
    accelerationIncludingGravity: computed(() => accelerationIncludingGravity.value),
    rotationRate: computed(() => rotationRate.value),
    orientation: computed(() => orientation.value),
    isSupported,
    isActive: computed(() => isActive.value),
    permission: computed(() => permission.value),
    requestPermission,
    start,
    stop,
  };
}
