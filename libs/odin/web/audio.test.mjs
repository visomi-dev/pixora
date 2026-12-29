import assert from 'node:assert/strict';
import test from 'node:test';

import { createAudio } from './audio.mjs';

function clock() {
  const timers = new Map();
  let time = 0;
  let next = 0;

  return {
    now: () => time,
    setTimeout(callback, delay) {
      timers.set(++next, { callback, until: time + delay });

      return next;
    },
    clearTimeout: (id) => timers.delete(id),
    jump(ms, dispatch = true) {
      time += ms;

      if (dispatch) {
        for (const [id, { callback, until }] of timers) {
          if (time >= until) {
            timers.delete(id);
            callback();
          }
        }
      }
    },
  };
}

function node() {
  return {
    connect(target) {
      this.target = target;
    },
    disconnect() {
      this.target = undefined;
    },
  };
}

function gainNode() {
  return {
    ...node(),
    gain: {
      value: 1,
      setValueAtTime(value) {
        this.value = value;
      },
      setTargetAtTime(value) {
        this.value = value;
      },
    },
  };
}

function sourceNode(device) {
  return {
    ...node(),
    playbackRate: { value: 1 },
    start(_when, offset = 0) {
      if (device.failStart) {
        throw new Error('Audio start failed');
      }

      this.offset = offset;

      if (this.buffer.length > 1) {
        device.sources.push(this);
      }
    },
    stop() {
      this.stopped = true;
    },
  };
}

function setup() {
  const timers = clock();
  const device = { created: 0, permitted: false, sources: [], gains: [], failStart: false };
  const document = Object.assign(new EventTarget(), { hidden: false });
  const env = Object.assign(new EventTarget(), {
    document,
    performance: { now: timers.now },
    setTimeout: timers.setTimeout,
    clearTimeout: timers.clearTimeout,
    setInterval: () => 0,
    clearInterval: () => undefined,
    AudioContext: class extends EventTarget {
      state = 'suspended';
      currentTime = 0;
      destination = {};

      constructor() {
        super();
        device.created++;
        device.context = this;
      }

      stateTo(state) {
        this.state = state;
        this.dispatchEvent(new Event('statechange'));
      }

      async resume() {
        if (device.permitted) {
          this.stateTo('running');
        }
      }

      async suspend() {
        this.stateTo('suspended');
      }

      async close() {
        this.stateTo('closed');
      }

      createGain() {
        const gain = gainNode();

        device.gains.push(gain);

        return gain;
      }

      createBuffer(channels, length, rate) {
        const data = Array.from({ length: channels }, () => new Float32Array(length));

        return { length, duration: length / rate, getChannelData: (index) => data[index] };
      }

      createBufferSource() {
        return sourceNode(device);
      }
    },
  });
  const pcm = Float32Array.of(1, 0, 0.5, -0.5, 0, 1, -0.5, 0.5);
  const audio = createAudio(env);
  const play = (loop = false, paused = false) =>
    audio.start(pcm, { channels: 2, rate: 4, loop, speed: 2, level: 0.75, paused });

  return { audio, device, document, env, pcm, play, timers };
}

function activate(document, { type = 'click', trusted = true } = {}) {
  const event = Object.assign(new Event(type), { detail: 0 });

  Object.defineProperty(event, 'isTrusted', { value: trusted });
  document.dispatchEvent(event);
}

test('copies PCM and schedules independent locked loops, then starts a waiting one-shot on keyboard activation', () => {
  const { audio, device, document, pcm, play } = setup();

  assert.equal(device.created, 0);

  const loop = play(true);
  const shot = play();

  assert.deepEqual(
    device.sources.map((source) => source.loop),
    [true],
  );
  assert.deepEqual([...device.sources[0].buffer.getChannelData(1)], [0, -0.5, 1, 0.5]);
  pcm.fill(0);
  assert.deepEqual([...device.sources[0].buffer.getChannelData(0)], [1, 0.5, 0, -0.5]);

  device.permitted = true;
  activate(document, { trusted: false });
  assert.equal(device.context.state, 'suspended');
  activate(document);
  assert.equal(device.context.state, 'running');
  assert.deepEqual(
    device.sources.map((source) => source.loop),
    [true, false],
  );
  device.sources[1].onended();
  assert.equal(audio.status(shot), 1);
  assert.equal(audio.status(loop), 0);
  audio.stop(loop);
  audio.stop(loop);
  assert.equal(audio.status(loop), 2);
  audio.destroy();
});

test('unlocks before the deadline, expires a late state event and cancels a locked one-shot', () => {
  const { audio, device, document, play, timers } = setup();
  const cancelled = play();
  const expired = play();

  audio.stop(cancelled);
  timers.jump(500, false);
  device.permitted = true;
  activate(document, { type: 'touchend' });
  assert.equal(audio.status(expired), 2);
  assert.equal(device.sources.length, 0);
  assert.equal(audio.status(play()), 0);
  assert.equal(device.sources.length, 1);
  audio.destroy();
});

test('times out with no gesture and settles pending and paused voices when closed', async () => {
  const { audio, device, play, timers } = setup();
  const expired = play();

  timers.jump(500);
  assert.equal(audio.status(expired), 2);

  const pending = play();
  const paused = play(true, true);

  await device.context.close();

  assert.equal(audio.status(pending), 2);
  assert.equal(audio.status(paused), 2);
  assert.equal(play(), 0);
  audio.destroy();
});

test('mutes without a restart and resumes at the speed-adjusted position after a modal', () => {
  const { audio, device, document, play } = setup();
  const voice = play(true, true);

  device.permitted = true;
  activate(document);
  assert.equal(device.sources.length, 0);
  audio.change(voice, 0.5, false);
  assert.equal(device.sources[0].playbackRate.value, 2);
  device.context.currentTime = 0.625;
  audio.change(voice, 0, false);
  assert.equal(device.sources.length, 1);
  assert.equal(device.gains[1].gain.value, 0);
  audio.change(voice, 0, true);
  assert.equal(device.sources[0].stopped, true);
  device.context.currentTime = 2;
  audio.change(voice, 0.5, false);
  assert.equal(device.sources[1].offset, 0.25);
  audio.destroy();
});

test('blurs with a fade and resumes on focus, deferring recovery while hidden', async () => {
  const { audio, device, document, env, play, timers } = setup();

  device.permitted = true;
  play(true);
  env.dispatchEvent(new Event('blur'));
  assert.equal(device.gains[0].gain.value, 0);
  timers.jump(40);
  assert.equal(device.context.state, 'suspended');
  document.hidden = true;
  activate(document, { type: 'touchend' });
  assert.equal(device.context.state, 'suspended');
  document.hidden = false;
  document.dispatchEvent(new Event('visibilitychange'));
  assert.equal(device.context.state, 'running');
  assert.equal(device.gains[0].gain.value, 1);
  assert.equal(device.sources.length, 1);
  device.context.stateTo('interrupted');
  activate(document, { type: 'touchend' });
  assert.equal(device.context.state, 'running');
  audio.destroy();
});

test('fails quietly if there is no context or a source cannot start', () => {
  const unavailable = createAudio({});

  assert.equal(unavailable.start(), 0);
  assert.equal(unavailable.start(), 0);
  unavailable.destroy();

  const { audio, device, play } = setup();

  device.failStart = true;
  assert.equal(play(true), 0);
  audio.destroy();
});
