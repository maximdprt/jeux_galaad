/**
 * Vérification de src/core/net.js : adaptateur strict + trois onglets sur le transport local.
 *   node qa/net-run.mjs           (utilise le serveur Vite du port 5177 s'il tourne, sinon le lance puis l'arrête)
 * Captures : qa/captures/net-*.png
 */
import { chromium } from '/opt/npm-tools/node_modules/playwright/index.mjs';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = '/home/claude/jeux_galaad';
const PORT = Number(process.env.NET_PORT || 5177);
const BASE = `http://localhost:${PORT}`;
const CAP = path.join(ROOT, 'qa/captures');
fs.mkdirSync(CAP, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function serverUp() {
  try { const r = await fetch(`${BASE}/qa/net-harness.html`); return r.ok; } catch { return false; }
}

let vite = null;
if (!(await serverUp())) {
  vite = spawn('npx', ['vite', '--port', String(PORT), '--strictPort', '--bypass-lock'], { cwd: ROOT, stdio: 'ignore', detached: true });
  for (let i = 0; i < 120 && !(await serverUp()); i++) await sleep(250);
  if (!(await serverUp())) { console.error('Serveur Vite injoignable'); process.exit(2); }
}

const results = [];
const R = (name, pass, detail = '') => results.push({ name, pass: !!pass, detail: String(detail ?? '') });
const errors = [];
const hook = (page, label) => {
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`${label}: ${m.text()}`); });
  page.on('pageerror', (e) => errors.push(`${label}: ${e.message}`));
};

const browser = await chromium.launch({
  executablePath: '/usr/bin/google-chrome',
  headless: true,
  args: ['--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', '--disable-background-networking', '--disable-sync', '--no-first-run', '--disable-component-update'],
});
const ctx = await browser.newContext({ viewport: { width: 1000, height: 640 } });

try {
  /* ---------------------------------------------------------------- 1. adaptateur strict */
  const ps = await ctx.newPage();
  hook(ps, 'strict');
  await ps.goto(`${BASE}/qa/net-harness.html?mode=strict`);
  await ps.waitForFunction(() => window.__strict && window.__strict.done, null, { timeout: 90000 });
  const strict = await ps.evaluate(() => window.__strict);
  for (const r of strict.rows) R('[strict] ' + r.name, r.pass, r.detail);
  await ps.screenshot({ path: path.join(CAP, 'net-strict.png') });
  await ps.close();

  /* ---------------------------------------------------------------- 2. trois onglets */
  const code = 't' + Date.now().toString(36);
  const names = ['Alice🐙🐙🐙🐙🐙🐙🐙🐙🐙', 'Bob', 'Chloé'];
  const pages = [];
  for (const n of names) {
    const p = await ctx.newPage();
    hook(p, n.slice(0, 5));
    await p.goto(`${BASE}/qa/net-harness.html?net=local&name=${encodeURIComponent(n)}&code=${code}`);
    await p.waitForFunction(() => window.__h && window.__h.joined, null, { timeout: 20000 });
    pages.push(p);
  }
  const [A, B, C] = pages;
  const ev = (p, fn, arg) => p.evaluate(fn, arg);
  const st = (p) => ev(p, () => window.__h.state());
  const waitAll = async (fn, ms = 4000) => {
    const t0 = Date.now();
    while (Date.now() - t0 < ms) {
      const ok = await Promise.all(pages.filter((p) => !p.isClosed()).map((p) => p.evaluate(fn).catch(() => false)));
      if (ok.every(Boolean)) return true;
      await sleep(100);
    }
    return false;
  };
  await waitAll(() => window.__h.net.players.length === 3 && window.__h.net.players.every((p) => p.team > 0), 5000);
  await sleep(600);
  let S = await Promise.all(pages.map(st));
  const [sa, sb, sc] = S;
  const peerName = Object.fromEntries(S.map((s) => [s.myPeer, s.name]));

  R('un seul hôte, le premier arrivé', sa.isHost && !sb.isHost && !sc.isHost && S.every((s) => s.players[0].peer === sa.myPeer && s.players[0].isHost && s.players.filter((p) => p.isHost).length === 1),
    S.map((s) => `${s.name.slice(0, 5)}:${s.isHost ? 'hôte' : 'invité'}`).join(' '));
  const sameView = S.every((s) => s.players.length === 3 && s.players.every((p) => {
    const ref = S.find((x) => x.myPeer === p.peer);
    return ref && p.name === ref.name;
  }));
  const colors = sa.players.map((p) => p.colorIndex);
  const colorsAgree = S.every((s) => s.players.every((p) => sa.players.find((q) => q.peer === p.peer)?.colorIndex === p.colorIndex));
  R('les trois se voient avec les bons noms (UTF-8, emoji)', sameView, sa.players.map((p) => p.name).join(' | '));
  R('couleurs perso distinctes et identiques partout', new Set(colors).size === 3 && colors.every((c) => c >= 0 && c <= 7) && colorsAgree, colors.join(','));
  const teams = sa.players.map((p) => p.team);
  const t1 = teams.filter((t) => t === 1).length, t2 = teams.filter((t) => t === 2).length;
  const teamsAgree = S.every((s) => s.players.every((p) => sa.players.find((q) => q.peer === p.peer)?.team === p.team));
  R('équipes équilibrées attribuées par l’hôte, vues pareil partout', Math.abs(t1 - t2) <= 1 && t1 + t2 === 3 && teamsAgree, `éq.1=${t1} éq.2=${t2}`);
  const weaponsOk = S.every((s) => s.players.every((p) => p.weapon === (peerName[p.peer].startsWith('Alice') ? 0 : peerName[p.peer] === 'Bob' ? 1 : 2)));
  R('arme choisie au salon (wp) vue par tous', weaponsOk, sa.players.map((p) => p.weapon).join(','));
  const pings = [...sb.players, ...sc.players].filter((p) => !p.isMe).map((p) => p.ping);
  R('ping estimé pour les autres', pings.every((x) => typeof x === 'number' && x >= 0 && x < 500), pings.join(', ') + ' ms');

  // options du salon puis lancement
  await ev(A, () => window.__h.net.setLobbyOptions({ mapIndex: 1, difficulty: 2 }));
  const optOk = await waitAll(() => { const m = window.__h.net.match; return m && m.map === 1 && m.diff === 2; }, 2000);
  R('options du salon (carte, difficulté) reçues', optOk);
  await ev(A, () => window.__h.net.startMatch());
  const playOk = await waitAll(() => window.__h.playing && window.__h.net.match?.st === 'playing', 3000);
  S = await Promise.all(pages.map(st));
  R('lancement : même epoch et même paire de couleurs partout', playOk && S.every((s) => s.match.ep === S[0].match.ep && s.match.tc === S[0].match.tc), `ep=${S[0].match.ep} tc=${S[0].match.tc}`);
  const tStart = await ev(A, () => window.__h.epoch());

  await sleep(6000);
  // une mort de joueur (Bob tué par Chloé) et une mort de bot (bot-1 tué par Bob)
  await ev(B, (killer) => window.__h.die(killer, 2), sc.myPeer);
  await ev(A, (killer) => window.__h.killBot(1, killer, 0), sb.myPeer);
  await sleep(2600);
  const tStop = await ev(A, () => window.__h.epoch());
  for (const p of pages) await ev(p, () => { window.__h.firing = false; window.__h.botFiring = false; });
  await sleep(900);

  const L = await Promise.all(pages.map((p) => ev(p, () => window.__h.logs)));
  const byPeer = Object.fromEntries(S.map((s, i) => [s.myPeer, { s, L: L[i] }]));

  // interpolation
  const interp = await Promise.all(pages.map((p) => ev(p, ([a, b]) => window.__h.interpReport(a, b), [tStart + 1500, tStop - 300])));
  let worst = 0, Ds = [], at100 = 0, nSamples = 0, okInterp = true;
  for (const rep of interp) {
    const pl = Object.values(rep.players);
    if (pl.length !== 2) okInterp = false;
    for (const r of pl) {
      if (r.max == null) { okInterp = false; continue; }
      worst = Math.max(worst, r.max); at100 = Math.max(at100, r.at100max); Ds.push(r.D); nSamples += r.n;
    }
  }
  R('positions interpolées : erreur max < 0,5 u (retard ≈ 100 ms)', okInterp && worst < 0.5 && Ds.every((d) => d >= 96 && d <= 170),
    `erreur max ${worst.toFixed(3)} u au retard ajusté (${Math.min(...Ds)}–${Math.max(...Ds)} ms), ${at100.toFixed(3)} u à 100 ms pile, ${nSamples} échantillons`);

  // tirs : exactement une fois, w et x intacts
  const shotCheck = (filterId) => {
    let total = 0, dup = 0, miss = 0, bad = 0;
    for (const sender of S) {
      const sent = byPeer[sender.myPeer].L.shotsSent.filter((x) => filterId(x[0]));
      for (const recv of S) {
        if (recv.myPeer === sender.myPeer) continue;
        const got = byPeer[recv.myPeer].L.shotsRecv.filter((x) => x[0] === sender.myPeer && filterId(x[1]));
        const ids = got.map((x) => x[1]);
        total += sent.length;
        dup += ids.length - new Set(ids).size;
        miss += sent.filter((x) => !ids.includes(x[0])).length;
        bad += got.filter((g) => { const s = sent.find((q) => q[0] === g[1]); return !s || s[1] !== g[2] || Math.abs(s[2] - g[3]) > 1e-6; }).length;
      }
    }
    return { total, dup, miss, bad };
  };
  const sc1 = shotCheck((id) => id < 300);
  R('chaque tir de joueur arrive exactement une fois chez les deux autres (w, x intacts)', sc1.total > 40 && !sc1.dup && !sc1.miss && !sc1.bad, JSON.stringify(sc1));
  const wSeen = new Set(L.flatMap((l) => l.shotsRecv.map((x) => x[2])));
  R('armes de tir 0..6 transmises (Gicleur, Rouleau, Harpon, Bombe, Trou noir, Mitraillette, Tromblon)', [0, 1, 2, 3, 4, 5, 6].every((w) => wSeen.has(w)), [...wSeen].sort().join(','));

  // bots
  const hostBots = byPeer[sa.myPeer].L.botShotsSent.filter((x) => x[1] < 300);
  let bdup = 0, bmiss = 0, bbad = 0;
  for (const s of [sb, sc]) {
    const got = byPeer[s.myPeer].L.shotsRecv.filter((x) => x[0].startsWith('bot-') && x[1] < 300);
    const keys = got.map((x) => x[0] + '#' + x[1]);
    bdup += keys.length - new Set(keys).size;
    bmiss += hostBots.filter((x) => !keys.includes(x[0] + '#' + x[1])).length;
    bbad += got.filter((g) => { const q = hostBots.find((h) => h[0] === g[0] && h[1] === g[1]); return !q || q[2] !== g[2] || Math.abs(q[3] - g[3]) > 1e-6; }).length;
  }
  R('tirs des bots de l’hôte reçus une fois chez les non-hôtes', hostBots.length > 30 && !bdup && !bmiss && !bbad, `${hostBots.length} tirs ×2, doublons ${bdup}, manquants ${bmiss}, altérés ${bbad}`);
  const humans = { 1: sa.players.filter((p) => p.team === 1).length, 2: sa.players.filter((p) => p.team === 2).length };
  const metaOk = [sb, sc].every((s) => {
    const meta = byPeer[s.myPeer].L.botsMeta;
    const n1 = meta.filter((b) => b.team === 1).length, n2 = meta.filter((b) => b.team === 2).length;
    return n1 + humans[1] === 5 && n2 + humans[2] === 5 && meta.every((b) => /^bot-\d+$/.test(b.id) && typeof b.name === 'string' && [0, 1, 2, 5, 6].includes(b.weaponType));
  });
  R('bots de l’hôte chez les non-hôtes : 5 contre 5 complété, noms, équipe, arme', metaOk, JSON.stringify(byPeer[sb.myPeer].L.botsMeta.map((b) => `${b.id}:${b.name}:éq${b.team}:a${b.weaponType}`)));
  let bWorst = 0, bN = 0, bD = [];
  for (const rep of interp.slice(1)) for (const r of Object.values(rep.bots)) { if (r.max != null) { bWorst = Math.max(bWorst, r.max); bN += r.n; bD.push(r.D); } }
  R('positions des bots interpolées : erreur max < 0,5 u', bN > 500 && bWorst < 0.5, `erreur max ${bWorst.toFixed(3)} u (retard ajusté ${Math.min(...bD)}–${Math.max(...bD)} ms), ${bN} échantillons`);
  const bflags = byPeer[sb.myPeer].L.botFlags;
  const bfOk = Object.entries(bflags).every(([id, f]) => {
    const idx = Number(id.slice(4));
    const wpn = [0, 1, 2, 5, 6][idx % 5];
    return (idx % 2 === 0 ? f.swim > 0 : f.swim === 0) && (wpn === 1 ? f.roll > 0 : f.roll === 0) && (wpn === 2 ? f.charging > 0 && f.charge['0.50'] : f.charging === 0);
  });
  R('bots : nage / rouleau / charge transmis', Object.keys(bflags).length >= 7 && bfOk, Object.keys(bflags).length + ' bots');

  // drapeaux fl / ch / arme des joueurs distants
  const fA = L[1].flags[names[0]], fB = L[0].flags['Bob'], fC = L[0].flags['Chloé'];
  const flOk = fA && fB && fC
    && fA.rollT > 10 && fA.rollF > 10 && fA.swimT === 0
    && fB.swimT > 10 && fB.swimF > 10 && fB.rollT === 0 && fB.grapple.attached
    && fC.chargingT > 10 && Object.keys(fC.charge).join() === '0.37'
    && fA.weaponType[0] && fB.weaponType[1] && fC.weaponType[2];
  R('états fl (nage, rouleau, charge), ch et arme des joueurs distants', flOk, JSON.stringify({ A: fA && [fA.rollT, fA.rollF], B: fB && [fB.swimT, fB.swimF], C: fC && Object.keys(fC.charge) }));
  const teamsOnRemotes = L.every((l, i) => Object.entries(l.flags).every(([nm, f]) => {
    const p = S[i].players.find((q) => q.name === nm);
    return p && f.team[p.team] && Object.keys(f.team).length >= 1;
  }));
  R('c.team des Combatant distants = équipe publiée par l’hôte', teamsOnRemotes);

  // morts
  const deathsB = [sa, sc].map((s) => byPeer[s.myPeer].L.deathsRecv.filter((d) => d[0] === sb.myPeer));
  R('mort de joueur reçue une fois chez les deux autres (tueur, arme)', deathsB.every((d) => d.length === 1 && d[0][1] === sc.myPeer && d[0][2] === 2), JSON.stringify(deathsB.map((d) => d.length)));
  const aliveB = [sa, sc].map((s) => byPeer[s.myPeer].L.aliveChanges.filter((a) => a[0] === sb.myPeer).map((a) => a[2]));
  R('netRemoteAliveChanged : mort puis réapparition', aliveB.every((a) => a.join() === 'true,false,true' || a.join() === 'false,true'), JSON.stringify(aliveB));
  const deathsBot = [sb, sc].map((s) => byPeer[s.myPeer].L.deathsRecv.filter((d) => d[0] === 'bot-1'));
  R('mort d’un bot de l’hôte reçue une fois chez les non-hôtes', deathsBot.every((d) => d.length === 1 && d[0][1] === sb.myPeer && d[0][2] === 0), JSON.stringify(deathsBot));

  /* ---------------------------------------------------------------- 3. pire cas de taille */
  for (const p of pages) await ev(p, () => { window.__h.shotBase = 300; window.__h.shotN = 0; window.__h.burst = true; window.__h.firing = true; window.__h.stressDeaths = true; });
  await ev(A, () => { const h = window.__h; h.stressBots = 8; h.botShotBase = 300; h.spawnBots(); h.botFiring = true; });
  await sleep(4000);
  for (const p of pages) await ev(p, () => { window.__h.burst = false; window.__h.firing = false; window.__h.stressDeaths = false; window.__h.botFiring = false; });
  await sleep(900);
  const dbg = await ev(A, () => { const d = window.__h.net._room._debug; return { maxBytes: d.maxBytes, rejected: d.rejected, callTimes: d.callTimes.slice(), net: { ...window.__h.net.stats } }; });
  R('pire cas (8 bots + rafales + morts) : présence < 4096 octets, aucun refus', dbg.maxBytes < 4096 && dbg.rejected === 0 && dbg.net.rejects === 0, `max mesuré ${dbg.maxBytes} o (budget 3968), réductions ${dbg.net.trims}`);
  let maxRate = 0;
  const ct = dbg.callTimes;
  for (let i = 0; i < ct.length; i++) { let j = i; while (j < ct.length && ct[j] - ct[i] < 1000) j++; maxRate = Math.max(maxRate, j - i); }
  R('débit d’envoi ≤ 20 par seconde glissante', maxRate <= 20, `${maxRate} envois/s au pire`);
  const L2 = await Promise.all(pages.map((p) => ev(p, () => window.__h.logs)));
  let sdup = 0, srecv = 0;
  for (const l of L2) {
    const keys = l.shotsRecv.filter((x) => x[1] >= 300).map((x) => x[0] + '#' + x[1] + '#' + x[4]);
    srecv += keys.length;
    sdup += keys.length - new Set(keys).size;
  }
  const stressSent = L2.reduce((n, l) => n + l.shotsSent.filter((x) => x[0] >= 300).length * 2, 0) + L2[0].botShotsSent.filter((x) => x[1] >= 300).length * 2;
  R('rafales : aucun doublon (les plus anciens peuvent être écartés)', sdup === 0 && srecv > 0, `${srecv} reçus / ${stressSent} émis, doublons ${sdup}`);
  const big = await ev(B, () => window.__h.logs.botsMeta.length);
  R('8 bots de l’hôte reçus', big === 8, `${big} bots`);

  for (const [i, p] of pages.entries()) await p.screenshot({ path: path.join(CAP, `net-${'ABC'[i]}.png`) });

  /* ---------------------------------------------------------------- 4. départ de l'hôte */
  await ev(A, () => { const h = window.__h; h.stressBots = 0; h.botShotBase = 450; });
  const before = await st(A);
  const tlA = before.match.tl;
  const tClose = Date.now();
  await A.close();
  let took = false;
  for (let i = 0; i < 100 && !took; i++) {
    await sleep(100);
    const [b, c] = await Promise.all([st(B), st(C)]);
    took = b.isHost && c.players[0].peer === b.myPeer && c.players[0].isHost && b.players.length === 2 && c.players.length === 2;
  }
  const dt = (Date.now() - tClose) / 1000;
  const [b2, c2] = await Promise.all([st(B), st(C)]);
  const expTl = tlA - dt;
  R('l’hôte ferme son onglet : le suivant devient hôte', took, `en ${dt.toFixed(1)} s`);
  R('le nouvel hôte conserve m.st, ep et tl', b2.match.st === 'playing' && b2.match.ep === before.match.ep && Math.abs(b2.match.tl - expTl) < 2 && c2.match.st === 'playing' && Math.abs(c2.match.tl - expTl) < 2,
    `tl attendu ≈ ${expTl.toFixed(1)}, hôte ${b2.match.tl.toFixed(1)}, invité ${c2.match.tl.toFixed(1)}`);
  const hc = await ev(B, () => window.__h.logs.hostChanges.map((h) => h[1]));
  const rmB = await ev(B, (p) => window.__h.logs.removes.includes(p), before.myPeer);
  const rmC = await ev(C, (p) => window.__h.logs.removes.includes(p), before.myPeer);
  R('netHostChanged(true) chez le nouvel hôte, netRemoveRemote(ancien hôte) partout', hc.includes(true) && rmB && rmC);
  const tm2 = b2.match.tm;
  R('équipes conservées après la reprise', tm2[b2.myPeer] === sb.players.find((p) => p.peer === sb.myPeer).team && tm2[c2.myPeer] === sc.players.find((p) => p.peer === sc.myPeer).team, JSON.stringify(Object.values(tm2)));
  const cBots = await (async () => { for (let i = 0; i < 30; i++) { const n = await ev(C, () => window.__h.logs.botsMeta.length); if (n > 0) return n; await sleep(100); } return 0; })();
  R('les bots du nouvel hôte arrivent chez l’invité', cBots > 0, `${cBots} bots`);

  // fin de partie par le nouvel hôte : res reçu par le non-hôte
  await ev(B, () => window.__h.net.endMatch(1, [55.5, 44.5]));
  let mr = null;
  for (let i = 0; i < 30; i++) { mr = (await st(C)).match; if (mr.st === 'results') break; await sleep(100); }
  const msC = await ev(C, () => window.__h.logs.matchStates.filter((m) => m.st === 'results'));
  R('résultats (w, res) reçus par le non-hôte, netMatchState appelé', mr.st === 'results' && mr.w === 1 && mr.res && mr.res[0] === 55.5 && mr.res[1] === 44.5 && msC.length === 1 && msC[0].res[0] === 55.5,
    JSON.stringify({ st: mr.st, w: mr.w, res: mr.res }));
  await ev(B, () => window.__h.net.backToLobby());
  let lob = false;
  for (let i = 0; i < 30 && !lob; i++) { lob = (await st(C)).match.st === 'lobby'; if (!lob) await sleep(100); }
  R('retour au salon reçu', lob);
  await B.screenshot({ path: path.join(CAP, 'net-takeover-B.png') });
  await C.screenshot({ path: path.join(CAP, 'net-takeover-C.png') });

  R('aucune erreur console', errors.length === 0, errors.slice(0, 5).join(' | '));
} catch (e) {
  R('déroulé du test', false, e && e.stack);
} finally {
  await browser.close().catch(() => {});
  if (vite) { try { process.kill(-vite.pid, 'SIGTERM'); } catch { /* ignore */ } }
}

const w = Math.max(...results.map((r) => r.name.length));
console.log('\n' + 'RÉSULTAT'.padEnd(8) + '  ' + 'VÉRIFICATION'.padEnd(w) + '  DÉTAIL');
for (const r of results) console.log((r.pass ? 'PASS' : 'FAIL').padEnd(8) + '  ' + r.name.padEnd(w) + '  ' + r.detail);
const fails = results.filter((r) => !r.pass).length;
console.log(`\n${results.length - fails}/${results.length} PASS`);
process.exit(fails ? 1 : 0);
