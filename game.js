/* Evil Gary: Recorder Showdown
 * ------------------------------------------------------------
 * The battlefield is a treble staff. Each line and space is a row.
 *  - Play a note to move your cat to that row.
 *  - Play the note of the row you're sitting on to fire along it.
 *  - Hold that note to charge a Power Meow.
 * Pitch detection listens for the note NAME (pitch class), so any octave of
 * any instrument works. Transposing instruments are handled via settings.
 */
'use strict';

/* ============================================================
 * Constants
 * ============================================================ */
const W = 1000, H = 480;
const ROW_PX = 50, BASE_Y = 440;              // bottom staff line (E4) at y=440
const rowY = r => BASE_Y - r * ROW_PX;        // row 0 = E4 … row 6 = D5, row 8 = F5 (top line)
const ROW_LETTER = ['E', 'F', 'G', 'A', 'B', 'C', 'D'];
const STEP = { E: 0, F: 1, G: 2, A: 3, B: 4, C: 5, D: 6 };
const LETTER_PC = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const PC_NAMES = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'B♭', 'B'];
// Soprano recorder, baroque fingering. 0 = thumb hole, 1..7 = front holes.
const FING = { E: [0, 1, 2, 3, 4, 5, 6], F: [0, 1, 2, 3, 4, 6, 7], G: [0, 1, 2, 3], A: [0, 1, 2], B: [0, 1], C: [0, 2], D: [2] };
const MOVE_SPEED = 7;        // rows per second
const ARRIVED = 0.2;         // how close (in rows) counts as "sitting on" the row
const CHARGE_MS = 1200;      // hold the note this long for a Power Meow
const CD = { fire: 0.3, power: 4 };
const DIFF = {
  easy:   { rows: [2, 3, 4], hp: 1, spd: 0.85, atk: 2.6, sour: 10, wall: false },
  medium: { rows: [2, 3, 4, 5, 6], hp: 1.2, spd: 1, atk: 2.2, sour: 12, wall: true },
  hard:   { rows: [0, 1, 2, 3, 4, 5, 6], hp: 1.4, spd: 1.15, atk: 1.9, sour: 14, wall: true },
};
// Each instrument: display name, menu group, transposition (semitones from
// concert pitch to written pitch), whether recorder fingering charts apply,
// and `draw`: how the cat holds it (see drawInstrument).
const INSTRUMENTS = {
  recorder:  { name: 'Soprano recorder', group: 'Recorders', t: 0, fing: true, draw: 'recorder' },
  tenorrec:  { name: 'Tenor recorder', group: 'Recorders', t: 0, fing: true, draw: 'tenorrec' },
  alto:      { name: 'Alto recorder (reads concert pitch)', group: 'Recorders', t: 0, fing: false, draw: 'altorec' },
  flute:     { name: 'Flute', group: 'Woodwinds', t: 0, fing: false, draw: 'flute' },
  piccolo:   { name: 'Piccolo', group: 'Woodwinds', t: 0, fing: false, draw: 'piccolo' },
  oboe:      { name: 'Oboe', group: 'Woodwinds', t: 0, fing: false, draw: 'oboe' },
  clarinet:  { name: 'Clarinet (B♭)', group: 'Woodwinds', t: 10, fing: false, draw: 'clarinet' },
  bassclar:  { name: 'Bass clarinet (B♭)', group: 'Woodwinds', t: 10, fing: false, draw: 'bassclar' },
  sopsax:    { name: 'Soprano sax (B♭)', group: 'Woodwinds', t: 10, fing: false, draw: 'sopsax' },
  altosax:   { name: 'Alto sax (E♭)', group: 'Woodwinds', t: 3, fing: false, draw: 'altosax' },
  tenorsax:  { name: 'Tenor sax (B♭)', group: 'Woodwinds', t: 10, fing: false, draw: 'tenorsax' },
  barisax:   { name: 'Baritone sax (E♭)', group: 'Woodwinds', t: 3, fing: false, draw: 'barisax' },
  trumpet:   { name: 'Trumpet (B♭)', group: 'Brass', t: 10, fing: false, draw: 'trumpet' },
  cornet:    { name: 'Cornet (B♭)', group: 'Brass', t: 10, fing: false, draw: 'cornet' },
  horn:      { name: 'French horn (F)', group: 'Brass', t: 5, fing: false, draw: 'horn' },
  trombone:  { name: 'Trombone (concert pitch)', group: 'Brass', t: 0, fing: false, draw: 'trombone' },
  violin:    { name: 'Violin', group: 'Strings', t: 0, fing: false, draw: 'violin' },
  viola:     { name: 'Viola (concert pitch)', group: 'Strings', t: 0, fing: false, draw: 'viola' },
  cello:     { name: 'Cello (concert pitch)', group: 'Strings', t: 0, fing: false, draw: 'cello' },
  guitar:    { name: 'Guitar', group: 'Strings', t: 0, fing: false, draw: 'guitar' },
  ukulele:   { name: 'Ukulele', group: 'Strings', t: 0, fing: false, draw: 'ukulele' },
  piano:     { name: 'Piano / keyboard', group: 'Other', t: 0, fing: false, draw: 'piano' },
  glock:     { name: 'Glockenspiel / xylophone', group: 'Other', t: 0, fing: false, draw: 'glock' },
  voice:     { name: 'Voice (singing)', group: 'Other', t: 0, fing: false, draw: 'voice' },
};
// Older saves (and older clients in multiplayer) used family keys.
const LEGACY_INSTRUMENTS = { concert: 'flute', bb: 'clarinet', eb: 'altosax', f: 'horn' };
const instKey = k => INSTRUMENTS[k] ? k : (LEGACY_INSTRUMENTS[k] || 'recorder');
const instOf = k => INSTRUMENTS[instKey(k)];
const COLORS = ['#f4a63a', '#9aa0a6', '#3a3a3a', '#f5f5f5', '#a86b3c', '#f0d9a8', '#7d8fb3', '#f2a5c0'];
const CAT_NAMES = ['Whiskers', 'Mittens', 'Biscuit', 'Pickles', 'Noodle', 'Mochi', 'Pepper', 'Toast', 'Beans', 'Ziggy'];
const TAUNTS = [
  'My recorder is SUPERIOR!', 'Was that supposed to be a B?', "I've practiced since kittenhood!",
  'Your fingering is atrocious!', 'Mrow-ha-ha-ha!', 'Squeak squeak, little kitty!',
  'Taste my SOUR notes!', 'You call that music?', 'I am the Mozart of mischief!',
];
const rand = (a, b) => a + Math.random() * (b - a);
const pick = arr => arr[Math.floor(Math.random() * arr.length)];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const $ = s => document.querySelector(s);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/* ============================================================
 * Settings
 * ============================================================ */
const settings = Object.assign({
  name: pick(CAT_NAMES), color: pick(COLORS), instrument: 'recorder', difficulty: 'easy',
  headphones: false, fingering: true, sens: 5, vol: 7,
}, JSON.parse(localStorage.getItem('evilgary.settings') || '{}'));
settings.instrument = instKey(settings.instrument);
const saveSettings = () => localStorage.setItem('evilgary.settings', JSON.stringify(settings));

/* ============================================================
 * Audio: sound effects and Evil Gary's recorder
 * ============================================================ */
let actx = null, master = null, noiseBuf = null;
function audio() {
  if (!actx) {
    actx = new (window.AudioContext || window.webkitAudioContext)();
    master = actx.createGain();
    master.connect(actx.destination);
    noiseBuf = actx.createBuffer(1, actx.sampleRate, actx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  if (actx.state === 'suspended') actx.resume();
  master.gain.value = settings.vol / 10;
  return actx;
}

// Gary's notes are "gated": the mic ignores those pitch classes while he plays
// (unless the player wears headphones), so he can't move or fire your cat.
const garyGate = [];

function recorderNote(midi, t0, dur, vol = 0.18, sour = false) {
  const ac = audio();
  const f = 440 * Math.pow(2, (midi - 69) / 12) * (sour ? Math.pow(2, 30 / 1200) : 1);
  const o = ac.createOscillator(), o2 = ac.createOscillator();
  const g = ac.createGain(), g2 = ac.createGain();
  const lfo = ac.createOscillator(), lg = ac.createGain();
  o.type = 'sine'; o.frequency.value = f;
  o2.type = 'triangle'; o2.frequency.value = f; g2.gain.value = 0.25;
  lfo.frequency.value = 5.5; lg.gain.value = f * 0.007;
  lfo.connect(lg); lg.connect(o.frequency); lg.connect(o2.frequency);
  o.connect(g); o2.connect(g2); g2.connect(g); g.connect(master);
  g.gain.setValueAtTime(0, t0);
  g.gain.linearRampToValueAtTime(vol, t0 + 0.03);
  g.gain.setValueAtTime(vol, t0 + dur - 0.04);
  g.gain.linearRampToValueAtTime(0, t0 + dur);
  [o, o2, lfo].forEach(x => { x.start(t0); x.stop(t0 + dur + 0.05); });
  noise(t0, 0.04, 0.08, f * 2, 3);  // breathy "chiff" at the start of the note
}
function noise(t0, dur, vol, freq, q = 1, sweepTo = null) {
  const ac = audio();
  const s = ac.createBufferSource(); s.buffer = noiseBuf;
  const bp = ac.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.setValueAtTime(freq, t0); bp.Q.value = q;
  if (sweepTo) bp.frequency.exponentialRampToValueAtTime(sweepTo, t0 + dur);
  const g = ac.createGain();
  g.gain.setValueAtTime(vol, t0); g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
  s.connect(bp); bp.connect(g); g.connect(master);
  s.start(t0, Math.random() * 0.5); s.stop(t0 + dur + 0.02);
}
// The sounding (concert) pitch of a staff row for the player's instrument, so
// Gary's note matches the written note he sits on. Kept within a tritone of the
// written pitch so it stays in a comfortable range.
const ROW_SEMI = [0, 1, 3, 5, 7, 8, 10];  // E F G A B C D, semitones above E4
function concertMidi(semi) {
  const t = instOf(settings.instrument).t;
  return 64 + semi + (t > 6 ? t - 12 : t);
}
function rowConcertMidi(row) { return concertMidi(ROW_SEMI[row]); }

// The on-screen piano (and the computer keyboard) sound their note while held.
// Each sounding note also gates the mic, so the speakers can't re-trigger it.
const pianoVoices = {};  // input source -> voice
function pianoOn(src, semi) {
  pianoOff(src);
  const ac = audio(), t0 = ac.currentTime;
  const midi = concertMidi(semi);
  const f = 440 * Math.pow(2, (midi - 69) / 12);
  const g = ac.createGain();
  g.gain.setValueAtTime(0, t0);
  g.gain.linearRampToValueAtTime(0.22, t0 + 0.01);
  g.gain.exponentialRampToValueAtTime(0.09, t0 + 0.6);
  g.gain.exponentialRampToValueAtTime(0.02, t0 + 4);
  g.connect(master);
  const oscs = [[1, 'triangle', 1], [2, 'sine', 0.35], [3, 'sine', 0.12]].map(([mul, type, v]) => {
    const o = ac.createOscillator(), og = ac.createGain();
    o.type = type; o.frequency.value = f * mul; og.gain.value = v;
    o.connect(og); og.connect(g); o.start(t0);
    return o;
  });
  const gate = { pc: ((midi % 12) + 12) % 12, from: performance.now(), until: Infinity };
  garyGate.push(gate);
  pianoVoices[src] = { g, oscs, gate };
}
function pianoOff(src) {
  const v = pianoVoices[src];
  if (!v) return;
  delete pianoVoices[src];
  const t = actx.currentTime;
  v.g.gain.cancelScheduledValues(t);
  v.g.gain.setValueAtTime(Math.max(v.g.gain.value, 0.0001), t);
  v.g.gain.exponentialRampToValueAtTime(0.0001, t + 0.15);
  v.oscs.forEach(o => o.stop(t + 0.2));
  v.gate.until = performance.now() + 180;
}
const SOUNDING_SCREENS = ['game', 'practice', 'lobby'];
function playGary(notes, dur, sour, chord) {
  const ac = audio();
  const t = ac.currentTime + 0.02;
  const nowMs = performance.now();
  notes.forEach((m, i) => {
    const off = chord ? 0 : i * dur;
    recorderNote(m, t + off, dur * 0.95, chord ? 0.09 : 0.16, sour);
    garyGate.push({ pc: ((m % 12) + 12) % 12, from: nowMs + off * 1000, until: nowMs + (off + dur) * 1000 + 180 });
  });
}
const SFX = {
  shoot: () => { const t = audio().currentTime; noise(t, 0.12, 0.25, 3000, 2, 6000); },
  power: () => { const t = audio().currentTime; noise(t, 0.4, 0.4, 400, 1, 4000); },
  hit:   () => { const t = audio().currentTime; noise(t, 0.15, 0.5, 300, 1, 120); },
  heal:  () => { const t = audio().currentTime; for (let i = 0; i < 4; i++) noise(t + i * 0.07, 0.07, 0.15, 180, 4); },
  clash: () => { const t = audio().currentTime; noise(t, 0.1, 0.3, 2000, 5, 800); },
  wall:  () => { const t = audio().currentTime; noise(t, 0.6, 0.5, 2500, 0.7, 500); },
  move:  () => { const t = audio().currentTime; noise(t, 0.06, 0.06, 1500, 2); },
};

/* ============================================================
 * Note input: microphone (YIN pitch detection), keyboard, touch
 * ============================================================ */
const mic = { on: false, decided: false, analyser: null, buf: null, level: 0, pc: -1, cents: 0, freq: 0 };
const det = { cand: -1, count: 0, active: -1, gap: 0 };
// The note currently being held (from any input), for charging Power Meows.
const held = { letter: null, since: 0, charged: false, src: null };

async function enableMic() {
  const ac = audio();
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
  });
  const src = ac.createMediaStreamSource(stream);
  mic.analyser = ac.createAnalyser();
  mic.analyser.fftSize = 2048;
  mic.buf = new Float32Array(mic.analyser.fftSize);
  src.connect(mic.analyser);
  mic.on = true;
}

function yin(buf, sr) {
  let rms = 0;
  for (let i = 0; i < buf.length; i++) rms += buf[i] * buf[i];
  rms = Math.sqrt(rms / buf.length);
  const thr = 0.004 * (11 - settings.sens);
  if (rms < thr) return { rms, freq: 0 };
  const Wn = 1024;
  const tauMin = Math.max(2, Math.floor(sr / 2700));
  const tauMax = Math.min(buf.length - Wn - 1, Math.floor(sr / 75));
  const d = new Float32Array(tauMax + 2);
  for (let tau = 1; tau <= tauMax + 1; tau++) {
    let s = 0;
    for (let j = 0; j < Wn; j++) { const x = buf[j] - buf[j + tau]; s += x * x; }
    d[tau] = s;
  }
  d[0] = 1;
  let run = 0;
  for (let tau = 1; tau <= tauMax + 1; tau++) { run += d[tau]; d[tau] = run ? d[tau] * tau / run : 1; }
  let tau = -1;
  for (let t = tauMin; t <= tauMax; t++) {
    if (d[t] < 0.15) { while (t + 1 <= tauMax && d[t + 1] < d[t]) t++; tau = t; break; }
  }
  if (tau < 0) return { rms, freq: 0 };
  const x0 = d[tau - 1], x1 = d[tau], x2 = d[tau + 1];
  const den = 2 * (2 * x1 - x2 - x0);
  const better = den ? tau + (x2 - x0) / den : tau;
  return { rms, freq: sr / better };
}

function pcToLetter(pc) {
  const inst = instOf(settings.instrument);
  const written = (pc - inst.t + 12) % 12;
  return Object.keys(LETTER_PC).find(k => LETTER_PC[k] === written) || null;
}

function pollMic() {
  if (!mic.on) return;
  mic.analyser.getFloatTimeDomainData(mic.buf);
  const r = yin(mic.buf, actx.sampleRate);
  mic.level = Math.min(1, r.rms * 12);
  let pc = -1;
  if (r.freq) {
    const midi = 69 + 12 * Math.log2(r.freq / 440);
    const rm = Math.round(midi);
    pc = ((rm % 12) + 12) % 12;
    mic.cents = Math.round((midi - rm) * 100);
    mic.freq = r.freq;
    // Ignore Evil Gary's own notes coming out of the speakers.
    if (!settings.headphones) {
      const now = performance.now();
      for (let i = garyGate.length - 1; i >= 0; i--) if (garyGate[i].until < now) garyGate.splice(i, 1);
      if (garyGate.some(g => g.from <= now && (g.pc === pc || (g.pc + 7) % 12 === pc))) pc = -1;
    }
  }
  mic.pc = pc;
  if (pc === det.cand) det.count++; else { det.cand = pc; det.count = 1; }
  if (pc >= 0 && det.count >= 3) {
    // A new note starts when the pitch changes, or when the same pitch comes
    // back after a short break (tonguing "tu-tu-tu" re-articulates the note).
    if (det.active !== pc || det.gap >= 2) {
      det.active = pc;
      const letter = pcToLetter(pc);
      if (letter) noteOn(letter, 'mic'); else noteOff('mic');
    }
    det.gap = 0;
  } else if (pc < 0) {
    det.gap++;
    if (det.gap > 6 && det.active >= 0) { det.active = -1; noteOff('mic'); }
  }
}

function noteOn(letter, src) {
  if (src !== 'mic' && SOUNDING_SCREENS.includes(currentScreen)) pianoOn(src, ROW_SEMI[STEP[letter]]);
  held.letter = letter; held.since = performance.now(); held.charged = false; held.src = src;
  onNote(letter, 'n');
}
function noteOff(src) {
  if (src === undefined) Object.keys(pianoVoices).forEach(pianoOff); else pianoOff(src);
  if (src === undefined || held.src === src) held.letter = null;
}
function checkCharge() {
  if (!held.letter || held.charged) return;
  if (performance.now() - held.since >= CHARGE_MS) {
    held.charged = true;
    onNote(held.letter, 'p');
  }
}
function chargeLevel() {
  if (!held.letter || held.charged) return 0;
  return clamp((performance.now() - held.since) / CHARGE_MS, 0, 1);
}

/* ============================================================
 * Note pictures: staff + recorder fingering (SVG)
 * ============================================================ */
const CLEF = 'M10 60 Q 6 65 11 66 Q 17 66 15.5 58 L 13.5 8 Q 13.5 2 18 4 Q 22 8 16 16 Q 6 24 6 34 Q 6 44 14 44 Q 22 44 22 36 Q 22 30 15 30 Q 9 31 10.5 37';
function staffSVG(letter, w = 96) {
  const gap = 8, bottom = 46;
  let s = `<svg width="${w}" height="66" viewBox="0 0 96 66" aria-label="${letter} on the treble staff">`;
  for (let i = 0; i < 5; i++) { const y = bottom - i * gap; s += `<line x1="2" x2="94" y1="${y}" y2="${y}" stroke="#2a1d3a" stroke-width="1"/>`; }
  s += `<path d="${CLEF}" fill="none" stroke="#2a1d3a" stroke-width="2.2" stroke-linecap="round" transform="translate(2,0)"/>`;
  const step = STEP[letter], cx = 60, cy = bottom - step * gap / 2;
  s += `<ellipse cx="${cx}" cy="${cy}" rx="5.6" ry="4.1" transform="rotate(-20 ${cx} ${cy})" fill="#2a1d3a"/>`;
  if (step < 4) s += `<line x1="${cx + 5.2}" x2="${cx + 5.2}" y1="${cy - 1}" y2="${cy - 26}" stroke="#2a1d3a" stroke-width="1.4"/>`;
  else s += `<line x1="${cx - 5.2}" x2="${cx - 5.2}" y1="${cy + 1}" y2="${cy + 26}" stroke="#2a1d3a" stroke-width="1.4"/>`;
  return s + '</svg>';
}
function fingeringSVG(letter) {
  const closed = new Set(FING[letter]);
  const ys = [0, 10, 19, 28, 39, 48, 57, 65];
  let s = `<svg class="fing" width="30" height="72" viewBox="0 0 30 72" aria-label="recorder fingering for ${letter}">`;
  s += `<rect x="13" y="2" width="12" height="69" rx="5" fill="#f3e3c3" stroke="#8a6d3b"/>`;
  s += `<circle cx="5" cy="${ys[0] + 6}" r="3.4" stroke="#2a1d3a" stroke-width="1.2" fill="${closed.has(0) ? '#2a1d3a' : '#fff'}"/>`;
  s += `<text x="1" y="3.5" font-size="5" fill="#7d6f8f">T</text>`;
  for (let h = 1; h <= 7; h++) {
    s += `<circle cx="19" cy="${ys[h] + 3}" r="3.4" stroke="#2a1d3a" stroke-width="1.2" fill="${closed.has(h) ? '#2a1d3a' : '#fff'}"/>`;
  }
  return s + '</svg>';
}

/* ============================================================
 * Piano keyboard (under the arena and on the practice page)
 * ============================================================ */
// A strip of piano keyboard from E4 to D5: the white keys are the staff rows.
// Black keys sound their note but, like a sharp on any instrument, don't move you.
const BLACK_KEYS = [{ name: 'F♯', semi: 2, at: 2 }, { name: 'G♯', semi: 4, at: 3 }, { name: 'A♯', semi: 6, at: 4 }, { name: 'C♯', semi: 9, at: 6 }];
// With `pictures`, each white key also shows the note on the staff (and the
// recorder fingering, when that applies), as on the Practice page.
function buildPiano(container, letters, pictures = false) {
  container.innerHTML = '';
  const piano = document.createElement('div');
  piano.className = 'piano' + (pictures ? ' with-pics' : '');
  const inst = instOf(settings.instrument);
  const keys = {};
  ROW_LETTER.forEach(l => {
    const el = document.createElement('div');
    el.className = 'pkey white' + (letters.includes(l) ? '' : ' off');
    el.dataset.letter = l;
    const figs = pictures ? `<div class="figs">${staffSVG(l)}${inst.fing && settings.fingering ? fingeringSVG(l) : ''}</div>` : '';
    el.innerHTML = `${figs}<div class="act"></div><span class="key">${l}</span>`;
    piano.appendChild(el);
    keys[l] = el;
  });
  for (const b of BLACK_KEYS) {
    const el = document.createElement('div');
    el.className = 'pkey black';
    el.dataset.semi = b.semi;
    el.style.left = `calc(${100 * b.at / 7}% - var(--bw) / 2)`;
    el.innerHTML = `<span class="key">${b.name}</span>`;
    piano.appendChild(el);
  }
  // One note per finger/mouse; sliding across keys plays each one in turn.
  const down = {};
  const keyAt = e => document.elementFromPoint(e.clientX, e.clientY)?.closest('.pkey');
  const press = (id, el) => {
    const src = 'tap' + id;
    if (down[id]) { down[id].classList.remove('down'); noteOff(src); }
    down[id] = el && piano.contains(el) ? el : null;
    if (!down[id]) return;
    el.classList.add('down');
    if (el.dataset.letter) noteOn(el.dataset.letter, src);
    else {
      if (held.src === src) noteOff(src);
      if (SOUNDING_SCREENS.includes(currentScreen)) pianoOn(src, +el.dataset.semi);
    }
  };
  piano.addEventListener('pointerdown', e => {
    e.preventDefault(); audio();
    piano.setPointerCapture(e.pointerId);
    press(e.pointerId, keyAt(e));
  });
  piano.addEventListener('pointermove', e => {
    if (!(e.pointerId in down)) return;
    const el = keyAt(e);
    if (el !== down[e.pointerId]) press(e.pointerId, el);
  });
  const up = e => { if (e.pointerId in down) { press(e.pointerId, null); delete down[e.pointerId]; } };
  piano.addEventListener('pointerup', up);
  piano.addEventListener('pointercancel', up);
  piano.addEventListener('contextmenu', e => e.preventDefault());
  // iOS doesn't support touch-action: none, so cancel touches on the keys directly
  // (pointer events still arrive): rapid taps must never zoom or scroll the page.
  piano.addEventListener('touchstart', e => e.preventDefault(), { passive: false });
  container.appendChild(piano);
  return keys;
}
function setCardLabel(el, html) {
  const act = el.querySelector('.act');
  if (act.innerHTML !== html) act.innerHTML = html;
}
function flashCard(cards, l) {
  const el = cards && cards[l];
  if (!el) return;
  el.classList.add('hit');
  clearTimeout(el._t);
  el._t = setTimeout(() => el.classList.remove('hit'), 220);
}
function renderTuner(el) {
  let note = '–', sub = mic.on ? 'listening…' : 'mic off: type A–G or tap a note';
  if (mic.on && mic.pc >= 0) {
    const inst = instOf(settings.instrument);
    const written = (mic.pc - inst.t + 12) % 12;
    note = PC_NAMES[written];
    sub = `${mic.cents > 0 ? '+' : ''}${mic.cents}¢ · ${Math.round(mic.freq)} Hz`;
  }
  el.innerHTML = `<div class="note">${note}</div><div class="sub">${sub}</div><div class="lvl"><div style="width:${Math.round(mic.level * 100)}%"></div></div>`;
}

/* ============================================================
 * Game simulation (pure JSON state, so it can be sent over the network)
 * ============================================================ */
const Sim = {
  create(mode, diff, plist) {
    const D = DIFF[diff];
    const st = {
      mode, diff, rows: D.rows.slice(), t: 0, seq: 0, ev: [], players: {}, order: [], proj: [], items: [], nid: 1,
      countdown: 3.5, over: null, itemT: rand(8, 12),
      gary: { row: D.rows[Math.floor(D.rows.length / 2)], pos: 0, x: mode === 'coop' ? 870 : 500, hp: 1, max: 1,
              moveT: 2.5, atkT: 2.5, wallT: rand(12, 16), wall: null, phase: 0, say: '', sayT: 0, queue: [], hurt: 0 },
    };
    st.gary.pos = st.gary.row;
    plist.forEach(p => Sim.addPlayer(st, p));
    const n = Math.max(1, st.order.length);
    st.gary.max = st.gary.hp = Math.round(180 * D.hp * (1 + 0.55 * (n - 1)));
    Sim.say(st, mode === 'coop' ? 'So… you think you can out-play ME?' : 'Fight, kittens! Mrow-ha-ha!', 3.5);
    Sim.ev(st, { t: 'gary', n: [83, 81, 79, 83, 81, 79], d: 0.22 });
    return st;
  },
  addPlayer(st, p) {
    if (st.players[p.id]) return;
    let team = 0;
    if (st.mode === 'pvp') {
      const c = [0, 0];
      st.order.forEach(id => c[st.players[id].team]++);
      team = c[0] <= c[1] ? 0 : 1;
    }
    const row = st.rows[st.order.length % st.rows.length];
    st.players[p.id] = {
      id: p.id, name: p.name, color: p.color, inst: instKey(p.instrument), team, row, pos: row, hp: 100, max: 100,
      down: false, rev: 0, cd: {}, x: 0, s: { dmg: 0, notes: 0, shots: 0, fish: 0 },
    };
    st.order.push(p.id);
    Sim.layout(st);
  },
  removePlayer(st, id) {
    if (!st.players[id]) return;
    delete st.players[id];
    st.order = st.order.filter(x => x !== id);
    Sim.layout(st);
  },
  layout(st) {
    const k = [0, 0];
    for (const id of st.order) {
      const p = st.players[id], i = k[p.team]++;
      p.x = p.team === 0 ? 120 + (i % 4) * 52 : 880 - (i % 4) * 52;
    }
  },
  ev(st, o) { o.s = ++st.seq; st.ev.push(o); if (st.ev.length > 30) st.ev.shift(); },
  say(st, txt, dur = 3) { st.gary.say = txt; st.gary.sayT = dur; },
  alive(st, team) { return st.order.map(id => st.players[id]).filter(p => !p.down && (team === undefined || p.team === team)); },
  arrived(p) { return Math.abs(p.pos - p.row) < ARRIVED; },

  // kind: 'n' = a note was played, 'p' = the note was held long enough for a Power Meow
  input(st, pid, letter, kind) {
    const p = st.players[pid];
    if (!p || p.down || st.over || st.countdown > 0) return;
    const r = STEP[letter];
    if (r === undefined || !st.rows.includes(r)) return;
    p.s.notes++;
    if (kind === 'n' && r !== p.row) {
      p.row = r;                       // glide to the new line/space
      Sim.ev(st, { t: 'fx', k: 'move' });
      return;
    }
    if (r !== p.row || !Sim.arrived(p)) return;   // can't fire until you're sitting on it
    const dir = p.team === 0 ? 1 : -1;
    if (kind === 'n') {
      if (p.cd.fire > 0) return;
      p.cd.fire = CD.fire;
      p.s.shots++;
      st.proj.push({ id: st.nid++, k: 'note', x: p.x + dir * 30, row: r, vx: dir * 720, dmg: 8, team: p.team, o: pid, c: p.color });
      Sim.ev(st, { t: 'fx', k: 'shoot' });
    } else if (kind === 'p') {
      if (p.cd.power > 0) return;
      p.cd.power = CD.power;
      p.s.shots++;
      st.proj.push({ id: st.nid++, k: 'power', x: p.x + dir * 30, row: r, vx: dir * 560, dmg: 24, team: p.team, o: pid, c: p.color });
      Sim.ev(st, { t: 'fx', k: 'power', x: p.x, y: rowY(r) - 40, txt: 'POWER MEOW!', c: '#ffd23f' });
    }
  },

  fireSour(st, row, fast) {
    const D = DIFF[st.diff], g = st.gary;
    const spd = 250 * D.spd * (1 + 0.18 * g.phase) * (fast ? 1.25 : 1);
    if (st.mode === 'coop') {
      st.proj.push({ id: st.nid++, k: 'sour', x: g.x - 60, row, vx: -spd, dmg: D.sour });
    } else {
      st.proj.push({ id: st.nid++, k: 'sour', x: 470, row, vx: -spd * 0.8, dmg: D.sour });
      st.proj.push({ id: st.nid++, k: 'sour', x: 530, row, vx: spd * 0.8, dmg: D.sour });
    }
  },
  // Gary plays the note of the row he fires on. `rows` is what clients play
  // (in their instrument's key); `n` is a fallback for clients still on an
  // older game.js, which only know the old accidentals.
  sourSound(st, rows, d) {
    const pool = [90, 85, 87, 92];
    const start = Math.floor(Math.random() * 4);
    const chord = rows.length > 1 ? 1 : 0;
    const n = rows.map((_, i) => pool[(start + i) % 4]);
    Sim.ev(st, { t: 'gary', rows, n, d: d || (chord ? 0.4 : 0.28), sour: 1, chord });
  },

  hurtPlayer(st, p, dmg, src) {
    p.hp -= dmg;
    Sim.ev(st, { t: 'fx', k: 'hit', x: p.x, y: rowY(p.pos) - 40, txt: '-' + dmg, c: '#ff6b6b' });
    if (src && st.players[src]) st.players[src].s.dmg += dmg;
    if (p.hp <= 0) {
      p.hp = 0; p.down = true; p.rev = 0;
      const others = st.order.some(id => id !== p.id && st.players[id].team === p.team);
      Sim.ev(st, { t: 'banner', txt: `😿 ${p.name} is napping!` + (others ? ` Sit on ${ROW_LETTER[Math.round(p.pos)]} to purr them awake.` : '') });
    } else if (!src && Math.random() < 0.25) {
      Sim.say(st, pick(TAUNTS), 2.5);
    }
  },

  step(st, dt) {
    dt = Math.min(dt, 0.1);
    st.t += dt;
    const g = st.gary, D = DIFF[st.diff];
    if (g.sayT > 0) g.sayT -= dt;
    if (g.hurt > 0) g.hurt -= dt;
    if (st.over) return;
    if (st.countdown > 0) {
      const before = Math.ceil(st.countdown);
      st.countdown -= dt;
      const after = Math.ceil(st.countdown);
      if (st.countdown <= 0) Sim.ev(st, { t: 'banner', txt: '🎵 PLAY! 🎵' });
      else if (after !== before && after <= 3) Sim.ev(st, { t: 'banner', txt: String(after) });
      return;
    }
    const coop = st.mode === 'coop';

    // Players glide toward the row of the note they last played.
    for (const id of st.order) {
      const p = st.players[id];
      for (const k in p.cd) { p.cd[k] -= dt; if (p.cd[k] <= 0) delete p.cd[k]; }
      if (!p.down) {
        const d = p.row - p.pos, m = MOVE_SPEED * dt;
        p.pos = Math.abs(d) <= m ? p.row : p.pos + Math.sign(d) * m;
      }
    }
    // Purr a napping teammate awake by sitting on their row.
    for (const id of st.order) {
      const p = st.players[id];
      if (!p.down) continue;
      const helper = Sim.alive(st, p.team).find(q => q.row === Math.round(p.pos) && Sim.arrived(q));
      if (helper) {
        p.rev += dt;
        if (p.rev >= 2) {
          p.down = false; p.hp = 35; p.row = Math.round(p.pos); p.pos = p.row;
          Sim.ev(st, { t: 'fx', k: 'heal', x: p.x, y: rowY(p.pos) - 50, txt: 'PURRED AWAKE!', c: '#3cc47c' });
          Sim.ev(st, { t: 'banner', txt: `${helper.name} purred ${p.name} awake!` });
        }
      } else p.rev = Math.max(0, p.rev - dt);
    }
    // Fish: a snack appears on a row; play that note to grab it.
    if ((st.itemT -= dt) <= 0) {
      st.itemT = rand(9, 14);
      st.items.push({ id: st.nid++, row: pick(st.rows), life: 7 });
    }
    for (const it of st.items) {
      it.life -= dt;
      const q = Sim.alive(st).find(p => p.row === it.row && Sim.arrived(p));
      if (q && it.life > 0) {
        it.life = 0;
        q.hp = Math.min(q.max, q.hp + 20); q.s.fish++;
        Sim.ev(st, { t: 'fx', k: 'heal', x: q.x, y: rowY(it.row) - 50, txt: '🐟 +20', c: '#3cc47c' });
      }
    }
    st.items = st.items.filter(it => it.life > 0);

    // Evil Gary
    const alive = Sim.alive(st);
    if (g.hp > 0 && alive.length) {
      const speed = 1 - 0.15 * g.phase;
      if (coop) {
        g.moveT -= dt;
        if (g.moveT <= 0 && !g.wall) {
          g.row = Math.random() < 0.6 ? pick(alive).row : pick(st.rows);
          g.moveT = rand(1.8, 3.4) * speed;
        }
        const d = g.row - g.pos, m = 5 * dt;
        g.pos = Math.abs(d) <= m ? g.row : g.pos + Math.sign(d) * m;
      }
      for (let i = g.queue.length - 1; i >= 0; i--) {
        const q = g.queue[i];
        if (st.t < q.at) continue;
        Sim.fireSour(st, q.row, q.fast);
        Sim.sourSound(st, [q.row], q.fast ? 0.09 : 0);
        g.queue.splice(i, 1);
      }
      g.atkT -= dt;
      if (g.atkT <= 0 && !g.wall) {
        const r = Math.random();
        const attackRow = () => (coop ? g.row : pick(st.rows));
        if (st.diff !== 'easy' && r < 0.22) {
          // Chord: two rows at once.
          const rows = st.rows.slice().sort(() => Math.random() - 0.5).slice(0, 2);
          rows.forEach(row => Sim.fireSour(st, row));
          Sim.sourSound(st, rows);
          if (Math.random() < 0.5) Sim.say(st, 'Have a CHORD!', 1.8);
        } else if (r < 0.32 + 0.15 * g.phase) {
          const row = attackRow();
          for (let i = 0; i < 3; i++) g.queue.push({ at: st.t + i * 0.3, row });
        } else {
          const row = attackRow();
          Sim.fireSour(st, row);
          Sim.sourSound(st, [row]);
        }
        const crowd = coop ? 1 / (1 + 0.2 * (alive.length - 1)) : 1.7;
        g.atkT = D.atk * speed * crowd * rand(0.8, 1.2);
      }
      // Glissando wall: every row but one. The banner tells you the safe note.
      if (D.wall) {
        if (g.wall) {
          g.wall.t -= dt;
          if (g.wall.t <= 0) {
            // Sweep across the rows one note at a time (up or down the staff),
            // each shot playing its row's note.
            const rows = st.rows.filter(row => row !== g.wall.safe);
            if (Math.random() < 0.5) rows.reverse();
            rows.forEach((row, i) => g.queue.push({ at: st.t + i * 0.09, row, fast: true }));
            Sim.ev(st, { t: 'fx', k: 'wall' });
            g.wall = null;
            g.atkT = Math.max(g.atkT, 1.2);
          }
        } else if ((g.wallT -= dt) <= 0) {
          g.wallT = rand(13, 19) * speed;
          const safe = pick(st.rows);
          g.wall = { t: 2.6, safe };
          Sim.say(st, '*deep breath*…', 2.4);
          Sim.ev(st, { t: 'banner', txt: `🌊 GLISSANDO WALL! Get to ${ROW_LETTER[safe]}!` });
          Sim.ev(st, { t: 'gary', n: [73, 75, 78], d: 0.18 });
        }
      }
    }

    // Projectiles
    for (const pr of st.proj) pr.x += pr.vx * dt;
    const dead = new Set();
    for (const pr of st.proj) {
      if (dead.has(pr.id)) continue;
      if (pr.k === 'sour') {
        for (const p of Sim.alive(st)) {
          if (Math.abs(p.pos - pr.row) < 0.5 && Math.abs(pr.x - p.x) < 24) { Sim.hurtPlayer(st, p, pr.dmg); dead.add(pr.id); break; }
        }
      } else {
        if (coop) {
          if (g.hp > 0 && Math.abs(g.pos - pr.row) < 0.5 && pr.x >= g.x - 40 && pr.x <= g.x + 40) {
            g.hp = Math.max(0, g.hp - pr.dmg); g.hurt = 0.25; dead.add(pr.id);
            if (st.players[pr.o]) st.players[pr.o].s.dmg += pr.dmg;
            Sim.ev(st, { t: 'fx', k: 'hit', x: g.x, y: rowY(g.pos) - 70, txt: '-' + pr.dmg, c: '#b6ff5c' });
            const ph = g.hp / g.max < 0.34 ? 2 : g.hp / g.max < 0.67 ? 1 : 0;
            if (ph > g.phase && g.hp > 0) {
              g.phase = ph;
              Sim.say(st, ph === 1 ? 'Hot Cross BUNS of DOOM!' : 'NOW I PLAY… FORTISSIMO!', 3);
              Sim.ev(st, { t: 'gary', n: [83, 81, 79, 0, 83, 81, 79], d: 0.2 });
              Sim.ev(st, { t: 'banner', txt: '😾 Evil Gary is getting ANGRY!' });
            }
          }
        } else {
          for (const p of Sim.alive(st)) {
            if (p.team !== pr.team && Math.abs(p.pos - pr.row) < 0.5 && Math.abs(pr.x - p.x) < 24) {
              Sim.hurtPlayer(st, p, pr.dmg, pr.o); dead.add(pr.id); break;
            }
          }
        }
        // Your notes can shoot down incoming notes on the same row.
        if (!dead.has(pr.id)) {
          for (const q of st.proj) {
            if (q === pr || dead.has(q.id) || q.row !== pr.row) continue;
            const opposing = q.k === 'sour' || (q.team !== undefined && q.team !== pr.team);
            if (!opposing || Math.sign(q.vx) === Math.sign(pr.vx) || Math.abs(q.x - pr.x) > 22) continue;
            dead.add(q.id);
            if (!(pr.k === 'power' && q.k !== 'power')) dead.add(pr.id);
            Sim.ev(st, { t: 'fx', k: 'clash', x: (q.x + pr.x) / 2, y: rowY(pr.row) - 30, txt: '✨', c: '#fff' });
            break;
          }
        }
      }
      if (pr.x < -60 || pr.x > W + 60) dead.add(pr.id);
    }
    if (dead.size) st.proj = st.proj.filter(p => !dead.has(p.id));

    // Win / lose
    if (coop) {
      if (g.hp <= 0) {
        st.over = { win: true };
        g.wall = null;
        Sim.say(st, 'Nooo… my beautiful recorder…', 5);
        Sim.ev(st, { t: 'gary', n: [79, 78, 77, 76, 75], d: 0.3, sour: 1 });
      } else if (st.order.length && !Sim.alive(st).length) {
        st.over = { win: false };
        Sim.say(st, 'Mrow-ha-ha! The stage is MINE!', 5);
        Sim.ev(st, { t: 'gary', n: [72, 76, 79, 84, 79, 84], d: 0.16 });
      }
    } else {
      const teams = [0, 1].map(t => st.order.filter(id => st.players[id].team === t).length);
      if (teams[0] && teams[1]) {
        const a0 = Sim.alive(st, 0).length, a1 = Sim.alive(st, 1).length;
        if (!a0 || !a1) {
          st.over = { winner: a0 ? 0 : a1 ? 1 : -1 };
          Sim.say(st, 'Bravo! Now… who wants to fight ME?', 5);
        }
      }
    }
  },
};

/* ============================================================
 * Rendering
 * ============================================================ */
const arena = $('#arena'), ctx = arena.getContext('2d');
const view = { pos: {}, garyPos: null, floaters: [], flash: 0, flashC: '#fff', clef: null };

function drawCat(c, x, y, s, color, face, o = {}) {
  c.save();
  c.translate(x, y);
  c.scale(face * s, s);
  const dark = shade(color, -40);
  if (o.down) { c.translate(0, 18); c.scale(1, 0.75); }
  // tail
  c.strokeStyle = color; c.lineWidth = 7; c.lineCap = 'round';
  c.beginPath(); c.moveTo(-18, 12);
  const sw = Math.sin((o.t || 0) * 3) * 6;
  c.bezierCurveTo(-40, 10, -42 + sw, -18, -30 + sw, -30); c.stroke();
  // body
  c.fillStyle = color; c.strokeStyle = dark; c.lineWidth = 2;
  c.beginPath(); c.ellipse(0, 8, 23, 19, 0, 0, Math.PI * 2); c.fill(); c.stroke();
  c.fillStyle = shade(color, 30);
  c.beginPath(); c.ellipse(6, 12, 12, 11, 0, 0, Math.PI * 2); c.fill();
  // paws
  c.fillStyle = color;
  [[-12, 25], [12, 25]].forEach(([px, py]) => { c.beginPath(); c.ellipse(px, py, 7, 4.5, 0, 0, Math.PI * 2); c.fill(); c.stroke(); });
  // head
  c.fillStyle = color;
  c.beginPath(); c.moveTo(3, -26); c.lineTo(6, -46); c.lineTo(15, -31); c.closePath(); c.fill(); c.stroke();
  c.beginPath(); c.moveTo(18, -31); c.lineTo(28, -45); c.lineTo(30, -24); c.closePath(); c.fill(); c.stroke();
  c.beginPath(); c.arc(16, -18, 16, 0, Math.PI * 2); c.fill(); c.stroke();
  c.fillStyle = '#f7a1b5';
  c.beginPath(); c.moveTo(7, -39); c.lineTo(8, -32); c.lineTo(12, -32); c.fill();
  // eyes
  if (o.down) {
    c.strokeStyle = '#222'; c.lineWidth = 1.6;
    [[10, -20], [22, -20]].forEach(([ex, ey]) => { c.beginPath(); c.arc(ex, ey, 3, 0, Math.PI); c.stroke(); });
  } else if (o.evil) {
    c.fillStyle = o.hurt ? '#fff' : '#ffef5a';
    [[10, -20], [22, -20]].forEach(([ex, ey]) => { c.beginPath(); c.ellipse(ex, ey, 4, 3.2, 0, 0, Math.PI * 2); c.fill(); });
    c.fillStyle = '#c00';
    [[10.5, -20], [22.5, -20]].forEach(([ex, ey]) => { c.beginPath(); c.ellipse(ex, ey, 1.1, 3, 0, 0, Math.PI * 2); c.fill(); });
    c.strokeStyle = '#111'; c.lineWidth = 2.4;
    c.beginPath(); c.moveTo(4, -28); c.lineTo(14, -24); c.moveTo(28, -28); c.lineTo(19, -24); c.stroke();
    // monocle
    c.strokeStyle = '#d4af37'; c.lineWidth = 1.5;
    c.beginPath(); c.arc(22, -20, 6, 0, Math.PI * 2); c.stroke();
    c.beginPath(); c.moveTo(27, -16); c.quadraticCurveTo(30, 0, 22, 6); c.stroke();
    // top hat
    c.fillStyle = '#151018';
    c.fillRect(4, -40, 22, 3);
    c.fillRect(8, -54, 14, 14);
    c.fillStyle = '#8b2fc9'; c.fillRect(8, -44, 14, 3);
  } else {
    c.fillStyle = '#fff';
    [[10, -20], [22, -20]].forEach(([ex, ey]) => { c.beginPath(); c.arc(ex, ey, 4, 0, Math.PI * 2); c.fill(); });
    c.fillStyle = '#2a8a3c';
    [[11, -20], [23, -20]].forEach(([ex, ey]) => { c.beginPath(); c.arc(ex, ey, 2.4, 0, Math.PI * 2); c.fill(); });
    c.fillStyle = '#000';
    [[11.5, -20], [23.5, -20]].forEach(([ex, ey]) => { c.beginPath(); c.arc(ex, ey, 1.2, 0, Math.PI * 2); c.fill(); });
  }
  // nose + whiskers
  c.fillStyle = '#f07a9a';
  c.beginPath(); c.moveTo(19, -13); c.lineTo(23, -13); c.lineTo(21, -10.5); c.fill();
  c.strokeStyle = o.evil ? '#ddd' : '#333'; c.lineWidth = 0.9;
  c.beginPath();
  c.moveTo(24, -11); c.lineTo(38, -14); c.moveTo(24, -10); c.lineTo(38, -8);
  c.moveTo(16, -11); c.lineTo(4, -13); c.moveTo(16, -10); c.lineTo(4, -7);
  c.stroke();
  if (o.evil) {  // villain mustache
    c.strokeStyle = '#111'; c.lineWidth = 2.2;
    c.beginPath(); c.moveTo(21, -9); c.quadraticCurveTo(28, -11, 31, -6); c.moveTo(21, -9); c.quadraticCurveTo(14, -11, 11, -6); c.stroke();
  }
  // instrument (Evil Gary always plays his recorder)
  if (!o.down) drawInstrument(c, o.evil ? 'evilrec' : instOf(o.inst).draw, o, color, dark);
  c.restore();
}
function shade(hex, amt) {
  const n = parseInt(hex.slice(1), 16);
  const r = clamp((n >> 16) + amt, 0, 255), g = clamp(((n >> 8) & 255) + amt, 0, 255), b = clamp((n & 255) + amt, 0, 255);
  return `rgb(${r},${g},${b})`;
}
// Draws the instrument the cat is holding, in the cat's local space
// (facing right; head centred at (16,-18), mouth near (22,-9), feet at y≈25).
const GOLD = '#e7b23a', GOLD_D = '#9a6d12', SILVER = '#d9dde3', SILVER_D = '#7d838c', WOOD = '#8a4b22', WOOD_D = '#4a2610';
function drawInstrument(c, kind, o, color, dark) {
  const t = o.t || 0, play = !!o.playing;
  const bob = play ? Math.sin(t * 30) * 1.5 : 0;
  const saw = play ? Math.sin(t * 9) * 9 : 0;          // bowing / sliding motion
  const paw = (x, y, r = 0) => {
    c.fillStyle = color; c.strokeStyle = dark; c.lineWidth = 1.4;
    c.beginPath(); c.ellipse(x, y, 5, 4, r, 0, Math.PI * 2); c.fill(); c.stroke();
  };
  const tube = (pts, w, fill, edge) => {           // a thick bent tube through points
    c.lineCap = 'round'; c.lineJoin = 'round';
    c.beginPath(); c.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) c.lineTo(pts[i][0], pts[i][1]);
    c.strokeStyle = edge; c.lineWidth = w + 2; c.stroke();
    c.strokeStyle = fill; c.lineWidth = w; c.stroke();
  };
  const bell = (x, y, ang, r, fill, edge) => {      // flared bell opening facing `ang`
    c.save(); c.translate(x, y); c.rotate(ang);
    c.fillStyle = fill; c.strokeStyle = edge; c.lineWidth = 1.2;
    c.beginPath(); c.moveTo(-r * 1.4, -r * 0.35); c.lineTo(0, -r); c.lineTo(0, r); c.lineTo(-r * 1.4, r * 0.35); c.closePath(); c.fill(); c.stroke();
    c.beginPath(); c.ellipse(0, 0, r * 0.3, r, 0, 0, Math.PI * 2); c.fillStyle = edge; c.fill();
    c.restore();
  };
  // Straight end-blown instruments angled down from the mouth.
  const straight = (len, w, fill, edge, holes, bellR, ang = 0.55) => {
    c.save(); c.translate(24, -7 + bob); c.rotate(ang);
    c.fillStyle = fill; c.strokeStyle = edge; c.lineWidth = 1;
    c.fillRect(0, -w / 2, len, w); c.strokeRect(0, -w / 2, len, w);
    c.fillStyle = holes;
    for (let i = 0; i < 4; i++) { c.beginPath(); c.arc(len * 0.3 + i * len * 0.15, 0, 1, 0, Math.PI * 2); c.fill(); }
    if (bellR) bell(len, 0, 0, bellR, fill, edge);
    else { c.fillStyle = edge; c.fillRect(len - 2, -w / 2 - 1, 5, w + 2); }
    c.restore();
    const a = ang, px = 24 + Math.cos(a) * len * 0.75, py = -7 + bob + Math.sin(a) * len * 0.75;
    paw(px + 2, py + 2);
  };

  switch (kind) {
    case 'evilrec': straight(30, 5, '#5a3a1e', '#2a1a0a', '#222', 0); break;
    case 'recorder': straight(30, 5, '#f3e3c3', '#8a6d3b', '#222', 0); break;
    case 'tenorrec': straight(40, 6.5, '#d9a066', '#7a4a1c', '#222', 0, 0.7); break;
    case 'altorec': straight(35, 5.5, '#b9773f', '#5e3612', '#222', 0, 0.62); break;
    case 'oboe': straight(36, 4.5, '#1f1a22', '#000', SILVER, 3.5, 0.6); break;
    case 'clarinet': straight(38, 5, '#221c26', '#000', SILVER, 5, 0.6); break;
    case 'sopsax': straight(36, 4.5, GOLD, GOLD_D, GOLD_D, 6, 0.55); break;
    case 'bassclar': {
      tube([[22, -9 + bob], [30, -6 + bob], [32, 2], [32, 26]], 6, '#221c26', '#000');
      tube([[32, 26], [37, 31], [42, 26], [42, 20]], 6, SILVER, SILVER_D);
      bell(42, 12, -Math.PI / 2, 6, SILVER, SILVER_D);
      paw(35, 6 + bob);
      break;
    }
    case 'flute': case 'piccolo': {
      const len = kind === 'flute' ? 54 : 32;
      c.save(); c.translate(14, -8 + bob); c.rotate(-0.06);
      c.fillStyle = SILVER; c.strokeStyle = SILVER_D; c.lineWidth = 1;
      c.fillRect(0, -2.2, len, 4.4); c.strokeRect(0, -2.2, len, 4.4);
      c.fillStyle = SILVER_D;
      for (let i = 0; i < 5; i++) { c.beginPath(); c.arc(16 + i * (len - 20) / 5, -0.5, 1.3, 0, Math.PI * 2); c.fill(); }
      c.restore();
      paw(14 + len * 0.7, -4 + bob);
      break;
    }
    case 'altosax': case 'tenorsax': case 'barisax': {
      const k = kind === 'altosax' ? 1 : kind === 'tenorsax' ? 1.2 : 1.45;
      c.save(); c.translate(22, -9 + bob); c.scale(k, k);
      tube([[0, 0], [8, -3], [13, 2]], 3, GOLD, GOLD_D);           // neck
      tube([[13, 2], [15, 22], [18, 30], [26, 30], [28, 22]], 7, GOLD, GOLD_D);  // body + U-bend
      bell(28, 14, -Math.PI / 2 + 0.1, 7, GOLD, GOLD_D);
      c.fillStyle = GOLD_D;
      for (let i = 0; i < 4; i++) { c.beginPath(); c.arc(14 + i * 0.4, 8 + i * 5, 1.4, 0, Math.PI * 2); c.fill(); }
      c.restore();
      paw(22 + 15 * k, -9 + bob + 12 * k);
      break;
    }
    case 'trumpet': case 'cornet': {
      const len = kind === 'trumpet' ? 40 : 30;
      const y = -9 + bob;
      tube([[22, y], [22 + len, y - 3]], 3.5, GOLD, GOLD_D);
      tube([[30, y + 6], [22 + len - 6, y + 4]], 3, GOLD, GOLD_D);  // lower loop
      c.fillStyle = GOLD; c.strokeStyle = GOLD_D; c.lineWidth = 1;
      for (let i = 0; i < 3; i++) { const vx = 34 + i * 5; c.fillRect(vx, y - 6, 3.5, 12); c.strokeRect(vx, y - 6, 3.5, 12); }
      bell(22 + len, y - 3, 0, 7, GOLD, GOLD_D);
      paw(39, y + 3);
      break;
    }
    case 'horn': {
      const y = -9 + bob;
      tube([[22, y], [30, y + 3]], 3, GOLD, GOLD_D);
      c.strokeStyle = GOLD_D; c.lineWidth = 6;
      c.beginPath(); c.arc(36, y + 14, 11, 0, Math.PI * 2); c.stroke();
      c.strokeStyle = GOLD; c.lineWidth = 4; c.stroke();
      c.lineWidth = 2; c.strokeStyle = GOLD_D;
      c.beginPath(); c.arc(36, y + 14, 6, 0, Math.PI * 2); c.stroke();
      bell(26, y + 26, Math.PI * 0.85, 8, GOLD, GOLD_D);
      paw(38, y + 4);
      break;
    }
    case 'trombone': {
      const y = -9 + bob, s = saw * 0.8;
      tube([[22, y], [40, y]], 3, GOLD, GOLD_D);
      bell(42, y - 8, 0, 8, GOLD, GOLD_D);
      tube([[22, y - 8], [42, y - 8]], 3, GOLD, GOLD_D);
      tube([[40, y], [62 + s, y], [62 + s, y + 6], [36, y + 6]], 2.5, GOLD, GOLD_D);  // slide
      paw(56 + s, y + 5);
      break;
    }
    case 'violin': case 'viola': {
      const k = kind === 'violin' ? 1 : 1.15;
      c.save(); c.translate(26, -2); c.rotate(-0.5); c.scale(k, k);
      c.fillStyle = '#b5561e'; c.strokeStyle = '#5a2608'; c.lineWidth = 1.2;
      c.beginPath(); c.ellipse(0, 0, 13, 7, 0, 0, Math.PI * 2); c.fill(); c.stroke();
      c.fillStyle = '#1b1b1b'; c.fillRect(10, -1.5, 22, 3);                  // fingerboard
      c.beginPath(); c.arc(33, 0, 2.5, 0, Math.PI * 2); c.fill();             // scroll
      c.restore();
      paw(48, -18);                                                           // paw on the neck
      // bow, drawn back and forth across the strings
      c.save(); c.translate(24 + saw, 6); c.rotate(0.35);
      c.strokeStyle = '#5a2608'; c.lineWidth = 1.6;
      c.beginPath(); c.moveTo(-26, 0); c.lineTo(22, 0); c.stroke();
      c.strokeStyle = '#eee'; c.lineWidth = 0.8;
      c.beginPath(); c.moveTo(-26, 2); c.lineTo(22, 2); c.stroke();
      c.restore();
      paw(6 + saw, 0);
      break;
    }
    case 'cello': {
      c.fillStyle = '#9c4718'; c.strokeStyle = '#4a1f05'; c.lineWidth = 1.4;
      c.beginPath(); c.ellipse(36, 10, 11, 17, 0, 0, Math.PI * 2); c.fill(); c.stroke();
      c.fillStyle = '#1b1b1b'; c.fillRect(34.5, -38, 3, 44);
      c.beginPath(); c.arc(36, -40, 3, 0, Math.PI * 2); c.fill();
      c.strokeStyle = '#555'; c.lineWidth = 1.5;
      c.beginPath(); c.moveTo(36, 27); c.lineTo(36, 32); c.stroke();          // endpin
      paw(34, -20);
      c.strokeStyle = '#5a2608'; c.lineWidth = 1.8;
      c.beginPath(); c.moveTo(14 + saw, 12); c.lineTo(62 + saw, 6); c.stroke();
      paw(16 + saw, 12);
      break;
    }
    case 'guitar': case 'ukulele': {
      const k = kind === 'guitar' ? 1 : 0.7;
      c.save(); c.translate(12, 12); c.rotate(-0.35); c.scale(k, k);
      c.fillStyle = kind === 'guitar' ? '#d9913d' : '#e8b66a'; c.strokeStyle = '#6b3a10'; c.lineWidth = 1.3;
      c.beginPath(); c.ellipse(-6, 0, 12, 11, 0, 0, Math.PI * 2); c.ellipse(12, 0, 9, 8, 0, 0, Math.PI * 2); c.fill(); c.stroke();
      c.fillStyle = '#3a2410'; c.beginPath(); c.arc(6, 0, 3.4, 0, Math.PI * 2); c.fill();
      c.fillStyle = '#4a2a10'; c.fillRect(18, -2, 34, 4); c.fillRect(50, -3.5, 8, 7);
      c.restore();
      paw(12 + Math.cos(-0.35) * 46 * k, 12 + Math.sin(-0.35) * 46 * k);      // fretting paw
      paw(14, 10 + bob * 1.5);                                                  // strumming paw
      break;
    }
    case 'piano': {
      c.fillStyle = '#222'; c.fillRect(26, 6, 46, 9);
      c.fillStyle = '#fff'; c.fillRect(27, 7, 44, 5);
      c.fillStyle = '#222';
      for (let i = 0; i < 11; i++) c.fillRect(27 + i * 4, 7, 0.6, 5);
      for (const i of [0, 1, 3, 4, 5, 7, 8]) c.fillRect(29.5 + i * 4, 7, 2, 3);
      c.strokeStyle = '#555'; c.lineWidth = 2;
      c.beginPath(); c.moveTo(32, 15); c.lineTo(28, 30); c.moveTo(66, 15); c.lineTo(70, 30); c.stroke();
      paw(36, 6 + (play ? Math.max(0, Math.sin(t * 20)) * 2 : 0));
      paw(54, 6 + (play ? Math.max(0, -Math.sin(t * 20)) * 2 : 0));
      break;
    }
    case 'glock': {
      const bars = ['#e74c3c', '#f39c12', '#f1c40f', '#2ecc71', '#3498db', '#9b59b6'];
      c.fillStyle = '#5a3a1e'; c.fillRect(26, 22, 44, 5);
      bars.forEach((col, i) => { c.fillStyle = col; c.fillRect(28 + i * 7, 14 - i * 0.8, 5, 10 + i * 0.8); });
      const hit = play ? Math.abs(Math.sin(t * 15)) * 6 : 3;
      c.strokeStyle = '#7a4a1c'; c.lineWidth = 1.6;
      c.beginPath(); c.moveTo(34, 2 - hit); c.lineTo(46, 12 - hit); c.stroke();
      c.fillStyle = '#c0392b'; c.beginPath(); c.arc(46, 12 - hit, 2.6, 0, Math.PI * 2); c.fill();
      paw(33, 2 - hit);
      break;
    }
    case 'voice': {
      // microphone in paw, little notes when singing
      c.strokeStyle = '#333'; c.lineWidth = 3.5; c.lineCap = 'round';
      c.beginPath(); c.moveTo(36, 6); c.lineTo(31, -4 + bob); c.stroke();
      c.fillStyle = '#9aa0a6'; c.strokeStyle = '#444'; c.lineWidth = 1;
      c.beginPath(); c.arc(30, -6 + bob, 4.2, 0, Math.PI * 2); c.fill(); c.stroke();
      paw(36, 6);
      if (play) {  // open mouth while singing
        c.fillStyle = '#5a1a2a'; c.beginPath(); c.ellipse(21, -6, 2.6, 1.4 + Math.abs(Math.sin(t * 12)) * 1.6, 0, 0, Math.PI * 2); c.fill();
      }
      break;
    }
  }
}
function bubble(c, x, y, txt) {
  c.font = 'bold 18px Trebuchet MS, sans-serif';
  const w = c.measureText(txt).width + 24;
  x = clamp(x - w / 2, 8, W - w - 8);
  y = clamp(y, 40, H - 10);
  c.fillStyle = '#fff'; c.strokeStyle = '#2a1d3a'; c.lineWidth = 3;
  c.beginPath(); c.roundRect(x, y - 30, w, 34, 12); c.fill(); c.stroke();
  c.fillStyle = '#2a1d3a'; c.textAlign = 'left'; c.fillText(txt, x + 12, y - 7);
}

// The arena: a giant treble staff. Rows (lines and spaces) are highlighted:
// yours in green, Evil Gary's in purple, and during a glissando wall the
// danger rows flash red and the safe row glows.
function drawStage(c, st, myRow, t) {
  const g = c.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#3a2a5c'); g.addColorStop(1, '#22183a');
  c.fillStyle = g; c.fillRect(0, 0, W, H);
  const sp = c.createRadialGradient(W / 2, -60, 20, W / 2, 120, 520);
  sp.addColorStop(0, '#fff2'); sp.addColorStop(1, '#fff0');
  c.fillStyle = sp; c.fillRect(0, 0, W, H);

  const rows = st ? st.rows : [0, 1, 2, 3, 4, 5, 6];
  const band = (row, color) => { c.fillStyle = color; c.fillRect(0, rowY(row) - ROW_PX / 2, W, ROW_PX); };
  if (st) {
    for (let r = 0; r < 7; r++) if (!rows.includes(r)) band(r, '#0000004d');   // off-limits rows
    const wall = st.gary.wall;
    if (wall) {
      const pulse = 0.18 + 0.12 * Math.sin(t * 18);
      for (const r of rows) band(r, r === wall.safe ? 'rgba(60,196,124,0.35)' : `rgba(255,60,60,${pulse})`);
    } else if (st.mode === 'coop' && st.gary.hp > 0) {
      band(st.gary.row, 'rgba(139,47,201,0.22)');
    }
    if (myRow !== null && myRow !== undefined) band(myRow, 'rgba(182,255,92,0.12)');
  }
  // Big faint treble clef, curled around the G line like the real thing.
  c.save();
  c.globalAlpha = 0.12;
  c.translate(-12, rowY(8) - 14 * 12.5);
  c.scale(12.5, 12.5);
  c.strokeStyle = '#fff'; c.lineWidth = 2.2; c.lineCap = 'round';
  if (!view.clef) view.clef = new Path2D(CLEF);
  c.stroke(view.clef);
  c.restore();
  // Staff lines: E G B D F
  c.strokeStyle = 'rgba(255,255,255,0.55)'; c.lineWidth = 3;
  for (let i = 0; i < 5; i++) { const y = rowY(i * 2); c.beginPath(); c.moveTo(14, y); c.lineTo(W - 14, y); c.stroke(); }
  // Row letters on the right edge
  c.textAlign = 'center'; c.textBaseline = 'middle';
  for (let r = 0; r < 7; r++) {
    const on = rows.includes(r);
    const y = rowY(r);
    const col = on ? (r === myRow ? '#b6ff5c' : '#ffffffd0') : '#ffffff40';
    if (r % 2 === 0) { c.fillStyle = '#2b2141'; c.beginPath(); c.arc(W - 30, y, 14, 0, Math.PI * 2); c.fill(); }
    c.font = `bold ${on ? 22 : 16}px Trebuchet MS, sans-serif`;
    c.fillStyle = col;
    c.fillText(ROW_LETTER[r], W - 30, y + 1);
  }
  c.textBaseline = 'alphabetic';
  // curtains
  c.fillStyle = '#7a1630';
  for (const side of [0, 1]) {
    c.beginPath();
    const x0 = side ? W : 0, dir = side ? -1 : 1;
    c.moveTo(x0, 0); c.lineTo(x0 + dir * 12, 0);
    c.quadraticCurveTo(x0 + dir * 4, H / 2, x0 + dir * 10, H); c.lineTo(x0, H); c.fill();
  }
}

function render(st, age, myId, t, dt) {
  const c = ctx;
  const me = st && st.players[myId];
  const myRowShown = me && !me.down ? (predict.until > performance.now() ? predict.row : me.row) : null;
  drawStage(c, st, myRowShown, t);
  if (!st) return;
  const g = st.gary;
  const coop = st.mode === 'coop';

  // Fish snacks
  for (const it of st.items) {
    const y = rowY(it.row) + Math.sin(t * 4 + it.id) * 4;
    c.globalAlpha = it.life < 1.5 ? 0.4 + 0.6 * Math.abs(Math.sin(t * 10)) : 1;
    c.font = '30px serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText('🐟', coop ? 360 : 500, y);
    c.textBaseline = 'alphabetic'; c.globalAlpha = 1;
  }

  // Gary
  if (view.garyPos === null) view.garyPos = g.pos;
  view.garyPos += (g.pos - view.garyPos) * Math.min(1, dt * 12);
  const gy = coop ? rowY(view.garyPos) : 46;
  const gs = coop ? 1.45 : 0.9;
  const shake = g.hurt > 0 ? (Math.random() - 0.5) * 8 : 0;
  if (coop && g.hp <= 0) drawCat(c, g.x, gy, gs, '#4a4458', -1, { evil: true, down: true, t });
  else drawCat(c, g.x + shake, gy - (coop ? 6 : 0), gs, '#4a4458', -1, { evil: true, playing: true, hurt: g.hurt > 0, t });
  if (coop && g.hp > 0) {
    c.font = 'bold 13px Trebuchet MS, sans-serif'; c.textAlign = 'center'; c.fillStyle = '#d9b3ff';
    c.fillText(`🎯 ${ROW_LETTER[g.row]}`, g.x, gy + 50);
  }
  if (g.sayT > 0 && g.say) {
    if (coop) bubble(c, g.x - 70, gy - 80, g.say); else bubble(c, g.x + 170, 52, g.say);
  }

  // Players
  for (const id of st.order) {
    const p = st.players[id];
    let target = p.row;
    if (id === myId && predict.until > performance.now() && !p.down) target = predict.row;
    let shown = view.pos[id];
    if (game.sim || shown === undefined || Math.abs(shown - p.pos) > 1.6) shown = p.pos;
    if (!game.sim && !p.down) {
      const d = target - shown, m = MOVE_SPEED * dt;
      shown = Math.abs(d) <= m ? target : shown + Math.sign(d) * m;
    }
    view.pos[id] = shown;
    const y = rowY(shown);
    const face = p.team === 0 ? 1 : -1;
    // charge ring for your own Power Meow
    if (id === myId && !p.down) {
      const ch = chargeLevel();
      if (ch > 0.15 && held.letter && STEP[held.letter] === target) {
        c.strokeStyle = 'rgba(255,210,63,0.85)'; c.lineWidth = 5;
        c.beginPath(); c.arc(p.x + face * 6, y - 4, 36, -Math.PI / 2, -Math.PI / 2 + ch * Math.PI * 2); c.stroke();
      }
    }
    drawCat(c, p.x, y - 4, 0.8, p.color, face, { down: p.down, t: t + p.x, playing: (p.cd.fire || 0) > 0.1, inst: p.inst });
    if (p.down) {
      c.fillStyle = '#fff'; c.font = 'bold 16px sans-serif'; c.textAlign = 'center';
      c.fillText('z Z z', p.x, y - 34 - (t * 10 % 10));
      if (p.rev > 0) { c.fillStyle = '#3cc47c'; c.fillRect(p.x - 20, y + 30, 40 * p.rev / 2, 4); }
    }
    c.textAlign = 'center'; c.font = 'bold 12px Trebuchet MS, sans-serif';
    c.fillStyle = id === myId ? '#b6ff5c' : '#fff';
    c.fillText(p.name + (id === myId ? ' (you)' : ''), p.x, y - 44);
    c.fillStyle = '#0008'; c.fillRect(p.x - 20, y + 23, 40, 5);
    c.fillStyle = p.hp > 40 ? '#3cc47c' : '#e5484d'; c.fillRect(p.x - 20, y + 23, 40 * p.hp / p.max, 5);
    if (st.mode === 'pvp') { c.fillStyle = p.team ? '#111' : '#f4a63a'; c.fillRect(p.x - 20, y + 29, 40, 3); }
  }

  // Projectiles (extrapolated for smoothness between network snapshots)
  for (const pr of st.proj) {
    const x = pr.x + pr.vx * age, y = rowY(pr.row);
    c.textAlign = 'center'; c.textBaseline = 'middle';
    if (pr.k === 'sour') {
      const wob = Math.sin(t * 12 + pr.id) * 3;
      c.font = 'bold 36px serif';
      c.fillStyle = '#9be33a'; c.strokeStyle = '#2b4d0a'; c.lineWidth = 3;
      c.strokeText('♪', x, y + wob); c.fillText('♪', x, y + wob);
      c.strokeStyle = '#9be33a88'; c.lineWidth = 2;
      const dir = pr.vx < 0 ? 1 : -1;
      for (let i = 0; i < 3; i++) { c.beginPath(); c.moveTo(x + dir * (16 + i * 8), y - 10 + i * 6); c.lineTo(x + dir * (28 + i * 8), y - 10 + i * 6); c.stroke(); }
    } else {
      const big = pr.k === 'power';
      c.font = `bold ${big ? 52 : 32}px serif`;
      c.fillStyle = big ? '#ffd23f' : pr.c; c.strokeStyle = '#fff'; c.lineWidth = big ? 4 : 3;
      c.strokeText('♫', x, y); c.fillText('♫', x, y);
    }
    c.textBaseline = 'alphabetic';
  }
  // Floating text
  for (const f of view.floaters) {
    c.globalAlpha = clamp(f.life, 0, 1);
    c.font = 'bold 22px Trebuchet MS, sans-serif'; c.textAlign = 'center';
    c.fillStyle = f.c; c.strokeStyle = '#000'; c.lineWidth = 3;
    c.strokeText(f.txt, f.x, f.y); c.fillText(f.txt, f.x, f.y);
    c.globalAlpha = 1;
  }
  if (view.flash > 0) { c.fillStyle = view.flashC; c.globalAlpha = view.flash; c.fillRect(0, 0, W, H); c.globalAlpha = 1; }
}

/* ============================================================
 * UI plumbing
 * ============================================================ */
let currentScreen = 'title';
function show(name) {
  document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
  $('#scr-' + name).classList.add('active');
  currentScreen = name;
}
let bannerTimer;
function banner(txt, ms = 1800) {
  const el = $('#banner');
  el.textContent = txt;
  el.classList.add('show');
  clearTimeout(bannerTimer);
  bannerTimer = setTimeout(() => el.classList.remove('show'), ms);
}

function initSettings() {
  $('#set-name').value = settings.name;
  $('#set-name').oninput = e => { settings.name = e.target.value.slice(0, 16); saveSettings(); };
  const sw = $('#set-colors');
  sw.innerHTML = '';
  COLORS.forEach(col => {
    const b = document.createElement('button');
    b.style.background = col;
    b.className = col === settings.color ? 'sel' : '';
    b.onclick = e => { e.preventDefault(); settings.color = col; saveSettings(); initSettings(); };
    sw.appendChild(b);
  });
  const sel = $('#set-instrument');
  const groups = {};
  for (const [k, v] of Object.entries(INSTRUMENTS)) (groups[v.group] = groups[v.group] || []).push(`<option value="${k}">${esc(v.name)}</option>`);
  sel.innerHTML = Object.entries(groups).map(([g, opts]) => `<optgroup label="${esc(g)}">${opts.join('')}</optgroup>`).join('');
  sel.value = settings.instrument;
  sel.onchange = e => { settings.instrument = e.target.value; saveSettings(); };
  $('#set-difficulty').value = settings.difficulty;
  $('#set-difficulty').onchange = e => { settings.difficulty = e.target.value; saveSettings(); };
  $('#set-headphones').checked = settings.headphones;
  $('#set-headphones').onchange = e => { settings.headphones = e.target.checked; saveSettings(); };
  $('#set-fingering').checked = settings.fingering;
  $('#set-fingering').onchange = e => { settings.fingering = e.target.checked; saveSettings(); };
  $('#set-sens').value = settings.sens;
  $('#set-sens').oninput = e => { settings.sens = +e.target.value; saveSettings(); };
  $('#set-vol').value = settings.vol;
  $('#set-vol').oninput = e => { settings.vol = +e.target.value; saveSettings(); if (master) master.gain.value = settings.vol / 10; };
}

// Mic permission gate: resolves once the player chose mic or keyboard.
function ensureMic() {
  audio();
  if (mic.decided) return Promise.resolve();
  return new Promise(resolve => {
    $('#mic-overlay').classList.remove('hidden');
    $('#mic-error').textContent = '';
    $('#mic-allow').onclick = async () => {
      try {
        await enableMic();
        mic.decided = true;
        $('#mic-overlay').classList.add('hidden');
        resolve();
      } catch (e) {
        $('#mic-error').textContent = 'Could not open the microphone (' + e.message + '). You can still play with the keyboard.';
      }
    };
    $('#mic-skip').onclick = () => { mic.decided = true; $('#mic-overlay').classList.add('hidden'); resolve(); };
  });
}

/* ============================================================
 * Game session (solo, or networked as host/guest)
 * ============================================================ */
const game = {
  running: false, solo: false, sim: null, state: null, recvAt: 0, myId: 'me',
  lastEv: 0, cards: null, cardsKey: '', overShown: false, overAt: 0, lastT: 0, hudAt: 0,
};
const predict = { row: 0, until: 0 };

function startSolo() {
  game.solo = true;
  game.myId = 'me';
  game.sim = Sim.create('coop', settings.difficulty, [{ id: 'me', name: settings.name || 'You', color: settings.color, instrument: settings.instrument }]);
  enterGame();
}
function enterGame() {
  game.running = true;
  game.overShown = false;
  game.overAt = 0;
  view.pos = {}; view.floaters = []; view.garyPos = null;
  predict.until = 0;
  const st = game.sim || game.state;
  game.lastEv = st ? st.seq - (game.sim ? st.ev.length : 0) : -1;
  game.cardsKey = '';
  if (st) updateCards(st);
  show('game');
}
function stopGame() { game.running = false; game.sim = null; game.state = null; }
function curState() { return game.sim || game.state; }

// kind: 'n' (note started) or 'p' (note held long enough for a Power Meow)
function onNote(letter, kind) {
  if (currentScreen === 'practice' || currentScreen === 'lobby') {
    if (kind !== 'n') return;
    flashCard(practiceCards, letter);
    if (practiceCards && practiceCards[letter]) practiceCards[letter].classList.add('lit');
    return;
  }
  if (currentScreen !== 'game' || !game.running) return;
  if (kind === 'n') flashCard(game.cards, letter);
  const st = curState();
  if (game.sim) {
    Sim.input(game.sim, game.myId, letter, kind);
  } else if (st) {
    Net.queue.push(kind + letter.toLowerCase());
    // Predict our own movement so it feels instant despite network delay.
    const me = st.players[game.myId];
    const r = STEP[letter];
    if (kind === 'n' && me && !me.down && st.countdown <= 0 && st.rows.includes(r)) {
      predict.row = r;
      predict.until = performance.now() + 800;
    }
  }
}

function processEvents(st) {
  if (game.lastEv < 0) { game.lastEv = st.seq; return; }  // joined mid-game: skip history
  for (const e of st.ev) {
    if (e.s <= game.lastEv) continue;
    game.lastEv = e.s;
    if (e.t === 'gary') playGary(e.rows ? e.rows.map(rowConcertMidi) : e.n.filter(n => n > 0), e.d, e.rows ? 0 : e.sour, e.chord);
    else if (e.t === 'banner') banner(e.txt, 2200);
    else if (e.t === 'fx') {
      if (SFX[e.k]) SFX[e.k]();
      if (e.k === 'wall') { view.flash = 0.5; view.flashC = '#ff3b3b'; }
      if (e.txt) view.floaters.push({ x: e.x, y: e.y, txt: e.txt, c: e.c, life: 1.2 });
    }
  }
  if (st.seq < game.lastEv) game.lastEv = st.seq;
}

function updateHUD(st) {
  $('#gary-hp').style.width = (st.mode === 'coop' ? 100 * st.gary.hp / st.gary.max : 100) + '%';
  $('#hud-gary .lbl').textContent = st.mode === 'coop' ? 'EVIL GARY' : 'CAT FIGHT! Team Tabby 🧡 vs Team Tuxedo 🖤';
  $('#hud-gary .bar').style.display = st.mode === 'coop' ? '' : 'none';
  $('#hud-teams').innerHTML = st.order.map(id => {
    const p = st.players[id];
    return `<div class="pchip ${id === game.myId ? 'me' : ''} ${p.down ? 'down' : ''}">
      <div class="name"><span class="dot" style="background:${p.color}"></span>${esc(p.name)}${st.mode === 'pvp' ? (p.team ? ' 🖤' : ' 🧡') : ''}</div>
      <div class="bar"><div style="width:${100 * p.hp / p.max}%"></div></div></div>`;
  }).join('');
}
// Each card is a row of the staff. Its label tells you what playing it does right now.
function updateCards(st) {
  const key = st.rows.join(',') + settings.instrument + settings.fingering;
  if (key !== game.cardsKey) {
    game.cards = buildPiano($('#game-cards'), st.rows.map(r => ROW_LETTER[r]));
    game.cardsKey = key;
  }
  const me = st.players[game.myId];
  const myRow = me ? (predict.until > performance.now() ? predict.row : me.row) : -1;
  const shownPos = me ? (view.pos[game.myId] ?? me.pos) : 0;
  const arrived = me && Math.abs(shownPos - myRow) < ARRIVED;
  const garyRow = st.mode === 'coop' && st.gary.hp > 0 ? st.gary.row : -1;
  const wall = st.gary.wall;
  for (const l in game.cards) {
    const r = STEP[l], el = game.cards[l];
    el.classList.toggle('held', held.letter === l);
    let html;
    if (!st.rows.includes(r)) html = '';
    else if (me && me.down) html = '😴 napping…';
    else if (wall && r === wall.safe) html = r === myRow ? '🛟 SAFE! Stay here' : '🛟 SAFE: go here!';
    else if (r === myRow && !arrived) html = '🐾 moving…';
    else if (r === myRow && r === garyRow) html = '🔥 FIRE at Gary!';
    else if (r === myRow) html = '♫ Fire (hold = power)';
    else if (r === garyRow) html = `🎯 Gary ${r > myRow ? '⬆️' : '⬇️'}`;
    else html = r > myRow ? '⬆️ move up' : '⬇️ move down';
    setCardLabel(el, html);
    el.classList.toggle('here', r === myRow);
    el.classList.toggle('target', r === garyRow);
    el.classList.toggle('safe', !!wall && r === wall.safe);
    el.classList.toggle('danger', !!wall && r !== wall.safe && st.rows.includes(r));
  }
}

function showResults(st) {
  game.overShown = true;
  const coop = st.mode === 'coop';
  let title, text;
  if (coop) {
    title = st.over.win ? '🎉 Evil Gary is defeated!' : '😿 Evil Gary wins…';
    text = st.over.win ? 'His recorder squeaks one last sour note. The music is saved!' : 'Practice your notes and try again!';
  } else {
    title = st.over.winner === 0 ? '🧡 Team Tabby wins!' : st.over.winner === 1 ? '🖤 Team Tuxedo wins!' : 'Everybody is napping. Draw!';
    const me = st.players[game.myId];
    text = me && me.team === st.over.winner ? 'Your team won the cat fight!' : 'Evil Gary applauds… suspiciously.';
  }
  $('#res-title').textContent = title;
  $('#res-text').textContent = text;
  $('#res-stats').innerHTML = st.order.map(id => {
    const p = st.players[id];
    return `<li><span class="dot" style="background:${p.color}"></span><b>${esc(p.name)}</b>
      <span class="tagx">⚔️ ${p.s.dmg} dmg · 🎵 ${p.s.notes} notes · ♫ ${p.s.shots} shots · 🐟 ${p.s.fish} fish</span></li>`;
  }).join('');
  const canRestart = game.solo || Net.isHost;
  $('#res-again').disabled = !canRestart;
  $('#res-again').textContent = canRestart ? 'Play Again' : 'Waiting for host…';
  $('#res-menu').textContent = game.solo ? 'Main Menu' : (Net.isHost ? 'Back to Lobby' : 'Leave Room');
  show('results');
}

/* ============================================================
 * Networking (polling relay via api.php)
 * ============================================================ */
const Net = {
  room: null, pid: null, token: null, isHost: false, players: [], status: 'lobby', mode: 'coop',
  difficulty: 'easy', game: 0, version: -1, inputAck: 0, queue: [], flags: {}, timer: null, fails: 0,
};
async function api(action, body) {
  const r = await fetch('api.php?action=' + action, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}),
  });
  let j;
  try { j = await r.json(); } catch { throw new Error('Could not reach the multiplayer server. Try reloading the page.'); }
  if (!j.ok) throw new Error(j.error || 'Server error');
  return j;
}
function me() { return { name: settings.name || 'Cat', color: settings.color, instrument: settings.instrument }; }

async function netCreate() {
  $('#mp-error').textContent = '';
  try {
    const r = await api('create', Object.assign(me(), { mode: $('#mp-mode').value, difficulty: $('#mp-difficulty').value }));
    netEnter(r);
  } catch (e) { $('#mp-error').textContent = e.message; }
}
async function netJoin(code) {
  $('#mp-error').textContent = '';
  code = (code || $('#mp-code').value).trim().toUpperCase();
  if (!/^[A-Z]{4}$/.test(code)) { $('#mp-error').textContent = 'Room codes are 4 letters.'; return; }
  try { netEnter(await api('join', Object.assign(me(), { room: code }))); }
  catch (e) { $('#mp-error').textContent = e.message; }
}
function netEnter(r) {
  Object.assign(Net, { room: r.room, pid: r.pid, token: r.token, version: -1, inputAck: 0, queue: [], flags: {}, game: -1, fails: 0 });
  history.replaceState(null, '', '?room=' + r.room);
  game.solo = false;
  game.myId = r.pid;
  $('#lobby-code').textContent = r.room;
  $('#lobby-link').value = location.origin + location.pathname + '?room=' + r.room;
  show('lobby');
  clearTimeout(Net.timer);
  netTick();
}
function netLeave(msg) {
  if (Net.room) api('leave', { room: Net.room, pid: Net.pid, token: Net.token }).catch(() => {});
  clearTimeout(Net.timer);
  Net.room = null;
  history.replaceState(null, '', location.pathname);
  stopGame();
  show(msg ? 'mp' : 'title');
  if (msg) $('#mp-error').textContent = msg;
}

async function netTick() {
  if (!Net.room) return;
  const body = { room: Net.room, pid: Net.pid, token: Net.token, ack: Net.version };
  const sent = Net.queue.splice(0);
  if (sent.length) body.inputs = sent;
  if (Net.isHost) {
    body.inputAck = Net.inputAck;
    Object.assign(body, Net.flags);
    if (game.sim && game.running && !Net.flags.start) body.state = game.sim;
  }
  const flags = Net.flags;
  Net.flags = {};
  try {
    const r = await api('sync', body);
    Net.fails = 0;
    netHandle(r);
  } catch (e) {
    Net.queue.unshift(...sent);
    if (Net.isHost) Net.flags = Object.assign(flags, Net.flags);
    if (/Room not found|Not in room/.test(e.message)) { netLeave('You left the room (' + e.message + ').'); return; }
    if (++Net.fails > 25) { netLeave('Lost connection to the room.'); return; }
  }
  Net.timer = setTimeout(netTick, Net.isHost ? 100 : 120);
}

function netHandle(r) {
  Net.players = r.players;
  Net.mode = r.mode; Net.difficulty = r.difficulty;
  const wasHost = Net.isHost;
  Net.isHost = r.host === Net.pid;
  Net.version = r.version;
  const plist = () => r.players.map(p => ({ id: p.id, name: p.name, color: p.color, instrument: p.instrument }));

  if (r.status === 'lobby') {
    Net.status = 'lobby';
    if (game.running || currentScreen === 'results') { stopGame(); show('lobby'); }
    renderLobby();
    return;
  }
  if (r.game !== Net.game) {
    Net.game = r.game;
    stopGame();
    if (Net.isHost) game.sim = Sim.create(r.mode, r.difficulty, plist());
    else if (r.state) { game.state = r.state; game.recvAt = performance.now(); }
    enterGame();
    if (!Net.isHost && !r.state) game.lastEv = -1;
  }
  Net.status = 'playing';
  if (Net.isHost) {
    if (!game.sim) {
      // Promoted to host mid-game: continue from the last snapshot.
      const base = r.state || game.state;
      game.sim = base ? JSON.parse(JSON.stringify(base)) : Sim.create(r.mode, r.difficulty, plist());
      game.state = null;
      if (!wasHost) banner('You are now the host 👑', 1500);
    }
    const ids = new Set(r.players.map(p => p.id));
    for (const p of r.players) if (!game.sim.players[p.id]) Sim.addPlayer(game.sim, { id: p.id, name: p.name, color: p.color, instrument: p.instrument });
    for (const id of [...game.sim.order]) if (!ids.has(id)) Sim.removePlayer(game.sim, id);
    for (const inp of r.inputs || []) {
      if (inp.seq <= Net.inputAck) continue;
      Net.inputAck = inp.seq;
      if (inp.pid === Net.pid) continue;
      const m = /^([np])([a-g])$/.exec(inp.a);
      if (m) Sim.input(game.sim, inp.pid, m[2].toUpperCase(), m[1]);
    }
  } else if (r.state) {
    if (!game.state && game.lastEv === 0) game.lastEv = -1;
    game.state = r.state;
    game.recvAt = performance.now();
  }
}

function renderLobby() {
  if (currentScreen !== 'lobby' && currentScreen !== 'practice') return;
  $('#lobby-mode').innerHTML = `<b>${Net.mode === 'coop' ? '🤝 Co-op vs Evil Gary' : '⚔️ Cat Fight: Team Tabby vs Team Tuxedo'}</b> · ${Net.difficulty}`;
  $('#lobby-host-opts').style.display = Net.isHost ? '' : 'none';
  if (document.activeElement !== $('#lobby-mode-sel')) $('#lobby-mode-sel').value = Net.mode;
  if (document.activeElement !== $('#lobby-diff-sel')) $('#lobby-diff-sel').value = Net.difficulty;
  $('#lobby-players').innerHTML = Net.players.map(p => `<li><span class="dot" style="background:${esc(p.color)}"></span>
    <b>${esc(p.name)}</b>${p.id === Net.pid ? ' (you)' : ''}
    <span class="tagx">${esc(instOf(p.instrument).name)}</span></li>`).join('');
  $('#lobby-start').style.display = Net.isHost ? '' : 'none';
  const need = Net.mode === 'pvp' && Net.players.length < 2;
  $('#lobby-start').disabled = need;
  $('#lobby-wait').textContent = Net.isHost
    ? (need ? 'Cat Fight needs at least 2 players.' : `You're the host. Start when everyone's in! (${Net.players.length}/8)`)
    : 'Waiting for the host to start…';
}

/* ============================================================
 * Main loop
 * ============================================================ */
let practiceCards = null;
function loop(ts) {
  requestAnimationFrame(loop);
  pollMic();
  checkCharge();
  const t = ts / 1000;
  const dt = game.lastT ? Math.min(0.1, t - game.lastT) : 0;
  game.lastT = t;

  if (currentScreen === 'practice') renderTuner($('#practice-tuner'));
  if (currentScreen === 'title') drawTitle(t);
  if (currentScreen === 'settings') drawPreview(t);
  if (currentScreen !== 'game' && currentScreen !== 'results') return;
  if (!game.running) return;

  if (game.sim) Sim.step(game.sim, dt);
  const st = curState();
  view.floaters.forEach(f => { f.y -= 40 * dt; f.life -= dt; });
  view.floaters = view.floaters.filter(f => f.life > 0);
  if (view.flash > 0) view.flash -= dt * 1.5;
  if (!st) { drawStage(ctx, null, null, t); return; }
  processEvents(st);
  const age = game.sim ? 0 : Math.min(0.5, (performance.now() - game.recvAt) / 1000);
  if (currentScreen === 'game') {
    render(st, age, game.myId, t, dt);
    renderTuner($('#game-tuner'));
    if (ts - game.hudAt > 80) { game.hudAt = ts; updateHUD(st); updateCards(st); }
  }
  if (st.over && !game.overShown) {
    if (!game.overAt) game.overAt = ts;
    if (ts - game.overAt > 2500) { game.overAt = 0; showResults(st); }
  }
}

const tctx = $('#title-canvas').getContext('2d');
const pctx = $('#set-preview').getContext('2d');
function drawPreview(t) {
  const c = pctx;
  c.clearRect(0, 0, 220, 150);
  drawCat(c, 80, 96, 1.25, settings.color, 1, { t, playing: true, inst: settings.instrument });
}
function drawTitle(t) {
  const c = tctx;
  c.clearRect(0, 0, 520, 260);
  c.strokeStyle = 'rgba(255,255,255,0.25)'; c.lineWidth = 2;
  for (let i = 0; i < 5; i++) { c.beginPath(); c.moveTo(0, 110 + i * 22); c.lineTo(520, 110 + i * 22); c.stroke(); }
  drawCat(c, 120, 176, 1.4, settings.color, 1, { t, playing: true, inst: settings.instrument });
  drawCat(c, 400, 160, 1.9, '#4a4458', -1, { evil: true, playing: true, t });
  c.font = 'bold 34px serif'; c.textAlign = 'center';
  for (let i = 0; i < 3; i++) {
    const p = (t * 0.35 + i / 3) % 1;
    c.fillStyle = settings.color; c.fillText('♫', 180 + p * 150, 150 - Math.sin(p * Math.PI) * 40);
    c.fillStyle = '#9be33a'; c.fillText('♪', 330 - p * 150, 130 + Math.sin(p * Math.PI) * 40);
  }
}

/* ============================================================
 * Wiring
 * ============================================================ */
document.querySelectorAll('[data-go]').forEach(b => b.addEventListener('click', async () => {
  const go = b.dataset.go;
  audio();
  if (go === 'solo') { await ensureMic(); startSolo(); }
  else if (go === 'practice') { await ensureMic(); openPractice(); }
  else if (go === 'settings') { initSettings(); show('settings'); }
  else if (go === 'title' && Net.room && currentScreen === 'practice') { show('lobby'); renderLobby(); }
  else show(go);
}));
function openPractice() {
  practiceCards = buildPiano($('#practice-cards'), ROW_LETTER, true);
  show('practice');
}
$('#mp-create').onclick = async () => { await ensureMic(); netCreate(); };
$('#mp-join').onclick = async () => { await ensureMic(); netJoin(); };
$('#lobby-copy').onclick = () => { navigator.clipboard?.writeText($('#lobby-link').value); $('#lobby-copy').textContent = 'Copied!'; setTimeout(() => ($('#lobby-copy').textContent = 'Copy'), 1500); };
$('#lobby-start').onclick = () => { audio(); Net.flags.start = 1; };
$('#lobby-leave').onclick = () => netLeave();
$('#lobby-practice').onclick = () => openPractice();
$('#lobby-mode-sel').onchange = e => { Net.flags.settings = Object.assign(Net.flags.settings || {}, { mode: e.target.value }); };
$('#lobby-diff-sel').onchange = e => { Net.flags.settings = Object.assign(Net.flags.settings || {}, { difficulty: e.target.value }); };
$('#btn-quit').onclick = () => {
  if (game.solo) { stopGame(); show('title'); }
  else if (confirm('Leave this room?')) netLeave();
};
$('#res-again').onclick = () => {
  if (game.solo) startSolo();
  else if (Net.isHost) Net.flags.start = 1;
};
$('#res-menu').onclick = () => {
  if (game.solo) { stopGame(); show('title'); }
  else if (Net.isHost) Net.flags.lobby = 1;
  else netLeave();
};
document.addEventListener('keydown', e => {
  if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT' || e.repeat) return;
  const k = e.key.toUpperCase();
  if (/^[A-G]$/.test(k)) { audio(); noteOn(k, 'key:' + k); }
});
document.addEventListener('keyup', e => {
  const k = e.key.toUpperCase();
  if (/^[A-G]$/.test(k)) noteOff('key:' + k);
});
window.addEventListener('blur', () => noteOff());
window.addEventListener('beforeunload', () => {
  if (Net.room) navigator.sendBeacon?.('api.php?action=leave', JSON.stringify({ room: Net.room, pid: Net.pid, token: Net.token }));
});

// Keep the page at its normal size on phones. iOS Safari ignores the viewport
// tag's user-scalable=no and only partly honours touch-action, so its pinch
// and double-tap gestures are cancelled here too.
function noZoom() {
  const stop = e => e.preventDefault();
  ['gesturestart', 'gesturechange', 'gestureend'].forEach(t => document.addEventListener(t, stop, { passive: false }));
  document.addEventListener('touchmove', e => { if (e.touches.length > 1 || (e.scale && e.scale !== 1)) e.preventDefault(); }, { passive: false });
  // A second tap close to the first within 350 ms is a double-tap: cancel its
  // default (the zoom). Text fields are left alone so a double-tap still selects a word.
  let last = { t: -Infinity, x: 0, y: 0 };
  document.addEventListener('touchend', e => {
    const t = performance.now(), pt = e.changedTouches[0];
    if (!pt) return;
    const near = Math.hypot(pt.clientX - last.x, pt.clientY - last.y) < 40;
    if (t - last.t < 350 && near && !e.target.closest('input, select, textarea')) e.preventDefault();
    last = { t, x: pt.clientX, y: pt.clientY };
  }, { passive: false });
  document.addEventListener('dblclick', stop, { passive: false });
}
noZoom();

(function boot() {
  initSettings();
  const code = new URLSearchParams(location.search).get('room');
  if (code) {
    $('#mp-code').value = code.toUpperCase();
    show('mp');
    $('#mp-join').focus();
  }
  requestAnimationFrame(loop);
})();
