const SOUND_STORAGE_KEY = "hamm.sound";
const INTERACTIVE_SELECTOR =
  'button:not(:disabled), [role="combobox"]:not([aria-disabled="true"]), [role="option"]:not([data-disabled]), .hydra-secondary-link';

let audioCtx: AudioContext | null = null;
let enabled = readStoredSoundPref();
let lastHoverAt = 0;
let lastClickAt = 0;
let lastHoveredEl: Element | null = null;

function readStoredSoundPref(): boolean {
  try {
    const raw = localStorage.getItem(SOUND_STORAGE_KEY);
    return raw !== "0" && raw !== "false";
  } catch {
    return true;
  }
}

function getAudioContext(createIfMissing: boolean): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (!audioCtx && createIfMissing) {
    const Ctor = window.AudioContext;
    if (Ctor) audioCtx = new Ctor();
  }
  return audioCtx;
}

export function isSoundEnabled(): boolean {
  return enabled;
}

export function setSoundEnabled(next: boolean): void {
  enabled = next;
  try {
    localStorage.setItem(SOUND_STORAGE_KEY, next ? "1" : "0");
  } catch {
    // Ignore storage quota/access errors.
  }
}

/** Plays a whisper-soft crystalline glass shimmer when hovering a control. */
export function playGlassHover(): void {
  if (!enabled) return;
  const nowMs = performance.now();
  if (nowMs - lastHoverAt < 75) return;

  const ctx = getAudioContext(true);
  if (!ctx || ctx.state !== "running") return;
  lastHoverAt = nowMs;

  const t = ctx.currentTime;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = "sine";
  osc.frequency.setValueAtTime(1120, t);
  osc.frequency.exponentialRampToValueAtTime(1340, t + 0.036);

  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.linearRampToValueAtTime(0.015, t + 0.008);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.042);

  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(t);
  osc.stop(t + 0.045);
}

/** Plays a soft rounded iOS glass droplet tap when clicking a button or option. */
export function playGlassClick(): void {
  if (!enabled) return;
  const nowMs = performance.now();
  if (nowMs - lastClickAt < 35) return;

  const ctx = getAudioContext(true);
  if (!ctx) return;
  if (ctx.state === "suspended") {
    void ctx.resume().catch(() => undefined);
  }
  if (ctx.state !== "running") return;
  lastClickAt = nowMs;

  const t = ctx.currentTime;

  const body = ctx.createOscillator();
  const bodyGain = ctx.createGain();
  body.type = "sine";
  body.frequency.setValueAtTime(520, t);
  body.frequency.exponentialRampToValueAtTime(295, t + 0.052);
  bodyGain.gain.setValueAtTime(0.0001, t);
  bodyGain.gain.linearRampToValueAtTime(0.034, t + 0.006);
  bodyGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.058);
  body.connect(bodyGain);
  bodyGain.connect(ctx.destination);
  body.start(t);
  body.stop(t + 0.062);

  const glint = ctx.createOscillator();
  const glintGain = ctx.createGain();
  glint.type = "triangle";
  glint.frequency.setValueAtTime(1320, t);
  glint.frequency.exponentialRampToValueAtTime(1510, t + 0.038);
  glintGain.gain.setValueAtTime(0.0001, t);
  glintGain.gain.linearRampToValueAtTime(0.012, t + 0.005);
  glintGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.042);
  glint.connect(glintGain);
  glintGain.connect(ctx.destination);
  glint.start(t);
  glint.stop(t + 0.045);
}

export function installGlassSoundListeners(): () => void {
  const onPointerOver = (event: PointerEvent) => {
    const target =
      event.target instanceof Element
        ? event.target.closest(INTERACTIVE_SELECTOR)
        : null;
    if (!target) {
      lastHoveredEl = null;
      return;
    }
    if (target === lastHoveredEl) return;
    lastHoveredEl = target;
    playGlassHover();
  };

  const onPointerOut = (event: PointerEvent) => {
    if (!lastHoveredEl) return;
    const next =
      event.relatedTarget instanceof Element
        ? event.relatedTarget.closest(INTERACTIVE_SELECTOR)
        : null;
    if (next !== lastHoveredEl) {
      lastHoveredEl = null;
    }
  };

  const onPointerDown = (event: PointerEvent) => {
    if (event.button !== 0) return;
    const target =
      event.target instanceof Element
        ? event.target.closest(INTERACTIVE_SELECTOR)
        : null;
    if (!target) return;
    playGlassClick();
  };

  document.addEventListener("pointerover", onPointerOver, { passive: true });
  document.addEventListener("pointerout", onPointerOut, { passive: true });
  document.addEventListener("pointerdown", onPointerDown, { passive: true });

  return () => {
    lastHoveredEl = null;
    document.removeEventListener("pointerover", onPointerOver);
    document.removeEventListener("pointerout", onPointerOut);
    document.removeEventListener("pointerdown", onPointerDown);
  };
}
