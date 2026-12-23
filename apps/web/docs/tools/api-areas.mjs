export const apiAreas = {
  App: 'createApp App AppOptions AppRendererOptions Viewport ViewportOptions ViewportSize AppTicker version',
  Signals: 'signal computed effect batch untracked Signal ReadonlySignal',
  'Game objects':
    'GameObject GameObjectDisplay defineObject FunctionalObject input InputSignal ContainerObject GraphicsObject SpriteObject TextObject',
  Lifecycle: 'Scope DestroyRef onInit onUpdate onDestroy onPrepare onEnter onPause onResume onExit',
  Scenes: 'Scene defineScene SceneManager',
  'Input and events':
    'Input Keyboard TouchGestures Gesture DeviceMotion MotionPermission injectPointer PointerInteraction PointerDrag PointerSample VirtualGamepad VirtualJoystick VirtualButton GamepadButtonConfig JoystickDirection GamepadButton createEventBus EventBus',
  'Layout and UI':
    'Layout Panel Button Label ButtonState LayoutRootOptions LayoutItemOptions LayoutRoot LayoutItem LayoutSize LayoutAlignment LayoutPadding LayoutRect',
  'Assets and animation': 'asset AssetRegistry AssetManifest tween Tween TweenStep TweenEasing',
  'Dependency injection': 'createInjector Injector InjectionToken inject runInInjectionContext Provider Type',
  '3D': 'View3D Object3D Container3DObject Camera3DObject Mesh3DObject Model3DObject GltfSource',
  Sound: 'provideSound SoundMixer injectSound SoundPlayer SoundPlayback SoundOptions',
};

export const apiRouteAliases = new Map([
  ['classes/VirtualButton', ['Referenced-types/classes/PadButton']],
  ['classes/VirtualJoystick', ['Referenced-types/classes/Stick']],
]);

export const slugify = (name) => name.toLowerCase().replaceAll(/[^a-z0-9]+/g, '-');
