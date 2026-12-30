const ignore = () => undefined;

/** Owns the context, autoplay listeners and recovery after browser interruptions. */
export function openAudio(env, onState) {
  const Context = env.AudioContext ?? env.webkitAudioContext;
  const context = new Context();
  const gate = context.createGain();

  gate.connect(context.destination);

  const abort = new AbortController();
  const listener = { signal: abort.signal };
  const capture = { ...listener, capture: true };
  let unlocked = context.state === 'running';
  let blurred = false;
  let pause;
  let recovery;
  let watchedTime;
  let stalledTime;

  function blocked() {
    return blurred || env.document.hidden || context.state === 'closed' || abort.signal.aborted;
  }

  function stateChanged() {
    unlocked ||= context.state === 'running';
    onState(context.state, blocked());

    if (context.state === 'closed') {
      stopListening();
    }
  }

  function resume() {
    if (blocked()) {
      return;
    }

    void Promise.resolve(context.resume()).then(() => {
      stateChanged();

      if (blocked() && pause === undefined && context.state === 'running') {
        void context.suspend().catch(ignore);
      }
    }, ignore);
  }

  function reconnect() {
    if (recovery) {
      return;
    }

    const finish = () => {
      if (recovery === attempt) {
        recovery = undefined;
      }
    };
    const attempt = env.setTimeout(finish, 1000);

    recovery = attempt;
    void context
      .suspend()
      .then(resume, ignore)
      .finally(() => {
        env.clearTimeout(attempt);
        finish();
      });
  }

  function unlock() {
    if (blocked()) {
      return;
    }

    if (!unlocked) {
      try {
        const source = context.createBufferSource();

        source.buffer = context.createBuffer(1, 1, 22050);
        source.connect(gate);
        source.onended = () => source.disconnect();
        source.start();
      } catch {
        // Some browsers allow resume before they accept a source.
      }
      resume();
    } else if (stalledTime === context.currentTime || context.state === 'suspended') {
      reconnect();
    } else if (context.state === 'interrupted') {
      resume();
    }
  }

  function focus() {
    blurred = false;
    env.clearTimeout(pause);
    pause = undefined;
    gate.gain.setTargetAtTime(1, context.currentTime, 0.005);
    resume();
  }

  function suspend() {
    pause = undefined;

    if (blocked() && context.state === 'running') {
      void context.suspend().catch(ignore);
    }
  }

  function blur() {
    if (!unlocked || blurred || context.state === 'closed') {
      return;
    }

    blurred = true;
    gate.gain.setTargetAtTime(0, context.currentTime, 0.005);
    pause = env.setTimeout(suspend, 40 + 1000 * (context.baseLatency || 0));
  }

  function activate(event) {
    if (!event.isTrusted || (event.type === 'click' && event.detail !== 0) || env.document.hidden) {
      return;
    }

    if (blurred) {
      focus();
    }

    unlock();
  }

  function visibility() {
    if (env.document.hidden) {
      blur();
    } else {
      focus();
    }
  }

  function watchClock() {
    const time = context.state === 'running' && !blocked() ? context.currentTime : undefined;

    stalledTime = time === watchedTime ? time : undefined;
    watchedTime = time;
  }

  const watch = env.setInterval(watchClock, 1000);

  context.addEventListener('statechange', stateChanged, listener);
  for (const event of ['mousedown', 'touchstart', 'touchend', 'click', 'keydown']) {
    env.document.addEventListener(event, activate, capture);
  }
  env.document.addEventListener('visibilitychange', visibility, listener);
  env.addEventListener('blur', blur, listener);
  env.addEventListener('focus', focus, listener);

  if (env.document.hidden) {
    blur();
  }

  function stopListening() {
    abort.abort();
    env.clearTimeout(pause);
    env.clearTimeout(recovery);
    env.clearInterval(watch);
  }

  return {
    context,
    gate,
    blocked,
    unlock,
    destroy() {
      stopListening();
      gate.disconnect();

      if (context.state !== 'closed') {
        void context.close().catch(ignore);
      }
    },
  };
}
