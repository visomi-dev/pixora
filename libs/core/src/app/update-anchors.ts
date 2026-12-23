import type { Container } from 'pixi.js';

import { InjectionToken } from '../di/injector';

export type AnchorUpdate = (stage: Container) => void;

export const UpdateAnchors = new InjectionToken<Set<AnchorUpdate>>('Pixora anchor updates');
