/* Evil Gary: Recorder Showdown
 * ------------------------------------------------------------
 * Play the note shown on each card to perform that action.
 * Pitch detection listens for the note NAME (pitch class), so any octave of
 * any instrument works. Transposing instruments are handled via settings.
 */
'use strict';

/* ============================================================
 * Constants
 * ============================================================ */
const W = 1000, H = 480;
const laneY = l => 125 + l * 125;

const ACTIONS = {
  attack: { label: 'Attack', icon: '⚔️' },
  up:     { label: 'Move Up', icon: '⬆️' },
  down:   { label: 'Move Down', icon: '⬇️' },
  shield: { label: 'Shield', icon: '🛡️' },
  heal:   { label: 'Purr / Heal', icon: '💚' },
  power:  { label: 'Power Meow', icon: '💥' },
  retune: { label: 'Retune', icon: '🔧' },
};
const CD = { attack: 0.35, up: 0.12, down: 0.12, shield: 3, heal: 6, power: 8, retune: 1 };
const BASEMAP = { B: 'attack', A: 'up', G: 'down', C: 'shield', D: 'heal', E: 'power', F: 'retune' };
const DIFF = {
  easy:   { letters: ['G', 'A', 'B'], hp: 1, spd: 0.85, atk: 2.7, sour: 10, shriek: false, scramble: false },
  medium: { letters: ['G', 'A', 'B', 'C', 'D'], hp: 1.25, spd: 1, atk: 2.3, sour: 12, shriek: true, scramble: false },
  hard:   { letters: ['E', 'F', 'G', 'A', 'B', 'C', 'D'], hp: 1.5, spd: 1.15, atk: 2.0, sour: 14, shriek: true, scramble: true },
};
// Written pitch on the treble staff (recorder-friendly range E4..D5).
const STEP = { E: 0, F: 1, G: 2, A: 3, B: 4, C: 5, D: 6 };
const WRITTEN_OCT = { E: 4, F: 4, G: 4, A: 4, B: 4, C: 5, D: 5 };
const LETTER_PC = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const PC_NAMES = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'B♭', 'B'];
// Soprano recorder, baroque fingering. 0 = thumb hole, 1..7 = front holes.
const FING = { E: [0, 1, 2, 3, 4, 5, 6], F: [0, 1, 2, 3, 4, 6, 7], G: [0, 1, 2, 3], A: [0, 1, 2], B: [0, 1], C: [0, 2], D: [2] };
const INSTRUMENTS = {
  recorder: { name: 'Soprano / tenor recorder', t: 0, fing: true },
  alto:     { name: 'Alto recorder (reads concert pitch)', t: 0, fing: false },
  concert:  { name: 'Flute, violin, piano, voice, ukulele… (C)', t: 0, fing: false },
  bb:       { name: 'Clarinet, trumpet, tenor sax (B♭)', t: 10, fing: false },
  eb:       { name: 'Alto / bari sax (E♭)', t: 3, fing: false },
  f:        { name: 'French horn (F)', t: 5, fing: false },
};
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
// (unless the player wears headphones), so he can't trigger your actions.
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
function playGary(notes, dur, sour) {
  const ac = audio();
  let t = ac.currentTime + 0.02;
  const nowMs = performance.now();
  notes.forEach((m, i) => {
    recorderNote(m, t, dur * 0.95, 0.16, sour);
    garyGate.push({ pc: ((m % 12) + 12) % 12, from: nowMs + i * dur * 1000, until: nowMs + (i + 1) * dur * 1000 + 180 });
    t += dur;
  });
}
const SFX = {
  shoot: () => { const t = audio().currentTime; noise(t, 0.12, 0.25, 3000, 2, 6000); },
  power: () => { const t = audio().currentTime; noise(t, 0.4, 0.4, 400, 1, 4000); },
  hit:   () => { const t = audio().currentTime; noise(t, 0.15, 0.5, 300, 1, 120); },
  block: () => { const t = audio().currentTime; noise(t, 0.08, 0.35, 5000, 6); noise(t + 0.05, 0.12, 0.25, 7000, 8); },
  heal:  () => { const t = audio().currentTime; for (let i = 0; i < 4; i++) noise(t + i * 0.07, 0.07, 0.15, 180, 4); },
  clash: () => { const t = audio().currentTime; noise(t, 0.1, 0.3, 2000, 5, 800); },
  shriek:() => { const t = audio().currentTime; noise(t, 0.6, 0.5, 2500, 0.7, 500); },
  move:  () => { const t = audio().currentTime; noise(t, 0.06, 0.08, 1500, 2); },
};

/* ============================================================
 * Microphone pitch detection (YIN)
 * ============================================================ */
const mic = { on: false, decided: false, analyser: null, buf: null, level: 0, pc: -1, cents: 0, freq: 0 };
const det = { cand: -1, count: 0, active: -1, silent: 0, lastFire: 0 };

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
  const now = performance.now();
  if (pc >= 0 && det.count >= 3) {
    det.silent = 0;
    if (det.active !== pc || now - det.lastFire > 450) {
      det.active = pc; det.lastFire = now;
      const inst = INSTRUMENTS[settings.instrument] || INSTRUMENTS.recorder;
      const written = (pc - inst.t + 12) % 12;
      const letter = Object.keys(LETTER_PC).find(k => LETTER_PC[k] === written);
      if (letter) onNote(letter, 'mic');
    }
  } else if (++det.silent > 3) {
    det.active = -1;
  }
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
 * Action cards (shown under the arena and on the practice page)
 * ============================================================ */
function buildCards(container, letters) {
  container.innerHTML = '';
  const inst = INSTRUMENTS[settings.instrument] || INSTRUMENTS.recorder;
  const cards = {};
  const order = ['E', 'F', 'G', 'A', 'B', 'C', 'D'].filter(l => letters.includes(l));
  for (const l of order) {
    const el = document.createElement('div');
    el.className = 'card';
    el.innerHTML = `<span class="key">${l}</span><div class="act"></div>
      <div class="figs">${staffSVG(l)}${inst.fing && settings.fingering ? fingeringSVG(l) : ''}</div>
      <div class="nn">play <b>${l}</b> <small>(${l}${WRITTEN_OCT[l]})</small></div>`;
    el.addEventListener('pointerdown', e => { e.preventDefault(); audio(); onNote(l, 'tap'); });
    container.appendChild(el);
    cards[l] = el;
  }
  return cards;
}
function setCardActions(cards, map, scrambled) {
  for (const l in cards) {
    const a = map[l];
    const html = a ? `${ACTIONS[a].icon} ${ACTIONS[a].label}` : '';
    const act = cards[l].querySelector('.act');
    if (act.innerHTML !== html) act.innerHTML = html;
    cards[l].classList.toggle('scrambled', !!scrambled && l !== 'F');
  }
}
function flashCard(cards, l) {
  const el = cards && cards[l];
  if (!el) return;
  el.classList.add('hit');
  clearTimeout(el._t);
  el._t = setTimeout(() => el.classList.remove('hit'), 220);
}
function renderTuner(el) {
  let note = '–', sub = mic.on ? 'listening…' : 'mic off: type A–G or tap cards';
  if (mic.on && mic.pc >= 0) {
    const inst = INSTRUMENTS[settings.instrument] || INSTRUMENTS.recorder;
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
    const map = {};
    D.letters.forEach(l => (map[l] = BASEMAP[l]));
    const st = {
      mode, diff, t: 0, seq: 0, ev: [], map, scr: 0, players: {}, order: [], proj: [], nid: 1,
      countdown: 3.5, over: null,
      gary: { lane: 1, x: mode === 'coop' ? 860 : 500, hp: 1, max: 1, moveT: 2.5, atkT: 2.5, shriekT: rand(12, 16),
              scrT: rand(18, 24), shriek: 0, phase: 0, say: '', sayT: 0, queue: [], hurt: 0 },
    };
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
    st.players[p.id] = {
      id: p.id, name: p.name, color: p.color, team, lane: st.order.length % 3, hp: 100, max: 100,
      shield: 0, down: false, cd: {}, x: 0, s: { dmg: 0, notes: 0, blocks: 0, heals: 0 },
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
      p.x = p.team === 0 ? 75 + (i % 5) * 46 : 925 - (i % 5) * 46;
    }
  },
  ev(st, o) { o.s = ++st.seq; st.ev.push(o); if (st.ev.length > 30) st.ev.shift(); },
  say(st, txt, dur = 3) { st.gary.say = txt; st.gary.sayT = dur; },
  alive(st, team) { return st.order.map(id => st.players[id]).filter(p => !p.down && (team === undefined || p.team === team)); },

  input(st, pid, letter) {
    const p = st.players[pid];
    if (!p || p.down || st.over || st.countdown > 0) return;
    const a = st.map[letter];
    if (!a) return;
    p.s.notes++;
    if ((p.cd[a] || 0) > 0) return;
    p.cd[a] = CD[a];
    const dir = p.team === 0 ? 1 : -1;
    const y = laneY(p.lane);
    switch (a) {
      case 'attack':
        st.proj.push({ id: st.nid++, k: 'note', x: p.x + dir * 34, lane: p.lane, vx: dir * 720, dmg: 8, team: p.team, o: pid, c: p.color });
        Sim.ev(st, { t: 'fx', k: 'shoot' });
        break;
      case 'power':
        st.proj.push({ id: st.nid++, k: 'power', x: p.x + dir * 34, lane: p.lane, vx: dir * 560, dmg: 24, team: p.team, o: pid, c: p.color });
        Sim.ev(st, { t: 'fx', k: 'power', x: p.x, y, txt: 'MEOW!', c: '#ffd23f' });
        break;
      case 'up': p.lane = Math.max(0, p.lane - 1); Sim.ev(st, { t: 'fx', k: 'move' }); break;
      case 'down': p.lane = Math.min(2, p.lane + 1); Sim.ev(st, { t: 'fx', k: 'move' }); break;
      case 'shield': p.shield = 1.6; Sim.ev(st, { t: 'fx', k: 'move' }); break;
      case 'heal': {
        const before = p.hp;
        p.hp = Math.min(p.max, p.hp + 15);
        p.s.heals += p.hp - before;
        Sim.ev(st, { t: 'fx', k: 'heal', x: p.x, y: y - 50, txt: '+15 purr', c: '#3cc47c' });
        for (const id of st.order) {
          const q = st.players[id];
          if (q === p || q.team !== p.team || q.lane !== p.lane) continue;
          if (q.down) {
            q.down = false; q.hp = 35; p.s.heals += 35;
            Sim.ev(st, { t: 'fx', k: 'heal', x: q.x, y: y - 50, txt: 'REVIVED!', c: '#3cc47c' });
            Sim.ev(st, { t: 'banner', txt: `${p.name} purred ${q.name} back to life!` });
          } else {
            const b = q.hp; q.hp = Math.min(q.max, q.hp + 10); p.s.heals += q.hp - b;
            Sim.ev(st, { t: 'fx', k: 'heal', x: q.x, y: y - 50, txt: '+10', c: '#3cc47c' });
          }
        }
        break;
      }
      case 'retune':
        if (st.scr > 0) {
          Sim.unscramble(st);
          Sim.ev(st, { t: 'banner', txt: `🔧 ${p.name} retuned everyone!` });
        }
        break;
    }
  },

  scramble(st) {
    const D = DIFF[st.diff];
    const letters = D.letters.filter(l => l !== 'F');
    const acts = letters.map(l => BASEMAP[l]);
    let tries = 0;
    do {
      for (let i = acts.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [acts[i], acts[j]] = [acts[j], acts[i]]; }
    } while (tries++ < 20 && acts.some((a, i) => a === BASEMAP[letters[i]]));
    letters.forEach((l, i) => (st.map[l] = acts[i]));
    st.scr = 12;
    Sim.say(st, 'Your notes are MINE now!', 3);
    Sim.ev(st, { t: 'gary', n: [96, 95, 94, 93, 92, 91, 90, 89], d: 0.09 });
    Sim.ev(st, { t: 'banner', txt: '🌀 SCRAMBLED! Read your cards… or play F to retune' });
  },
  unscramble(st) {
    st.scr = 0;
    DIFF[st.diff].letters.forEach(l => (st.map[l] = BASEMAP[l]));
  },

  fireSour(st, lane) {
    const D = DIFF[st.diff], g = st.gary;
    const spd = 250 * D.spd * (1 + 0.18 * g.phase);
    if (st.mode === 'coop') {
      st.proj.push({ id: st.nid++, k: 'sour', x: g.x - 70, lane, vx: -spd, dmg: D.sour });
    } else {
      st.proj.push({ id: st.nid++, k: 'sour', x: 470, lane, vx: -spd * 0.8, dmg: D.sour });
      st.proj.push({ id: st.nid++, k: 'sour', x: 530, lane, vx: spd * 0.8, dmg: D.sour });
    }
    // Sour notes are out-of-key accidentals (F#, C#, Eb, G#), so they never
    // collide with the natural notes players use.
    Sim.ev(st, { t: 'gary', n: [pick([90, 85, 87, 92])], d: 0.28, sour: 1 });
  },

  hurtPlayer(st, p, dmg, src) {
    if (p.shield > 0) {
      p.s.blocks++;
      Sim.ev(st, { t: 'fx', k: 'block', x: p.x, y: laneY(p.lane) - 40, txt: 'BLOCKED', c: '#8fd3ff' });
      return;
    }
    p.hp -= dmg;
    Sim.ev(st, { t: 'fx', k: 'hit', x: p.x, y: laneY(p.lane) - 40, txt: '-' + dmg, c: '#ff6b6b' });
    if (src && st.players[src]) st.players[src].s.dmg += dmg;
    if (p.hp <= 0) {
      p.hp = 0; p.down = true; p.shield = 0;
      const canRevive = DIFF[st.diff].letters.includes('D');
      Sim.ev(st, { t: 'banner', txt: `😿 ${p.name} is napping!` + (canRevive ? ' Purr in their lane to revive.' : '') });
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
    for (const id of st.order) {
      const p = st.players[id];
      for (const k in p.cd) { p.cd[k] -= dt; if (p.cd[k] <= 0) delete p.cd[k]; }
      if (p.shield > 0) p.shield = Math.max(0, p.shield - dt);
    }
    if (st.scr > 0) {
      st.scr -= dt;
      if (st.scr <= 0) { Sim.unscramble(st); Sim.ev(st, { t: 'banner', txt: 'Notes are back to normal.' }); }
    }

    const alive = Sim.alive(st);
    const coop = st.mode === 'coop';
    if (g.hp > 0 && alive.length) {
      const speed = 1 - 0.15 * g.phase;
      if (coop) {
        g.moveT -= dt;
        if (g.moveT <= 0) {
          g.lane = Math.random() < 0.6 ? pick(alive).lane : Math.floor(Math.random() * 3);
          g.moveT = rand(1.6, 3.2) * speed;
        }
      }
      for (let i = g.queue.length - 1; i >= 0; i--) {
        if (st.t >= g.queue[i].at) { Sim.fireSour(st, g.queue[i].lane); g.queue.splice(i, 1); }
      }
      g.atkT -= dt;
      if (g.atkT <= 0) {
        const r = Math.random();
        if (coop && r < 0.2 && st.diff !== 'easy') {
          // Volley: every lane but one. Dodge into the gap!
          const open = Math.floor(Math.random() * 3);
          for (let l = 0; l < 3; l++) if (l !== open) Sim.fireSour(st, l);
          Sim.say(st, 'Dodge THIS!', 1.8);
        } else if (r < 0.2 + 0.15 * g.phase) {
          const lane = coop ? g.lane : Math.floor(Math.random() * 3);
          for (let i = 0; i < 3; i++) g.queue.push({ at: st.t + i * 0.28, lane });
        } else {
          Sim.fireSour(st, coop ? g.lane : Math.floor(Math.random() * 3));
        }
        const crowd = coop ? 1 / (1 + 0.2 * (alive.length - 1)) : 1.7;
        g.atkT = D.atk * speed * crowd * rand(0.8, 1.2);
      }
      if (D.shriek) {
        if (g.shriek > 0) {
          g.shriek -= dt;
          if (g.shriek <= 0) {
            Sim.ev(st, { t: 'fx', k: 'shriek' });
            Sim.ev(st, { t: 'gary', n: [97, 99, 97, 99, 97, 99, 101], d: 0.07, sour: 1 });
            for (const p of Sim.alive(st)) Sim.hurtPlayer(st, p, Math.round(D.sour * 2.2));
          }
        } else if ((g.shriekT -= dt) <= 0) {
          g.shriek = 2.4;
          g.shriekT = rand(13, 19);
          Sim.say(st, '*deep breath*…', 2.4);
          Sim.ev(st, { t: 'banner', txt: '😱 SHRIEK INCOMING! SHIELD UP! ({shield})' });
          Sim.ev(st, { t: 'gary', n: [73, 75, 78], d: 0.18 });
        }
      }
      if (D.scramble && st.scr <= 0 && (g.scrT -= dt) <= 0) {
        g.scrT = rand(18, 26);
        Sim.scramble(st);
      }
    }

    // Projectiles
    for (const pr of st.proj) pr.x += pr.vx * dt;
    const dead = new Set();
    for (const pr of st.proj) {
      if (dead.has(pr.id)) continue;
      if (pr.k === 'sour') {
        for (const p of Sim.alive(st)) {
          if (p.lane === pr.lane && Math.abs(pr.x - p.x) < 26) { Sim.hurtPlayer(st, p, pr.dmg); dead.add(pr.id); break; }
        }
      } else {
        if (coop) {
          if (g.hp > 0 && pr.lane === g.lane && pr.x >= g.x - 45 && pr.x <= g.x + 40) {
            g.hp = Math.max(0, g.hp - pr.dmg); g.hurt = 0.25; dead.add(pr.id);
            if (st.players[pr.o]) st.players[pr.o].s.dmg += pr.dmg;
            Sim.ev(st, { t: 'fx', k: 'hit', x: g.x, y: laneY(g.lane) - 80, txt: '-' + pr.dmg, c: '#b6ff5c' });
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
            if (p.team !== pr.team && p.lane === pr.lane && Math.abs(pr.x - p.x) < 26) {
              Sim.hurtPlayer(st, p, pr.dmg, pr.o); dead.add(pr.id); break;
            }
          }
        }
        // Notes can shoot down incoming notes.
        if (!dead.has(pr.id)) {
          for (const q of st.proj) {
            if (q === pr || dead.has(q.id) || q.lane !== pr.lane) continue;
            const opposing = q.k === 'sour' || (q.team !== undefined && q.team !== pr.team);
            if (!opposing || Math.sign(q.vx) === Math.sign(pr.vx) || Math.abs(q.x - pr.x) > 22) continue;
            dead.add(q.id);
            if (!(pr.k === 'power' && q.k !== 'power')) dead.add(pr.id);
            Sim.ev(st, { t: 'fx', k: 'clash', x: (q.x + pr.x) / 2, y: laneY(pr.lane) - 30, txt: '✨', c: '#fff' });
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
const view = { y: {}, garyY: laneY(1), floaters: [], flash: 0, flashC: '#fff' };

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
  // recorder
  if (!o.down) {
    const bob = o.playing ? Math.sin((o.t || 0) * 30) * 1.5 : 0;
    c.save(); c.translate(24, -7 + bob); c.rotate(0.55);
    c.fillStyle = o.evil ? '#5a3a1e' : '#f3e3c3'; c.strokeStyle = o.evil ? '#2a1a0a' : '#8a6d3b'; c.lineWidth = 1;
    c.fillRect(0, -2.5, 30, 5); c.strokeRect(0, -2.5, 30, 5);
    c.fillStyle = '#222';
    for (let i = 0; i < 4; i++) { c.beginPath(); c.arc(10 + i * 5, 0, 1, 0, Math.PI * 2); c.fill(); }
    c.fillStyle = o.evil ? '#3a2412' : '#e5cfa5'; c.fillRect(28, -3.5, 5, 7);
    c.restore();
    // paw holding it
    c.fillStyle = color; c.strokeStyle = dark;
    c.beginPath(); c.ellipse(36, 6, 5, 4, 0, 0, Math.PI * 2); c.fill(); c.stroke();
  }
  c.restore();
}
function shade(hex, amt) {
  const n = parseInt(hex.slice(1), 16);
  const r = clamp((n >> 16) + amt, 0, 255), g = clamp(((n >> 8) & 255) + amt, 0, 255), b = clamp((n & 255) + amt, 0, 255);
  return `rgb(${r},${g},${b})`;
}
function bubble(c, x, y, txt) {
  c.font = 'bold 18px Trebuchet MS, sans-serif';
  const w = c.measureText(txt).width + 24;
  x = clamp(x - w / 2, 8, W - w - 8);
  c.fillStyle = '#fff'; c.strokeStyle = '#2a1d3a'; c.lineWidth = 3;
  c.beginPath(); c.roundRect(x, y - 30, w, 34, 12); c.fill(); c.stroke();
  c.fillStyle = '#2a1d3a'; c.textAlign = 'left'; c.fillText(txt, x + 12, y - 7);
}
function drawStage(c) {
  const g = c.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#3a2a5c'); g.addColorStop(1, '#22183a');
  c.fillStyle = g; c.fillRect(0, 0, W, H);
  // spotlight
  const sp = c.createRadialGradient(W / 2, -60, 20, W / 2, 120, 520);
  sp.addColorStop(0, '#fff2'); sp.addColorStop(1, '#fff0');
  c.fillStyle = sp; c.fillRect(0, 0, W, H);
  // lanes drawn as staves
  for (let l = 0; l < 3; l++) {
    const y = laneY(l) + 30;
    c.strokeStyle = '#ffffff14'; c.lineWidth = 1;
    for (let i = 0; i < 5; i++) { c.beginPath(); c.moveTo(20, y - i * 8); c.lineTo(W - 20, y - i * 8); c.stroke(); }
  }
  // curtains
  c.fillStyle = '#7a1630';
  for (const side of [0, 1]) {
    c.beginPath();
    const x0 = side ? W : 0, dir = side ? -1 : 1;
    c.moveTo(x0, 0); c.lineTo(x0 + dir * 34, 0);
    c.quadraticCurveTo(x0 + dir * 14, H / 2, x0 + dir * 30, H); c.lineTo(x0, H); c.fill();
  }
  c.fillStyle = '#9c1d3d'; c.fillRect(0, 0, W, 18);
}

function render(st, age, myId, t) {
  const c = ctx;
  drawStage(c);
  if (!st) return;
  const g = st.gary;
  const coop = st.mode === 'coop';
  // Gary
  const gTargetY = coop ? laneY(g.lane) : 70;
  view.garyY += (gTargetY - view.garyY) * 0.15;
  if (g.shriek > 0) {
    c.fillStyle = `rgba(255,60,60,${0.15 + 0.15 * Math.sin(t * 20)})`; c.fillRect(0, 0, W, H);
  }
  const gs = coop ? 2.0 : 1.2;
  const shake = g.hurt > 0 ? (Math.random() - 0.5) * 8 : 0;
  if (coop && g.hp <= 0) {
    drawCat(c, g.x, view.garyY + 10, gs, '#4a4458', -1, { evil: true, down: true, t });
  } else {
    drawCat(c, g.x + shake, view.garyY - (coop ? 10 : 0), gs, '#4a4458', -1, { evil: true, playing: true, hurt: g.hurt > 0, t });
  }
  if (g.sayT > 0 && g.say) { if (coop) bubble(c, g.x - 60, view.garyY - 105, g.say); else bubble(c, g.x + 190, view.garyY + 10, g.say); }

  // Players
  for (const id of st.order) {
    const p = st.players[id];
    let lane = p.lane;
    if (id === myId && predict.until > performance.now() && !p.down) lane = predict.lane;
    const ty = laneY(lane);
    view.y[id] = view.y[id] === undefined ? ty : view.y[id] + (ty - view.y[id]) * 0.3;
    const y = view.y[id];
    const face = p.team === 0 ? 1 : -1;
    drawCat(c, p.x, y, 1.15, p.color, face, { down: p.down, t: t + p.x, playing: (p.cd.attack || 0) > 0.15 });
    if (p.shield > 0) {
      c.strokeStyle = `rgba(143,211,255,${0.5 + 0.4 * Math.sin(t * 15)})`; c.lineWidth = 4;
      c.beginPath(); c.arc(p.x + face * 8, y - 8, 46, 0, Math.PI * 2); c.stroke();
      c.fillStyle = 'rgba(143,211,255,0.15)'; c.fill();
    }
    if (p.down) { c.fillStyle = '#fff'; c.font = 'bold 18px sans-serif'; c.textAlign = 'center'; c.fillText('z Z z', p.x, y - 40 - (t * 10 % 10)); }
    // name + hp
    c.textAlign = 'center'; c.font = `bold 13px Trebuchet MS, sans-serif`;
    c.fillStyle = id === myId ? '#b6ff5c' : '#fff';
    c.fillText(p.name + (id === myId ? ' (you)' : ''), p.x, y - 62);
    c.fillStyle = '#0008'; c.fillRect(p.x - 24, y + 36, 48, 6);
    c.fillStyle = p.hp > 40 ? '#3cc47c' : '#e5484d'; c.fillRect(p.x - 24, y + 36, 48 * p.hp / p.max, 6);
    if (st.mode === 'pvp') { c.fillStyle = p.team ? '#222' : '#f4a63a'; c.fillRect(p.x - 24, y + 43, 48, 3); }
  }

  // Projectiles (extrapolated for smoothness between network snapshots)
  for (const pr of st.proj) {
    const x = pr.x + pr.vx * age, y = laneY(pr.lane) - 10;
    c.textAlign = 'center';
    if (pr.k === 'sour') {
      const wob = Math.sin(t * 12 + pr.id) * 5;
      c.font = 'bold 40px serif';
      c.fillStyle = '#9be33a'; c.strokeStyle = '#2b4d0a'; c.lineWidth = 3;
      c.strokeText('♪', x, y + wob); c.fillText('♪', x, y + wob);
      c.strokeStyle = '#9be33a88'; c.lineWidth = 2;
      for (let i = 0; i < 3; i++) { c.beginPath(); c.moveTo(x + 18 + i * 8, y - 16 + wob + i * 6); c.lineTo(x + 30 + i * 8, y - 16 + wob + i * 6); c.stroke(); }
    } else {
      const big = pr.k === 'power';
      c.font = `bold ${big ? 58 : 34}px serif`;
      c.fillStyle = big ? '#ffd23f' : pr.c; c.strokeStyle = '#fff'; c.lineWidth = big ? 4 : 3;
      c.strokeText('♫', x, y); c.fillText('♫', x, y);
    }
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

// Settings screen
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
  sel.innerHTML = Object.entries(INSTRUMENTS).map(([k, v]) => `<option value="${k}">${v.name}</option>`).join('');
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
  lastEv: 0, cards: null, overShown: false, lastT: 0, hudAt: 0,
};
const predict = { lane: 0, until: 0 };

function startSolo() {
  game.solo = true;
  game.myId = 'me';
  game.sim = Sim.create('coop', settings.difficulty, [{ id: 'me', name: settings.name || 'You', color: settings.color }]);
  enterGame();
}
function enterGame() {
  game.running = true;
  game.overShown = false;
  game.lastEv = 0;
  view.y = {}; view.floaters = [];
  const st = game.sim || game.state;
  game.lastEv = st ? st.seq - (game.sim ? st.ev.length : 0) : -1;
  const diff = st ? st.diff : Net.difficulty;
  game.cards = buildCards($('#game-cards'), DIFF[diff].letters);
  game.cardsDiff = diff;
  show('game');
}
function stopGame() { game.running = false; game.sim = null; game.state = null; }

function curState() { return game.sim || game.state; }

function onNote(letter, src) {
  if (currentScreen === 'practice' || currentScreen === 'lobby') {
    flashCard(practiceCards, letter);
    if (practiceCards && practiceCards[letter]) practiceCards[letter].classList.add('lit');
    return;
  }
  if (currentScreen !== 'game' || !game.running) return;
  flashCard(game.cards, letter);
  const st = curState();
  if (game.sim) {
    Sim.input(game.sim, game.myId, letter);
  } else if (st) {
    Net.queue.push('n' + letter.toLowerCase());
    // Predict our own movement so it feels instant despite network delay.
    const me = st.players[game.myId];
    const a = st.map[letter];
    if (me && !me.down && (a === 'up' || a === 'down') && st.countdown <= 0) {
      const base = predict.until > performance.now() ? predict.lane : me.lane;
      predict.lane = clamp(base + (a === 'up' ? -1 : 1), 0, 2);
      predict.until = performance.now() + 700;
    }
  }
}

function processEvents(st) {
  if (game.lastEv < 0) { game.lastEv = st.seq; return; }  // joined mid-game: skip history
  for (const e of st.ev) {
    if (e.s <= game.lastEv) continue;
    game.lastEv = e.s;
    if (e.t === 'gary') playGary(e.n.filter(n => n > 0), e.d, e.sour);
    else if (e.t === 'banner') {
      const shieldKey = Object.keys(st.map).find(k => st.map[k] === 'shield') || 'C';
      banner(e.txt.replace('{shield}', 'play ' + shieldKey), 2200);
    } else if (e.t === 'fx') {
      if (SFX[e.k]) SFX[e.k]();
      if (e.k === 'shriek') { view.flash = 0.6; view.flashC = '#ff3b3b'; }
      if (e.txt) view.floaters.push({ x: e.x, y: e.y, txt: e.txt, c: e.c, life: 1.2 });
    }
  }
  if (st.seq < game.lastEv) game.lastEv = st.seq;  // new game started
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
function updateCards(st) {
  if (st.diff !== game.cardsDiff) { game.cards = buildCards($('#game-cards'), DIFF[st.diff].letters); game.cardsDiff = st.diff; }
  setCardActions(game.cards, st.map, st.scr > 0);
  const me = st.players[game.myId];
  for (const l in game.cards) {
    const a = st.map[l], el = game.cards[l];
    const left = me && me.cd[a] ? me.cd[a] / CD[a] : 0;
    const cool = left > 0 && CD[a] >= 1;
    el.classList.toggle('cool', cool);
    if (cool) el.style.setProperty('--cd', Math.round(left * 100) + '%');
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
      <span class="tagx">⚔️ ${p.s.dmg} dmg · 🎵 ${p.s.notes} notes · 🛡️ ${p.s.blocks} blocks · 💚 ${p.s.heals} healed</span></li>`;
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
  difficulty: 'easy', game: 0, version: -1, inputAck: 0, queue: [], flags: {}, timer: null, fails: 0, busy: false,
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
  sessionStorage.setItem('evilgary.net', JSON.stringify({ room: r.room, pid: r.pid, token: r.token }));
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
  sessionStorage.removeItem('evilgary.net');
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

  if (r.status === 'lobby') {
    Net.status = 'lobby';
    if (game.running || currentScreen === 'results') { stopGame(); show('lobby'); }
    renderLobby();
    return;
  }
  // Playing
  if (r.game !== Net.game) {
    Net.game = r.game;
    stopGame();
    if (Net.isHost) {
      game.sim = Sim.create(r.mode, r.difficulty, r.players.map(p => ({ id: p.id, name: p.name, color: p.color })));
    } else if (r.state) {
      game.state = r.state; game.recvAt = performance.now();
    }
    enterGame();
    if (!Net.isHost && !r.state) game.lastEv = -1;
  }
  Net.status = 'playing';
  if (Net.isHost) {
    if (!game.sim) {
      // Promoted to host mid-game: continue from the last snapshot.
      const base = r.state || game.state;
      if (!base) { game.sim = Sim.create(r.mode, r.difficulty, r.players.map(p => ({ id: p.id, name: p.name, color: p.color }))); }
      else { game.sim = JSON.parse(JSON.stringify(base)); }
      game.state = null;
      if (!wasHost) banner('You are now the host 👑', 1500);
    }
    const ids = new Set(r.players.map(p => p.id));
    for (const p of r.players) if (!game.sim.players[p.id]) Sim.addPlayer(game.sim, { id: p.id, name: p.name, color: p.color });
    for (const id of [...game.sim.order]) if (!ids.has(id)) Sim.removePlayer(game.sim, id);
    for (const inp of r.inputs || []) {
      if (inp.seq <= Net.inputAck) continue;
      Net.inputAck = inp.seq;
      if (inp.pid === Net.pid) continue;
      const m = /^n([a-g])$/.exec(inp.a);
      if (m) Sim.input(game.sim, inp.pid, m[1].toUpperCase());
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
  const hostId = Net.isHost ? Net.pid : null;
  $('#lobby-players').innerHTML = Net.players.map((p, i) => `<li><span class="dot" style="background:${esc(p.color)}"></span>
    <b>${esc(p.name)}</b>${p.id === Net.pid ? ' (you)' : ''}
    <span class="tagx">${esc((INSTRUMENTS[p.instrument] || INSTRUMENTS.recorder).name)}${i === 0 && hostId !== p.id && !Net.isHost ? '' : ''}</span></li>`).join('');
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
  const t = ts / 1000;
  const dt = game.lastT ? Math.min(0.1, t - game.lastT) : 0;
  game.lastT = t;

  if (currentScreen === 'practice') renderTuner($('#practice-tuner'));
  if (currentScreen === 'title') drawTitle(t);
  if (currentScreen !== 'game' && currentScreen !== 'results') return;
  if (!game.running) return;

  if (game.sim) Sim.step(game.sim, dt);
  const st = curState();
  view.floaters.forEach(f => { f.y -= 40 * dt; f.life -= dt; });
  view.floaters = view.floaters.filter(f => f.life > 0);
  if (view.flash > 0) view.flash -= dt * 1.5;
  if (!st) { drawStage(ctx); return; }
  processEvents(st);
  const age = game.sim ? 0 : Math.min(0.5, (performance.now() - game.recvAt) / 1000);
  if (currentScreen === 'game') {
    render(st, age, game.myId, t);
    renderTuner($('#game-tuner'));
    if (ts - game.hudAt > 100) { game.hudAt = ts; updateHUD(st); updateCards(st); }
  }
  if (st.over && !game.overShown) {
    if (!game.overAt) game.overAt = ts;
    if (ts - game.overAt > 2500) { game.overAt = 0; showResults(st); }
  }
}

const tctx = $('#title-canvas').getContext('2d');
function drawTitle(t) {
  const c = tctx;
  c.clearRect(0, 0, 520, 260);
  drawCat(c, 120, 170, 1.6, settings.color, 1, { t, playing: true });
  drawCat(c, 400, 160, 2.1, '#4a4458', -1, { evil: true, playing: true, t });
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
  practiceCards = buildCards($('#practice-cards'), ['E', 'F', 'G', 'A', 'B', 'C', 'D']);
  setCardActions(practiceCards, BASEMAP, false);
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
  if (/^[A-G]$/.test(k)) { audio(); onNote(k, 'key'); }
});
window.addEventListener('beforeunload', () => {
  if (Net.room) navigator.sendBeacon?.('api.php?action=leave', JSON.stringify({ room: Net.room, pid: Net.pid, token: Net.token }));
});

// Deep link: ?room=ABCD
(function boot() {
  initSettings();
  const code = new URLSearchParams(location.search).get('room');
  if (code) {
    $('#mp-code').value = code.toUpperCase();
    show('mp');
    $('#mp-error').textContent = '';
    $('#mp-join').focus();
  }
  requestAnimationFrame(loop);
})();
