// src/main.ts
import { startGame } from './app/game';

try {
  const mount = document.getElementById('game');

  if (!mount) {
    throw new Error('Missing #game mount.');
  }

  await startGame(mount);
} catch (error) {
  console.error('The game could not start.', error);
}
