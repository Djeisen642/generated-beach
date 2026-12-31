// Start sharp, and give up resolution only if the device can't keep up.
const SLOW_FRAME_MS = 1000 / 40;
const STEP = 0.25;

export function nextPixelRatio(current: number, averageFrameMs: number): number {
  if (averageFrameMs <= SLOW_FRAME_MS) return current;
  return Math.max(1, current - STEP);
}

/** Calls onWindow with the average frame time once per window of frames. */
export function createFrameMeter(
  onWindow: (averageFrameMs: number) => void,
  framesPerWindow = 90,
): (frameSeconds: number) => void {
  let frames = 0;
  let total = 0;
  return (frameSeconds) => {
    // A long gap means the tab was hidden or stalled, not that drawing is slow.
    if (frameSeconds <= 0 || frameSeconds > 0.25) return;
    frames += 1;
    total += frameSeconds * 1000;
    if (frames < framesPerWindow) return;
    onWindow(total / frames);
    frames = 0;
    total = 0;
  };
}
