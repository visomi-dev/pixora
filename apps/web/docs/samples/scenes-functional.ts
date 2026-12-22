import { type App, defineScene, onInit, TextObject } from 'pixora';

type Screens = { play: { wave: number }; pause: undefined };

const Play = defineScene<Screens['play']>((host) => {
  onInit(() => {
    host.add(TextObject, { inputs: { text: `Wave ${host.payload.wave}` } });
  });
});

const Pause = defineScene((host) => {
  onInit(() => {
    host.add(TextObject, { inputs: { y: 32, text: 'Paused' } });
  });
});

export async function start(app: App<Screens>) {
  app.scenes.register('play', Play);
  app.scenes.register('pause', Pause);

  await app.scenes.goTo('play', { wave: 1 });
}

export async function pause(app: App<Screens>) {
  await app.scenes.push('pause', undefined, { modal: true });
}

export async function resume(app: App<Screens>) {
  await app.scenes.pop();
}
