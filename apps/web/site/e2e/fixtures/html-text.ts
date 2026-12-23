import { ContainerObject, createApp, HTMLText, Scene } from 'pixora';

class HtmlLabel extends ContainerObject {
  readonly label = this.display.addChild(
    new HTMLText({ text: '<span style="color: red">BEFORE</span>', style: { fontFamily: 'sans-serif', fontSize: 40 } }),
  );
}

const mount = document.querySelector<HTMLElement>('main');

if (!mount) {
  throw new Error('Missing canvas mount.');
}

const app = await createApp<{ quiet: undefined }>({ mount, renderer: { preference: 'webgl' } });

class QuietScene extends Scene {
  override onInit(): void {
    let label: HtmlLabel | undefined;

    document.querySelector('#add')?.addEventListener('click', () => {
      label = this.add(HtmlLabel);
    });
    document.querySelector('#change')?.addEventListener('click', () => {
      if (!label) {
        return;
      }

      label.label.text = '<span style="color: lime">AFTER</span>';
      app.requestRender();
    });
  }
}

app.scenes.register('quiet', QuietScene);

await app.scenes.goTo('quiet');

document.querySelectorAll('button').forEach((button) => {
  button.disabled = false;
});
