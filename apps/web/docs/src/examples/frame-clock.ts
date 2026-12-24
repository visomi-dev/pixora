// Keep a single native request while the example can run. Handles stay valid across a hold.
export function gateFrames() {
  const request = window.requestAnimationFrame.bind(window);
  const cancel = window.cancelAnimationFrame.bind(window);
  const callbacks = new Map<number, FrameRequestCallback>();
  let handle = 0;
  let pending = 0;
  let held = true;
  let resumed = true;
  let lastFrame = 0;
  let heldTime = 0;

  function schedule() {
    if (!held && !pending && callbacks.size) {
      pending = request(run);
    }
  }

  function run(time: number) {
    pending = 0;

    // Pixi measures delta from the RAF timestamp. Exclude time frozen by the frame.
    if (resumed && lastFrame) {
      heldTime += Math.max(0, time - lastFrame - 1000 / 60);
    }

    resumed = false;
    lastFrame = time;

    for (const id of [...callbacks.keys()]) {
      const callback = callbacks.get(id);

      callbacks.delete(id);

      try {
        callback?.(time - heldTime);
      } catch (error) {
        window.reportError(error);
      }
    }

    schedule();
  }

  window.requestAnimationFrame = (callback) => {
    callbacks.set(++handle, callback);
    schedule();

    return handle;
  };
  window.cancelAnimationFrame = (id) => {
    callbacks.delete(id);
  };

  return (hold: boolean) => {
    if (hold === held) {
      return;
    }

    held = hold;

    if (held) {
      cancel(pending);
      pending = 0;
    } else {
      resumed = true;
      schedule();
    }
  };
}
