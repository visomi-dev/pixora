import { openAudio } from './audio-context.mjs';

const playing = 0;
const completed = 1;
const stopped = 2;
const unlockWaitMs = 500;

function disconnect(voice) {
  const { source } = voice;

  if (!source) {
    return;
  }

  voice.source = undefined;
  source.onended = null;

  try {
    source.stop();
  } catch {
    // Start may have failed, or the context may already be closed.
  }
  source.disconnect();
}

function copyBuffer(context, samples, channels, rate) {
  const buffer = context.createBuffer(channels, samples.length / channels, rate);

  for (let c = 0; c < channels; c++) {
    const target = buffer.getChannelData(c);

    for (let i = 0; i < target.length; i++) {
      target[i] = samples[i * channels + c];
    }
  }

  return buffer;
}

/** Bridges shared interleaved PCM to Web Audio. Events update status without re-entering WASM. */
export function createAudio(env = globalThis) {
  const voices = new Map();
  let next = 0;
  let output;
  let attempted = false;

  function ensureOutput() {
    if (!attempted) {
      attempted = true;
      output = openAudio(env, stateChanged);
    }

    return output;
  }

  function stateChanged(state, blocked) {
    for (const voice of voices.values()) {
      if (state === 'closed') {
        settle(voice, stopped);
      } else if (state === 'running' && !blocked && voice.waiting) {
        unlock(voice);
      }
    }
  }

  function unlock(voice) {
    if (env.performance.now() >= voice.deadline) {
      settle(voice, stopped);

      return;
    }

    clearWait(voice);
    safelyStart(voice);
  }

  function clearWait(voice) {
    if (!voice.waiting) {
      return;
    }

    env.clearTimeout(voice.timer);
    voice.waiting = false;
  }

  function settle(voice, result) {
    if (voice.status !== playing) {
      return;
    }

    voice.status = result;
    clearWait(voice);

    try {
      disconnect(voice);
    } finally {
      voice.gain.disconnect();
      voice.buffer = undefined;
    }
  }

  function startSource(voice) {
    if (voice.source || voice.paused || voice.waiting || voice.status !== playing) {
      return;
    }

    const { context } = output;
    const source = context.createBufferSource();

    voice.source = source;
    source.buffer = voice.buffer;
    source.loop = voice.loop;
    source.playbackRate.value = voice.speed;
    source.connect(voice.gain);
    source.onended = () => {
      voice.source = undefined;
      source.disconnect();
      settle(voice, completed);
    };
    voice.startedAt = context.currentTime;
    source.start(0, voice.offset);
  }

  function safelyStart(voice) {
    try {
      startSource(voice);
    } catch {
      settle(voice, stopped);
    }
  }

  function schedule(voice) {
    const { context } = output;

    if (voice.loop || (context.state === 'running' && !output.blocked())) {
      safelyStart(voice);

      return;
    }

    voice.waiting = true;
    voice.deadline = env.performance.now() + unlockWaitMs;
    voice.timer = env.setTimeout(() => settle(voice, stopped), unlockWaitMs);
  }

  function start(samples, { channels, rate, loop, speed, level, paused } = {}) {
    let gain;

    try {
      const { context, gate } = ensureOutput();

      if (context.state === 'closed') {
        return 0;
      }

      const buffer = copyBuffer(context, samples, channels, rate);

      gain = context.createGain();
      gain.gain.value = level;
      gain.connect(gate);

      const voice = { buffer, gain, loop, speed, paused, offset: 0, status: playing };

      schedule(voice);

      if (voices.size === 0) {
        output.unlock();
      }

      if (voice.status !== playing) {
        return 0;
      }

      voices.set(++next, voice);

      return next;
    } catch {
      gain?.disconnect();

      return 0;
    }
  }

  function pauseSource(voice) {
    if (!voice.source) {
      return;
    }

    const elapsed = (output.context.currentTime - voice.startedAt) * voice.speed;
    const position = voice.offset + elapsed;

    if (!voice.loop && position >= voice.buffer.duration) {
      settle(voice, completed);

      return;
    }

    voice.offset = position % voice.buffer.duration;
    disconnect(voice);
  }

  function change(id, level, paused) {
    const voice = voices.get(id);

    if (!voice || voice.status !== playing) {
      return;
    }

    try {
      voice.gain.gain.setValueAtTime(level, output.context.currentTime);

      if (voice.paused !== paused) {
        voice.paused = paused;

        if (paused) {
          pauseSource(voice);
        } else {
          safelyStart(voice);
        }
      }
    } catch {
      settle(voice, stopped);
    }
  }

  function stop(id) {
    const voice = voices.get(id);

    if (!voice) {
      return;
    }

    voices.delete(id);
    settle(voice, stopped);
  }

  return {
    start,
    change,
    status: (id) => voices.get(id)?.status ?? stopped,
    stop,
    destroy() {
      attempted = true;

      for (const id of voices.keys()) {
        stop(id);
      }
      output?.destroy();
      output = undefined;
    },
  };
}
