// A short two-tone chime, synthesised with the Web Audio API (no audio file to ship), plus a vibration on
// phones that support it. Browsers allow sound only after the user has touched the page once, so the
// waiter screen calls unlockAudio() on its first tap.
let ctx: AudioContext | null = null;

export function unlockAudio() {
  try {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    ctx ??= new AC();
    if (ctx.state === "suspended") void ctx.resume();
  } catch { /* no audio on this device */ }
}

export function chime() {
  try {
    unlockAudio();
    if (ctx) {
      const t0 = ctx.currentTime;
      [880, 660].forEach((f, i) => {
        const o = ctx!.createOscillator(), g = ctx!.createGain();
        o.type = "sine"; o.frequency.value = f;
        const s = t0 + i * 0.18;
        g.gain.setValueAtTime(0.0001, s);
        g.gain.exponentialRampToValueAtTime(0.3, s + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, s + 0.16);
        o.connect(g).connect(ctx!.destination);
        o.start(s); o.stop(s + 0.17);
      });
    }
  } catch { /* ignore */ }
  try { navigator.vibrate?.([200, 100, 200]); } catch { /* not supported */ }
}
