// Sounds made on the spot, so nothing has to be downloaded: rain, forest, sea, and the closing chime.
let ctx = null; let master = null; let live = [];
const ready = () => {
  const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
  if (!AC) return null;
  if (!ctx) { ctx = new AC(); master = ctx.createGain(); master.gain.value = 0.5; master.connect(ctx.destination); }
  if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  return ctx;
};
export const SOUNDS = { rain: 'مطر', forest: 'غابة', sea: 'بحر' };
function noise(kind) {
  const secs = 6; const b = ctx.createBuffer(1, ctx.sampleRate * secs, ctx.sampleRate); const d = b.getChannelData(0); let last = 0;
  for (let i = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; if (kind === 'brown') { last = (last + 0.02 * w) / 1.02; d[i] = last * 3.2; } else d[i] = w; }
  for (let i = 0, n = ctx.sampleRate / 4; i < n; i++) d[d.length - 1 - i] = d[d.length - 1 - i] * (i / n) + d[i] * (1 - i / n) * (i / n); // no click where the loop closes
  const s = ctx.createBufferSource(); s.buffer = b; s.loop = true; return s;
}
function chain(src, type, freq, gain, q = 0.7) {
  const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
  const g = ctx.createGain(); g.gain.value = gain; src.connect(f).connect(g).connect(master); src.start(); live.push(src, g); return g;
}
export function stopSound() {
  for (const n of live) { try { n.stop ? n.stop() : n.disconnect?.(); } catch { /* already stopped */ } if (typeof n === 'number') clearInterval(n); }
  live = [];
}
export function playSound(kind, volume = 0.5) {
  if (!ready()) return false;
  stopSound(); setVolume(volume);
  if (kind === 'rain') { chain(noise('white'), 'highpass', 1400, 0.1); chain(noise('brown'), 'lowpass', 700, 0.35); }
  if (kind === 'sea') {
    const g = chain(noise('brown'), 'lowpass', 900, 0.4); const lfo = ctx.createOscillator(); const depth = ctx.createGain();
    lfo.frequency.value = 0.09; depth.gain.value = 0.28; lfo.connect(depth).connect(g.gain); lfo.start(); live.push(lfo);
  }
  if (kind === 'forest') {
    chain(noise('brown'), 'lowpass', 500, 0.3); chain(noise('white'), 'bandpass', 5200, 0.012, 2);
    const bird = () => {
      if (!ctx || ctx.state !== 'running') return;
      // The hoopoe's own call: three low, soft notes.
      const t = ctx.currentTime; const far = 0.03 + Math.random() * 0.03;
      for (let i = 0; i < 3; i++) { const o = ctx.createOscillator(); const g = ctx.createGain(); o.frequency.setValueAtTime(520, t + i * 0.26); o.frequency.linearRampToValueAtTime(490, t + i * 0.26 + 0.14); g.gain.setValueAtTime(0, t + i * 0.26); g.gain.linearRampToValueAtTime(far, t + i * 0.26 + 0.03); g.gain.exponentialRampToValueAtTime(0.0005, t + i * 0.26 + 0.17); o.connect(g).connect(master); o.start(t + i * 0.26); o.stop(t + i * 0.26 + 0.2); }
    };
    live.push(setInterval(() => { if (Math.random() < 0.6) bird(); }, 6500));
  }
  return true;
}
export function setVolume(v) { if (master) master.gain.setTargetAtTime(Math.min(1, Math.max(0, v)), ctx.currentTime, 0.05); }
export function chime() {
  if (!ready()) return;
  const t = ctx.currentTime; const out = ctx.createGain(); out.gain.value = 0.9; out.connect(ctx.destination);
  [523.25, 659.25, 783.99].forEach((f, i) => { const o = ctx.createOscillator(); const g = ctx.createGain(); o.type = 'sine'; o.frequency.value = f; const s = t + i * 0.16; g.gain.setValueAtTime(0, s); g.gain.linearRampToValueAtTime(0.16, s + 0.02); g.gain.exponentialRampToValueAtTime(0.0008, s + 1.3); o.connect(g).connect(out); o.start(s); o.stop(s + 1.4); });
}
export const wake = () => { ready(); }; // called from a tap, so that the chime may sound later
