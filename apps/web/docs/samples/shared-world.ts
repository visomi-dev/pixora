import 'pixi.js/unsafe-eval';

import {
  joinSchema,
  type Move,
  moveSchema,
  type Player,
  protocolVersion,
  snapshotSchema,
  socketPath,
  worldHeight,
  worldWidth,
} from '@pixora/shared-protocol';
import { createApp, defineScene, GraphicsObject, onInit, Scene, signal } from 'pixora';
import { io } from 'socket.io-client';

const arrows = new Map<string, Move['direction']>([
  ['ArrowLeft', 'left'],
  ['ArrowRight', 'right'],
  ['ArrowUp', 'up'],
  ['ArrowDown', 'down'],
]);

export async function startSharedWorld(
  mount: HTMLElement,
  status: HTMLElement,
  roomId: string,
  style: 'class' | 'function' = 'class',
) {
  const join = joinSchema.parse({ version: protocolVersion, roomId });

  function activate(host: Scene): void {
    const socket = io({ path: socketPath, transports: ['websocket'], autoConnect: false });
    const markers = new Map<string, ReturnType<typeof addMarker>>();
    const input = new AbortController();
    let sequence = 0;

    const addMarker = (player: Player) => {
      const x = signal(player.x);
      const y = signal(player.y);
      const own = player.id === socket.id;
      const marker = host.add(GraphicsObject, {
        inputs: { x, y, draw: (g) => g.circle(0, 0, 7).fill(own ? 0xffd583 : 0x78dbdf) },
      });
      const label = document.createElement('li');

      label.dataset['player'] = own ? 'you' : 'other';
      status.append(label);

      return { marker, label, x, y, own };
    };

    const update = (players: Player[]) => {
      const active = new Set(players.map(({ id }) => id));

      for (const [id, { marker, label }] of markers) {
        if (!active.has(id)) {
          marker.destroy();
          label.remove();
          markers.delete(id);
        }
      }

      for (const player of players) {
        const view = markers.get(player.id) ?? addMarker(player);

        markers.set(player.id, view);
        view.x.value = player.x;
        view.y.value = player.y;
        view.label.textContent = `${view.own ? 'You' : 'Other player'} at ${player.x}, ${player.y}`;
      }
    };

    socket.on('connect', () => {
      sequence = 0;
      mount.dataset['connection'] = 'joining';
      socket.emit('join', join);
    });
    socket.on('snapshot', (payload: unknown) => {
      const snapshot = snapshotSchema.safeParse(payload);

      if (!snapshot.success || snapshot.data.roomId !== roomId) {
        return;
      }

      if (mount.dataset['connection'] !== 'connected') {
        mount.dataset['connection'] = 'connected';
      }

      update(snapshot.data.players);
    });
    socket.on('disconnect', () => {
      mount.dataset['connection'] = 'disconnected';
      update([]);
    });
    mount.addEventListener(
      'keydown',
      (event) => {
        const direction = arrows.get(event.key);

        if (!direction || !socket.connected) {
          return;
        }

        event.preventDefault();

        const move = moveSchema.parse({ ...join, sequence: sequence++, direction });

        socket.emit('move', move);
      },
      { signal: input.signal },
    );
    host.scope.onDestroy(() => {
      input.abort();
      socket.removeAllListeners();
      socket.disconnect();
      status.replaceChildren();
    });
    socket.connect();
  }

  class World extends Scene {
    override onInit(): void {
      activate(this);
    }
  }

  const WorldFn = defineScene((host) => {
    onInit(() => activate(host));
  });

  const app = await createApp<{ world: undefined }>({
    mount,
    viewport: { mode: 'fit', width: worldWidth, height: worldHeight },
    renderer: { preference: 'webgl', background: 0x152b36 },
  });

  try {
    app.scenes.register('world', style === 'class' ? World : WorldFn);

    await app.scenes.goTo('world');

    return app;
  } catch (error) {
    app.destroy();

    throw error;
  }
}
