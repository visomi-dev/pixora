/** Mirrors the game's latest control snapshot using a stable native element for each control ID. */
export function createControls(canvas, signal, queue) {
  const document = canvas.ownerDocument;
  const elements = new Map();
  const entries = new WeakMap();
  const focusOptions = { preventScroll: true };
  let layer;
  let next;
  let generation = 0;

  function ensureLayer() {
    if (layer) {
      return;
    }

    layer = document.createElement('div');
    layer.className = 'pixora-controls';
    layer.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:1';

    const style = document.createElement('style');

    style.textContent = `
      :where(.pixora-controls > button) {
        outline: none;
      }
      :where(.pixora-controls > [role="group"]:focus) {
        outline: 2px solid white;
        box-shadow: 0 0 0 4px #111;
      }
    `;
    layer.append(style);
    canvas.after(layer);

    for (const [phase, type] of ['focusin', 'focusout', 'click'].entries()) {
      layer.addEventListener(
        type,
        (event) => {
          const entry = entries.get(event.target);

          if (entry && !entry.element.disabled && (phase !== 2 || !entry.region)) {
            queue(phase, entry.id);
          }
        },
        { signal },
      );
    }
    signal.addEventListener('abort', () => layer.remove(), { once: true });
  }

  function add(id, region) {
    ensureLayer();
    const element = document.createElement(region ? 'div' : 'button');

    if (region) {
      element.setAttribute('role', 'group');
      element.tabIndex = 0;
    } else {
      element.type = 'button';
    }

    element.style.cssText =
      'position:absolute;pointer-events:none;appearance:none;background:transparent;border:0;margin:0;padding:0';
    const entry = { id, element, region, generation };

    elements.set(id, entry);
    entries.set(element, entry);

    return entry;
  }

  function begin() {
    generation++;
    next = layer?.firstElementChild?.nextElementSibling ?? null;
  }

  function place(entry, name, disabled, bounds) {
    const { element } = entry;

    if (element.getAttribute('aria-label') !== name) {
      element.setAttribute('aria-label', name);
    }

    if (!entry.region && element.disabled !== disabled) {
      if (disabled && document.activeElement === element) {
        canvas.focus(focusOptions);
      }

      element.disabled = disabled;
    }

    element.style.left = `${bounds[0]}px`;
    element.style.top = `${bounds[1]}px`;
    element.style.width = `${bounds[2]}px`;
    element.style.height = `${bounds[3]}px`;

    if (element !== next) {
      const focused = document.activeElement === element;

      layer.insertBefore(element, next);

      if (focused) {
        element.focus(focusOptions);
      }
    }

    next = element.nextElementSibling;
    entry.generation = generation;
  }

  function end() {
    for (const [id, entry] of elements) {
      if (entry.generation === generation) {
        continue;
      }

      if (document.activeElement === entry.element) {
        canvas.focus(focusOptions);
      }

      entry.element.remove();
      elements.delete(id);
    }
  }

  return {
    begin,
    end,
    put(id, name, flags, bounds) {
      place(elements.get(id) ?? add(id, Boolean(flags & 2)), name, Boolean(flags & 1), bounds);
    },
    entry: (target) => entries.get(target),
  };
}
