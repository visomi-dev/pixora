export const locales = ['en', 'es'] as const;

export type Locale = (typeof locales)[number];

const en = {
  navigation: 'Main navigation',
  language: 'Language',
  skip: 'Skip to content',
  docs: 'Docs',
  play: 'Play',
  agentIndex: 'Documentation index for agents',
  home: {
    title: 'Pixora · Build web games with PixiJS',
    description: 'A TypeScript library for building PixiJS games with signals, game objects, scenes, and input.',
    heading: 'Build web games with PixiJS',
    intro:
      'Pixora is a TypeScript library for composing games from signal-driven objects. Use PixiJS to render your world and Pixora to give it scenes, input, and state that updates the objects that depend on it.',
    firstGame: 'Build your first game',
    playHarbor: 'Play Lantern Harbor',
    install: 'Install with pnpm',
    alpha: 'For the 1.0 alpha API covered in the docs, use the',
    alphaEnd: ' tag.',
    harborAlt: 'A lighthouse overlooking a moonlit harbor',
    harborDescription: 'Defend a harbor through three waves in a playable example of Pixora scenes, input, and UI.',
    features: 'Compose your game',
    signals: 'Signals and objects',
    signalsDescription:
      'Bind state to PixiJS displays. Let objects own their children and clean up their subscriptions when they leave a scene.',
    layout: 'Layout and input',
    layoutDescription:
      'Anchor menus and HUD elements to the viewport. Read keyboard, pointer, and touch input within a scene.',
    optional3d: 'Optional 3D',
    modelIntro: 'Use the experimental',
    modelEnd: 'entry to load glTF models and anchor 2D labels to points in 3D.',
    agentDocs: 'Agent-friendly docs',
    guideIntro: 'Find runnable guides and the API reference in',
    guideLink: 'the docs',
    guideMiddle: ', or start from the',
    indexLink: 'plain-text index',
  },
  notFound: {
    title: 'Page not found · Pixora',
    description: 'The requested Pixora page could not be found.',
    heading: 'Page not found',
    detail: 'Check the address or return to the Pixora website.',
    back: 'Back to Pixora',
  },
};

export const messages = {
  en,
  es: {
    navigation: 'Navegación principal',
    language: 'Idioma',
    skip: 'Saltar al contenido',
    docs: 'Documentación',
    play: 'Jugar',
    agentIndex: 'Índice de documentación para agentes',
    home: {
      title: 'Pixora · Crea juegos web con PixiJS',
      description: 'Una biblioteca de TypeScript para crear juegos con PixiJS, señales, objetos, escenas y controles.',
      heading: 'Crea juegos web con PixiJS',
      intro:
        'Pixora es una biblioteca de TypeScript para crear juegos con objetos que reaccionan a señales. Usa PixiJS para renderizar el mundo y Pixora para darle escenas, controles y un estado que actualiza los objetos que dependen de él.',
      firstGame: 'Crea tu primer juego',
      playHarbor: 'Juega a Lantern Harbor',
      install: 'Instala con pnpm',
      alpha: 'Para usar la API alfa de la versión 1.0 que explica la documentación, elige la etiqueta',
      alphaEnd: '.',
      harborAlt: 'Un faro sobre un puerto iluminado por la luna',
      harborDescription:
        'Defiende un puerto durante tres oleadas en un ejemplo jugable de las escenas, los controles y la interfaz de Pixora.',
      features: 'Construye tu juego',
      signals: 'Señales y objetos',
      signalsDescription:
        'Vincula el estado con los elementos visuales de PixiJS. Cada objeto puede gestionar sus hijos y cancelar sus suscripciones al salir de una escena.',
      layout: 'Diseño y controles',
      layoutDescription:
        'Ancla los menús y los indicadores a la ventana del juego. Detecta las acciones del teclado, el puntero y la pantalla táctil dentro de una escena.',
      optional3d: '3D opcional',
      modelIntro: 'Usa el módulo experimental',
      modelEnd: 'para cargar modelos glTF y anclar etiquetas 2D a puntos en el espacio 3D.',
      agentDocs: 'Documentación para agentes',
      guideIntro: 'Encuentra guías con ejemplos que puedes ejecutar y la referencia de la API en',
      guideLink: 'la documentación',
      guideMiddle: ', o empieza por el',
      indexLink: 'índice en texto plano',
    },
    notFound: {
      title: 'Página no encontrada · Pixora',
      description: 'No encontramos la página de Pixora que solicitaste.',
      heading: 'Página no encontrada',
      detail: 'Revisa la dirección o vuelve al sitio de Pixora.',
      back: 'Volver a Pixora',
    },
  },
} satisfies Record<Locale, typeof en>;

export const languageNames: Record<Locale, string> = { en: 'English', es: 'Español' };

export function isLocale(value: string | undefined): value is Locale {
  return value === 'en' || value === 'es';
}
