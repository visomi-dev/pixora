// USB keyboard usages shared with SDL scancodes and Odin Key_Code.
const keyCodes = new Map(
  [
    [
      4,
      'KeyA KeyB KeyC KeyD KeyE KeyF KeyG KeyH KeyI KeyJ KeyK KeyL KeyM KeyN KeyO KeyP KeyQ KeyR KeyS KeyT KeyU KeyV KeyW KeyX KeyY KeyZ',
    ],
    [30, 'Digit1 Digit2 Digit3 Digit4 Digit5 Digit6 Digit7 Digit8 Digit9 Digit0'],
    [
      40,
      'Enter Escape Backspace Tab Space Minus Equal BracketLeft BracketRight Backslash IntlHash Semicolon Quote Backquote Comma Period Slash CapsLock',
    ],
    [
      58,
      'F1 F2 F3 F4 F5 F6 F7 F8 F9 F10 F11 F12 PrintScreen ScrollLock Pause Insert Home PageUp Delete End PageDown ArrowRight ArrowLeft ArrowDown ArrowUp',
    ],
    [
      83,
      'NumLock NumpadDivide NumpadMultiply NumpadSubtract NumpadAdd NumpadEnter Numpad1 Numpad2 Numpad3 Numpad4 Numpad5 Numpad6 Numpad7 Numpad8 Numpad9 Numpad0 NumpadDecimal IntlBackslash ContextMenu Power NumpadEqual',
    ],
    [104, 'F13 F14 F15 F16 F17 F18 F19 F20 F21 F22 F23 F24 Open Help Select'],
    [121, 'Again Undo Cut Copy Paste Find AudioVolumeMute AudioVolumeUp AudioVolumeDown'],
    [133, 'NumpadComma'],
    [135, 'IntlRo KanaMode IntlYen Convert NonConvert'],
    [144, 'Lang1 Lang2 Lang3 Lang4 Lang5'],
    [224, 'ControlLeft ShiftLeft AltLeft MetaLeft ControlRight ShiftRight AltRight MetaRight'],
  ].flatMap(([start, codes]) => codes.split(' ').map((code, index) => [code, start + index])),
);
const scrollKeys = new Set(['ArrowLeft', 'ArrowRight', 'ArrowDown', 'ArrowUp', 'Space']);
const regionKeys = new Set(['Space', 'PageUp', 'PageDown', 'Home', 'End']);
const repeatScrollKeys = new Set(['ArrowUp', 'ArrowDown', ...regionKeys]);
const buttonKeys = new Set(['Enter', 'NumpadEnter', ' ', 'Space', 'Spacebar', 'Tab']);
const pointerDevices = new Map([
  ['mouse', 1],
  ['touch', 2],
  ['pen', 3],
]);

/** Captures native events into a reusable numeric buffer consumed by the WASM host. */
export function createInput(canvas, buttons, { signal, shareButtonKeys, surface, controls, previewWheel }) {
  const view = canvas.ownerDocument.defaultView;
  const document = canvas.ownerDocument;
  const listeners = { signal };
  const captured = new Set();
  const focusOptions = { preventScroll: true };
  const samples = [];
  const touchAction = canvas.style.touchAction;

  canvas.style.touchAction = 'none';
  signal.addEventListener(
    'abort',
    () => {
      canvas.style.touchAction = touchAction;
    },
    { once: true },
  );
  const width = 9;
  let end = 0;
  let head = 0;

  function queue(kind, phase, id = 0) {
    const start = end;

    samples[start] = kind;
    samples[start + 1] = phase;
    samples[start + 2] = id;
    end += width;

    return start;
  }

  function consume(words, offset) {
    if (head === end) {
      head = end = 0;

      return false;
    }

    for (let field = 0; field < width; field++) {
      words[offset + field] = samples[head + field] ?? 0;
    }
    head += width;

    return true;
  }

  function isButton(target) {
    return (
      Boolean(controls?.entry(target) && !target.disabled) ||
      (shareButtonKeys && buttons.includes(target) && !target.hidden && !target.disabled)
    );
  }

  function acceptsKeys(event) {
    return !document.hidden && !canvas.isContentEditable && !event.isComposing;
  }

  function usesNativeKeys(event, down) {
    if (!isButton(event.target)) {
      return false;
    }

    const control = controls?.entry(event.target);
    const activation = buttonKeys.has(event.code) || buttonKeys.has(event.key);

    if (control?.region ? event.code !== 'Tab' : !activation) {
      return false;
    }

    if (down && event.repeat && (event.code !== 'Tab' || control)) {
      event.preventDefault();
    }

    return down || Boolean(control);
  }

  function keyEvent(event) {
    if (!acceptsKeys(event)) {
      return;
    }

    const code = keyCodes.get(event.code);
    const down = event.type === 'keydown';

    if (code === undefined || (event.target !== canvas && !isButton(event.target))) {
      return;
    }

    if (usesNativeKeys(event, down)) {
      return;
    }

    const flags = keyModifiers(event);
    const region = controls?.entry(event.target)?.region;
    const scrollKey = flags === 0 && scrollKeys.has(event.code);
    const regionKey = region && regionKeys.has(event.code);

    if (down && (scrollKey || regionKey)) {
      event.preventDefault();
    }

    if (event.repeat && !repeatScrollKeys.has(event.code)) {
      return;
    }

    const start = queue(1, Number(down), code);

    samples[start + 3] = flags;
    samples[start + 4] = Number(Boolean(event.repeat));
  }

  function capture(event) {
    if (event.button !== 0 || document.hidden) {
      return false;
    }

    canvas.focus(focusOptions);

    // Synthetic pointer events may have no browser-owned contact to capture.
    if (event.isTrusted) {
      canvas.setPointerCapture(event.pointerId);
      captured.add(event.pointerId);
    }

    return true;
  }

  function pointerEvent(event, phase) {
    const id = event.pointerId;

    if (phase === 0 && !capture(event)) {
      return;
    }

    if (phase === 2 && event.button !== 0) {
      return;
    }

    if (phase === 2 || phase === 3) {
      captured.delete(id);
    } else if (phase === 5 && !captured.delete(id)) {
      return;
    }

    const start = queue(2, phase === 5 ? 3 : phase, id);

    samples[start + 3] = event.clientX - surface.left;
    samples[start + 4] = event.clientY - surface.top;
    samples[start + 5] = pointerDevices.get(event.pointerType) ?? 0;
    samples[start + 6] = event.timeStamp;
    samples[start + 7] = surface.width;
    samples[start + 8] = surface.height;
  }

  function reset() {
    for (const id of captured) {
      if (canvas.hasPointerCapture(id)) {
        canvas.releasePointerCapture(id);
      }
    }
    captured.clear();
    queue(3);
  }

  for (const [phase, type] of [
    'pointerdown',
    'pointermove',
    'pointerup',
    'pointercancel',
    'pointerleave',
    'lostpointercapture',
  ].entries()) {
    canvas.addEventListener(type, (event) => pointerEvent(event, phase), listeners);
  }

  view.addEventListener('keydown', keyEvent, listeners);
  view.addEventListener('keyup', keyEvent, listeners);
  view.addEventListener('blur', reset, listeners);
  view.addEventListener(
    'focusout',
    (event) => {
      if (event.target !== canvas && !buttons.includes(event.target) && !controls?.entry(event.target)) {
        return;
      }

      if (event.relatedTarget !== canvas && !isButton(event.relatedTarget)) {
        reset();
      }
    },
    listeners,
  );

  function queueControl(phase, id) {
    const start = queue(7, phase, Number(id & 0xffffffffn));

    samples[start + 3] = Number(id >> 32n);
  }

  function wheelEvent(event) {
    surface.sample?.();
    const pages = event.deltaMode === 2;
    const start = queue(6, Number(pages), Number(event.ctrlKey));
    const units = event.deltaMode === 1 ? 16 : 1;
    const x = event.clientX - surface.left;
    const y = event.clientY - surface.top;
    const delta = event.deltaY * units;

    if (wheelIsVertical(event) && previewWheel?.(x, y, delta, pages)) {
      event.preventDefault();
    }

    samples[start + 3] = x;
    samples[start + 4] = y;
    samples[start + 5] = event.deltaX * units;
    samples[start + 6] = delta;
    samples[start + 7] = surface.width;
    samples[start + 8] = surface.height;
  }

  canvas.addEventListener('wheel', wheelEvent, { signal, passive: false });

  const motion = createMotion(view, queue, samples, signal);

  return { consume, reset, queueControl, ...motion };
}

function wheelIsVertical(event) {
  return !event.ctrlKey && Math.abs(event.deltaY) > Math.abs(event.deltaX) && Number.isFinite(event.deltaY);
}

function keyModifiers(event) {
  return (
    Number(event.altKey) | (Number(event.ctrlKey) << 1) | (Number(event.metaKey) << 2) | (Number(event.shiftKey) << 3)
  );
}

function createMotion(view, queue, samples, signal) {
  const sensors = [view.DeviceMotionEvent, view.DeviceOrientationEvent].filter(Boolean);
  const requests = sensors.filter((sensor) => typeof sensor.requestPermission === 'function');
  const supported = requests.length > 0 ? 1 : 2;
  let permission = sensors.length === 0 ? 0 : supported;
  let pending;
  let session;

  queue(5, permission);

  async function request() {
    try {
      const results = await Promise.all(requests.map(async (sensor) => sensor.requestPermission()));

      return results.every((result) => result === 'granted');
    } catch {
      return false;
    }
  }

  function requestMotionPermission() {
    if (signal.aborted || permission === 0 || permission === 2) {
      return Promise.resolve(!signal.aborted && permission === 2);
    }

    // Invoke the native permission method in the caller's user gesture.
    pending ??= request()
      .then((granted) => {
        if (signal.aborted) {
          return false;
        }

        permission = granted ? 2 : 3;
        queue(5, permission);

        return granted;
      })
      .finally(() => {
        pending = undefined;
      });

    return pending;
  }

  function vector(kind, x, y, z) {
    const start = queue(4, kind, session);

    samples[start + 3] = x ?? NaN;
    samples[start + 4] = y ?? NaN;
    samples[start + 5] = z ?? NaN;
  }

  function motion({ acceleration, accelerationIncludingGravity, rotationRate }) {
    vector(0, acceleration?.x, acceleration?.y, acceleration?.z);
    vector(1, accelerationIncludingGravity?.x, accelerationIncludingGravity?.y, accelerationIncludingGravity?.z);
    vector(2, rotationRate?.alpha, rotationRate?.beta, rotationRate?.gamma);
  }

  function orientation({ alpha, beta, gamma }) {
    vector(3, alpha, beta, gamma);
  }

  function syncMotion(active, generation) {
    if (active && permission === 2) {
      if (session === undefined) {
        view.addEventListener('devicemotion', motion, { signal });
        view.addEventListener('deviceorientation', orientation, { signal });
      }

      session = generation;
    } else if (session !== undefined) {
      view.removeEventListener('devicemotion', motion);
      view.removeEventListener('deviceorientation', orientation);
      session = undefined;
    }
  }

  return { requestMotionPermission, syncMotion };
}
