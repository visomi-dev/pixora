import type { Container } from 'pixi.js';

import { InjectionToken } from '../di/injector';

export type BeforeRenderCallback = (stage: Container) => void;

export const BeforeRender = new InjectionToken<Set<BeforeRenderCallback>>('Pixora before-render callbacks');
