function safeEdge(point, start, size) {
  return Math.max(0, Math.min(size, point - start));
}

// Returns the viewport's safe interval in canvas-relative coordinates.
export function safeInterval(start, size, low, high, interval) {
  interval.start = safeEdge(low, start, size);
  interval.size = Math.max(0, safeEdge(high, start, size) - interval.start);
}

/** Measures CSS geometry and safe-area insets for the app's viewport. */
export function createSurface(canvas, signal) {
  const view = canvas.ownerDocument.defaultView;
  const probe = canvas.ownerDocument.createElement('div');

  probe.style.cssText = [
    'position:fixed;inset:0 auto auto 0;width:0;height:0;box-sizing:content-box;visibility:hidden;pointer-events:none',
    'padding:env(safe-area-inset-top, 0px) env(safe-area-inset-right, 0px) env(safe-area-inset-bottom, 0px) env(safe-area-inset-left, 0px)',
  ].join(';');
  canvas.ownerDocument.documentElement.append(probe);

  let left = 0;
  let top = 0;
  let right = 0;
  let bottom = 0;
  const interval = { start: 0, size: 0 };

  function measureInsets() {
    const style = view.getComputedStyle(probe);

    left = Number.parseFloat(style.paddingLeft) || 0;
    right = Number.parseFloat(style.paddingRight) || 0;
    top = Number.parseFloat(style.paddingTop) || 0;
    bottom = Number.parseFloat(style.paddingBottom) || 0;
  }

  measureInsets();
  const observer = new ResizeObserver(measureInsets);

  observer.observe(probe, { box: 'border-box' });
  view.addEventListener('resize', measureInsets, { signal });
  view.screen.orientation?.addEventListener('change', measureInsets, { signal });

  return {
    left: 0,
    top: 0,
    width: 0,
    height: 0,
    safeX: 0,
    safeY: 0,
    safeWidth: 0,
    safeHeight: 0,
    sample() {
      const bounds = canvas.getBoundingClientRect();

      this.left = bounds.left;
      this.top = bounds.top;
      this.width = bounds.width;
      this.height = bounds.height;

      if (left || right || top || bottom) {
        safeInterval(bounds.left, bounds.width, left, view.innerWidth - right, interval);
        this.safeX = interval.start;
        this.safeWidth = interval.size;
        safeInterval(bounds.top, bounds.height, top, view.innerHeight - bottom, interval);
        this.safeY = interval.start;
        this.safeHeight = interval.size;

        return;
      }

      this.safeX = 0;
      this.safeY = 0;
      this.safeWidth = bounds.width;
      this.safeHeight = bounds.height;
    },
    destroy() {
      observer.disconnect();
      probe.remove();
    },
  };
}
