import { InjectionToken } from 'injection-js';

import type { Scope } from '../reactive/scope.js';

/** Registers cleanup with the scope that owns the requesting object or service. */
export const DestroyRef = new InjectionToken<Pick<Scope, 'onDestroy'>>('Pixora DestroyRef');
