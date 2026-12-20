// GRAVIPOULPE — moteur audio 100 % procédural (WebAudio, aucun fichier son).
// Chaîne : sources → bus musique / sfx / ambiance → master → compresseur → écrêteur doux → sortie.
// Réverb : ConvolverNode (réponse impulsionnelle générée), en envoi depuis musique et sfx.
// Spatialisation optionnelle des sfx : opts.position → PannerNode HRTF + setListener().

const MAX_VOICES = 24;      // polyphonie sfx (un appel à play() = une voix)
const LOOKAHEAD = 0.15;     // s de planification à l'avance
const TICK_MS = 25;         // période de l'ordonnanceur
const XFADE = 1.6;          // s de fondu enchaîné entre deux musiques
const SFX_GAIN = 1.0;       // gain interne du bus sfx (équilibre effets / musique)

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const clamp01 = (x) => clamp(Number.isFinite(x) ? x : 0, 0, 1);
const mtof = (m) => 440 * 2 ** ((m - 69) / 12);
const rnd = (a, b) => a + Math.random() * (b - a);
const isVec = (p) => !!p && Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.z);

// Générateur pseudo-aléatoire à graine (mulberry32) : mélodies reproductibles.
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const pick = (rng, arr) => arr[Math.floor(rng() * arr.length) % arr.length];

// ───────────────────────── Données musicales ─────────────────────────

const CHORDS = {
  maj: [0, 4, 7], min: [0, 3, 7], maj7: [0, 4, 7, 11], m7: [0, 3, 7, 10],
  add9: [0, 4, 7, 14], madd9: [0, 3, 7, 14], sus2: [0, 2, 7], sus4: [0, 5, 7], dom7: [0, 4, 7, 10],
};
const PENTA_MAJ = [0, 2, 4, 7, 9];
const PENTA_MIN = [0, 3, 5, 7, 10];

// Cellules rythmiques de mélodie (positions en doubles-croches dans la mesure).
const CELLS = {
  calm: [[0, 6, 8], [0, 4, 8, 12], [0, 8, 12], [2, 8, 10], [0, 6, 12]],
  mid: [[0, 3, 6, 8, 12], [0, 4, 6, 10, 12], [0, 2, 4, 8, 11], [0, 6, 8, 10, 14], [2, 4, 8, 12, 14]],
  busy: [[0, 2, 4, 6, 8, 12], [0, 3, 6, 8, 11, 14], [0, 2, 6, 8, 10, 12, 14], [0, 4, 6, 8, 10, 14]],
};

// Motifs de basse : [position, intervalle en demi-tons, durée en doubles-croches].
const BASS = {
  long: [[0, 0, 14]],
  calm: [[0, 0, 8], [10, 7, 5]],
  bouncy: [[0, 0, 3], [6, 0, 2], [8, 7, 3], [12, 12, 2], [14, 7, 2]],
  synco: [[0, 0, 3], [3, 0, 2], [6, 12, 2], [10, 7, 3], [14, 0, 2]],
  float: [[0, 0, 7], [8, 7, 6]],
  steady: [[0, 0, 2], [4, 12, 2], [8, 0, 2], [10, 7, 2], [12, 12, 2]],
  pulse: [[0, 0, 2], [2, 0, 2], [4, 0, 2], [6, 12, 2], [8, 0, 2], [10, 0, 2], [12, 7, 2], [14, 12, 2]],
};

// Une « humeur » par écran : tonalité, tempo, progression, densité, percussions.
const MOODS = {
  // Titre / menu : ré majeur, très calme, sans batterie.
  '-1': {
    key: 62, bpm: 84, swing: 0.08, scale: PENTA_MAJ, cells: 'calm', density: 0.6,
    prog: [[0, 'maj7'], [9, 'm7'], [5, 'maj7'], [7, 'sus4'], [0, 'maj7'], [4, 'm7'], [5, 'maj7'], [7, 'add9']],
    bass: 'long', kick: null, clap: null, hat: null, arp: { every: 4, lvl: 0.03 },
    padCut: 950, padLvl: 0.02, melLvl: 0.11, timbre: 'kalimba',
  },
  // 0 : fa majeur, lagon clair, rêveur.
  0: {
    key: 65, bpm: 88, swing: 0.1, scale: PENTA_MAJ, cells: 'calm', density: 0.75,
    prog: [[0, 'maj7'], [9, 'm7'], [5, 'maj7'], [7, 'add9']],
    bass: 'calm', kick: [0], clap: null, hat: [0, 0, 0, 0, 0.5, 0, 0, 0, 0, 0, 0, 0, 0.6, 0, 0.3, 0],
    arp: { every: 4, lvl: 0.028 }, padCut: 1100, padLvl: 0.018, melLvl: 0.12, timbre: 'marimba',
  },
  // 1 : sol majeur, sautillant.
  1: {
    key: 67, bpm: 96, swing: 0.16, scale: PENTA_MAJ, cells: 'mid', density: 0.85,
    prog: [[0, 'add9'], [9, 'm7'], [5, 'maj7'], [7, 'sus4'], [0, 'maj'], [4, 'm7'], [5, 'maj7'], [7, 'maj']],
    bass: 'bouncy', kick: [0, 8, 10], clap: [4, 12],
    hat: [0, 0, 0.8, 0, 0, 0, 0.8, 0.3, 0, 0, 0.8, 0, 0, 0, 0.8, 0.4],
    arp: { every: 2, lvl: 0.026 }, padCut: 1200, padLvl: 0.015, melLvl: 0.12, timbre: 'marimba',
  },
  // 2 : la dorien, syncopé.
  2: {
    key: 69, bpm: 92, swing: 0.12, scale: PENTA_MIN, cells: 'mid', density: 0.8,
    prog: [[0, 'm7'], [5, 'dom7'], [8, 'maj7'], [7, 'm7']],
    bass: 'synco', kick: [0, 6, 10], clap: [4, 12],
    hat: [0.7, 0, 0.4, 0.3, 0.7, 0, 0.4, 0, 0.7, 0.3, 0.4, 0, 0.7, 0, 0.4, 0.3],
    arp: { every: 2, lvl: 0.024 }, padCut: 1000, padLvl: 0.015, melLvl: 0.115, timbre: 'kalimba',
  },
  // 3 : mi bémol lydien, flottant, bulles arpégées.
  3: {
    key: 63, bpm: 86, swing: 0.2, scale: PENTA_MAJ, cells: 'calm', density: 0.8,
    prog: [[0, 'maj7'], [2, 'maj'], [4, 'm7'], [9, 'm7']],
    bass: 'float', kick: [0], clap: null, hat: [0, 0, 0.5, 0, 0, 0, 0.5, 0, 0, 0, 0.5, 0.25, 0, 0, 0.5, 0],
    arp: { every: 2, lvl: 0.034, always: true }, padCut: 1050, padLvl: 0.019, melLvl: 0.11, timbre: 'kalimba',
  },
  // 4 : mi majeur, régulier, arpèges circulaires.
  4: {
    key: 64, bpm: 100, swing: 0.04, scale: PENTA_MAJ, cells: 'busy', density: 0.8,
    prog: [[0, 'add9'], [9, 'm7'], [5, 'maj7'], [7, 'sus4']],
    bass: 'steady', kick: [0, 8], clap: [4, 12],
    hat: [0.7, 0, 0.5, 0, 0.7, 0, 0.5, 0, 0.7, 0, 0.5, 0, 0.7, 0, 0.5, 0.3],
    arp: { every: 1, lvl: 0.022, always: true }, padCut: 1250, padLvl: 0.014, melLvl: 0.115, timbre: 'marimba',
  },
  // 5 : ré mineur, sombre, pulsé, épique (carte finale).
  5: {
    key: 62, bpm: 94, swing: 0, scale: PENTA_MIN, cells: 'mid', density: 0.85, melOct: -12,
    prog: [[0, 'madd9'], [8, 'maj7'], [5, 'm7'], [7, 'dom7'], [0, 'min'], [3, 'maj'], [5, 'm7'], [7, 'dom7']],
    bass: 'pulse', kick: [0, 4, 8, 12], clap: [12],
    hat: [0.4, 0.2, 0.6, 0.2, 0.4, 0.2, 0.6, 0.2, 0.4, 0.2, 0.6, 0.2, 0.4, 0.2, 0.6, 0.3],
    arp: { every: 2, lvl: 0.022 }, padCut: 700, padLvl: 0.021, melLvl: 0.12, timbre: 'kalimba', dark: true,
  },
  // 6 « dernière minute » : mi mineur, rapide, intense.
  6: {
    key: 64, bpm: 132, swing: 0, scale: PENTA_MIN, cells: 'busy', density: 0.9,
    prog: [[0, 'm7'], [8, 'maj7'], [3, 'maj'], [10, 'maj'], [0, 'madd9'], [8, 'maj'], [5, 'm7'], [7, 'dom7']],
    bass: 'pulse', kick: [0, 4, 8, 12], clap: [4, 12],
    hat: [0.5, 0.25, 0.8, 0.25, 0.5, 0.25, 0.8, 0.3, 0.5, 0.25, 0.8, 0.25, 0.5, 0.25, 0.8, 0.4],
    arp: { every: 1, lvl: 0.024, always: true }, padCut: 1300, padLvl: 0.015, melLvl: 0.125, timbre: 'marimba',
    urgent: true,
  },
};

// Arrangement par cycle de 8 mesures : intro, plein, plein+arpège, respiration, variation, écho.
const SECTIONS = [
  { mel: 'half', drums: false, hats: false, bass: 'long', arp: false, order: [0, 1, 2, 3] },
  { mel: 'full', drums: true, hats: true, bass: null, arp: false, order: [0, 1, 2, 3] },
  { mel: 'full', drums: true, hats: true, bass: null, arp: true, order: [0, 1, 2, 3] },
  { mel: 'none', drums: false, hats: true, bass: 'long', arp: true, order: [0, 1, 2, 3] },
  { mel: 'full', drums: true, hats: true, bass: null, arp: false, order: [2, 0, 2, 3] },
  { mel: 'echo', drums: true, hats: true, bass: null, arp: true, order: [0, 1, 2, 3] },
];
const URGENT = [1, 2, 4, 5]; // moods pressés : ni intro ni respiration
const sectionOf = (cycle, urgent) => SECTIONS[urgent ? URGENT[cycle % 4] : cycle === 0 ? 0 : 1 + ((cycle - 1) % 5)];

// Construit les 4 motifs de 2 mesures (A, A', B, A'') d'une humeur à partir de sa graine.
function buildSong(def, seed) {
  const rng = mulberry32(seed);
  const n = def.scale.length;
  const cells = CELLS[def.cells];
  const makeMotif = (start) => {
    const notes = [];
    let idx = start;
    for (let bar = 0; bar < 2; bar++) {
      const cell = pick(rng, cells);
      for (const pos of cell) {
        if (bar === 1 && pos > 10) continue;            // fin de phrase : on respire
        if (pos % 8 !== 0 && rng() > def.density) continue;
        idx = clamp(idx + pick(rng, [-2, -1, -1, 0, 1, 1, 2]), -1, n + 3);
        notes.push({ pos: bar * 16 + pos, idx });
      }
    }
    return notes;
  };
  const ending = (motif, lastIdx, shift) => {
    const m = motif.map((x) => ({ ...x }));
    if (m.length > 1) m[m.length - 2].idx = clamp(m[m.length - 2].idx + shift, -1, n + 3);
    if (m.length) m[m.length - 1].idx = lastIdx;
    return m;
  };
  const A = makeMotif(n);              // autour de la tonique aiguë
  const B = makeMotif(n + 2);          // réponse plus haute
  const motifs = [A, ending(A, n - 1, -1), B, ending(A, n, 1)];
  // Durées : jusqu'à la note suivante, plafonnées.
  for (const m of motifs) {
    m.forEach((note, i) => {
      const next = i + 1 < m.length ? m[i + 1].pos : 32;
      note.len = clamp(next - note.pos, 1, 6);
    });
  }
  return motifs;
}

// Évite les frottements : une note à un demi-ton d'une note de l'accord (ou une fin de
// phrase hors accord) est ramenée sur la note d'accord la plus proche.
function fitToChord(midi, pcs, force) {
  const pc = ((midi % 12) + 12) % 12;
  if (pcs.includes(pc)) return midi;
  const clash = pcs.includes((pc + 1) % 12) || pcs.includes((pc + 11) % 12);
  if (!clash && !force) return midi;
  for (let d = 1; d <= 3; d++) {
    if (pcs.includes((pc + 12 - d) % 12)) return midi - d;
    if (pcs.includes((pc + d) % 12)) return midi + d;
  }
  return midi;
}

// ───────────────────────────── Moteur ─────────────────────────────

export class AudioEngine {
  constructor() {
    this.ctx = null;
    this._ok = false;
    this._initPromise = null;
    this._vol = { master: 0.8, music: 0.6, sfx: 0.8 };
    this._paused = false;
    this._underwater = 0;
    this._tension = 0;
    this._wantMood = null;     // musique demandée avant init()
    this._track = null;        // piste musicale courante
    this._timer = null;
    this._voices = 0;
    this._last = Object.create(null); // anti-rafale par nom d'effet
    this._amb = null;
    this._bubT = 1;
    this._offline = false;
    this._songs = Object.create(null);
  }

  get ready() { return this._ok; }

  // Crée le contexte et le graphe. Idempotent, ne lève jamais.
  // opts.context (interne/tests) : contexte fourni, p. ex. un OfflineAudioContext.
  async init(opts = {}) {
    if (this._ok) {
      this._resume();
      return true;
    }
    if (this._initPromise) return this._initPromise;
    this._initPromise = (async () => {
      try {
        const g = typeof globalThis !== 'undefined' ? globalThis : {};
        let ctx = opts && opts.context;
        if (!ctx) {
          const AC = g.AudioContext || g.webkitAudioContext;
          if (!AC) return false;
          ctx = new AC({ latencyHint: 'interactive' });
        }
        this.ctx = ctx;
        this._offline = typeof ctx.startRendering === 'function';
        this._buildGraph();
        this._ok = true;
        if (!this._offline) {
          // Ne bloque pas si le navigateur refuse encore la reprise.
          await Promise.race([
            Promise.resolve(ctx.resume && ctx.resume()).catch(() => {}),
            new Promise((r) => setTimeout(r, 300)),
          ]);
        }
        if (this._underwater > 0) this.setUnderwater(this._underwater);
        if (this._wantMood !== null) {
          const m = this._wantMood;
          this._wantMood = null;
          this.startMusic(m);
        }
        return true;
      } catch (e) {
        this._ok = false;
        return false;
      } finally {
        this._initPromise = null;
      }
    })();
    return this._initPromise;
  }

  _resume() {
    const c = this.ctx;
    if (c && c.state === 'suspended' && c.resume) {
      try { c.resume().catch(() => {}); } catch (e) { /* ignoré */ }
    }
  }

  _buildGraph() {
    const ctx = this.ctx;
    const gain = (v) => { const n = ctx.createGain(); n.gain.value = v; return n; };

    this.master = gain(this._vol.master);
    this.comp = ctx.createDynamicsCompressor();
    this.comp.threshold.value = -16;
    this.comp.knee.value = 12;
    this.comp.ratio.value = 5;
    this.comp.attack.value = 0.004;
    this.comp.release.value = 0.22;
    // Écrêteur doux en bout de chaîne : linéaire jusqu'à 0,7 puis saturation vers 0,97 (jamais > 1).
    this.limiter = ctx.createWaveShaper();
    const curve = new Float32Array(2049);
    for (let i = 0; i < curve.length; i++) {
      const x = (i / 1024 - 1) * 2;               // entrée −2..2 ramenée à −1..1 par le gain ci-dessous
      const a = Math.abs(x);
      curve[i] = Math.sign(x) * (a <= 0.7 ? a : 0.7 + 0.27 * Math.tanh((a - 0.7) / 0.27));
    }
    this.limiter.curve = curve;
    this.limIn = gain(0.5);
    this.master.connect(this.comp);
    this.comp.connect(this.limIn);
    this.limIn.connect(this.limiter);
    this.limiter.connect(ctx.destination);

    // Bruit blanc partagé (2 s, lu en boucle avec un décalage aléatoire).
    const len = Math.floor(ctx.sampleRate * 2);
    this.noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;

    // Réverb : bruit stéréo décroissant ~2,5 s, de plus en plus sombre (eau).
    this.reverb = ctx.createConvolver();
    this.reverb.buffer = this._makeImpulse(2.5);
    this.reverbOut = gain(0.55);
    this.reverb.connect(this.reverbOut);
    this.reverbOut.connect(this.master);

    // Musique : entrée → passe-bas de pause → volume → master (+ chemin d'envoi réverb).
    this.musicIn = gain(1);
    this.musicLP = ctx.createBiquadFilter();
    this.musicLP.type = 'lowpass';
    this.musicLP.frequency.value = 20000;
    this.musicLP.Q.value = 0.4;
    this.musicBus = gain(this._musicGain());
    this.musicIn.connect(this.musicLP);
    this.musicLP.connect(this.musicBus);
    this.musicBus.connect(this.master);
    this.musicRevIn = gain(1);
    this.musicRevLP = ctx.createBiquadFilter();
    this.musicRevLP.type = 'lowpass';
    this.musicRevLP.frequency.value = 20000;
    this.musicRevBus = gain(this._musicGain());
    this.musicRevIn.connect(this.musicRevLP);
    this.musicRevLP.connect(this.musicRevBus);
    this.musicRevBus.connect(this.reverb);

    // Effets : bus sec + bus d'envoi réverb (même volume).
    this.sfxBus = gain(this._vol.sfx * SFX_GAIN);
    this.sfxBus.connect(this.master);
    this.sfxRevBus = gain(this._vol.sfx * SFX_GAIN);
    this.sfxRevBus.connect(this.reverb);

    // Ambiance sous-marine (suit le volume sfx).
    this.ambBus = gain(this._vol.sfx);
    this.ambBus.connect(this.master);
    this.ambAmount = gain(0);
    this.ambAmount.connect(this.ambBus);
    this.ambSend = gain(0.25);
    this.ambBus.connect(this.ambSend);
    this.ambSend.connect(this.reverb);
    this._ambVoice = { out: this.ambAmount, n: 0, end: null };
  }

  _makeImpulse(seconds) {
    const ctx = this.ctx;
    const sr = ctx.sampleRate;
    const len = Math.floor(sr * seconds);
    const buf = ctx.createBuffer(2, len, sr);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      let lp = 0;
      for (let i = 0; i < len; i++) {
        const t = i / len;
        const env = Math.exp(-5.5 * t) * Math.min(1, i / (sr * 0.004));
        const k = 0.75 - 0.6 * t;                  // filtre un pôle qui se referme
        lp += k * ((Math.random() * 2 - 1) - lp);
        d[i] = lp * env;
      }
    }
    return buf;
  }

  _musicGain() { return this._vol.music * (this._paused ? 0.6 : 1); }

  // Volumes 0..1, transitions douces.
  setVolumes({ master, music, sfx } = {}) {
    if (master !== undefined) this._vol.master = clamp01(master);
    if (music !== undefined) this._vol.music = clamp01(music);
    if (sfx !== undefined) this._vol.sfx = clamp01(sfx);
    if (!this._ok) return;
    try {
      const t = this.ctx.currentTime;
      this.master.gain.setTargetAtTime(this._vol.master, t, 0.05);
      this.musicBus.gain.setTargetAtTime(this._musicGain(), t, 0.05);
      this.musicRevBus.gain.setTargetAtTime(this._musicGain(), t, 0.05);
      this.sfxBus.gain.setTargetAtTime(this._vol.sfx * SFX_GAIN, t, 0.05);
      this.sfxRevBus.gain.setTargetAtTime(this._vol.sfx * SFX_GAIN, t, 0.05);
      this.ambBus.gain.setTargetAtTime(this._vol.sfx, t, 0.05);
    } catch (e) { /* ignoré */ }
  }

  // Pause : musique étouffée (passe-bas ~600 Hz, −40 %), les sfx continuent.
  setPaused(paused) {
    this._paused = !!paused;
    if (!this._ok) return;
    try {
      const t = this.ctx.currentTime;
      const f = this._paused ? 600 : 20000;
      this.musicLP.frequency.setTargetAtTime(f, t, 0.08);
      this.musicRevLP.frequency.setTargetAtTime(f, t, 0.08);
      this.musicBus.gain.setTargetAtTime(this._musicGain(), t, 0.1);
      this.musicRevBus.gain.setTargetAtTime(this._musicGain(), t, 0.1);
    } catch (e) { /* ignoré */ }
  }

  // Position et orientation de l'auditeur (objets {x,y,z}), à appeler chaque frame.
  // forward et up sont optionnels ; les valeurs non finies sont ignorées.
  setListener(position, forward, up) {
    if (!this._ok) return;
    try {
      const l = this.ctx.listener;
      if (isVec(position)) {
        if (l.positionX) {
          l.positionX.value = position.x; l.positionY.value = position.y; l.positionZ.value = position.z;
        } else if (l.setPosition) l.setPosition(position.x, position.y, position.z);
      }
      if (isVec(forward) && isVec(up)) {
        if (l.forwardX) {
          l.forwardX.value = forward.x; l.forwardY.value = forward.y; l.forwardZ.value = forward.z;
          l.upX.value = up.x; l.upY.value = up.y; l.upZ.value = up.z;
        } else if (l.setOrientation) l.setOrientation(forward.x, forward.y, forward.z, up.x, up.y, up.z);
      }
    } catch (e) { /* ignoré */ }
  }

  // ───────────────────── Briques de synthèse ─────────────────────

  // Enveloppe sans clic. release > 0 : gonflement (attaque, tenue, relâchement linéaires) ;
  // sinon percussif (attaque courte puis décroissance exponentielle jusqu'à −60 dB).
  _env(param, t, peak, attack, dur, release) {
    const a = Math.max(0.002, Math.min(attack, dur * 0.9));
    param.setValueAtTime(0, t);
    param.linearRampToValueAtTime(peak, t + a);
    if (release > 0) {
      const r = Math.min(release, dur - a);
      param.setValueAtTime(peak, t + dur - r);
      param.linearRampToValueAtTime(0, t + dur);
    } else {
      param.exponentialRampToValueAtTime(Math.max(peak * 0.001, 1e-6), t + dur);
      param.linearRampToValueAtTime(0, t + dur + 0.008);
    }
    return t + dur + 0.012;
  }

  // Déconnecte tout quand la source se termine (pas de fuite de nœuds).
  _finish(v, src, nodes) {
    v.n++;
    src.onended = () => {
      for (const n of nodes) { try { n.disconnect(); } catch (e) { /* ignoré */ } }
      if (--v.n === 0 && v.end) v.end();
    };
  }

  // Placement stéréo : panoramique fixe (o.pan) ou son qui tourne (o.spin, Hz).
  _place(tail, o, t, dur, end, nodes) {
    const ctx = this.ctx;
    if (!ctx.createStereoPanner || (!o.pan && !o.spin)) return tail;
    const p = ctx.createStereoPanner();
    p.pan.value = clamp(o.pan || 0, -1, 1);
    if (o.spin) {
      const lfo = ctx.createOscillator();
      lfo.frequency.setValueAtTime(o.spin, t);
      if (o.spin1) lfo.frequency.linearRampToValueAtTime(o.spin1, t + dur);
      lfo.connect(p.pan);
      lfo.start(t);
      lfo.stop(end);
      nodes.push(lfo);
    }
    tail.connect(p);
    nodes.push(p);
    return p;
  }

  // Oscillateur avec glissando, vibrato et passe-bas optionnels.
  _tone(v, t, o) {
    const ctx = this.ctx;
    const dur = o.dur || 0.2;
    const f = clamp(o.f, 16, 16000);
    const osc = ctx.createOscillator();
    osc.type = o.type || 'sine';
    osc.frequency.setValueAtTime(f, t);
    if (o.f1) osc.frequency.exponentialRampToValueAtTime(clamp(o.f1, 16, 16000), t + (o.glide || dur));
    if (o.detune) osc.detune.value = o.detune;
    const g = ctx.createGain();
    const end = this._env(g.gain, t, o.peak ?? 0.2, o.attack ?? 0.004, dur, o.release || 0);
    const nodes = [osc, g];
    let head = osc;
    if (o.lp) {
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = o.lp;
      head.connect(lp);
      head = lp;
      nodes.push(lp);
    }
    head.connect(g);
    this._place(g, o, t, dur, end, nodes).connect(o.dest || v.out);
    if (o.vib) {
      const lfo = ctx.createOscillator();
      const lg = ctx.createGain();
      lfo.frequency.value = o.vibRate || 20;
      lg.gain.value = o.vib;
      lfo.connect(lg);
      lg.connect(osc.frequency);
      lfo.start(t);
      lfo.stop(end);
      nodes.push(lfo, lg);
    }
    osc.start(t);
    osc.stop(end);
    this._finish(v, osc, nodes);
  }

  // Bruit filtré (buffer partagé) avec balayage de fréquence optionnel.
  _noise(v, t, o) {
    const ctx = this.ctx;
    const dur = o.dur || 0.2;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    src.loop = true;
    const flt = ctx.createBiquadFilter();
    flt.type = o.type || 'lowpass';
    flt.Q.value = o.q ?? 0.7;
    flt.frequency.setValueAtTime(clamp(o.f, 20, 18000), t);
    if (o.f1) flt.frequency.exponentialRampToValueAtTime(clamp(o.f1, 20, 18000), t + (o.glide || dur));
    if (o.f2) flt.frequency.exponentialRampToValueAtTime(clamp(o.f2, 20, 18000), t + dur);
    const g = ctx.createGain();
    const end = this._env(g.gain, t, o.peak ?? 0.2, o.attack ?? 0.004, dur, o.release || 0);
    const nodes = [src, flt, g];
    src.connect(flt);
    flt.connect(g);
    let tail = g;
    if (o.am) { // modulation d'amplitude rapide (crépitement)
      const am = ctx.createGain();
      am.gain.value = 0.5;
      const lfo = ctx.createOscillator();
      const lg = ctx.createGain();
      lfo.type = 'square';
      lfo.frequency.setValueAtTime(o.am, t);
      if (o.am1) lfo.frequency.linearRampToValueAtTime(o.am1, t + dur);
      lg.gain.value = 0.5;
      lfo.connect(lg);
      lg.connect(am.gain);
      g.connect(am);
      lfo.start(t);
      lfo.stop(end);
      nodes.push(am, lfo, lg);
      tail = am;
    }
    this._place(tail, o, t, dur, end, nodes).connect(o.dest || v.out);
    src.start(t, Math.random() * 1.5);
    src.stop(end);
    this._finish(v, src, nodes);
  }

  // Bulle : petit sinus qui monte vite.
  _bubble(v, t, f, peak, pan) {
    this._tone(v, t, { f, f1: f * rnd(1.5, 1.9), dur: rnd(0.05, 0.085), peak, attack: 0.006, pan });
  }

  // Clochette cristalline : fondamentale + octave + harmonique scintillante.
  _bell(v, t, f, peak, dur) {
    this._tone(v, t, { f, dur, peak, attack: 0.003 });
    this._tone(v, t, { f: f * 2.005, dur: dur * 0.6, peak: peak * 0.3, attack: 0.003 });
    if (f * 4.02 < 9000) this._tone(v, t + 0.02, { f: f * 4.02, dur: dur * 0.3, peak: peak * 0.11, attack: 0.004 });
  }

  // Marimba / kalimba : sinus à décroissance rapide + harmonique d'attaque.
  _mallet(v, t, f, peak, dur, timbre, pan, dest) {
    this._tone(v, t, { f, dur, peak, attack: 0.004, pan, dest });
    if (timbre === 'kalimba') {
      this._tone(v, t, { f: f * 2, dur: dur * 0.5, peak: peak * 0.22, attack: 0.003, pan, dest });
      if (f * 5.4 < 8000) this._tone(v, t, { f: f * 5.4, dur: 0.05, peak: peak * 0.08, attack: 0.002, pan, dest });
    } else if (f * 4 < 8000) {
      this._tone(v, t, { f: f * 4, dur: 0.09, peak: peak * 0.16, attack: 0.003, pan, dest });
    }
  }

  // Une voix sfx = gain de sortie (volume) [→ PannerNode 3D] → bus sfx, + envoi réverb.
  // Tout est libéré quand la dernière source de la voix se termine.
  _voice(volume, wet, position) {
    if (this._voices >= MAX_VOICES) return null;
    const ctx = this.ctx;
    const out = ctx.createGain();
    out.gain.value = volume;
    const nodes = [out];
    let tail = out;
    if (isVec(position) && ctx.createPanner) {
      const p = ctx.createPanner();
      p.panningModel = 'HRTF';
      p.distanceModel = 'inverse';
      p.refDistance = 4;
      p.maxDistance = 80;
      p.rolloffFactor = 1.2;
      if (p.positionX) {
        p.positionX.value = position.x; p.positionY.value = position.y; p.positionZ.value = position.z;
      } else p.setPosition(position.x, position.y, position.z);
      out.connect(p);
      nodes.push(p);
      tail = p;
    }
    tail.connect(this.sfxBus);
    if (wet > 0) { // envoi pris après le panner : la réverb s'atténue aussi avec la distance
      const send = ctx.createGain();
      send.gain.value = wet;
      tail.connect(send);
      send.connect(this.sfxRevBus);
      nodes.push(send);
    }
    this._voices++;
    return {
      out, n: 0,
      end: () => {
        for (const n of nodes) { try { n.disconnect(); } catch (e) { /* ignoré */ } }
        this._voices--;
      },
    };
  }

  // ─────────────────────────── Effets ───────────────────────────

  // opts : { volume = 1, pitch = 1, position?: {x,y,z}, delay = 0 (s) } + options propres à l'effet.
  play(name, opts = {}) {
    if (!this._ok) return;
    const def = SFX[name];
    if (!def) return;
    try {
      this._resume();
      const o = opts || {};
      const now = this.ctx.currentTime + clamp(Number.isFinite(o.delay) ? o.delay : 0, 0, 10);
      if (def.gap) { // anti-rafale
        const last = this._last[name];
        if (last !== undefined && Math.abs(now - last) < def.gap) return;
        this._last[name] = now;
      }
      const volume = clamp(Number.isFinite(o.volume) ? o.volume : 1, 0, 2);
      if (volume <= 0) return;
      const pitch = clamp(Number.isFinite(o.pitch) ? o.pitch : 1, 0.25, 4);
      const v = this._voice(volume, def.wet, o.position);
      if (!v) return;
      def.fn(this, v, now + 0.004, pitch, o);
      if (v.n === 0) v.end(); // sécurité : rien n'a été créé
    } catch (e) { /* un son raté ne doit jamais casser le jeu */ }
  }

  // ─────────────────────── Ambiance sous-marine ───────────────────────

  setUnderwater(amount) {
    this._underwater = clamp01(amount);
    if (!this._ok) return;
    try {
      const ctx = this.ctx;
      const t = ctx.currentTime;
      if (this._underwater > 0 && !this._amb) this._startAmbient();
      this.ambAmount.gain.setTargetAtTime(this._underwater, t, 0.4);
      if (this._underwater === 0 && this._amb) {
        // Coupée : on arrête les sources une fois le fondu terminé.
        const amb = this._amb;
        this._amb = null;
        for (const s of amb.sources) { try { s.stop(t + 2.5); } catch (e) { /* ignoré */ } }
        amb.sources[0].onended = () => {
          for (const n of amb.nodes) { try { n.disconnect(); } catch (e) { /* ignoré */ } }
        };
      }
    } catch (e) { /* ignoré */ }
  }

  _startAmbient() {
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const mix = ctx.createGain();
    mix.gain.setValueAtTime(0, t);
    mix.gain.linearRampToValueAtTime(1, t + 0.5);
    mix.connect(this.ambAmount);
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    src.loop = true;
    // Grondement grave.
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 170;
    lp.Q.value = 0.8;
    const lg = ctx.createGain();
    lg.gain.value = 0.26;
    src.connect(lp); lp.connect(lg); lg.connect(mix);
    // Bande médium mouvante (courants).
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 420;
    bp.Q.value = 1.4;
    const bg = ctx.createGain();
    bg.gain.value = 0.04;
    src.connect(bp); bp.connect(bg); bg.connect(mix);
    const lfo1 = ctx.createOscillator();
    lfo1.frequency.value = 0.11;
    const l1 = ctx.createGain();
    l1.gain.value = 170;
    lfo1.connect(l1); l1.connect(bp.frequency);
    const lfo2 = ctx.createOscillator();
    lfo2.frequency.value = 0.07;
    const l2 = ctx.createGain();
    l2.gain.value = 0.08;
    lfo2.connect(l2); l2.connect(lg.gain);
    src.start(t); lfo1.start(t); lfo2.start(t);
    this._amb = { sources: [src, lfo1, lfo2], nodes: [mix, src, lp, lg, bp, bg, lfo1, l1, lfo2, l2] };
  }

  // Appelé chaque frame : seulement les bulles lointaines aléatoires.
  update(dt) {
    if (!this._ok || this._underwater <= 0 || !(dt > 0)) return;
    this._bubT -= dt;
    if (this._bubT > 0) return;
    this._bubT = rnd(0.7, 3.2) / (0.4 + this._underwater);
    try {
      if (this.ctx.state !== 'running' && !this._offline) return;
      const t = this.ctx.currentTime + 0.01;
      const count = 1 + Math.floor(Math.random() * 3);
      const pan = rnd(-0.8, 0.8);
      let f = rnd(350, 1100);
      for (let i = 0; i < count; i++) {
        this._bubble(this._ambVoice, t + i * rnd(0.06, 0.12), f, rnd(0.015, 0.04), pan);
        f *= rnd(1.05, 1.3);
      }
    } catch (e) { /* ignoré */ }
  }

  // ─────────────────────────── Musique ───────────────────────────

  startMusic(mood) {
    const key = String(Math.round(Number(mood)));
    if (!MOODS[key]) return;
    if (!this._ok) { this._wantMood = Number(key); return; }
    try {
      if (this._track && this._track.key === key) return;
      this._resume();
      const ctx = this.ctx;
      const now = ctx.currentTime;
      const hadTrack = !!this._track;
      if (hadTrack) this._fadeOutTrack(this._track, XFADE);
      const def = MOODS[key];
      const gain = (v) => { const n = ctx.createGain(); n.gain.value = v; return n; };
      // Entrées de la piste : dry (basse, batterie), mid (un peu de réverb), wet (nappe, mélodie).
      const out = gain(0);
      const rev = gain(0);
      const dry = gain(1), mid = gain(1), wet = gain(1);
      const midSend = gain(0.18), wetSend = gain(0.5);
      const tension = gain(this._tension);
      dry.connect(out); mid.connect(out); wet.connect(out); tension.connect(out);
      mid.connect(midSend); midSend.connect(rev);
      wet.connect(wetSend); wetSend.connect(rev);
      out.connect(this.musicIn);
      rev.connect(this.musicRevIn);
      const fadeIn = hadTrack ? XFADE : 0.8;
      for (const g of [out, rev]) {
        g.gain.setValueAtTime(0, now);
        g.gain.linearRampToValueAtTime(1, now + fadeIn);
      }
      const seed = 1000 + Number(key) * 37;
      if (!this._songs[key]) this._songs[key] = buildSong(def, seed);
      this._track = {
        key, def, seed, out, rev, dry, mid, wet, tension, n: 0, end: null,
        nodes: [out, rev, dry, mid, wet, midSend, wetSend, tension],
        motifs: this._songs[key],
        stepDur: 60 / def.bpm / 4,
        step: 0, nextTime: now + 0.12, bar: -1, barData: null, arpI: 0,
      };
      if (!this._offline && this._timer === null) {
        this._timer = setInterval(() => this._tick(), TICK_MS);
      }
      this._tick();
    } catch (e) { /* ignoré */ }
  }

  stopMusic(fade = 1.0) {
    this._wantMood = null;
    if (!this._ok || !this._track) return;
    try {
      this._fadeOutTrack(this._track, Math.max(0.03, Number(fade) || 0));
      this._track = null;
      if (this._timer !== null) { clearInterval(this._timer); this._timer = null; }
    } catch (e) { /* ignoré */ }
  }

  _fadeOutTrack(tr, fade) {
    const now = this.ctx.currentTime;
    for (const g of [tr.out, tr.rev]) {
      const cur = g.gain.value;
      g.gain.cancelScheduledValues(now);
      g.gain.setValueAtTime(cur, now);
      g.gain.linearRampToValueAtTime(0, now + fade);
    }
    if (!this._offline) {
      // Un seul minuteur par piste (pas par note) pour libérer le graphe après le fondu.
      setTimeout(() => {
        for (const n of tr.nodes) { try { n.disconnect(); } catch (e) { /* ignoré */ } }
      }, (fade + 4) * 1000);
    }
  }

  // Couche de tension (mood 5) : basse pulsée grave + battement, pilotée en douceur.
  setTension(amount) {
    this._tension = clamp01(amount);
    if (!this._ok || !this._track) return;
    try {
      this._track.tension.gain.setTargetAtTime(this._tension, this.ctx.currentTime, 0.35);
    } catch (e) { /* ignoré */ }
  }

  // Ordonnanceur à anticipation : planifie les doubles-croches à venir sur l'horloge audio.
  _tick(horizonOverride) {
    const tr = this._track;
    if (!tr || !this._ok) return;
    try {
      const now = this.ctx.currentTime;
      const hidden = typeof document !== 'undefined' && document.hidden;
      const horizon = horizonOverride ?? now + (hidden ? 1.6 : LOOKAHEAD);
      if (tr.nextTime < now - 0.02) {
        // En retard (onglet gelé) : on saute les pas manqués plutôt que de les jouer en rafale.
        const k = Math.ceil((now + 0.02 - tr.nextTime) / tr.stepDur);
        tr.step += k;
        tr.nextTime += k * tr.stepDur;
      }
      let guard = 0;
      while (tr.nextTime < horizon && guard++ < 4096) {
        this._step(tr, tr.step, tr.nextTime);
        tr.step++;
        tr.nextTime += tr.stepDur;
      }
    } catch (e) { /* ignoré */ }
  }

  // Interne/tests : planifie d'un coup `seconds` de musique (rendu hors ligne).
  _scheduleAhead(seconds) {
    if (this._ok) this._tick(this.ctx.currentTime + seconds);
  }

  // Prépare une mesure : accord, notes de mélodie (avec variations), nappe.
  _prepareBar(tr, bar, pos, time) {
    const def = tr.def;
    const cycle = Math.floor(bar / 8);
    const inCycle = bar % 8;
    const sec = sectionOf(cycle, def.urgent);
    const rng = mulberry32(tr.seed * 7919 + cycle * 131 + inCycle * 17);
    const [r, q] = def.prog[bar % def.prog.length];
    const root = def.key + r;
    const iv = CHORDS[q];
    const pcs = iv.map((i) => (root + i) % 12);
    // Nappe : notes de l'accord repliées dans un registre fixe (conduite de voix douce).
    const padNotes = iv.slice(0, 4).map((i) => {
      let m = root + i;
      while (m >= 69) m -= 12;
      while (m < 57) m += 12;
      return m;
    });
    let bassRoot = root;
    while (bassRoot >= 48) bassRoot -= 12;
    while (bassRoot < 36) bassRoot += 12;

    // Mélodie de la mesure.
    const mel = new Array(16).fill(null);
    const slot = Math.floor(inCycle / 2);
    const playMel = sec.mel === 'full' || sec.mel === 'echo' || (sec.mel === 'half' && slot % 2 === 0);
    if (playMel) {
      const motif = tr.motifs[sec.order[slot]];
      const off = (inCycle % 2) * 16;
      const n = def.scale.length;
      let base = def.key;
      while (base >= 79) base -= 12;
      while (base < 67) base += 12;
      base += def.melOct || 0;
      const last = motif[motif.length - 1];
      motif.forEach((note, i) => {
        const p = note.pos - off;
        if (p < 0 || p > 15) return;
        if (i > 0 && cycle > 0 && rng() < 0.12) return;        // variation : note omise
        let idx = note.idx;
        if (cycle > 1 && note !== last && rng() < 0.1) idx += rng() < 0.5 ? 1 : -1; // broderie
        const oct = Math.floor(idx / n);
        let midi = base + oct * 12 + def.scale[((idx % n) + n) % n];
        midi = fitToChord(midi, pcs, note === last);
        mel[p] = { midi, len: note.len, echo: sec.mel === 'echo' && rng() < 0.35 };
      });
    }
    // Rebond de fin de cycle pour relancer.
    const fill = sec.drums && inCycle === 7 && !!def.kick && def.kick.length > 1;
    tr.bar = bar;
    tr.barData = { sec, pcs, padNotes, bassRoot, mel, fill, rng, bassPat: BASS[sec.bass || def.bass] };
    this._pad(tr, time, (16 - pos) * tr.stepDur, padNotes);
  }

  // Nappe : 2 oscillateurs désaccordés par note, passe-bas doux, attaque lente.
  _pad(tr, t, dur, notes) {
    const ctx = this.ctx;
    const def = tr.def;
    const total = dur + 1.3;                    // chevauche l'accord suivant
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.Q.value = 0.5;
    lp.frequency.setValueAtTime(def.padCut * 0.65, t);
    lp.frequency.linearRampToValueAtTime(def.padCut, t + dur * 0.6);
    lp.frequency.linearRampToValueAtTime(def.padCut * 0.75, t + total);
    const g = ctx.createGain();
    const end = this._env(g.gain, t, def.padLvl, Math.min(0.9, dur * 0.4), total, 1.5);
    lp.connect(g);
    g.connect(tr.wet);
    const nodes = [lp, g];
    let first = null;
    notes.forEach((m, i) => {
      for (const det of [-7, 8]) {
        const osc = ctx.createOscillator();
        osc.type = det < 0 ? 'sawtooth' : 'triangle';
        osc.frequency.value = mtof(m);
        osc.detune.value = det + (i - 1.5) * 1.5;
        osc.connect(lp);
        osc.start(t);
        osc.stop(end);
        nodes.push(osc);
        if (!first) first = osc;
      }
    });
    if (def.dark) { // octave grave pour l'assise
      const sub = ctx.createOscillator();
      sub.type = 'sine';
      sub.frequency.value = mtof(notes[0] - 12);
      const sg = ctx.createGain();
      sg.gain.value = 2.5;
      sub.connect(sg); sg.connect(lp);
      sub.start(t); sub.stop(end);
      nodes.push(sub, sg);
    }
    this._finish(tr, first, nodes);
  }

  _step(tr, step, time) {
    const def = tr.def;
    const bar = Math.floor(step / 16);
    const pos = step % 16;
    if (bar !== tr.bar) this._prepareBar(tr, bar, pos, time);
    const bd = tr.barData;
    const sec = bd.sec;
    const sd = tr.stepDur;
    const t = time + (pos % 2 ? def.swing * sd : 0);

    // Basse ronde.
    for (const [p, iv, len] of bd.bassPat) {
      if (p !== pos) continue;
      const f = mtof(bd.bassRoot + iv);
      const dur = Math.max(0.18, len * sd * 0.95);
      this._tone(tr, t, { f, dur, peak: 0.2, attack: 0.012, dest: tr.dry });
      this._tone(tr, t, { type: 'triangle', f: f * 2, dur: dur * 0.6, peak: 0.045, attack: 0.012, lp: 900, dest: tr.dry });
    }

    // Percussions douces.
    if (sec.drums && def.kick) {
      if (def.kick.includes(pos) || (bd.fill && (pos === 11 || pos === 14))) {
        const soft = def.kick.length === 1 ? 0.6 : 1;
        // « Kick » bulle : sinus 120→50 Hz.
        this._tone(tr, t, {
          f: 120, f1: 50, glide: 0.09, dur: 0.2, peak: 0.3 * soft * (pos === 0 ? 1 : 0.8), attack: 0.003, dest: tr.dry,
        });
      }
      if (def.clap && def.clap.includes(pos)) {
        if (def.dark) this._tone(tr, t, { f: 150, f1: 70, dur: 0.22, peak: 0.16, dest: tr.mid });
        else this._noise(tr, t, { type: 'bandpass', f: 1700, q: 1.1, dur: 0.09, peak: 0.055, dest: tr.mid });
      }
    }
    if (sec.hats && def.hat) {
      let vel = def.hat[pos];
      if (!vel && bd.rng() < 0.04) vel = 0.25;                  // note fantôme
      if (vel) {
        this._noise(tr, t, {
          type: 'highpass', f: 6500, dur: pos % 4 === 2 ? 0.06 : 0.035,
          peak: 0.03 * vel, attack: 0.002, pan: pos % 4 === 2 ? 0.25 : -0.2, dest: tr.mid,
        });
      }
    }

    // Mélodie marimba/kalimba.
    const note = bd.mel[pos];
    if (note) {
      const f = mtof(note.midi);
      const dur = clamp(note.len * sd * 1.6, 0.3, 1.1);
      const lvl = def.melLvl * (pos % 4 === 0 ? 1 : 0.85);
      this._mallet(tr, t, f, lvl, dur, def.timbre, pos % 8 < 4 ? -0.12 : 0.12, tr.wet);
      if (note.echo) this._mallet(tr, t + sd * 3, f * 2, lvl * 0.3, dur * 0.7, def.timbre, 0.4, tr.wet);
    }

    // Arpège bulle.
    const arp = def.arp;
    if (arp && (sec.arp || arp.always) && pos % arp.every === 0) {
      const seq = bd.padNotes;
      const order = [0, 1, 2, seq.length - 1, 2, 1];
      const m = seq[order[tr.arpI % order.length] % seq.length] + 12;
      tr.arpI++;
      this._tone(tr, t, {
        f: mtof(m), dur: 0.22, peak: arp.lvl, attack: 0.005,
        pan: tr.arpI % 2 ? 0.45 : -0.45, dest: tr.wet,
      });
    }

    // Couche de tension (mood 5) : planifiée seulement si elle s'entend.
    if (def.dark && this._tension > 0.01) {
      const f = mtof(bd.bassRoot);
      if (pos % 2 === 0) {
        this._tone(tr, t, {
          type: 'sawtooth', f, dur: sd * 1.7, peak: pos % 4 === 0 ? 0.2 : 0.13,
          attack: 0.006, lp: 340 + 500 * this._tension, dest: tr.tension,
        });
      }
      if (pos === 0 || pos === 3) this._tone(tr, t, { f: 82, f1: 41, dur: 0.3, peak: 0.26, dest: tr.tension });
      if (pos % 4 !== 0) {
        this._noise(tr, t, { type: 'bandpass', f: 4200, q: 2, dur: 0.03, peak: 0.022, dest: tr.tension });
      }
      if (pos === 0) { // bourdon de quinte, lent
        this._tone(tr, t, {
          type: 'triangle', f: f * 3, dur: sd * 16, peak: 0.035, attack: sd * 6, release: sd * 6,
          vib: 2, vibRate: 5, lp: 1400, dest: tr.tension,
        });
      }
    }
  }

  // Libère tout (optionnel, p. ex. rechargement à chaud).
  dispose() {
    try {
      if (this._timer !== null) { clearInterval(this._timer); this._timer = null; }
      this._track = null;
      const c = this.ctx;
      this._ok = false;
      if (c && c.close && !this._offline) c.close().catch(() => {});
    } catch (e) { /* ignoré */ }
  }
}

// ─────────────────────── Table des effets ───────────────────────
// fn(moteur, voix, t, pitch, opts) ; wet = envoi réverb ; gap = intervalle minimal (s).

const PEARL_BASE = 523.25; // do5

const SFX = {
  // ── Déplacement / plateforme ──
  jump: {
    wet: 0.12,
    fn(e, v, t, p) {
      e._tone(v, t, { f: 220 * p, f1: 560 * p, glide: 0.12, dur: 0.17, peak: 0.34, attack: 0.008 });
      e._noise(v, t, { type: 'bandpass', f: 1100 * p, f1: 2400 * p, q: 1.2, dur: 0.1, peak: 0.07, attack: 0.01 });
    },
  },
  land: {
    wet: 0.1,
    fn(e, v, t, p, o) {
      const i = clamp01(o.intensity ?? 0.5);
      e._noise(v, t, { f: 520 * p, f1: 130 * p, q: 0.8, dur: 0.14 + 0.1 * i, peak: 0.16 + 0.34 * i });
      e._tone(v, t, { f: 115 * p, f1: 46 * p, dur: 0.16 + 0.08 * i, peak: 0.2 + 0.32 * i });
      if (i > 0.6) e._bubble(v, t + 0.06, rnd(500, 800) * p, 0.07);
    },
  },
  plop: {
    wet: 0.04, gap: 0.06,
    fn(e, v, t, p) {
      const f = rnd(380, 640) * p;
      e._tone(v, t, { f, f1: f * 0.55, dur: 0.05, peak: 0.085, attack: 0.003 });
      e._noise(v, t, { f: 900 * p, dur: 0.022, peak: 0.03, attack: 0.002 });
    },
  },
  footstep: {
    wet: 0.06, gap: 0.03,
    fn(e, v, t, p) {
      const f = rnd(250, 420) * p;
      e._tone(v, t, { f, f1: f * 0.5, dur: 0.075, peak: 0.15, attack: 0.003 });
      e._noise(v, t, { f: 750 * p, f1: 300 * p, dur: 0.055, peak: 0.1, attack: 0.003 });
      e._tone(v, t + 0.035, { f: f * 2.4, f1: f * 3.4, dur: 0.03, peak: 0.03 }); // petit décollement de ventouse
    },
  },
  pearl: {
    wet: 0.35,
    fn(e, v, t, p, o) {
      const c = clamp(Math.floor(Number.isFinite(o.combo) ? o.combo : 0), 0, 10);
      const f = PEARL_BASE * p * 2 ** (Math.floor(c / 5) + PENTA_MAJ[c % 5] / 12);
      e._bell(v, t, f, 0.2, 0.55);
      e._tone(v, t + 0.045, { f: f * 3, dur: 0.16, peak: 0.022, attack: 0.004 }); // scintillement
    },
  },
  ink: {
    wet: 0.15,
    fn(e, v, t, p) {
      e._noise(v, t, { type: 'bandpass', f: 2500 * p, f1: 400 * p, q: 1.1, dur: 0.38, peak: 0.42, attack: 0.012 });
      e._noise(v, t, { f: 320 * p, dur: 0.3, peak: 0.14, attack: 0.02 });
      for (let i = 0; i < 4; i++) e._bubble(v, t + 0.04 + i * rnd(0.05, 0.075), rnd(480, 1100) * p, 0.09, rnd(-0.4, 0.4));
    },
  },
  grappleShoot: {
    wet: 0.1,
    fn(e, v, t, p) {
      e._tone(v, t, { type: 'triangle', f: 1500 * p, f1: 320 * p, dur: 0.12, peak: 0.17, vib: 60, vibRate: 38 });
      e._noise(v, t, { type: 'bandpass', f: 3200 * p, f1: 900 * p, q: 1.5, dur: 0.1, peak: 0.11 });
    },
  },
  grappleAttach: {
    wet: 0.15,
    fn(e, v, t, p) {
      e._tone(v, t, { f: 540 * p, f1: 140 * p, glide: 0.05, dur: 0.09, peak: 0.38, attack: 0.002 });
      e._noise(v, t, { f: 1600 * p, dur: 0.028, peak: 0.14, attack: 0.002 });
      e._tone(v, t + 0.055, { f: 900 * p, f1: 1350 * p, dur: 0.05, peak: 0.07 });
    },
  },
  grappleRelease: {
    wet: 0.1,
    fn(e, v, t, p) {
      e._noise(v, t, { type: 'bandpass', f: 420 * p, f1: 1900 * p, q: 4, dur: 0.18, peak: 0.3, attack: 0.03 });
      e._tone(v, t, { f: 240 * p, f1: 720 * p, dur: 0.16, peak: 0.12, attack: 0.03 });
    },
  },
  swim: {
    wet: 0.08, gap: 0.08,
    fn(e, v, t, p) {
      const k = p * rnd(0.8, 1.25); // varié : appelé toutes les ~0,25 s en nage
      e._noise(v, t, {
        type: 'bandpass', f: 450 * k, f1: 1200 * k, f2: 600 * k, glide: 0.1, q: 0.9,
        dur: rnd(0.22, 0.3), peak: rnd(0.11, 0.16), attack: 0.07, release: 0.14, pan: rnd(-0.3, 0.3),
      });
      if (Math.random() < 0.4) e._bubble(v, t + rnd(0.08, 0.18), rnd(450, 900) * p, 0.035, rnd(-0.5, 0.5));
    },
  },
  whoosh: {
    wet: 0.08, gap: 0.12,
    fn(e, v, t, p, o) {
      const s = clamp01(o.speed ?? 0.5);
      const dur = 0.35 + 0.25 * s;
      const f = (500 + 1500 * s) * p;
      e._noise(v, t, {
        type: 'bandpass', f: f * 0.5, f1: f * 1.4, f2: f * 0.6, glide: dur * 0.45, q: 0.8,
        dur, peak: 0.08 + 0.24 * s, attack: dur * 0.4, release: dur * 0.5,
      });
    },
  },
  bubble: {
    wet: 0.15, gap: 0.03,
    fn(e, v, t, p) { e._bubble(v, t, rnd(500, 1200) * p, 0.09, rnd(-0.3, 0.3)); },
  },

  // ── Armes ──
  shootSquirt: { // Gicleur : « pschit » mouillé, hauteur légèrement variée à chaque tir
    wet: 0.07,
    fn(e, v, t, p) {
      const k = p * rnd(0.9, 1.1);
      e._noise(v, t, { type: 'bandpass', f: 2100 * k, f1: 650 * k, q: 1.3, dur: 0.075, peak: 0.36, attack: 0.002 });
      e._tone(v, t, { f: 430 * k, f1: 150 * k, dur: 0.06, peak: 0.24, attack: 0.002 });
      e._tone(v, t + 0.02, { f: 950 * k, f1: 1500 * k, dur: 0.035, peak: 0.035 });
    },
  },
  shootBomb: { // « plonk » grave + souffle
    wet: 0.15,
    fn(e, v, t, p) {
      e._tone(v, t, { f: 190 * p, f1: 62 * p, dur: 0.24, peak: 0.42, attack: 0.003 });
      e._tone(v, t, { f: 330 * p, f1: 540 * p, dur: 0.06, peak: 0.16, attack: 0.004 });
      e._noise(v, t, { f: 1000 * p, f1: 260 * p, dur: 0.28, peak: 0.24, attack: 0.012 });
    },
  },
  shootHarpoon: { // claquement élastique + sifflement aigu qui file
    wet: 0.2,
    fn(e, v, t, p) {
      e._noise(v, t, { type: 'bandpass', f: 2600 * p, q: 0.8, dur: 0.035, peak: 0.34, attack: 0.002 });
      e._tone(v, t, { type: 'triangle', f: 950 * p, f1: 170 * p, dur: 0.16, peak: 0.26, vib: 70, vibRate: 42, attack: 0.002 });
      e._tone(v, t, { f: 150 * p, f1: 58 * p, dur: 0.16, peak: 0.3, attack: 0.003 });
      e._tone(v, t + 0.03, { f: 2700 * p, f1: 1500 * p, dur: 0.42, peak: 0.05, attack: 0.03 });
      e._noise(v, t + 0.03, { type: 'bandpass', f: 4200 * p, f1: 1900 * p, q: 6, dur: 0.4, peak: 0.16, attack: 0.03 });
    },
  },
  explosion: { // éclaboussure d'encre explosive, grave et mouillée, + bulles
    wet: 0.3,
    fn(e, v, t, p, o) {
      const i = clamp01(o.intensity ?? 0.7);
      e._noise(v, t, { f: 1500 * p, f1: 110 * p, q: 0.8, dur: 0.5 + 0.4 * i, peak: 0.34 + 0.3 * i, attack: 0.004 });
      e._tone(v, t, { f: 98 * p, f1: 32 * p, dur: 0.42 + 0.3 * i, peak: 0.36 + 0.26 * i, attack: 0.004 });
      e._noise(v, t + 0.02, { type: 'bandpass', f: 1000 * p, f1: 280 * p, q: 0.9, dur: 0.32, peak: 0.16 + 0.1 * i, attack: 0.02 });
      const n = 4 + Math.round(4 * i);
      for (let k = 0; k < n; k++) {
        e._bubble(v, t + 0.12 + k * rnd(0.05, 0.09), rnd(300, 900) * p, 0.07, rnd(-0.7, 0.7));
      }
    },
  },
  hitmarker: { // « tic » court, aigu, distinct
    wet: 0.03, gap: 0.03,
    fn(e, v, t, p) {
      e._tone(v, t, { f: 2100 * p, dur: 0.04, peak: 0.17, attack: 0.002 });
      e._tone(v, t, { type: 'triangle', f: 3150 * p, dur: 0.025, peak: 0.07, attack: 0.002 });
    },
  },
  kill: { // double ding brillant
    wet: 0.3,
    fn(e, v, t, p) {
      e._bell(v, t, 1318.5 * p, 0.17, 0.35);
      e._bell(v, t + 0.095, 1975.5 * p, 0.17, 0.6);
    },
  },
  reload: { // deux temps mouillés (~0,9 s)
    wet: 0.1,
    fn(e, v, t, p) {
      e._tone(v, t, { f: 320 * p, f1: 190 * p, dur: 0.05, peak: 0.2, attack: 0.003 });
      e._noise(v, t + 0.03, { type: 'bandpass', f: 500 * p, f1: 1600 * p, q: 3, dur: 0.24, peak: 0.3, attack: 0.05 });
      for (let k = 0; k < 3; k++) e._bubble(v, t + 0.36 + k * 0.07, (420 + k * 140) * p, 0.07);
      const t2 = t + 0.68;
      e._tone(v, t2, { f: 560 * p, f1: 150 * p, glide: 0.05, dur: 0.09, peak: 0.28, attack: 0.002 });
      e._noise(v, t2, { f: 1800 * p, dur: 0.03, peak: 0.13, attack: 0.002 });
      e._tone(v, t2 + 0.09, { f: 820 * p, f1: 1150 * p, dur: 0.07, peak: 0.07 });
    },
  },
  weaponSwitch: {
    wet: 0.06, gap: 0.05,
    fn(e, v, t, p) {
      e._tone(v, t, { f: 720 * p, f1: 480 * p, dur: 0.045, peak: 0.11, attack: 0.003 });
      e._noise(v, t, { type: 'bandpass', f: 1500 * p, q: 1, dur: 0.025, peak: 0.07, attack: 0.002 });
    },
  },
  empty: { // clic à vide
    wet: 0.03, gap: 0.1,
    fn(e, v, t, p) {
      e._noise(v, t, { type: 'bandpass', f: 2600 * p, q: 1.5, dur: 0.022, peak: 0.12, attack: 0.002 });
      e._tone(v, t, { f: 300 * p, f1: 240 * p, dur: 0.035, peak: 0.07, attack: 0.002 });
    },
  },
  lowInk: {
    wet: 0.05, gap: 0.15,
    fn(e, v, t, p) {
      e._tone(v, t, { f: 1250 * p, dur: 0.035, peak: 0.09, attack: 0.002 });
      e._tone(v, t + 0.055, { f: 830 * p, dur: 0.045, peak: 0.08, attack: 0.002 });
    },
  },
  gravityWell: { // mini trou noir : bourdonnement grave qui tourne (~2,3 s) puis implosion
    wet: 0.35,
    fn(e, v, t, p) {
      const d = 2.3;
      e._tone(v, t, { type: 'sawtooth', f: 52 * p, f1: 74 * p, dur: d, peak: 0.09, attack: 1.2, release: 0.12, lp: 300, spin: 1.5, spin1: 9 });
      e._tone(v, t, { f: 46 * p, f1: 62 * p, dur: d, peak: 0.12, attack: 1.0, release: 0.12, vib: 3, vibRate: 7 });
      e._tone(v, t, { f: 104 * p, f1: 148 * p, dur: d, peak: 0.09, attack: 1.4, release: 0.12, vib: 5, vibRate: 11 });
      e._noise(v, t, { type: 'bandpass', f: 180 * p, f1: 900 * p, q: 2.5, dur: d, peak: 0.13, attack: 1.7, release: 0.1, spin: 2, spin1: 12 });
      // Implosion.
      const ti = t + d - 0.05;
      e._tone(v, ti, { f: 340 * p, f1: 30 * p, dur: 0.3, peak: 0.36, attack: 0.01 });
      e._noise(v, ti, { type: 'bandpass', f: 3200 * p, f1: 120 * p, q: 1.2, dur: 0.28, peak: 0.26, attack: 0.01 });
      e._bubble(v, ti + 0.22, 520 * p, 0.09);
    },
  },

  // ── Dégâts / vie ──
  hurt: {
    wet: 0.15,
    fn(e, v, t, p) {
      e._tone(v, t, { type: 'triangle', f: 780 * p, f1: 300 * p, dur: 0.24, peak: 0.24, vib: 35, vibRate: 28, attack: 0.006 });
      e._tone(v, t, { f: 1170 * p, f1: 450 * p, dur: 0.18, peak: 0.06, attack: 0.006 });
    },
  },
  zap: {
    wet: 0.12,
    fn(e, v, t, p) {
      e._noise(v, t, { type: 'bandpass', f: 3400 * p, f1: 1800 * p, q: 2, dur: 0.28, peak: 0.26, am: 62, am1: 34 });
      e._tone(v, t, { type: 'square', f: 180 * p, f1: 95 * p, dur: 0.24, peak: 0.05, lp: 1400, vib: 60, vibRate: 70 });
      e._tone(v, t, { f: 1900 * p, f1: 700 * p, dur: 0.08, peak: 0.05 });
    },
  },
  lowHealth: { // battement de cœur discret
    wet: 0.05, gap: 0.4,
    fn(e, v, t, p) {
      e._tone(v, t, { f: 74 * p, f1: 46 * p, dur: 0.15, peak: 0.3, attack: 0.008 });
      e._tone(v, t + 0.22, { f: 66 * p, f1: 42 * p, dur: 0.17, peak: 0.22, attack: 0.008 });
    },
  },
  death: {
    wet: 0.35,
    fn(e, v, t, p) {
      const notes = [880, 698.46, 587.33, 440, 349.23, 293.66]; // la fa ré, descendant
      notes.forEach((f, i) => {
        const tt = t + i * 0.11;
        e._tone(v, tt, { f: f * p, f1: f * p * 0.86, dur: 0.24, peak: 0.19, attack: 0.008 });
        e._bubble(v, tt + 0.05, rnd(500, 900) * p, 0.05, rnd(-0.5, 0.5));
      });
      e._tone(v, t + 0.6, { f: 147 * p, f1: 70 * p, dur: 0.28, peak: 0.2 });
    },
  },
  respawn: {
    wet: 0.35,
    fn(e, v, t, p) {
      [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, i) => {
        const tt = t + i * 0.085;
        e._tone(v, tt, { f: f * p, dur: 0.4, peak: 0.14, attack: 0.012 });
        e._tone(v, tt, { f: f * 2 * p, dur: 0.18, peak: 0.03, attack: 0.012 });
        e._bubble(v, tt + 0.03, (400 + i * 130) * p, 0.045, rnd(-0.5, 0.5));
      });
    },
  },

  // ── Événements ──
  portalOpen: {
    wet: 0.55,
    fn(e, v, t, p) {
      // do add9 qui gonfle, puis scintillements pentatoniques.
      [261.63, 392, 523.25, 659.25, 783.99, 1174.66].forEach((f, i) => {
        e._tone(v, t, {
          type: i % 2 ? 'triangle' : 'sine', f: f * p, dur: 1.55, peak: 0.065 - i * 0.006,
          attack: 0.9 + i * 0.04, release: 0.5, detune: i * 3 - 6,
        });
      });
      e._noise(v, t, { type: 'bandpass', f: 600 * p, f1: 3000 * p, q: 2, dur: 1.4, peak: 0.035, attack: 1.0, release: 0.35 });
      for (let i = 0; i < 9; i++) {
        const f = 1046.5 * p * 2 ** (PENTA_MAJ[Math.floor(Math.random() * 5)] / 12 + (i > 5 ? 1 : 0));
        e._tone(v, t + 0.35 + i * 0.13 + rnd(0, 0.05), { f, dur: 0.22, peak: 0.035, pan: rnd(-0.7, 0.7) });
      }
    },
  },
  portalEnter: {
    wet: 0.4,
    fn(e, v, t, p) {
      e._noise(v, t, {
        type: 'bandpass', f: 280 * p, f1: 3200 * p, q: 3, dur: 0.95, peak: 0.38,
        attack: 0.5, release: 0.2, spin: 4, spin1: 14,
      });
      e._tone(v, t, { f: 110 * p, f1: 880 * p, dur: 0.95, peak: 0.17, attack: 0.45, release: 0.2, vib: 14, vibRate: 9 });
      e._tone(v, t, { type: 'triangle', f: 165 * p, f1: 1320 * p, dur: 0.95, peak: 0.05, attack: 0.6, release: 0.15 });
      e._bubble(v, t + 0.92, 700 * p, 0.12);
    },
  },
  complete: {
    wet: 0.4,
    fn(e, v, t, p) {
      // Arpège de do majeur puis accord final tenu.
      [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
        const tt = t + i * 0.13;
        e._mallet(v, tt, f * p, 0.17, 0.4, 'marimba');
        e._tone(v, tt, { type: 'triangle', f: f * p, dur: 0.3, peak: 0.05, lp: 3000 });
      });
      const tc = t + 0.6;
      [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, i) => {
        e._tone(v, tc, { f: f * p, dur: 1.2, peak: 0.1 - i * 0.008, attack: 0.01 });
        e._tone(v, tc, { type: 'triangle', f: f * p, dur: 0.9, peak: 0.03, lp: 2600, detune: 5 });
      });
      e._tone(v, tc, { f: 130.81 * p, dur: 0.9, peak: 0.16, attack: 0.01 });
      for (let i = 0; i < 5; i++) {
        e._tone(v, tc + 0.12 + i * 0.1, { f: 2093 * p * 2 ** (PENTA_MAJ[i % 5] / 12), dur: 0.2, peak: 0.022, pan: rnd(-0.6, 0.6) });
      }
    },
  },
  siphonPulse: {
    wet: 0.3,
    fn(e, v, t, p) {
      e._tone(v, t, { f: 38 * p, f1: 56 * p, dur: 1.25, peak: 0.18, attack: 0.8, release: 0.4 });
      e._tone(v, t, { f: 76 * p, f1: 112 * p, dur: 1.25, peak: 0.1, attack: 0.85, release: 0.35 });
      e._tone(v, t, { type: 'sawtooth', f: 57 * p, f1: 84 * p, dur: 1.2, peak: 0.1, attack: 0.9, release: 0.3, lp: 240 });
      e._noise(v, t, { f: 110 * p, f1: 300 * p, q: 1, dur: 1.25, peak: 0.2, attack: 0.85, release: 0.38 });
    },
  },
  countdown: { // bip de compte à rebours
    wet: 0.2,
    fn(e, v, t, p) {
      e._tone(v, t, { f: 880 * p, dur: 0.16, peak: 0.18, attack: 0.004 });
      e._tone(v, t, { type: 'triangle', f: 1760 * p, dur: 0.07, peak: 0.04, attack: 0.004 });
    },
  },
  matchStart: { // cor + accord de départ (ré majeur)
    wet: 0.45,
    fn(e, v, t, p) {
      [146.83, 220, 293.66, 369.99, 440].forEach((f, i) => {
        e._tone(v, t, {
          type: 'sawtooth', f: f * p, dur: 1.3, peak: 0.075 - i * 0.006, attack: 0.07, release: 0.55,
          lp: 1300, detune: i % 2 ? 6 : -6,
        });
      });
      e._tone(v, t, { f: 73.42 * p, dur: 1.0, peak: 0.22, attack: 0.02 });
      e._bell(v, t, 1174.66 * p, 0.12, 0.9);
      e._bell(v, t + 0.12, 1760 * p, 0.07, 0.8);
    },
  },
  matchEnd: { // cadence plagale sol → ré, accord final tenu
    wet: 0.5,
    fn(e, v, t, p) {
      [196, 293.66, 392, 493.88].forEach((f, i) => {
        e._tone(v, t, { type: 'sawtooth', f: f * p, dur: 0.6, peak: 0.06, attack: 0.05, release: 0.25, lp: 1200, detune: i % 2 ? 5 : -5 });
      });
      const t2 = t + 0.5;
      [146.83, 220, 293.66, 369.99, 440, 659.25].forEach((f, i) => {
        e._tone(v, t2, {
          type: i % 2 ? 'triangle' : 'sawtooth', f: f * p, dur: 2.0, peak: 0.07 - i * 0.005,
          attack: 0.06, release: 1.2, lp: 1400, detune: i % 2 ? 5 : -5,
        });
      });
      e._tone(v, t2, { f: 73.42 * p, dur: 1.6, peak: 0.22, attack: 0.02 });
      [587.33, 739.99, 880, 1174.66].forEach((f, i) => e._bell(v, t2 + i * 0.09, f * p, 0.09, 0.9));
    },
  },

  // ── Encre / territoire (façon Splatoon) ──
  dive: { // plongeon dans l'encre : « ploush » doux + bulles
    wet: 0.15,
    fn(e, v, t, p) {
      e._noise(v, t, { f: 1300 * p, f1: 200 * p, q: 0.8, dur: 0.26, peak: 0.26, attack: 0.012 });
      e._tone(v, t, { f: 310 * p, f1: 105 * p, dur: 0.2, peak: 0.24, attack: 0.008 });
      for (let k = 0; k < 3; k++) e._bubble(v, t + 0.1 + k * rnd(0.05, 0.08), rnd(350, 700) * p, 0.06, rnd(-0.4, 0.4));
    },
  },
  surface: { // sortie de l'encre : « splotch » qui monte
    wet: 0.12,
    fn(e, v, t, p) {
      e._noise(v, t, { type: 'bandpass', f: 320 * p, f1: 1700 * p, q: 1.4, dur: 0.2, peak: 0.3, attack: 0.02 });
      e._tone(v, t, { f: 160 * p, f1: 500 * p, dur: 0.16, peak: 0.22, attack: 0.012 });
      e._bubble(v, t + 0.13, 800 * p, 0.07);
    },
  },
  inkLaunch: { // grand bond hors de l'encre : « bloop » + souffle ascendant
    wet: 0.18,
    fn(e, v, t, p) {
      e._tone(v, t, { f: 190 * p, f1: 720 * p, glide: 0.16, dur: 0.24, peak: 0.36, attack: 0.008 });
      e._noise(v, t, { type: 'bandpass', f: 500 * p, f1: 3200 * p, q: 1.2, dur: 0.38, peak: 0.24, attack: 0.1, release: 0.2 });
      e._bubble(v, t + 0.05, 600 * p, 0.07, -0.3);
      e._bubble(v, t + 0.11, 850 * p, 0.06, 0.3);
    },
  },
  roll: { // rouleau qui écrase l'encre : granuleux, mouillé, varié (appelé toutes les ~0,12 s)
    wet: 0.05, gap: 0.05,
    fn(e, v, t, p) {
      const k = p * rnd(0.8, 1.25);
      e._noise(v, t, {
        type: 'bandpass', f: 520 * k, f1: 1000 * k, q: 1.1, dur: 0.15, peak: 0.55,
        attack: 0.03, release: 0.07, am: rnd(36, 64), pan: rnd(-0.2, 0.2),
      });
      e._noise(v, t, { f: 260 * k, dur: 0.13, peak: 0.24, attack: 0.03, release: 0.06 });
      if (Math.random() < 0.35) e._bubble(v, t + rnd(0.02, 0.09), rnd(380, 760) * p, 0.04, rnd(-0.5, 0.5));
    },
  },
  flick: { // jet du rouleau en éventail : gros « splash »
    wet: 0.18,
    fn(e, v, t, p) {
      e._noise(v, t, { type: 'bandpass', f: 3200 * p, f1: 480 * p, q: 0.9, dur: 0.3, peak: 0.44, attack: 0.004, spin: 5 });
      e._noise(v, t, { f: 600 * p, f1: 180 * p, dur: 0.26, peak: 0.24, attack: 0.006 });
      e._tone(v, t, { f: 260 * p, f1: 85 * p, dur: 0.16, peak: 0.28, attack: 0.004 });
      for (let k = 0; k < 4; k++) e._bubble(v, t + 0.08 + k * rnd(0.03, 0.06), rnd(500, 1200) * p, 0.06, rnd(-0.8, 0.8));
    },
  },
  chargeStart: { // début de charge : montée douce
    wet: 0.08,
    fn(e, v, t, p) {
      e._tone(v, t, { f: 280 * p, f1: 560 * p, dur: 0.28, peak: 0.12, attack: 0.05, release: 0.1, vib: 6, vibRate: 18 });
      e._noise(v, t, { type: 'bandpass', f: 700 * p, f1: 2000 * p, q: 3, dur: 0.26, peak: 0.1, attack: 0.08, release: 0.08 });
    },
  },
  chargeFull: { // « ting » : charge pleine
    wet: 0.2,
    fn(e, v, t, p) {
      e._bell(v, t, 2093 * p, 0.15, 0.32);
      e._tone(v, t, { f: 3136 * p, dur: 0.12, peak: 0.03 });
    },
  },
  shootCharger: { // tir chargé : claquement + sifflement, plus fort et plus grave avec la charge
    wet: 0.22,
    fn(e, v, t, p, o) {
      const c = clamp01(o.charge ?? 1);
      const a = 0.4 + 0.6 * c;
      e._noise(v, t, { type: 'bandpass', f: 2400 * p, q: 0.8, dur: 0.035, peak: 0.36 * a, attack: 0.002 });
      e._tone(v, t, { f: (190 - 50 * c) * p, f1: 55 * p, dur: 0.12 + 0.12 * c, peak: 0.34 * a, attack: 0.003 });
      e._tone(v, t, { type: 'triangle', f: 1300 * p, f1: 260 * p, dur: 0.1, peak: 0.18 * a, attack: 0.002 });
      e._tone(v, t + 0.02, { f: (2300 + 900 * c) * p, f1: 1300 * p, dur: 0.2 + 0.3 * c, peak: 0.05 * a, attack: 0.02 });
      e._noise(v, t + 0.02, { type: 'bandpass', f: 4500 * p, f1: 1700 * p, q: 5, dur: 0.18 + 0.3 * c, peak: 0.2 * a, attack: 0.02 });
    },
  },
  bombThrow: { // lancer de bombe : « fwp »
    wet: 0.08,
    fn(e, v, t, p) {
      e._noise(v, t, { type: 'bandpass', f: 600 * p, f1: 1800 * p, f2: 900 * p, glide: 0.09, q: 1, dur: 0.2, peak: 0.24, attack: 0.05, release: 0.1 });
      e._tone(v, t, { f: 420 * p, f1: 230 * p, dur: 0.1, peak: 0.14, attack: 0.006 });
    },
  },
  specialReady: { // jingle court et brillant : la super-attaque est prête
    wet: 0.4,
    fn(e, v, t, p) {
      [1318.5, 1661.2, 1975.5, 2637].forEach((f, i) => e._bell(v, t + i * 0.07, f * p, 0.13, i === 3 ? 0.7 : 0.3));
      e._tone(v, t, { type: 'triangle', f: 329.63 * p, dur: 0.5, peak: 0.08, attack: 0.02, lp: 1500 });
    },
  },
  specialActivate: { // montée dramatique ~0,8 s puis impact
    wet: 0.4,
    fn(e, v, t, p) {
      e._tone(v, t, { type: 'sawtooth', f: 110 * p, f1: 880 * p, dur: 0.78, peak: 0.13, attack: 0.6, release: 0.06, lp: 2200, vib: 8, vibRate: 12 });
      e._tone(v, t, { type: 'sawtooth', f: 165 * p, f1: 1320 * p, dur: 0.78, peak: 0.07, attack: 0.65, release: 0.06, lp: 2600, detune: 9 });
      e._noise(v, t, { type: 'bandpass', f: 400 * p, f1: 5000 * p, q: 2, dur: 0.78, peak: 0.22, attack: 0.68, release: 0.06, spin: 3, spin1: 16 });
      const ti = t + 0.76;
      e._tone(v, ti, { f: 130 * p, f1: 45 * p, dur: 0.4, peak: 0.42, attack: 0.004 });
      e._noise(v, ti, { f: 3000 * p, f1: 300 * p, dur: 0.35, peak: 0.22, attack: 0.004 });
      [659.25, 987.77, 1318.5].forEach((f) => e._tone(v, ti, { f: f * p, dur: 0.7, peak: 0.07, attack: 0.006 }));
    },
  },
  splat: { // élimination d'un ennemi : grosse éclaboussure comique
    wet: 0.25,
    fn(e, v, t, p) {
      e._noise(v, t, { f: 2400 * p, f1: 160 * p, q: 0.9, dur: 0.42, peak: 0.42, attack: 0.004 });
      e._tone(v, t, { f: 330 * p, f1: 60 * p, dur: 0.3, peak: 0.36, attack: 0.004, vib: 25, vibRate: 22 });
      e._noise(v, t + 0.04, { type: 'bandpass', f: 1400 * p, f1: 500 * p, q: 4, dur: 0.2, peak: 0.24, attack: 0.02 });
      for (let k = 0; k < 6; k++) e._bubble(v, t + 0.1 + k * rnd(0.04, 0.07), rnd(400, 1300) * p, 0.07, rnd(-0.8, 0.8));
      e._tone(v, t + 0.3, { f: 700 * p, f1: 1400 * p, dur: 0.08, peak: 0.08 }); // « pop » final
    },
  },
  splatted: { // on se fait éliminer : « plop » triste
    wet: 0.3,
    fn(e, v, t, p) {
      e._noise(v, t, { f: 1500 * p, f1: 200 * p, dur: 0.22, peak: 0.26, attack: 0.004 });
      e._tone(v, t, { type: 'triangle', f: 520 * p, f1: 130 * p, dur: 0.55, peak: 0.26, attack: 0.01, vib: 14, vibRate: 7 });
      e._tone(v, t + 0.45, { f: 260 * p, f1: 150 * p, dur: 0.12, peak: 0.14 });
      e._tone(v, t + 0.62, { f: 200 * p, f1: 110 * p, dur: 0.16, peak: 0.12 });
    },
  },
  enemyInk: { // grésillement dans l'encre ennemie (appelé toutes les ~0,4 s)
    wet: 0.05, gap: 0.2,
    fn(e, v, t, p) {
      const k = p * rnd(0.85, 1.15);
      e._noise(v, t, { type: 'bandpass', f: 4200 * k, f1: 2600 * k, q: 1.5, dur: 0.2, peak: 0.2, attack: 0.01, am: rnd(40, 58), am1: 28 });
      e._tone(v, t, { type: 'square', f: 150 * k, f1: 110 * k, dur: 0.14, peak: 0.03, lp: 900 });
    },
  },
  launchPad: { // rampe de lancement : ressort + whoosh
    wet: 0.18,
    fn(e, v, t, p) {
      e._tone(v, t, { type: 'triangle', f: 180 * p, f1: 980 * p, dur: 0.3, peak: 0.26, attack: 0.004, vib: 55, vibRate: 30 });
      e._tone(v, t, { f: 120 * p, f1: 60 * p, dur: 0.12, peak: 0.28, attack: 0.003 });
      e._noise(v, t + 0.05, { type: 'bandpass', f: 500 * p, f1: 3400 * p, f2: 1200 * p, glide: 0.3, q: 0.9, dur: 0.6, peak: 0.28, attack: 0.2, release: 0.3 });
    },
  },
  judge: { // roulement de tambour ~2,5 s pour le résultat, avec coup final
    wet: 0.25,
    fn(e, v, t, p) {
      e._noise(v, t, { type: 'bandpass', f: 900 * p, f1: 1500 * p, q: 0.7, dur: 2.42, peak: 0.5, attack: 2.1, release: 0.05, am: 19, am1: 34 });
      e._noise(v, t, { f: 240 * p, dur: 2.42, peak: 0.34, attack: 2.1, release: 0.05, am: 19, am1: 34 });
      e._tone(v, t, { f: 170 * p, f1: 200 * p, dur: 2.42, peak: 0.12, attack: 2.0, release: 0.05, vib: 20, vibRate: 26 });
      const th = t + 2.44;
      e._tone(v, th, { f: 140 * p, f1: 48 * p, dur: 0.35, peak: 0.45, attack: 0.003 });
      e._noise(v, th, { type: 'highpass', f: 4500 * p, dur: 0.5, peak: 0.12, attack: 0.003 });
      e._noise(v, th, { type: 'bandpass', f: 1500 * p, q: 0.8, dur: 0.12, peak: 0.25, attack: 0.002 });
    },
  },
  victory: { // fanfare joyeuse ~2,5 s (do majeur)
    wet: 0.45,
    fn(e, v, t, p) {
      const horn = (tt, f, dur, peak) => {
        e._tone(v, tt, { type: 'sawtooth', f: f * p, dur, peak, attack: 0.02, release: Math.min(0.25, dur * 0.4), lp: 2200 });
        e._tone(v, tt, { f: f * p, dur, peak: peak * 0.8, attack: 0.02, release: Math.min(0.25, dur * 0.4) });
      };
      // sol do mi sol — mi sol — do aigu tenu
      [[0, 392, 0.14], [0.14, 523.25, 0.14], [0.28, 659.25, 0.14], [0.42, 783.99, 0.3], [0.74, 659.25, 0.13], [0.88, 783.99, 0.13]]
        .forEach(([dt, f, d]) => horn(t + dt, f, d, 0.1));
      const tc = t + 1.04;
      [261.63, 392, 523.25, 659.25, 783.99, 1046.5].forEach((f, i) => horn(tc, f, 1.45, 0.07 - i * 0.004));
      e._tone(v, tc, { f: 65.41 * p, f1: 130.81 * p, glide: 0.02, dur: 1.2, peak: 0.2, attack: 0.01 });
      e._noise(v, tc, { type: 'highpass', f: 5000, dur: 0.6, peak: 0.07, attack: 0.004 });
      for (let i = 0; i < 8; i++) {
        e._tone(v, tc + 0.1 + i * 0.11, { f: 2093 * p * 2 ** (PENTA_MAJ[(i * 2) % 5] / 12), dur: 0.22, peak: 0.028, pan: rnd(-0.7, 0.7) });
      }
    },
  },
  defeat: { // petit thème triste mais mignon ~2 s (la mineur, descendant)
    wet: 0.45,
    fn(e, v, t, p) {
      [[0, 659.25, 0.34], [0.32, 587.33, 0.34], [0.64, 523.25, 0.34], [0.96, 440, 0.9]].forEach(([dt, f, d], i) => {
        e._tone(v, t + dt, { type: 'triangle', f: f * p, dur: d, peak: 0.16, attack: 0.03, release: d * 0.45, vib: 5 + i * 2, vibRate: 5.5, lp: 2400 });
        e._tone(v, t + dt, { f: f * 0.5 * p, dur: d, peak: 0.07, attack: 0.03, release: d * 0.45 });
      });
      [220, 261.63, 329.63].forEach((f) => e._tone(v, t + 0.96, { f: f * p, dur: 1.0, peak: 0.06, attack: 0.08, release: 0.6 }));
      e._bubble(v, t + 1.7, 380 * p, 0.06);
      e._bubble(v, t + 1.83, 300 * p, 0.05);
    },
  },
  oneMinute: { // alerte « plus qu'une minute » : deux appels à deux tons
    wet: 0.3,
    fn(e, v, t, p) {
      for (let k = 0; k < 2; k++) {
        const tt = t + k * 0.34;
        e._bell(v, tt, 880 * p, 0.14, 0.2);
        e._bell(v, tt + 0.13, 1174.66 * p, 0.14, k ? 0.6 : 0.2);
        e._tone(v, tt, { type: 'triangle', f: 440 * p, dur: 0.24, peak: 0.07, lp: 1800 });
      }
    },
  },
  teamJoin: { // bulle joyeuse
    wet: 0.25,
    fn(e, v, t, p) {
      e._bubble(v, t, 520 * p, 0.14);
      e._tone(v, t + 0.07, { f: 783.99 * p, dur: 0.16, peak: 0.13, attack: 0.006 });
      e._tone(v, t + 0.16, { f: 1046.5 * p, dur: 0.3, peak: 0.13, attack: 0.006 });
      e._tone(v, t + 0.16, { f: 2093 * p, dur: 0.12, peak: 0.03 });
    },
  },

  // ── Interface ──
  uiHover: {
    wet: 0.08, gap: 0.04,
    fn(e, v, t, p) { e._tone(v, t, { f: 900 * p, f1: 1150 * p, dur: 0.045, peak: 0.06, attack: 0.004 }); },
  },
  uiClick: {
    wet: 0.12,
    fn(e, v, t, p) {
      e._tone(v, t, { f: 620 * p, f1: 1050 * p, dur: 0.07, peak: 0.16, attack: 0.004 });
      e._noise(v, t, { f: 2000 * p, dur: 0.02, peak: 0.04, attack: 0.002 });
    },
  },
  uiBack: {
    wet: 0.12,
    fn(e, v, t, p) {
      e._tone(v, t, { f: 720 * p, f1: 390 * p, dur: 0.09, peak: 0.15, attack: 0.004 });
      e._bubble(v, t + 0.07, 420 * p, 0.05);
    },
  },
};

// Noms d'effets disponibles (pratique pour les outils de debug).
export const SFX_NAMES = Object.freeze(Object.keys(SFX));

export default AudioEngine;
