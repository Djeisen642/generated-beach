import type { AudioState } from '../types';

export interface OverlayHandle {
  readonly dispose: () => void;
}

const ICON_MUTED = `<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon><line x1="23" y1="9" x2="17" y2="15"></line><line x1="17" y1="9" x2="23" y2="15"></line></svg>`;
const ICON_ACTIVE = `<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon><path d="M15.54 8.46a5 5 0 0 1 0 7.07"></path><path d="M19.07 4.93a10 10 0 0 1 0 14.14"></path></svg>`;

export function createOverlay(
  container: HTMLElement,
  initialState: AudioState,
  onToggle: () => void,
): OverlayHandle {
  if (initialState === 'unsupported') {
    return { dispose: () => {} };
  }

  const btn = document.createElement('button');
  btn.className = 'audio-toggle';
  btn.setAttribute('aria-pressed', 'false');
  btn.setAttribute('aria-label', 'Play ocean audio');
  btn.innerHTML = ICON_MUTED;
  btn.style.cssText = `
    position: fixed;
    bottom: max(16px, env(safe-area-inset-bottom, 0px) + 12px);
    right: max(16px, env(safe-area-inset-right, 0px) + 12px);
    width: 44px; height: 44px;
    display: flex; align-items: center; justify-content: center;
    background: rgba(0,0,0,0.38);
    backdrop-filter: blur(8px);
    border: 1px solid rgba(255,255,255,0.18);
    border-radius: 50%;
    color: rgba(255,255,255,0.88);
    cursor: pointer;
    pointer-events: all;
    transition: background 0.2s, color 0.2s;
    z-index: 10;
  `;

  btn.addEventListener('mouseenter', () => { btn.style.background = 'rgba(0,0,0,0.58)'; });
  btn.addEventListener('mouseleave', () => { btn.style.background = 'rgba(0,0,0,0.38)'; });

  btn.addEventListener('click', () => {
    onToggle();
    const isActive = btn.getAttribute('aria-pressed') !== 'true';
    btn.setAttribute('aria-pressed', String(isActive));
    btn.setAttribute('aria-label', isActive ? 'Mute ocean audio' : 'Play ocean audio');
    btn.innerHTML = isActive ? ICON_ACTIVE : ICON_MUTED;
  });

  container.appendChild(btn);

  return {
    dispose: () => {
      btn.removeEventListener('click', onToggle);
      container.removeChild(btn);
    },
  };
}

export function renderWebGLFallback(container: HTMLElement): void {
  container.style.cssText = `
    display: flex; align-items: center; justify-content: center;
    width: 100%; height: 100%;
    background: #0a1a2e; color: rgba(255,255,255,0.75);
    font-family: system-ui, sans-serif; text-align: center; padding: 2rem;
    pointer-events: all;
  `;
  container.innerHTML = `
    <div>
      <p style="font-size:1.2rem;margin-bottom:0.75rem;">WebGL is unavailable</p>
      <p style="font-size:0.9rem;opacity:0.7">This beach requires WebGL. Try enabling hardware acceleration or using a modern browser.</p>
    </div>
  `;
}
