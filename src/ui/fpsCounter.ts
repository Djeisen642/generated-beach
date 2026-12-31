import { createFrameMeter } from "../scene/pixelRatio";

/** Frame rate and drawing resolution in the corner, for `?fps`. */
export function createFpsCounter(
  overlay: HTMLElement,
  pixelRatio: () => number,
): (frameSeconds: number) => void {
  const label = overlay.appendChild(overlay.ownerDocument.createElement("p"));
  label.style.cssText =
    "position:absolute;top:8px;left:8px;padding:2px 6px;font:14px monospace;color:#fff;background:rgb(0 0 0 / 55%)";
  return createFrameMeter((averageFrameMs) => {
    label.textContent = `${Math.round(1000 / averageFrameMs)} fps at ${pixelRatio()}x`;
  }, 30);
}
