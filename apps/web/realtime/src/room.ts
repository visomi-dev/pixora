import {
  maxPlayers,
  type Move,
  type Player,
  protocolVersion,
  type Snapshot,
  worldHeight,
  worldWidth,
} from '@pixora/shared-protocol';

type Participant = {
  state: Player;
  sequence: number;
  direction?: Move['direction'];
};

const step = 8;
const vectors = { left: [-step, 0], right: [step, 0], up: [0, -step], down: [0, step] } as const;

export class Room {
  private readonly participants = new Map<string, Player>();
  private readonly active = new Map<string, Participant>();

  private tick = 0;
  private peakPlayers = 0;

  constructor(
    readonly roomId: string,
    readonly matchId: string,
  ) {}

  get empty() {
    return this.active.size === 0;
  }

  join(id: string) {
    const existing = this.participants.get(id);

    if (!existing && this.participants.size >= maxPlayers) {
      return false;
    }

    const offset = this.participants.size % 8;
    const state = existing ?? { id, x: 48 + offset * 30, y: 90, distance: 0 };

    this.participants.set(id, state);
    this.active.set(id, { state, sequence: -1 });
    this.peakPlayers = Math.max(this.peakPlayers, this.active.size);

    return true;
  }

  move(id: string, move: Move) {
    const player = this.active.get(id);

    if (!player || move.sequence <= player.sequence) {
      return;
    }

    player.sequence = move.sequence;
    player.direction = move.direction;
  }

  leave(id: string) {
    this.active.delete(id);
  }

  advance(): Snapshot {
    this.tick += 1;

    for (const player of this.active.values()) {
      if (player.direction) {
        const { state } = player;
        const [dx, dy] = vectors[player.direction];
        const x = Math.min(worldWidth - 8, Math.max(8, state.x + dx));
        const y = Math.min(worldHeight - 8, Math.max(8, state.y + dy));

        player.state = { ...state, x, y, distance: state.distance + Math.abs(x - state.x) + Math.abs(y - state.y) };
        this.participants.set(state.id, player.state);
        delete player.direction;
      }
    }

    return this.snapshot(Array.from(this.active.values(), ({ state }) => state));
  }

  close() {
    return { ...this.snapshot([...this.participants.values()]), peakPlayers: this.peakPlayers };
  }

  private snapshot(players: Player[]): Snapshot {
    return { version: protocolVersion, roomId: this.roomId, matchId: this.matchId, tick: this.tick, players };
  }
}
