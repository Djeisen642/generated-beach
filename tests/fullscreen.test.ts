import { describe, expect, it } from 'vitest';
import { enableTapFullscreen } from '../src/ui/fullscreen';

function fakeDocument(fullscreenEnabled: boolean) {
  const doc = {
    fullscreenEnabled,
    fullscreenElement: null as object | null,
    documentElement: {
      requestFullscreen: async () => { doc.fullscreenElement = doc.documentElement; },
    },
    exitFullscreen: async () => { doc.fullscreenElement = null; },
  };
  return doc;
}

const tap = (surface: EventTarget) => surface.dispatchEvent(new Event('click'));

describe('full screen on tap', () => {
  it('enters on one tap, leaves on the next, and stops once disposed', () => {
    const surface = new EventTarget();
    const doc = fakeDocument(true);
    const dispose = enableTapFullscreen(surface, doc as unknown as Document);

    tap(surface);
    expect(doc.fullscreenElement).toBe(doc.documentElement);
    tap(surface);
    expect(doc.fullscreenElement).toBeNull();
    dispose();
    tap(surface);
    expect(doc.fullscreenElement).toBeNull();
  });

  it('does nothing where the browser offers no full screen', () => {
    const surface = new EventTarget();
    const doc = fakeDocument(false);
    enableTapFullscreen(surface, doc as unknown as Document);

    tap(surface);
    expect(doc.fullscreenElement).toBeNull();
  });
});
