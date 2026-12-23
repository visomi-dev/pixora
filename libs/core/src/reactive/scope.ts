import { throwCollectedErrors } from './throw-collected-errors';

const context: { active?: Scope } = {};

export function getActiveScope(): Scope | undefined {
  return context.active;
}

export function withoutActiveScope<T>(fn: () => T): T {
  const previous = context.active;

  context.active = undefined;

  try {
    return fn();
  } finally {
    context.active = previous;
  }
}

/**
 * Owns effects, cleanups, and child scopes for a shared lifetime.
 * Dispose a standalone scope when its owner no longer needs it.
 */
export class Scope {
  private readonly children = new Set<Scope>();
  private readonly cleanups = new Set<{ cleanup: () => void }>();

  private parent?: Scope;
  private destroyed = false;

  /** Becomes true before any child or cleanup runs and stays true after disposal. */
  get disposed(): boolean {
    return this.destroyed;
  }

  /**
   * Registers a cleanup and returns a function that unregisters it without running it.
   * If disposal has started, runs the cleanup immediately and returns a no-op.
   */
  onDestroy(cleanup: () => void): () => void {
    if (this.disposed) {
      cleanup();

      return () => {
        // The cleanup already ran.
      };
    }

    const entry = { cleanup };

    this.cleanups.add(entry);

    return () => {
      this.cleanups.delete(entry);
    };
  }

  /** Creates a child owned by this scope. Throws if disposal has started. */
  createChild(): Scope {
    if (this.disposed) {
      throw new Error('Cannot create a child of a disposed Pixora scope.');
    }

    const child = new Scope();

    child.parent = this;
    this.children.add(child);

    return child;
  }

  /**
   * Makes this scope active for the synchronous call to `fn` and returns its result.
   * Restores the previous scope even if `fn` throws. Throws if disposal has started.
   */
  run<T>(fn: () => T): T {
    if (this.disposed) {
      throw new Error('Cannot run in a disposed Pixora scope.');
    }

    const previous = context.active;

    context.active = this;

    try {
      return fn();
    } finally {
      context.active = previous;
    }
  }

  /**
   * Disposes children, then runs cleanups in reverse registration order. Safe to call again.
   * Rethrows a single failure or throws an `AggregateError` after attempting all cleanup.
   */
  dispose(): void {
    if (this.disposed) {
      return;
    }

    this.destroyed = true;
    this.parent?.children.delete(this);
    this.parent = undefined;

    const errors: unknown[] = [];

    for (const child of this.children) {
      try {
        child.dispose();
      } catch (error) {
        errors.push(error);
      }
    }

    for (const entry of [...this.cleanups].reverse()) {
      if (!this.cleanups.delete(entry)) {
        continue;
      }

      try {
        entry.cleanup();
      } catch (error) {
        errors.push(error);
      }
    }

    throwCollectedErrors(errors, 'Pixora scope disposal failed.');
  }
}
