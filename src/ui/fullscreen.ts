/** Tap or click the beach to fill the screen, and again to leave. */
export function enableTapFullscreen(
  surface: EventTarget,
  doc: Document = document,
): () => void {
  const toggle = (): void => {
    if (!doc.fullscreenEnabled) return; // iPhone Safari has no element full screen
    const change = doc.fullscreenElement
      ? doc.exitFullscreen()
      : doc.documentElement.requestFullscreen({ navigationUI: "hide" });
    change.catch((error) => console.warn("[generated-beach] Full screen was refused.", error));
  };
  surface.addEventListener("click", toggle);
  return () => surface.removeEventListener("click", toggle);
}
