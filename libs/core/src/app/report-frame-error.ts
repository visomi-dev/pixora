export function reportFrameError(error: unknown): void {
  console.error('Pixora frame error', error);
}

export function runFrameStep(step: () => void): void {
  try {
    step();
  } catch (error) {
    reportFrameError(error);
  }
}
