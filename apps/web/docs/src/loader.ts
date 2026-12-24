/** Resolves when the element can hide without a flash: at once if it has not appeared, or after its minimum time. */
export async function loaderSettled(element: HTMLElement): Promise<void> {
  const [appearance] = element.getAnimations();
  const { delay = 0, localTime } = appearance?.effect?.getComputedTiming() ?? {};

  if (appearance && Number(localTime) > delay) {
    // Hiding or removing the element cancels its animation.
    await appearance.finished.catch(() => undefined);
  }
}
