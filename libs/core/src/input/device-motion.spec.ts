import { expect, test, vi } from 'vitest';

import { mountFixture, nextFrame } from '../../test/app-fixture';
import { createApp, Input } from '../index';

test.each([true, false])('motion is safe without sensors (window present: %s)', async (hasWindow) => {
  const { mount, view } = mountFixture();

  if (!hasWindow) {
    Object.assign(mount.ownerDocument, { defaultView: null });
  }

  const app = await createApp({ mount });
  const add = vi.spyOn(view, 'addEventListener');
  const { motion } = app.injector.get<Input>(Input);

  expect(motion.isSupported).toBe(false);
  expect(motion.permission.value).toBe('unsupported');
  expect(motion.start()).toBe(false);

  await expect(motion.requestPermission()).resolves.toBe(false);

  expect(add).not.toHaveBeenCalled();
  motion.stop();
  app.destroy();
  motion.stop();
  expect(motion.start()).toBe(false);
});

test('asks explicitly, snapshots readings into the input phase, and ignores stale sessions', async () => {
  const { mount, view } = mountFixture();
  const request = vi.fn<() => Promise<string>>().mockResolvedValueOnce('denied').mockResolvedValue('granted');

  Object.assign(view, { DeviceMotionEvent: { requestPermission: request }, DeviceOrientationEvent: {} });

  const app = await createApp({ mount });
  const add = vi.spyOn(view, 'addEventListener');
  const remove = vi.spyOn(view, 'removeEventListener');
  const { motion } = app.injector.get<Input>(Input);

  expect(motion.isSupported).toBe(true);
  expect(motion.permission.value).toBe('prompt');
  expect(motion.start()).toBe(false);
  expect(request).not.toHaveBeenCalled();
  expect(motion.isActive.value).toBe(false);
  expect(motion.acceleration.value).toBeNull();
  expect(motion.accelerationIncludingGravity.value).toBeNull();
  expect(motion.rotationRate.value).toBeNull();
  expect(motion.orientation.value).toBeNull();

  await expect(motion.requestPermission()).resolves.toBe(false);

  expect(motion.permission.value).toBe('denied');

  await expect(motion.requestPermission()).resolves.toBe(true);

  expect(motion.permission.value).toBe('granted');
  expect(add).not.toHaveBeenCalled();
  expect(motion.start()).toBe(true);
  expect(motion.start()).toBe(true);
  expect(motion.isActive.value).toBe(true);
  expect(add.mock.calls.map(([name]) => name)).toEqual(['devicemotion', 'deviceorientation']);

  const acceleration = { x: 1, y: null, z: 3 };

  view.dispatchEvent(
    Object.assign(new Event('devicemotion'), {
      acceleration,
      accelerationIncludingGravity: { x: 4, y: 5, z: 6 },
      rotationRate: { alpha: 7, beta: 8, gamma: 9 },
    }),
  );
  view.dispatchEvent(Object.assign(new Event('deviceorientation'), { alpha: 2, beta: 4, gamma: null }));
  acceleration.x = 99;
  expect(motion.acceleration.value).toBeNull();
  nextFrame(app);
  expect(motion.acceleration.value).toEqual({ x: 1, y: null, z: 3 });
  expect(motion.accelerationIncludingGravity.value).toEqual({ x: 4, y: 5, z: 6 });
  expect(motion.rotationRate.value).toEqual({ alpha: 7, beta: 8, gamma: 9 });
  expect(motion.orientation.value).toEqual({ alpha: 2, beta: 4, gamma: null });

  view.dispatchEvent(Object.assign(new Event('deviceorientation'), { alpha: 10, beta: 10, gamma: 10 }));
  motion.stop();
  expect(motion.isActive.value).toBe(false);
  expect(remove.mock.calls).toEqual([...add.mock.calls].reverse());
  expect(motion.start()).toBe(true);
  nextFrame(app);
  expect(motion.orientation.value?.alpha).toBe(2);
  app.destroy();
  expect(motion.isActive.value).toBe(false);
  expect(remove.mock.calls.filter(([name]) => name === 'devicemotion' || name === 'deviceorientation')).toHaveLength(4);
  expect(motion.start()).toBe(false);
});

test('handles rejection and ignores permission resolved after disposal', async () => {
  const { mount, view } = mountFixture();
  let grant!: (value: string) => void;
  const deferred = new Promise<string>((resolve) => {
    grant = resolve;
  });
  const requestPermission = vi
    .fn<() => Promise<string>>()
    .mockRejectedValueOnce(new Error('Missing native user gesture'))
    .mockReturnValueOnce(deferred);

  Object.assign(view, { DeviceMotionEvent: { requestPermission } });

  const app = await createApp({ mount });
  const add = vi.spyOn(view, 'addEventListener');
  const { motion } = app.injector.get<Input>(Input);

  await expect(motion.requestPermission()).resolves.toBe(false);

  const pending = motion.requestPermission();

  expect(motion.requestPermission()).toBe(pending);
  app.destroy();
  grant('granted');

  await expect(pending).resolves.toBe(false);

  expect(motion.permission.value).toBe('denied');
  expect(motion.start()).toBe(false);
  expect(add).not.toHaveBeenCalled();
});
