import assert from 'node:assert/strict';

export const apiAreas = {
  App: {
    introduction: 'Start the game, size its viewport, and pick a renderer.',
    exports:
      'createApp App AppOptions AppRendererOptions Viewport ViewportOptions ViewportSize RenderRequest AppTicker version',
  },
  Signals: {
    introduction: 'Hold state and react when it changes.',
    exports: 'signal computed effect batch untracked Signal ReadonlySignal',
  },
  'Game objects': {
    introduction: 'Things on screen, their inputs, and what they own.',
    exports:
      'GameObject GameObjectDisplay defineObject FunctionalObject input InputSignal ContainerObject GraphicsObject SpriteObject TextObject',
  },
  Lifecycle: {
    introduction: 'Run code when an object or scene starts, updates, or ends.',
    exports: 'Scope DestroyRef onInit onUpdate onDestroy onPrepare onEnter onPause onResume onExit',
  },
  Scenes: {
    introduction: 'Screens, overlays, and moving between them.',
    exports: 'Scene defineScene SceneManager',
  },
  'Input and events': {
    introduction: 'Keyboard, pointer, touch, motion, and typed messages.',
    exports:
      'Input Keyboard TouchGestures Gesture DeviceMotion MotionPermission injectPointer PointerInteraction PointerDrag PointerSample VirtualGamepad VirtualJoystick VirtualButton GamepadButtonConfig JoystickDirection GamepadButton createEventBus EventBus',
  },
  'Layout and UI': {
    introduction: 'Place HUDs and menus, and draw simple controls.',
    exports:
      'Layout Panel PanelArt Button Label ScrollList ButtonState LayoutRootOptions LayoutItemOptions LayoutRoot LayoutItem LayoutSize LayoutAlignment LayoutPadding LayoutRect',
  },
  'Assets and animation': {
    introduction: 'Load textures and fonts, and animate values.',
    exports: 'asset AssetRegistry AssetManifest tween Tween TweenStep TweenEasing',
  },
  'Dependency injection': {
    introduction: 'Share services across the app and each scene.',
    exports: 'createInjector Injector InjectionToken inject runInInjectionContext Provider Type',
  },
  '3D': {
    introduction: 'Experimental. Import these from pixora/3d.',
    exports: 'View3D Object3D Container3DObject Camera3DObject Mesh3DObject Model3DObject GltfSource',
  },
  Sound: {
    introduction: 'Experimental. Play effects and music. Import these from pixora/sound.',
    exports: 'provideSound SoundMixer injectSound SoundPlayer SoundPlayback SoundOptions',
  },
};

export function requireAreaIntroduction(name, introduction) {
  assert.ok(typeof introduction === 'string' && introduction.trim(), `${name} is missing an API area introduction`);

  return introduction;
}

export const apiRouteAliases = new Map([
  ['classes/VirtualButton', ['Referenced-types/classes/PadButton']],
  ['classes/VirtualJoystick', ['Referenced-types/classes/Stick']],
]);

export const slugify = (name) => name.toLowerCase().replaceAll(/[^a-z0-9]+/g, '-');
