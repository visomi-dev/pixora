export const examples = {
  'first-game': { title: 'First game', paired: true, moving: true },
  signals: { title: 'Signals', logs: true },
  objects: { title: 'Game objects', paired: true },
  'input-and-events': { title: 'Input and events', paired: true, logs: true },
  scenes: { title: 'Scenes and overlays', paired: true },
  layout: { title: 'Layout', paired: true },
  'scroll-list': { title: 'Scroll a list', paired: true },
  'assets-and-tweens': { title: 'Assets and tweens', paired: true, moving: true },
  sound: { title: 'Sound', paired: true },
  'optional-3d': { title: 'Signal Beacon', moving: true },
} as const;

export type Example = keyof typeof examples;
