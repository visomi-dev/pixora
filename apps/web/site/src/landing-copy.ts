import type { Locale } from './i18n';

export const installCommand = 'npm install pixora@next pixi.js@^8.24.0';

export const landing = {
  es: {
    docs: 'Documentación',
    play: 'Jugar',
    h1: 'Dibuja con PixiJS. Arma el juego con Pixora.',
    sub: 'Pixora es un framework de TypeScript para juegos web. Cambias una señal y los objetos que la usan se actualizan en pantalla.',
    cta1: 'Crea tu primer juego',
    cta2: 'Juega Lantern Harbor',
    note: 'Código abierto con licencia MIT. La 1.0 está en beta.',
    hint: 'Mueve la nave y toca para disparar',
    sigH: 'Cambia una señal y el juego responde',
    sigP: 'Mueve los controles. El farol lee cada valor y se actualiza solo.',
    styH: 'Escríbelo con funciones o con clases',
    styP: 'Los dos estilos crean el mismo farol, y puedes combinarlos en una misma escena.',
    fn: 'Con una función',
    cl: 'Con una clase',
    boxH: 'Las piezas de un juego, ya resueltas',
    tiles: [
      ['Escenas', 'Pasa de una a otra, o pon la pausa encima sin perder la partida.'],
      ['Controles', 'Lee el teclado, el puntero, los gestos y un gamepad virtual.'],
      ['Interfaz', 'Ancla marcadores y menús a la ventana del juego.'],
      ['Recursos y animación', 'Carga imágenes y fuentes por escena, y anima el valor de una señal.'],
      ['Mundos compartidos', 'Varios jugadores en una sala, con el servidor a cargo de las posiciones.', 'Ejemplo'],
      ['3D', 'Agrega modelos glTF y ánclales etiquetas 2D.', 'Experimental'],
    ],
    agH: 'Tu agente también puede leer la documentación',
    agP: 'Las guías y la API están en texto plano. Copia esta instrucción y dásela a tu agente.',
    prompt:
      'Lee https://pixora.visomi.dev/docs/llms.txt y crea un juego con Pixora: una nave que esquiva faroles de vidrio.',
    copy: 'Copiar',
    copied: 'Copiado',
    stH: 'Instálalo hoy desde npm',
    stP: 'Pixora 1.0 está en beta. No se prevén cambios incompatibles en la API antes de 1.0. Las API de 3D y sonido son experimentales y aún pueden cambiar. Instálalo con PixiJS 8.',
    faq: [
      [
        '¿Necesito saber PixiJS?',
        'Ayuda, porque dibujas con sus gráficos, sprites y textos. Pixora se ocupa de las escenas, el estado y los controles.',
      ],
      [
        '¿Incluye física?',
        'No. Pixora organiza el juego, y tú eliges cómo resolver la física, las colisiones y las reglas.',
      ],
      [
        '¿Ya puedo usarlo en un juego en producción?',
        'Es una beta. Fija la versión exacta de Pixora y prueba tu juego antes de cada actualización.',
      ],
    ],
    seaA: 'Un puerto de noche. Faroles de vidrio bajan hacia el agua y una nave les dispara.',
    stageA: 'Un farol de vidrio que cambia con los controles.',
  },
  en: {
    docs: 'Docs',
    play: 'Play',
    h1: 'Draw with PixiJS. Build the game with Pixora.',
    sub: 'Pixora is a TypeScript framework for web games. Change a signal, and the objects that use it update on screen.',
    cta1: 'Build your first game',
    cta2: 'Play Lantern Harbor',
    note: 'Open source under the MIT license. 1.0 is in beta.',
    hint: 'Move the ship and tap to fire',
    sigH: 'Change a signal and the game responds',
    sigP: 'Move the controls. The lantern reads each value and updates itself.',
    styH: 'Write it with functions or classes',
    styP: 'Both styles create the same lantern, and you can mix them in one scene.',
    fn: 'With a function',
    cl: 'With a class',
    boxH: 'The parts of a game, already solved',
    tiles: [
      ['Scenes', 'Move between them, or put a pause on top without losing the run.'],
      ['Input', 'Read keyboard, pointer, gestures, and a virtual gamepad.'],
      ['Interface', 'Anchor scores and menus to the game window.'],
      ['Assets and motion', 'Load images and fonts per scene, and animate the value of a signal.'],
      ['Shared worlds', 'Several players in one room, with the server in charge of positions.', 'Example'],
      ['3D', 'Add glTF models and 2D labels anchored to them.', 'Experimental'],
    ],
    agH: 'Your agent can read the docs too',
    agP: 'The guides and the API are available as plain text. Copy this prompt and give it to your agent.',
    prompt:
      'Read https://pixora.visomi.dev/docs/llms.txt and build a game with Pixora: a ship that dodges glass lanterns.',
    copy: 'Copy',
    copied: 'Copied',
    stH: 'Install it today from npm',
    stP: 'Pixora 1.0 is in beta. No breaking API changes are planned before 1.0. The experimental 3D and sound APIs can still change. Install it with PixiJS 8.',
    faq: [
      [
        'Do I need to know PixiJS?',
        'It helps, because you draw with its graphics, sprites, and text. Pixora takes care of scenes, state, and input.',
      ],
      [
        'Does it include physics?',
        'No. Pixora organizes the game, and you choose how to handle physics, collisions, and rules.',
      ],
      [
        'Can I use it in a production game yet?',
        'It is a beta. Pin the exact Pixora version and test your game before each update.',
      ],
    ],
    seaA: 'A harbor at night. Glass lanterns drift toward the water and a ship fires at them.',
    stageA: 'A glass lantern that changes with the controls.',
  },
};

export const metadata = {
  es: {
    title: 'Pixora · Framework de TypeScript para juegos con PixiJS',
    description:
      'Dibuja con PixiJS y arma juegos web con Pixora. Cambia una señal y los objetos que la usan se actualizan en pantalla.',
    imageAlt: 'Dibuja con PixiJS. Arma el juego con Pixora. Un puerto de noche.',
  },
  en: {
    title: 'Pixora · TypeScript framework for PixiJS games',
    description:
      'Draw with PixiJS and build web games with Pixora. Change a signal and the objects that use it update on screen.',
    imageAlt: 'Draw with PixiJS. Build the game with Pixora. A harbor at night.',
  },
};

export type LandingCopy = (typeof landing)[Locale];
