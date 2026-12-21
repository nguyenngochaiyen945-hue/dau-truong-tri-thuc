// Âm nhạc và hiệu ứng âm thanh tự sáng tác bằng Web Audio API (không dùng tệp có bản quyền)
const LS = 'dt_audio';
const saved = JSON.parse(localStorage.getItem(LS) || '{}');
export const audioSettings = { music: saved.music ?? 0.55, sfx: saved.sfx ?? 0.8, muted: saved.muted ?? false,
  // calm: giảm hiệu ứng nhấp nháy/rung màn hình (mặc định bật nếu thiết bị yêu cầu giảm chuyển động)
  calm: saved.calm ?? (typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches) };

let ctx = null, master, musicBus, sfxBus, reverb, noiseBuf;
function save() { localStorage.setItem(LS, JSON.stringify(audioSettings)); }
export function setCalm(v) { audioSettings.calm = !!v; save(); }
export function ensureAudio() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return ctx; }
  const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return null;
  ctx = new AC();
  master = ctx.createGain(); master.connect(ctx.destination);
  const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 4; comp.connect(master);
  musicBus = ctx.createGain(); sfxBus = ctx.createGain(); musicBus.connect(comp); sfxBus.connect(comp);
  // hồi âm đơn giản
  reverb = ctx.createConvolver(); const len = ctx.sampleRate * 1.8; const ir = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3); }
  reverb.buffer = ir; const rg = ctx.createGain(); rg.gain.value = 0.22; reverb.connect(rg); rg.connect(comp);
  noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate); const nd = noiseBuf.getChannelData(0); for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
  applyVolumes();
  return ctx;
}
export function applyVolumes() {
  if (!ctx) return;
  master.gain.value = audioSettings.muted ? 0 : 1;
  musicBus.gain.value = audioSettings.music * 0.5; sfxBus.gain.value = audioSettings.sfx;
  save();
}
export function setVolume(kind, v) { audioSettings[kind] = v; applyVolumes(); save(); }
export function setMuted(m) { audioSettings.muted = m; applyVolumes(); save(); }
// mở khóa âm thanh ở lần chạm đầu tiên
['pointerdown', 'keydown', 'touchstart'].forEach(ev => window.addEventListener(ev, () => { ensureAudio(); if (pendingMood) { const m = pendingMood; pendingMood = null; playMusic(m); } }, { passive: true }));

const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);

// ---------- nhạc cụ tổng hợp ----------
function voice(t, midi, dur, { type = 'triangle', vol = 0.2, a = 0.01, r = 0.2, bus = musicBus, detune = 0, filter = 0, wet = 0.4, glide = 0 } = {}) {
  const o = ctx.createOscillator(); const g = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(mtof(midi), t); o.detune.value = detune;
  if (glide) o.frequency.exponentialRampToValueAtTime(mtof(midi + glide), t + dur);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + a); g.gain.setTargetAtTime(0, t + dur, r / 3);
  let node = o;
  if (filter) { const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = filter; o.connect(f); node = f; }
  node.connect(g); g.connect(bus); if (wet) { const w = ctx.createGain(); w.gain.value = wet; g.connect(w); w.connect(reverb); }
  o.start(t); o.stop(t + dur + r + 0.1);
}
function noise(t, dur, { vol = 0.3, type = 'highpass', freq = 6000, q = 1, bus = musicBus, a = 0.002, sweep = 0 } = {}) {
  const s = ctx.createBufferSource(); s.buffer = noiseBuf;
  const f = ctx.createBiquadFilter(); f.type = type; f.frequency.setValueAtTime(freq, t); f.Q.value = q;
  if (sweep) f.frequency.exponentialRampToValueAtTime(sweep, t + dur);
  const g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + a); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  s.connect(f); f.connect(g); g.connect(bus); s.start(t, Math.random()); s.stop(t + dur + 0.05);
}
function kick(t, vol = 0.9, bus = musicBus) {
  const o = ctx.createOscillator(); const g = ctx.createGain();
  o.frequency.setValueAtTime(150, t); o.frequency.exponentialRampToValueAtTime(45, t + 0.12);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.35);
  o.connect(g); g.connect(bus); o.start(t); o.stop(t + 0.4);
}
const snare = (t, vol = 0.35, bus = musicBus) => { noise(t, 0.18, { vol, type: 'bandpass', freq: 1800, q: 0.8, bus }); voice(t, 50, 0.05, { type: 'triangle', vol: vol * 0.5, bus, wet: 0 }); };
const hat = (t, vol = 0.12, bus = musicBus) => noise(t, 0.05, { vol, freq: 8000, bus });

// ---------- các bản nhạc theo bối cảnh ----------
// mỗi bản: tempo, hợp âm (MIDI gốc), giai điệu (bậc trong âm giai, null = nghỉ), kiểu trống
const MAJ = [0, 2, 4, 5, 7, 9, 11], MIN = [0, 2, 3, 5, 7, 8, 10], DOR = [0, 2, 3, 5, 7, 9, 10];
const deg = (scale, root, d) => root + scale[((d % 7) + 7) % 7] + 12 * Math.floor(d / 7);
const SONGS = {
  lobby: { bpm: 104, root: 60, scale: MAJ, chords: [[0, 4, 7], [-3, 0, 4], [5, 9, 12], [7, 11, 14]], bass: [48, 45, 53, 55],
    mel: [4, null, 2, 4, 7, null, 6, 4, 5, null, 4, 2, 4, null, null, null, 2, null, 0, 2, 4, null, 5, 4, 7, 6, 4, 2, 1, null, null, null],
    lead: 'triangle', drums: 'soft' },
  village: { bpm: 112, root: 62, scale: MAJ, chords: [[0, 4, 7], [7, 11, 14], [-3, 0, 4], [5, 9, 12]], bass: [50, 57, 47, 55],
    mel: [0, 2, 4, 2, 0, null, 4, 5, 7, null, 5, 4, 2, null, null, null, 4, 5, 7, 9, 7, null, 5, 4, 5, 4, 2, 1, 0, null, null, null],
    lead: 'square', drums: 'light' },
  forest: { bpm: 120, root: 67, scale: MAJ, chords: [[0, 4, 7], [2, 5, 9], [-1, 2, 5], [0, 4, 9]], bass: [43, 45, 47, 48],
    mel: [7, 4, 7, 9, 7, 4, 2, null, 4, 2, 4, 5, 4, 2, 0, null, 2, 4, 5, 7, 9, 7, 5, 4, 2, 4, 2, 0, -1, null, 0, null],
    lead: 'sine', drums: 'bouncy', pluck: true },
  cave: { bpm: 92, root: 64, scale: DOR, chords: [[0, 3, 7], [-2, 2, 5], [0, 3, 7], [-4, 0, 3]], bass: [40, 38, 40, 36],
    mel: [0, null, 3, null, 2, null, 0, null, -2, null, 0, null, null, null, null, null, 4, null, 3, 2, 0, null, 2, null, 3, null, 2, null, null, null, null, null],
    lead: 'sine', drums: 'cave' },
  battle: { bpm: 140, root: 57, scale: MIN, chords: [[0, 3, 7], [-4, 0, 3], [-2, 2, 5], [-5, -1, 2]], bass: [45, 41, 43, 40],
    mel: [0, 0, 3, 0, 4, 3, 2, 0, -1, -1, 2, -1, 3, 2, 0, -1, 0, 0, 3, 0, 4, 5, 4, 3, 2, 3, 2, 0, -1, 0, null, null],
    lead: 'sawtooth', drums: 'drive' },
  boss: { bpm: 150, root: 50, scale: MIN, chords: [[0, 3, 7], [1, 5, 8], [-2, 2, 5], [-1, 3, 6]], bass: [38, 39, 36, 37],
    mel: [0, null, 0, 1, 0, null, -1, null, 0, 3, 2, 1, 0, null, null, null, 4, null, 4, 5, 4, 3, 2, null, 1, 2, 1, 0, -1, null, 0, null],
    lead: 'sawtooth', drums: 'boss' },
  victory: { bpm: 126, root: 60, scale: MAJ, chords: [[0, 4, 7], [5, 9, 12], [7, 11, 14], [0, 4, 7]], bass: [48, 53, 55, 48],
    mel: [0, 0, 0, 4, null, 2, 4, 7, null, null, 7, 9, 7, 5, 4, null, 5, 5, 5, 9, null, 7, 5, 4, null, 2, 4, 5, 7, null, 7, null],
    lead: 'square', drums: 'march' },
};

let current = null, pendingMood = null, step = 0, nextT = 0, schedTimer = null, intensity = 0;
export function setIntensity(v) { intensity = Math.max(0, Math.min(1, v)); }
export function playMusic(mood) {
  if (!SONGS[mood]) mood = 'lobby';
  if (!ctx || ctx.state !== 'running') { pendingMood = mood; if (ctx) ctx.resume(); return; }
  if (current === mood) return;
  current = mood; step = 0; nextT = ctx.currentTime + 0.12;
  if (!schedTimer) schedTimer = setInterval(scheduler, 50);
}
export function stopMusic() { current = null; clearInterval(schedTimer); schedTimer = null; }
function scheduler() {
  if (!current || !ctx) return;
  const song = SONGS[current];
  const bpm = song.bpm * (current === 'boss' ? 1 + intensity * 0.18 : 1);
  const s16 = 60 / bpm / 4;
  while (nextT < ctx.currentTime + 0.25) { playStep(song, step, nextT, s16); step++; nextT += s16; }
}
function playStep(song, st, t, s16) {
  const bar = Math.floor(st / 16) % song.chords.length; const i = st % 16; const ch = song.chords[bar];
  const root = song.root;
  // hợp âm nền
  if (i === 0) ch.forEach((d, k) => voice(t, root - 12 + d, s16 * 15, { type: current === 'boss' ? 'sawtooth' : 'triangle', vol: 0.045, a: 0.15, r: 0.6, filter: current === 'boss' ? 900 + intensity * 1500 : 1400, detune: k * 4, wet: 0.6 }));
  // bè trầm
  const bassPat = { drive: [0, 3, 6, 8, 11, 14], boss: [0, 2, 4, 6, 8, 10, 12, 14], soft: [0, 8], light: [0, 6, 8, 14], bouncy: [0, 4, 8, 12], cave: [0], march: [0, 4, 8, 12] }[song.drums];
  if (bassPat.includes(i)) voice(t, song.bass[bar] + (current === 'boss' && i % 4 === 2 ? 12 : 0), s16 * 1.6, { type: song.drums === 'soft' || song.drums === 'cave' ? 'sine' : 'square', vol: 0.12, filter: 600, r: 0.1, wet: 0.1 });
  // giai điệu
  const melIdx = (st % 32);
  const d = song.mel[melIdx];
  if (d != null && (i % 2 === 0)) {
    const n = deg(song.scale, root, d);
    voice(t, n, s16 * (song.pluck ? 1.2 : 1.8), { type: song.lead, vol: song.lead === 'sawtooth' ? 0.05 : song.lead === 'square' ? 0.055 : 0.11, filter: song.lead === 'sawtooth' ? 2600 : 0, r: song.pluck ? 0.25 : 0.12, wet: 0.45 });
    if (current === 'victory' || (current === 'boss' && intensity > 0.6)) voice(t, n + 12, s16 * 1.5, { type: 'triangle', vol: 0.04, wet: 0.5 });
  }
  if (current === 'forest' && i % 4 === 2) voice(t, deg(song.scale, root + 12, ch[1] % 7), s16, { type: 'sine', vol: 0.05, r: 0.3, wet: 0.7 });
  if (current === 'cave' && i === 8 && bar % 2 === 1) voice(t, root + 24 + 7, s16 * 6, { type: 'sine', vol: 0.04, a: 0.3, r: 1.2, wet: 1 });
  // trống
  switch (song.drums) {
    case 'soft': if (i === 0 || i === 10) kick(t, 0.35); if (i % 4 === 2) hat(t, 0.04); break;
    case 'light': if (i === 0 || i === 8) kick(t, 0.5); if (i === 4 || i === 12) snare(t, 0.15); if (i % 2 === 0) hat(t, 0.05); break;
    case 'bouncy': if (i % 8 === 0 || i === 6) kick(t, 0.5); if (i === 4 || i === 12) snare(t, 0.14); if (i % 2 === 1) hat(t, 0.05); break;
    case 'cave': if (i === 0) kick(t, 0.4); if (i === 12) noise(t, 0.4, { vol: 0.05, type: 'bandpass', freq: 900, q: 6 }); break;
    case 'drive': if (i % 4 === 0 || i === 7) kick(t, 0.8); if (i === 4 || i === 12) snare(t, 0.3); hat(t, i % 2 ? 0.05 : 0.09); break;
    case 'boss': if (i % 4 === 0 || (intensity > 0.5 && i % 4 === 3)) kick(t, 0.9); if (i === 4 || i === 12) snare(t, 0.35); hat(t, 0.07); if (intensity > 0.75 && i % 2 === 1) snare(t, 0.08); break;
    case 'march': if (i % 4 === 0) kick(t, 0.6); if (i % 4 === 2 || i === 15) snare(t, 0.2); break;
  }
}

// ---------- hiệu ứng âm thanh ----------
const S = () => { const c = ensureAudio(); return c && c.state === 'running' ? c.currentTime : null; };
const B = () => sfxBus;
export const sfx = {
  select() { const t = S(); if (t == null) return; voice(t, 84, 0.05, { type: 'square', vol: 0.06, bus: B(), wet: 0 }); voice(t + 0.04, 91, 0.06, { type: 'square', vol: 0.05, bus: B(), wet: 0 }); },
  submit() { const t = S(); if (t == null) return; [72, 76, 79, 84].forEach((m, k) => voice(t + k * 0.05, m, 0.1, { type: 'triangle', vol: 0.12, bus: B() })); noise(t, 0.25, { vol: 0.08, freq: 3000, sweep: 9000, bus: B() }); },
  correct() { const t = S(); if (t == null) return; [76, 80, 83, 88].forEach((m, k) => voice(t + k * 0.08, m, 0.25, { type: 'triangle', vol: 0.18, bus: B(), wet: 0.5 })); voice(t + 0.32, 95, 0.5, { type: 'sine', vol: 0.12, bus: B(), wet: 0.8 }); },
  encourage() { const t = S(); if (t == null) return; [67, 71, 74].forEach((m, k) => voice(t + k * 0.12, m, 0.35, { type: 'sine', vol: 0.16, bus: B(), wet: 0.6 })); },
  coin() { const t = S(); if (t == null) return; voice(t, 88, 0.06, { type: 'square', vol: 0.07, bus: B(), wet: 0.2 }); voice(t + 0.07, 95, 0.25, { type: 'square', vol: 0.07, bus: B(), wet: 0.3 }); },
  coins(n = 6) { for (let i = 0; i < n; i++) setTimeout(() => sfx.coin(), i * 70 + Math.random() * 40); },
  chest() { const t = S(); if (t == null) return; noise(t, 0.3, { vol: 0.2, type: 'lowpass', freq: 500, bus: B() }); [72, 76, 79, 84, 88, 91].forEach((m, k) => voice(t + 0.25 + k * 0.06, m, 0.4, { type: 'triangle', vol: 0.12, bus: B(), wet: 0.8 })); },
  upgrade() { const t = S(); if (t == null) return; for (let k = 0; k < 8; k++) voice(t + k * 0.04, 60 + k * 4, 0.15, { type: 'square', vol: 0.05, bus: B(), wet: 0.4 }); voice(t + 0.35, 96, 0.6, { type: 'sine', vol: 0.12, bus: B(), wet: 1 }); },
  levelup() { const t = S(); if (t == null) return; [72, 76, 79, 84, 79, 84, 88].forEach((m, k) => voice(t + k * 0.07, m, 0.18, { type: 'square', vol: 0.06, bus: B(), wet: 0.4 })); },
  magic() { const t = S(); if (t == null) return; for (let k = 0; k < 10; k++) voice(t + k * 0.03, 80 + (k * 7) % 17, 0.2, { type: 'sine', vol: 0.06, bus: B(), wet: 1 }); noise(t, 0.6, { vol: 0.08, type: 'bandpass', freq: 2000, sweep: 8000, q: 3, bus: B() }); },
  sword() { const t = S(); if (t == null) return; noise(t, 0.22, { vol: 0.3, type: 'bandpass', freq: 1200, sweep: 5000, q: 2, bus: B() }); voice(t + 0.12, 88, 0.15, { type: 'triangle', vol: 0.05, bus: B() }); },
  arrow() { const t = S(); if (t == null) return; noise(t, 0.3, { vol: 0.2, type: 'bandpass', freq: 4000, sweep: 1500, q: 4, bus: B() }); },
  hit() { const t = S(); if (t == null) return; kick(t, 0.5, B()); noise(t, 0.15, { vol: 0.25, type: 'lowpass', freq: 1500, bus: B() }); },
  bigHit() { const t = S(); if (t == null) return; kick(t, 1, B()); noise(t, 0.6, { vol: 0.35, type: 'lowpass', freq: 900, sweep: 120, bus: B() }); },
  shield() { const t = S(); if (t == null) return; voice(t, 79, 0.5, { type: 'sine', vol: 0.12, bus: B(), wet: 1, glide: 5 }); voice(t, 86, 0.5, { type: 'sine', vol: 0.08, bus: B(), wet: 1, glide: 5 }); },
  heal() { const t = S(); if (t == null) return; [79, 83, 86, 91, 95].forEach((m, k) => voice(t + k * 0.09, m, 0.4, { type: 'sine', vol: 0.09, bus: B(), wet: 1 })); },
  thunder() { const t = S(); if (t == null) return; noise(t, 1.2, { vol: 0.5, type: 'lowpass', freq: 3000, sweep: 80, bus: B() }); kick(t, 0.8, B()); },
  dragon() { const t = S(); if (t == null) return; const o = ctx.createOscillator(); const g = ctx.createGain(); const f = ctx.createBiquadFilter(); o.type = 'sawtooth'; o.frequency.setValueAtTime(120, t); o.frequency.linearRampToValueAtTime(220, t + 0.3); o.frequency.exponentialRampToValueAtTime(60, t + 1.3); f.type = 'lowpass'; f.frequency.value = 900; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.3, t + 0.1); g.gain.exponentialRampToValueAtTime(0.001, t + 1.4); o.connect(f); f.connect(g); g.connect(B()); o.start(t); o.stop(t + 1.5); noise(t + 0.2, 1.2, { vol: 0.25, type: 'bandpass', freq: 700, sweep: 2500, q: 1, bus: B() }); },
  roar() { const t = S(); if (t == null) return; [0, 0.02].forEach(dt => { const o = ctx.createOscillator(); const g = ctx.createGain(); o.type = 'sawtooth'; o.frequency.setValueAtTime(70 + dt * 400, t); o.frequency.linearRampToValueAtTime(48, t + 1.5); g.gain.setValueAtTime(0.25, t); g.gain.exponentialRampToValueAtTime(0.001, t + 1.6); const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 500; o.connect(f); f.connect(g); g.connect(B()); o.start(t); o.stop(t + 1.7); }); noise(t, 1.4, { vol: 0.3, type: 'lowpass', freq: 400, bus: B() }); },
  drumroll(sec = 2) { const t = S(); if (t == null) return; const n = Math.floor(sec * 22); for (let k = 0; k < n; k++) snare(t + k / 22, 0.05 + 0.25 * (k / n), B()); kick(t + sec, 1, B()); noise(t + sec, 1, { vol: 0.3, freq: 5000, bus: B() }); },
  cheer() { const t = S(); if (t == null) return; for (let k = 0; k < 14; k++) noise(t + Math.random() * 0.4, 1.4, { vol: 0.06, type: 'bandpass', freq: 600 + Math.random() * 1600, q: 3, bus: B(), a: 0.2 }); },
  applause(sec = 3) { const t = S(); if (t == null) return; for (let k = 0; k < sec * 40; k++) noise(t + Math.random() * sec, 0.06, { vol: 0.08 + Math.random() * 0.06, type: 'bandpass', freq: 1500 + Math.random() * 2500, q: 1, bus: B() }); },
  fanfare() { const t = S(); if (t == null) return; [[60, 0], [64, 0.15], [67, 0.3], [72, 0.45], [67, 0.75], [72, 0.9]].forEach(([m, dt]) => { voice(t + dt, m, dt === 0.9 ? 1 : 0.18, { type: 'sawtooth', vol: 0.07, filter: 2500, bus: B(), wet: 0.6 }); voice(t + dt, m + 4, dt === 0.9 ? 1 : 0.18, { type: 'square', vol: 0.04, bus: B(), wet: 0.6 }); }); },
  tick() { const t = S(); if (t == null) return; voice(t, 96, 0.03, { type: 'square', vol: 0.05, bus: B(), wet: 0 }); },
  event() { const t = S(); if (t == null) return; [84, 88, 91, 96, 91, 96].forEach((m, k) => voice(t + k * 0.07, m, 0.2, { type: 'triangle', vol: 0.1, bus: B(), wet: 0.8 })); },
  frog() { const t = S(); if (t == null) return; for (let k = 0; k < 2; k++) { const o = ctx.createOscillator(); const g = ctx.createGain(); o.type = 'square'; o.frequency.setValueAtTime(180, t + k * 0.3); o.frequency.exponentialRampToValueAtTime(90, t + k * 0.3 + 0.15); g.gain.setValueAtTime(0.12, t + k * 0.3); g.gain.exponentialRampToValueAtTime(0.001, t + k * 0.3 + 0.2); const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 500; o.connect(f); f.connect(g); g.connect(B()); o.start(t + k * 0.3); o.stop(t + k * 0.3 + 0.25); } },
  snore() { const t = S(); if (t == null) return; noise(t, 1.0, { vol: 0.15, type: 'lowpass', freq: 300, a: 0.5, bus: B() }); voice(t + 1.1, 84, 0.6, { type: 'sine', vol: 0.06, bus: B(), glide: 7 }); },
  whoosh() { const t = S(); if (t == null) return; noise(t, 0.5, { vol: 0.2, type: 'bandpass', freq: 400, sweep: 3000, q: 1, bus: B(), a: 0.2 }); },
  door() { const t = S(); if (t == null) return; noise(t, 1.5, { vol: 0.3, type: 'lowpass', freq: 200, a: 0.3, bus: B() }); kick(t + 1.4, 0.7, B()); },
  join() { const t = S(); if (t == null) return; voice(t, 79, 0.08, { type: 'triangle', vol: 0.06, bus: B() }); voice(t + 0.07, 86, 0.12, { type: 'triangle', vol: 0.06, bus: B() }); },
};
