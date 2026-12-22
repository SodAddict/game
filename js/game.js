{
const THEMES = window.THEMES;
const LAYOUT = ['AZERTYUIOP', 'QSDFGHJKLM', 'WXCVBN'];
const PARTS = 10;
const PEER_LIB = 'https://cdn.jsdelivr.net/npm/peerjs@1.5.4/dist/peerjs.min.js';
// empreinte du fichier : si le CDN servait un fichier modifié, le navigateur refuserait de l'exécuter
const PEER_SRI = 'sha384-nlUQ8ZqCbvStErob+biJNzSgltf6urV3VGqhfIfzhmg9RXmpeRm76ELw0pYnKlTR';
const PREFIX = 'nblab-pendu-';
const CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const norm = s => String(s).replace(/œ/gi, 'oe').replace(/æ/gi, 'ae').replace(/[’`]/g, "'")
  .normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase();
const isL = c => c >= 'A' && c <= 'Z';
const pts = v => { const n = Math.trunc(+v) || 0; return n + (Math.abs(n) > 1 ? ' pts' : ' pt'); };
const cleanName = s => String(s || '').trim().replace(/\s+/g, ' ').slice(0, 16);

/* ---------- état ----------
   S : état de la partie (en ligne, l'hôte détient le vrai, les invités reçoivent une copie masquée)
   NET : connexion réseau (local, hôte ou invité) */
let S;
let NET = {role: 'local'};
let tab = 'local';
let lastScreen = null;
const fresh = () => ({screen: 'setup', online: false, players: [], settings: {lives: 8, laps: 1, keep: true}, round: 0, used: [], g: null, journal: []});

const online = () => NET.role !== 'local';
const isClient = () => NET.role === 'client';
const me = () => NET.me;

function save() {
  if (online()) return;
  try { localStorage.setItem('pendu.state', JSON.stringify(S)); } catch (e) {}
}
function totalRounds() { const n = S.players.length; return S.settings.laps * (n === 1 ? 5 : n); }
function leaderIdx() { return S.players.length === 1 ? -1 : S.round % S.players.length; }
// qui choisit le mot : le meneur ; en ligne, l'hôte (joueur 0) remplace un meneur déconnecté
function chooser() {
  const L = leaderIdx();
  if (L < 0) return online() ? 0 : -1;
  return online() && S.players[L].off ? 0 : L;
}
const canChoose = () => !online() || chooser() === me();
const cur = () => S.g.guessers[S.g.turn];
const myTurn = () => !online() || (S.g && cur() === me());

/* ---------- dessin de la potence ---------- */
const ART = `<svg viewBox="0 0 220 250" aria-hidden="true">
  <g>
    <path class="ground" d="M8 236 q30 -4 60 0 t60 0 t60 0 t26 0"/>
    <path class="pt p0" d="M18 230 L150 230"/>
    <path class="pt p1" d="M52 230 L52 18"/>
    <path class="pt p2" d="M44 20 L156 20 M52 60 L94 20"/>
    <path class="pt p3" d="M148 20 L148 52"/>
    <circle class="pt body p4" cx="148" cy="74" r="21"/>
    <path class="pt body p5" d="M148 95 L148 158"/>
    <path class="pt body p6" d="M148 110 L120 138"/>
    <path class="pt body p7" d="M148 110 L176 138"/>
    <path class="pt body p8" d="M148 158 L124 200"/>
    <path class="pt body p9" d="M148 158 L172 200"/>
    <g class="face">
      <g class="eyes"><circle class="dot" cx="140" cy="70" r="3"/><circle class="dot" cx="156" cy="70" r="3"/></g>
      <g class="xeyes"><path d="M136 66 l8 8 M144 66 l-8 8 M152 66 l8 8 M160 66 l-8 8"/></g>
      <path class="mouth" d="M140 84 Q148 84 156 84"/>
    </g>
  </g></svg>`;
function mountArt(el) { el.innerHTML = ART; }
function drawArt(el, shown, mood) {
  el.querySelectorAll('.pt').forEach((p, i) => p.classList.toggle('on', i < shown));
  el.querySelector('.face').classList.toggle('on', shown >= 5);
  el.querySelector('.eyes').style.display = mood === 'dead' ? 'none' : '';
  el.querySelector('.xeyes').style.display = mood === 'dead' ? '' : 'none';
  const m = {happy: 'M139 81 Q148 92 157 81', dead: 'M140 88 Q148 80 156 88', worry: 'M140 87 Q148 81 156 87'}[mood] || 'M140 84 Q148 86 156 84';
  el.querySelector('.mouth').setAttribute('d', m);
}

/* ---------- rendu ---------- */
function render() {
  for (const s of ['setup', 'choose', 'play', 'end']) $('s-' + s).hidden = S.screen !== s;
  // les fenêtres de manche n'existent que sur l'écran de jeu (renderPlay les rouvre si besoin)
  if (S.screen !== 'play') $('result').hidden = $('handoff').hidden = true;
  if (S.screen !== lastScreen) { lastScreen = S.screen; scrollTo(0, 0); }
  $('quit').hidden = S.screen === 'setup';
  $('journalBtn').hidden = S.screen === 'setup' || !(S.journal || []).length;
  if (S.screen === 'setup') $('journal').hidden = true;
  if (!$('journal').hidden) renderJournal();
  $('quit').textContent = online() ? 'Quitter la salle' : 'Quitter la partie';
  $('net').hidden = !online();
  // petit écran : quand ton tour arrive, la discussion se replie pour libérer le clavier
  const turnNow = online() && S.screen === 'play' && !!S.g && !S.g.over && myTurn();
  if (turnNow && !wasMyTurn && chatOpen && innerWidth < 1000) chatOpen = false;
  wasMyTurn = turnNow;
  document.body.classList.toggle('online', online());
  document.body.classList.toggle('chat-open', online() && chatOpen);
  $('chatBtn').hidden = !online() || chatOpen;
  $('chat').hidden = !online() || !chatOpen;
  $('net').textContent = online() ? 'En ligne · salle ' + NET.code : '';
  const n = S.players.length;
  $('info').textContent = (S.screen === 'choose' || S.screen === 'play')
    ? (n === 1 ? 'Mot ' : 'Manche ') + (S.round + 1) + ' / ' + totalRounds() : '';
  ({setup: renderSetup, choose: renderChoose, play: renderPlay, end: renderEnd})[S.screen]();
}

function renderSetup() {
  const n = S.players.length, inRoom = online();
  const intro = !inRoom && tab === 'online';
  $('tabs').hidden = inRoom;
  $('tabLocal').setAttribute('aria-selected', tab === 'local');
  $('tabOnline').setAttribute('aria-selected', tab === 'online');
  $('onlineIntro').hidden = !intro;
  $('roomBox').hidden = !inRoom;
  $('playersBox').hidden = intro;
  $('optsBox').hidden = intro;
  $('addRow').hidden = inRoom;

  if (inRoom) {
    $('rcode').textContent = NET.code;
    const link = /^https?:/.test(location.protocol) ? location.origin + location.pathname + '?salle=' + NET.code : '';
    $('linkRow').hidden = !link;
    $('rlink').value = link;
  }

  $('plist').innerHTML = S.players.map((p, i) => {
    const tags = [inRoom && i === 0 ? 'hôte' : '', inRoom && i === me() ? 'toi' : '', p.off ? 'hors ligne' : ''].filter(Boolean).join(' · ');
    const rm = inRoom ? '' : `<button class="btn ghost" data-rm="${i}" aria-label="Retirer ${esc(p.name)}">Retirer</button>`;
    return `<li class="${p.off ? 'off' : ''}"><span class="num">${i + 1}.</span><b>${esc(p.name)}</b>${tags ? `<em>${tags}</em>` : ''}${rm}</li>`;
  }).join('') || '<li class="muted" style="border-style:dotted">Ajoute au moins un joueur pour commencer.</li>';

  const client = isClient();
  $('lives').value = S.settings.lives;
  $('keep').checked = S.settings.keep;
  const unit = n === 1 ? 5 : Math.max(n, 2);
  $('laps').innerHTML = [1, 2, 3].map(k => {
    const label = n === 1 ? `${unit * k} mots` : `${k} tour${k > 1 ? 's' : ''} de meneur (${unit * k} manches)`;
    return `<option value="${k}">${label}</option>`;
  }).join('');
  $('laps').value = S.settings.laps;
  for (const id of ['lives', 'laps', 'keep']) $(id).disabled = client;
  $('start').hidden = client;
  $('start').disabled = n === 0;
  $('start').textContent = n === 1 ? (inRoom ? 'Jouer seul en attendant' : 'Commencer en solo') : 'Commencer la partie';
  $('waitTxt').hidden = !client;
  $('leaveRoom').hidden = !inRoom;
  drawArt($('heroArt'), PARTS, 'happy');
}

function renderChoose() {
  const n = S.players.length, L = leaderIdx(), mine = canChoose();
  $('choices').hidden = !mine;
  $('chWait').hidden = mine;
  if (!mine) {
    const who = S.players[chooser()].name;
    $('chTitle').textContent = 'Préparez-vous…';
    $('chSub').textContent = '';
    $('chWaitTxt').textContent = `${who} choisit le mot…`;
    drawArt($('waitArt'), 4, 'calm');
    return;
  }
  if (n === 1) {
    $('chTitle').textContent = 'Choisis un thème';
    $('chSub').textContent = 'Mode solo : un mot sera tiré au hasard.';
    $('rndSub').textContent = 'Un mot sera tiré au hasard dans le thème choisi.';
  } else {
    const name = online() ? 'toi' : S.players[L].name;
    $('chTitle').innerHTML = `Au tour de <span class="hl">${esc(name)}</span> de choisir le mot`;
    $('chSub').textContent = online() ? 'Les autres joueurs attendent ton choix.' : 'Passe l\'appareil au meneur. Les autres, on détourne les yeux.';
    $('rndSub').textContent = 'Choisis un thème : personne ne connaît le mot, tout le monde devine, toi compris.';
  }
  $('customSub').textContent = online()
    ? 'Tu ne joueras pas cette manche, mais tu marques des points à chaque erreur des autres.'
    : 'Les autres ne regardent pas ! Tu ne joueras pas cette manche, mais tu marques des points à chaque erreur.';
  $('customCard').hidden = n === 1;
}

function renderPlay() {
  const g = S.g, lives = S.settings.lives;
  const stress = g.errors / lives;
  drawArt($('art'), PARTS - lives + g.errors, g.over === 'lose' ? 'dead' : g.over === 'win' ? 'happy' : stress > .6 ? 'worry' : 'calm');
  $('lifes').innerHTML = Array.from({length: lives}, (_, i) => `<i class="${i < g.errors ? 'lost' : ''}"></i>`).join('');
  $('errTxt').textContent = `${g.errors} erreur${g.errors > 1 ? 's' : ''} sur ${lives}`;
  $('themeTag').textContent = g.custom ? 'Mot de ' + S.players[g.leader].name : g.theme;
  $('hint').textContent = g.hint ? 'Indice : ' + g.hint : '';
  $('hint').hidden = !g.hint;
  const iLead = online() && g.leader === me() && !g.over;
  $('mine').hidden = !iLead;
  if (iLead) $('mine').innerHTML = `Ton mot secret : <b>${esc(g.raw.toUpperCase())}</b>. Les autres le cherchent !`;

  // le mot, découpé par groupes pour ne jamais couper un mot en fin de ligne
  $('word').innerHTML = g.word.split(' ').map(w => `<span class="wg">${[...w].map(c => {
    if (c === '*') return '<span class="slot"></span>';
    if (!isL(c)) return `<span class="slot sep">${esc(c)}</span>`;
    if (g.found.includes(c)) return `<span class="slot${c === g.last ? ' pop' : ''}">${c}</span>`;
    if (g.over) return `<span class="slot miss">${c}</span>`;
    return '<span class="slot"></span>';
  }).join('')}</span>`).join('');
  $('word').setAttribute('aria-label', [...g.word].map(c => isL(c) && (g.found.includes(c) || g.over) ? c : isL(c) || c === '*' ? 'vide' : c).join(' '));

  const turnP = cur(), mineTurn = myTurn();
  if (g.over) $('turn').textContent = '';
  else if (S.players.length === 1) $('turn').textContent = 'À toi de jouer !';
  else if (online() && mineTurn) $('turn').innerHTML = '<span class="hl">À toi de jouer !</span>';
  else if (online() && g.leader === me()) $('turn').innerHTML = `${esc(S.players[turnP].name)} réfléchit…`;
  else $('turn').innerHTML = `Au tour de <span class="hl">${esc(S.players[turnP].name)}</span>`;

  const locked = !!g.over || !mineTurn || !g.ready;
  $('kb').classList.toggle('locked', !g.over && !mineTurn);
  document.querySelectorAll('.key').forEach(k => {
    const c = k.dataset.k, ok = g.found.includes(c), ko = g.wrong.includes(c);
    k.className = 'key' + (ok ? ' ok' : ko ? ' ko' : '');
    k.disabled = ok || ko || locked;
  });
  $('guessRow').hidden = online() && !mineTurn && !g.over;
  $('wguess').disabled = $('wgo').disabled = locked;
  $('wrong').innerHTML = g.wrong.length ? `Lettres ratées : <b>${esc(g.wrong.join(' '))}</b>` : '';
  $('log').innerHTML = g.log.slice(-4).reverse().map(l => `<li>${esc(l)}</li>`).join('');

  $('scores').innerHTML = S.players.map((p, i) => {
    const cls = 'chip' + (!g.over && i === turnP && S.players.length > 1 ? ' now' : '') + (g.guessers.includes(i) && !p.off ? '' : ' out');
    const tags = [i === g.leader ? 'meneur' : '', online() && i === me() ? 'toi' : '', p.off ? 'hors ligne' : ''].filter(Boolean).join(' · ');
    return `<div class="${cls}"><b>${esc(p.name)}</b><span>${pts(p.score)}</span>${tags ? `<em>${tags}</em>` : ''}</div>`;
  }).join('');

  // passage de l'appareil (même écran, mot secret)
  $('handoff').hidden = g.ready;
  if (!g.ready) $('hoSub').textContent = `${S.players[g.leader].name}, passe l'appareil. ${S.players[g.guessers[0]].name} commence.`;

  // fin de manche
  $('result').hidden = !g.over;
  if (g.over) {
    const last = S.round + 1 >= totalRounds();
    if (g.over === 'win') {
      $('rTitle').textContent = 'Trouvé !';
      $('rSub').textContent = S.players.length === 1 ? 'Bien joué, le mot était :' : `${S.players[g.winner].name} a trouvé le mot :`;
    } else {
      $('rTitle').textContent = 'Pendu !';
      $('rSub').textContent = 'Personne n\'a trouvé. Le mot était :';
    }
    $('rWord').textContent = g.raw.toUpperCase();
    $('rDeltas').innerHTML = Object.entries(g.delta).filter(([, v]) => v)
      .sort((a, b) => b[1] - a[1])
      .map(([i, v]) => `<li><span>${esc(S.players[i].name)}</span><b>+${pts(v)}</b></li>`).join('');
    const label = last ? 'Voir le classement' : (S.players.length === 1 ? 'Mot suivant' : 'Manche suivante');
    $('rNext').disabled = isClient();
    $('rNext').textContent = isClient() ? 'L\'hôte lance la suite…' : label;
  }
}

function renderEnd() {
  const list = [...S.players].sort((a, b) => b.score - a.score);
  const max = Math.max(1, list[0].score);
  if (S.players.length === 1) $('endTitle').innerHTML = `Score final : <span class="hl">${pts(list[0].score)}</span>`;
  else {
    const top = list.filter(p => p.score === list[0].score);
    $('endTitle').innerHTML = top.length > 1
      ? `Égalité entre ${top.map(p => `<span class="hl">${esc(p.name)}</span>`).join(' et ')} !`
      : `<span class="hl">${esc(top[0].name)}</span> remporte la partie !`;
  }
  let pos = 0, prev = null;
  $('rank').innerHTML = list.map((p, i) => {
    if (p.score !== prev) { pos = i + 1; prev = p.score; }
    return `<div class="rk"><span class="pos">${pos}.</span><div class="bar"><i style="width:${Math.max(6, p.score / max * 100)}%"></i><span>${esc(p.name)}</span></div><span class="pts">${pts(p.score)}</span></div>`;
  }).join('');
  $('again').hidden = $('newgame').hidden = isClient();
  $('newgame').textContent = online() ? 'Retour au salon' : 'Changer les joueurs';
  $('endWait').textContent = isClient() ? 'L\'hôte peut relancer une partie.' : '';
}

/* ---------- règles du jeu (exécutées par l'hôte, ou sur le même écran) ---------- */
function validWord(raw) {
  const n = norm(raw);
  if (!/^[A-Z' -]+$/.test(n)) return 'Uniquement des lettres, espaces, tirets ou apostrophes.';
  if (n.replace(/[^A-Z]/g, '').length < 2) return 'Le mot doit contenir au moins 2 lettres.';
  return '';
}

/* ---------- journal de la partie ----------
   k : round (début de manche), ok, ko, win, lose, pts, sys. Jamais le mot secret avant la fin de la manche. */
function jr(k, t) {
  if (!Array.isArray(S.journal)) S.journal = [];
  S.journal.push({r: S.round + 1, k, t, at: Date.now()});
  if (S.journal.length > 800) S.journal.shift();
}
const ptsList = d => Object.entries(d).filter(([, v]) => v).sort((a, b) => b[1] - a[1]).map(([i, v]) => `${S.players[i].name} +${v}`).join(', ');

function startGame() {
  S.players.forEach(p => p.score = 0);
  S.round = 0; S.used = []; S.g = null; S.screen = 'choose';
  S.journal = [];
  jr('sys', `Début de la partie · ${S.players.map(p => p.name).join(', ')} · ${S.settings.lives} erreurs permises · ${totalRounds()} ${S.players.length === 1 ? 'mots' : 'manches'}`);
  if (!online()) try { localStorage.setItem('pendu.names', JSON.stringify(S.players.map(p => p.name))); } catch (e) {}
}

function fixTurn() {
  const g = S.g;
  for (let k = 0; k < g.guessers.length && S.players[cur()].off; k++) g.turn = (g.turn + 1) % g.guessers.length;
}
function nextTurn() { S.g.turn = (S.g.turn + 1) % S.g.guessers.length; fixTurn(); }

function beginRound(raw, theme, hint, setter) {
  const n = S.players.length, L = leaderIdx();
  let order = [];
  for (let k = 1; k <= n; k++) order.push(((L + k) % n + n) % n);
  const custom = setter != null;
  if (custom) order = order.filter(i => i !== setter);
  if (!order.length) return;
  S.g = {raw, word: norm(raw), theme, hint, custom, leader: custom ? setter : -1, guessers: order, turn: 0,
    found: [], wrong: [], errors: 0, over: null, winner: -1, delta: {}, log: [], last: null, ready: !custom || online()};
  fixTurn();
  S.screen = 'play';
  const label = (S.players.length === 1 ? 'Mot ' : 'Manche ') + (S.round + 1);
  jr('round', custom
    ? `${label} · ${S.players[setter].name} choisit un mot secret de ${[...S.g.word].filter(isL).length} lettres${hint ? ` (indice : ${hint})` : ''}`
    : `${label} · mot au hasard, thème ${theme}`);
  if (S.players.length > 1) jr('sys', `${S.players[cur()].name} commence`);
}

function pickRandom(id) {
  const themes = id === 'all' ? THEMES.filter(t => !t.adult) : THEMES.filter(t => t.id === id);
  if (!themes.length) return;
  const pool = themes.flatMap(t => t.w.map(w => [w, t.name]));
  let free = pool.filter(([w]) => !S.used.includes(w));
  if (!free.length) { S.used = S.used.filter(w => !pool.some(([x]) => x === w)); free = pool; }
  const [w, name] = free[Math.floor(Math.random() * free.length)];
  S.used.push(w);
  beginRound(w, name, '', null);
}

const hiddenCount = () => [...S.g.word].filter(c => isL(c) && !S.g.found.includes(c)).length;
function addPts(i, p) { S.players[i].score += p; S.g.delta[i] = (S.g.delta[i] || 0) + p; }

function guessLetter(L) {
  const g = S.g;
  if (!/^[A-Z]$/.test(L) || g.found.includes(L) || g.wrong.includes(L)) return;
  const p = cur(), name = S.players[p].name;
  const c = [...g.word].filter(x => x === L).length;
  g.last = null;
  if (c) {
    g.found.push(L); g.last = L;
    addPts(p, 10 * c);
    g.log.push(`${name} : ${L}, bonne lettre (+${10 * c})`);
    jr('ok', `${name} propose ${L} : bonne lettre${c > 1 ? ` ×${c}` : ''} (+${10 * c})`);
    if (!hiddenCount()) return finish(true, p);
    if (!S.settings.keep) nextTurn();
  } else {
    g.wrong.push(L); g.errors++;
    g.log.push(`${name} : ${L}, raté`);
    jr('ko', `${name} propose ${L} : raté (erreur ${g.errors}/${S.settings.lives})`);
    if (g.errors >= S.settings.lives) return finish(false);
    nextTurn();
  }
}

function guessWord(t) {
  const g = S.g;
  const v = norm(t).replace(/[^A-Z]/g, '');
  if (!v) return;
  const p = cur(), name = S.players[p].name;
  g.last = null;
  if (v === g.word.replace(/[^A-Z]/g, '')) {
    const h = hiddenCount();
    addPts(p, 10 * h);
    for (const c of g.word) if (isL(c) && !g.found.includes(c)) g.found.push(c);
    g.log.push(`${name} trouve le mot entier (+${10 * h})`);
    jr('ok', `${name} propose le mot entier : trouvé (+${10 * h})`);
    return finish(true, p);
  }
  g.errors++;
  g.log.push(`${name} propose « ${String(t).slice(0, 30)} », raté`);
  jr('ko', `${name} propose le mot « ${String(t).slice(0, 30)} » : raté (erreur ${g.errors}/${S.settings.lives})`);
  if (g.errors >= S.settings.lives) return finish(false);
  nextTurn();
}

function finish(won, p) {
  const g = S.g;
  g.over = won ? 'win' : 'lose';
  g.winner = won ? p : -1;
  if (won) addPts(p, 50);
  if (g.custom) {
    const bonus = 5 * g.errors + (won ? 0 : 30);
    if (bonus) addPts(g.leader, bonus);
  }
  const W = g.raw.toUpperCase();
  jr(won ? 'win' : 'lose', won
    ? `${S.players[p].name} trouve « ${W} » (${g.errors} erreur${g.errors > 1 ? 's' : ''})`
    : `Pendu ! Le mot était « ${W} »`);
  const pl = ptsList(g.delta);
  if (pl) jr('pts', 'Points de la manche : ' + pl);
}

function nextRound() {
  S.round++;
  S.g = null;
  S.screen = S.round >= totalRounds() ? 'end' : 'choose';
  if (S.screen === 'end') {
    S.round--; // l'entrée appartient à la dernière manche jouée
    jr('sys', 'Fin de la partie · ' + [...S.players].sort((a, b) => b.score - a.score).map((p, i) => `${i + 1}. ${p.name} (${p.score} pts)`).join(', '));
    S.round++;
  }
}

// Toute action de jeu passe par ici. actor = index du joueur qui agit (null sur le même écran).
function apply(a, actor) {
  const free = actor == null, g = S.g;
  const playing = S.screen === 'play' && g && !g.over && g.ready;
  switch (a && a.k) {
    case 'guess': if (playing && (free || actor === cur())) guessLetter(String(a.L)); break;
    case 'word': if (playing && (free || actor === cur())) guessWord(String(a.t || '')); break;
    case 'custom':
      if (S.screen === 'choose' && (free || actor === chooser()) && S.players.length > 1 && !validWord(String(a.raw || '')))
        beginRound(String(a.raw).trim().replace(/\s+/g, ' ').slice(0, 30), '', String(a.hint || '').trim().slice(0, 60), free ? leaderIdx() : actor);
      break;
    case 'random': if (S.screen === 'choose' && (free || actor === chooser())) pickRandom(String(a.id)); break;
    case 'next': if (S.screen === 'play' && g && g.over && (free || actor === 0)) nextRound(); break;
    case 'ready': if (free && g) g.ready = true; break;
    default: return;
  }
  commit();
}

// Une action venant de l'interface : sur le même écran ou chez l'hôte elle s'applique, chez un invité elle part à l'hôte.
function act(a) {
  if (isClient()) { try { NET.conn.send({t: 'act', a}); } catch (e) {} }
  else apply(a, online() ? me() : null);
}

// Enregistre, envoie l'état à tous les invités, redessine.
function commit() {
  save();
  if (NET.role === 'host') for (const [c, i] of NET.conns) if (c.open) c.send({t: 'state', s: viewFor(i)});
  render();
}

// Copie de l'état pour un invité : le mot reste masqué tant que la manche n'est pas finie (sauf pour celui qui l'a écrit).
function viewFor(i) {
  const s = JSON.parse(JSON.stringify(S));
  s.used = [];
  if (s.g && !s.g.over && s.g.leader !== i) {
    s.g.word = [...s.g.word].map(c => isL(c) && !s.g.found.includes(c) ? '*' : c).join('');
    s.g.raw = '';
  }
  return s;
}

/* ---------- réseau (PeerJS, pair à pair, sans serveur à soi) ---------- */
function loadPeer() {
  if (window.Peer) return Promise.resolve();
  return new Promise((res, rej) => {
    const sc = document.createElement('script');
    sc.src = PEER_LIB;
    sc.integrity = PEER_SRI;
    sc.crossOrigin = 'anonymous';
    sc.onload = res;
    sc.onerror = () => rej(new Error('lib'));
    document.head.appendChild(sc);
  });
}
const genCode = () => Array.from({length: 5}, () => CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)]).join('');
function status(t, ok) { $('ostatus').textContent = t; $('ostatus').classList.toggle('ok', !!ok); }
function notice(title, sub) { $('nTitle').textContent = title; $('nSub').textContent = sub || ''; $('notice').hidden = false; $('nOk').focus(); }

async function createRoom() {
  const name = cleanName($('oname').value);
  if (!name) { status('Indique ton prénom.'); $('oname').focus(); return; }
  remember(name);
  status('Création de la salle…', true);
  try { await loadPeer(); } catch (e) { status('Impossible de charger le module en ligne. Vérifie ta connexion.'); return; }
  const code = genCode();
  const peer = new Peer(PREFIX + code);
  peer.on('open', () => {
    NET = {role: 'host', peer, code, me: 0, conns: new Map()};
    CHAT = []; unread = 0;
    S = fresh();
    S.online = true;
    S.players = [{name, score: 0}];
    status('');
    commit();
  });
  peer.on('connection', hostConn);
  peer.on('disconnected', () => { if (!peer.destroyed) peer.reconnect(); });
  peer.on('error', e => {
    if (e.type === 'unavailable-id') { peer.destroy(); createRoom(); return; }
    if (NET.role !== 'host') { status('Erreur réseau (' + e.type + '). Réessaie dans un instant.'); peer.destroy(); }
  });
}

function hostConn(conn) {
  conn.on('data', m => {
    if (!m || typeof m !== 'object') return;
    if (m.t === 'hello') {
      const name = cleanName(m.name);
      if (!name) return conn.close();
      let i = S.players.findIndex(p => p.name.toLowerCase() === name.toLowerCase());
      if (i >= 0) {
        if (!S.players[i].off) { conn.send({t: 'err', msg: 'Ce prénom est déjà pris dans la salle.'}); setTimeout(() => conn.close(), 500); return; }
        S.players[i].off = false; // retour d'un joueur déconnecté : il retrouve son score
        if (S.g && !S.g.over) fixTurn();
        conn.back = true;
      } else {
        if (S.players.length >= 10) { conn.send({t: 'err', msg: 'La salle est pleine (10 joueurs).'}); setTimeout(() => conn.close(), 500); return; }
        S.players.push({name, score: 0});
        i = S.players.length - 1;
      }
      NET.conns.set(conn, i);
      conn.pName = S.players[i].name;
      conn.send({t: 'welcome', me: i, code: NET.code});
      conn.send({t: 'history', list: CHAT.slice(-50)});
      if (S.screen !== 'setup') jr('sys', `${S.players[i].name} ${conn.back ? 'revient dans la partie' : 'rejoint la partie'}`);
      commit();
      sysChat(`${S.players[i].name} ${conn.back ? 'est de retour' : 'a rejoint la salle'}`);
    } else if (m.t === 'act') {
      const i = NET.conns.get(conn);
      if (i != null) apply(m.a, i);
    } else if (m.t === 'chat') {
      const i = NET.conns.get(conn), now = Date.now();
      if (i == null) return;
      conn.chatT = (conn.chatT || []).filter(t => now - t < 5000);
      if (conn.chatT.length >= 5) return; // anti-spam : 5 messages max par tranche de 5 s
      conn.chatT.push(now);
      hostChat(i, m.text);
    }
  });
  const drop = () => {
    if (NET.role !== 'host') return;
    const i = NET.conns.get(conn);
    if (i == null) return;
    NET.conns.delete(conn);
    const gone = S.players[i] ? S.players[i].name : '';
    if (S.screen === 'setup') {
      // dans le salon, on retire simplement le joueur et on renumérote les autres
      S.players.splice(i, 1);
      for (const [c, j] of NET.conns) if (j > i) { NET.conns.set(c, j - 1); if (c.open) c.send({t: 'welcome', me: j - 1, code: NET.code}); }
    } else {
      S.players[i].off = true;
      jr('sys', `${gone} s'est déconnecté${S.g && !S.g.over && cur() === i ? ', son tour passe' : ''}`);
      if (S.g && !S.g.over && cur() === i) nextTurn();
    }
    commit();
    if (gone) sysChat(`${gone} a quitté la salle`);
  };
  conn.on('close', drop);
  conn.on('error', drop);
}

/* ---------- un invité ne fait pas confiance à ce que l'hôte envoie ----------
   Tout est revérifié (types, bornes, lettres A-Z, numéros de joueurs) avant affichage :
   un hôte au jeu modifié ne peut ni injecter de code ni faire planter la page des invités. */
const num = (v, d = 0) => Number.isFinite(+v) ? Math.trunc(+v) : d;
const str = (v, n) => String(v ?? '').slice(0, n);
function cleanMsg(m) {
  if (!m || typeof m !== 'object') return null;
  const text = str(m.text, 220);
  return text ? {from: m.from == null ? null : str(m.from, 16), text, at: num(m.at)} : null;
}
function cleanState(s) {
  if (!s || typeof s !== 'object' || !Array.isArray(s.players)) return null;
  const players = s.players.slice(0, 10).map(p => ({name: cleanName(p && p.name) || '?', score: num(p && p.score), off: !!(p && p.off)}));
  if (!players.length) return null;
  const pi = v => { const i = num(v, -1); return i >= 0 && i < players.length ? i : -1; };
  const set = s.settings || {};
  const settings = {lives: [6, 8, 10].includes(+set.lives) ? +set.lives : 8, laps: [1, 2, 3].includes(+set.laps) ? +set.laps : 1, keep: !!set.keep};
  const screen = ['setup', 'choose', 'play', 'end'].includes(s.screen) ? s.screen : 'setup';
  const letters = a => Array.isArray(a) ? [...new Set(a.map(String).filter(x => /^[A-Z]$/.test(x)))] : [];
  let g = null;
  if (s.g && typeof s.g === 'object') {
    const G = s.g, guessers = (Array.isArray(G.guessers) ? G.guessers : []).slice(0, 10).map(pi).filter(i => i >= 0);
    if (guessers.length) {
      const delta = {};
      for (const [k, v] of Object.entries(G.delta && typeof G.delta === 'object' ? G.delta : {})) { const i = pi(k); if (i >= 0) delta[i] = num(v); }
      const leader = pi(G.leader), over = G.over === 'win' || G.over === 'lose' ? G.over : null;
      g = {raw: str(G.raw, 30), word: str(G.word, 30).replace(/[^A-Z*' -]/g, ''), theme: str(G.theme, 40), hint: str(G.hint, 60),
        custom: !!G.custom && leader >= 0, leader, guessers, turn: Math.min(Math.max(0, num(G.turn)), guessers.length - 1),
        found: letters(G.found), wrong: letters(G.wrong), errors: Math.min(Math.max(0, num(G.errors)), settings.lives),
        over, winner: over === 'win' ? (pi(G.winner) >= 0 ? pi(G.winner) : guessers[0]) : -1, delta,
        log: (Array.isArray(G.log) ? G.log : []).slice(-10).map(x => str(x, 200)), last: /^[A-Z]$/.test(G.last) ? G.last : null, ready: true};
      if (!g.word) g = null;
    }
  }
  if (screen === 'play' && !g) return null;
  const journal = (Array.isArray(s.journal) ? s.journal : []).slice(-800)
    .map(e => e && typeof e === 'object' ? {r: num(e.r), k: str(e.k, 10).replace(/[^a-z]/g, ''), t: str(e.t, 300), at: num(e.at)} : null).filter(Boolean);
  return {screen, online: true, players, settings, round: Math.min(Math.max(0, num(s.round)), 1000), used: [], g, journal};
}

async function joinRoom(codeArg) {
  const name = cleanName($('oname').value);
  const code = String(codeArg || $('ocode').value).trim().toUpperCase();
  if (!name) { status('Indique ton prénom.'); $('oname').focus(); return; }
  if (!/^[A-Z0-9]{5}$/.test(code)) { status('Le code de la salle fait 5 caractères.'); $('ocode').focus(); return; }
  remember(name);
  status('Connexion à la salle ' + code + '…', true);
  try { await loadPeer(); } catch (e) { status('Impossible de charger le module en ligne. Vérifie ta connexion.'); return; }
  const peer = new Peer();
  let welcomed = false;
  const timer = setTimeout(() => { if (!welcomed) { status('Pas de réponse de la salle ' + code + '. Vérifie le code, ou que l\'hôte a toujours la page ouverte.'); peer.destroy(); } }, 15000);
  peer.on('open', () => {
    const conn = peer.connect(PREFIX + code, {reliable: true});
    conn.on('open', () => conn.send({t: 'hello', name}));
    conn.on('data', m => {
      if (!m || typeof m !== 'object') return;
      if (m.t === 'welcome') {
        const me = Math.trunc(+m.me);
        if (!(me >= 0 && me < 10)) return;
        if (!welcomed) { welcomed = true; clearTimeout(timer); NET = {role: 'client', peer, conn, code, me}; status(''); }
        NET.me = me;
      } else if (m.t === 'state' && welcomed) {
        const s = cleanState(m.s);
        if (s) { S = s; render(); }
      } else if (m.t === 'history' && welcomed) {
        CHAT = (Array.isArray(m.list) ? m.list : []).slice(-150).map(cleanMsg).filter(Boolean);
        renderChat();
      } else if (m.t === 'chat' && welcomed) {
        const c = cleanMsg(m.m);
        if (c) pushChat(c);
      } else if (m.t === 'err') {
        clearTimeout(timer);
        status(String(m.msg || 'Connexion refusée.').slice(0, 120));
        welcomed = false;
        peer.destroy();
      }
    });
    conn.on('close', () => {
      if (NET.role === 'client' && NET.conn === conn) { leave(); notice('Partie interrompue', 'La connexion avec l\'hôte est perdue (il a peut-être fermé la page).'); }
    });
  });
  peer.on('error', e => {
    clearTimeout(timer);
    if (NET.role === 'client') return;
    status(e.type === 'peer-unavailable' ? 'Salle ' + code + ' introuvable. Vérifie le code.' : 'Erreur réseau (' + e.type + '). Réessaie dans un instant.');
    peer.destroy();
  });
}

/* ---------- affichage du journal ---------- */
const hhmm = t => new Date(t || 0).toLocaleTimeString('fr-FR', {hour: '2-digit', minute: '2-digit'});
function renderJournal() {
  const list = S.journal || [];
  $('jList').innerHTML = list.map(e => `<li class="j-${esc(e.k)}"><time>${hhmm(e.at)}</time><span>${esc(e.t)}</span></li>`).join('')
    || '<li class="j-sys"><span>Rien pour l\'instant.</span></li>';
  $('jCount').textContent = list.length ? `${list.length} événement${list.length > 1 ? 's' : ''}` : '';
  $('jList').scrollTop = $('jList').scrollHeight;
}
function journalText() {
  return 'Journal de la partie · Le Pendu\n' + (S.journal || []).map(e => `[${hhmm(e.at)}] ${e.k === 'round' ? '\n== ' + e.t + ' ==' : e.t}`).join('\n');
}
function openJournal() { $('journal').hidden = false; renderJournal(); $('jClose').focus(); }

/* ---------- discussion (en ligne seulement ; l'hôte relaie tous les messages) ---------- */
let CHAT = [], unread = 0, chatOpen = false, peekT = 0, wasMyTurn = false;
const myName = () => (S.players[me()] || {}).name;

// Pendant une manche, un message qui contient le mot secret est masqué pour tout le monde.
function maskSecret(text) {
  const g = S.g;
  if (S.screen !== 'play' || !g || g.over) return text;
  const w = g.word.replace(/[^A-Z]/g, '');
  return w.length >= 3 && norm(text).replace(/[^A-Z]/g, '').includes(w) ? '(message masqué : il contenait le mot secret)' : text;
}
function broadcastChat(m) {
  for (const [c] of NET.conns) if (c.open) c.send({t: 'chat', m});
  pushChat(m);
}
function hostChat(i, text) {
  const t = String(text || '').replace(/\s+/g, ' ').trim().slice(0, 200);
  if (!t || !S.players[i]) return;
  broadcastChat({from: S.players[i].name, text: maskSecret(t), at: Date.now()});
}
function sysChat(text) { if (NET.role === 'host') broadcastChat({from: null, text, at: Date.now()}); }

function pushChat(m) {
  CHAT.push(m);
  if (CHAT.length > 150) CHAT.shift();
  if (!chatOpen && m.from && m.from !== myName()) {
    unread++;
    $('chatPeek').innerHTML = `<b>${esc(m.from)}</b> ${esc(m.text)}`;
    $('chatPeek').hidden = false;
    clearTimeout(peekT);
    peekT = setTimeout(() => { $('chatPeek').hidden = true; }, 4000);
  }
  renderChat();
}
function renderChat() {
  const mine = myName();
  $('chatList').innerHTML = CHAT.map(m => {
    const t = new Date(m.at || 0).toLocaleTimeString('fr-FR', {hour: '2-digit', minute: '2-digit'});
    if (!m.from) return `<li class="sys">${esc(m.text)} · ${t}</li>`;
    const cls = [m.from === mine ? 'mine' : '', onlyEmoji(m.text) ? 'emo' : ''].filter(Boolean).join(' ');
    return `<li class="${cls}"><b>${esc(m.from)} <span>${t}</span></b>${esc(m.text)}</li>`;
  }).join('') || '<li class="sys">Aucun message pour l\'instant. Dis bonjour !</li>';
  $('chatList').scrollTop = $('chatList').scrollHeight;
  $('chatBadge').textContent = unread > 9 ? '9+' : unread;
  $('chatBadge').hidden = !unread;
}
function toggleChat(open) {
  chatOpen = open;
  if (!open) emoPick(false);
  if (open) { unread = 0; $('chatPeek').hidden = true; }
  render();
  renderChat();
  if (open) $('chatInput').focus(); else $('chatBtn').focus();
}
/* ---------- émojis de la discussion ---------- */
const EMOJIS = ['😀','😄','😂','🤣','😅','😊','🙂','😉','😍','😘','😎','🤩','🥳','😏','🤔','🤨','😐','🙄','😬','😮','😱','😢','😭','😤','😡','🤯','🥵','😴','🤪','😇','🤫','🤭',
  '👍','👎','👏','🙌','🤝','🙏','💪','👀','🤞','✌️','👋','😜','❤️','💔','💋','🔥','✨','💯','🎉','🏆','🥇','🍀','💀','🤡','👻','🙈','🎯','❓','⏳','🎲'];
// smileys texte convertis à l'envoi (seulement s'ils sont isolés : « :) », pas « http://x:) »)
const SMILEYS = [[":'(", '😢'], [':-)', '🙂'], [':)', '🙂'], [':-D', '😄'], [':D', '😄'], ['xD', '😆'], ['XD', '😆'], [';-)', '😉'], [';)', '😉'],
  [':-P', '😛'], [':P', '😛'], [':p', '😛'], [':-(', '🙁'], [':(', '🙁'], [':o', '😮'], [':O', '😮'], [':*', '😘'], ['<3', '❤️'], ['</3', '💔'], ['^^', '😊'], ['B-)', '😎'], [":'D", '😂']];
function smileys(t) {
  for (const [a, e] of SMILEYS) t = t.split(' ').map(w => w === a ? e : w).join(' ');
  return t;
}
const onlyEmoji = t => !/[\p{L}\p{N}]/u.test(t) && /\p{Extended_Pictographic}/u.test(t) && [...t.replace(/\s/g, '')].length <= 16;
function emoPick(open) {
  const pop = $('emoPop');
  if (open && !pop.childElementCount) pop.innerHTML = EMOJIS.map(e => `<button type="button" data-e="${e}" aria-label="${e}">${e}</button>`).join('');
  pop.hidden = !open;
  $('emoBtn').setAttribute('aria-expanded', open);
}
function insertEmoji(e) {
  const i = $('chatInput');
  if (i.value.length + e.length > 200) return;
  // insertion à l'endroit du curseur (le champ garde sa position même sans le focus)
  const a = i.selectionStart ?? i.value.length, b = i.selectionEnd ?? a;
  i.setRangeText(e, a, b, 'end');
  // sur téléphone, ne pas rouvrir le clavier à chaque émoji
  if (!(window.matchMedia && matchMedia('(pointer: coarse)').matches)) i.focus();
}

function sendChat() {
  const t = smileys($('chatInput').value.trim());
  if (!t || !online()) return;
  $('chatInput').value = '';
  emoPick(false);
  if (isClient()) { try { NET.conn.send({t: 'chat', text: t}); } catch (e) {} }
  else hostChat(me(), t);
}

function leave() {
  const peer = NET.peer;
  NET = {role: 'local'};
  if (peer && !peer.destroyed) try { peer.destroy(); } catch (e) {}
  CHAT = []; unread = 0; chatOpen = false; clearTimeout(peekT); $('chatPeek').hidden = true;
  S = freshWithNames();
  tab = 'online';
  render();
}

function remember(name) { try { localStorage.setItem('pendu.me', name); } catch (e) {} }
function freshWithNames() {
  const s = fresh();
  try { (JSON.parse(localStorage.getItem('pendu.names')) || []).forEach(name => s.players.push({name, score: 0})); } catch (e) {}
  return s;
}

/* ---------- interface ---------- */
function addPlayer() {
  const name = cleanName($('pname').value);
  $('perr').textContent = '';
  if (!name) return;
  if (S.players.length >= 10) { $('perr').textContent = '10 joueurs maximum.'; return; }
  if (S.players.some(p => p.name.toLowerCase() === name.toLowerCase())) { $('perr').textContent = 'Ce prénom est déjà pris.'; return; }
  S.players.push({name, score: 0});
  $('pname').value = '';
  $('pname').focus();
  commit();
}

function submitCustom() {
  const raw = $('cword').value.trim().replace(/\s+/g, ' ');
  const err = validWord(raw);
  $('cerr').textContent = err;
  if (err) return;
  const hint = $('chint').value.trim();
  $('cword').value = ''; $('chint').value = ''; $('cword').type = 'password'; $('cshow').textContent = 'Voir';
  act({k: 'custom', raw, hint});
}

function sendWord() {
  const t = $('wguess').value.trim();
  if (!t) return;
  $('wguess').value = '';
  act({k: 'word', t});
}

$('kb').innerHTML = LAYOUT.map(r => `<div class="kr">${[...r].map(c => `<button class="key" data-k="${c}">${c}</button>`).join('')}</div>`).join('');
$('kb').addEventListener('click', e => { const k = e.target.closest('.key'); if (k && !k.disabled) act({k: 'guess', L: k.dataset.k}); });
$('themes').innerHTML = THEMES.map(t => `<button class="theme${t.adult ? ' adult' : ''}" data-t="${t.id}">${esc(t.name)}${t.adult ? '<small>18+</small>' : ''}</button>`).join('')
  + '<button class="theme all" data-t="all">Tous les thèmes<small>Surprise ! (sauf 18+)</small></button>';
$('themes').addEventListener('click', e => { const b = e.target.closest('.theme'); if (b) act({k: 'random', id: b.dataset.t}); });

$('tabs').addEventListener('click', e => {
  const b = e.target.closest('.tab'); if (!b) return;
  tab = b.dataset.m; status(''); render();
  if (tab === 'online' && !$('oname').value) $('oname').focus();
});
$('ocreate').addEventListener('click', createRoom);
$('ojoin').addEventListener('click', () => joinRoom());
$('ocode').addEventListener('keydown', e => { if (e.key === 'Enter') joinRoom(); });
$('oname').addEventListener('keydown', e => { if (e.key === 'Enter') ($('ocode').value ? joinRoom() : createRoom()); });
$('rcopy').addEventListener('click', async () => {
  try { await navigator.clipboard.writeText($('rlink').value); $('rcopy').textContent = 'Lien copié !'; }
  catch (e) { $('rlink').select(); $('rcopy').textContent = 'Copie avec Ctrl+C'; }
  setTimeout(() => { $('rcopy').textContent = 'Copier le lien'; }, 2500);
});
$('leaveRoom').addEventListener('click', leave);

$('padd').addEventListener('click', addPlayer);
$('pname').addEventListener('keydown', e => { if (e.key === 'Enter') addPlayer(); });
$('plist').addEventListener('click', e => {
  const b = e.target.closest('[data-rm]'); if (!b || online()) return;
  S.players.splice(+b.dataset.rm, 1); commit();
});
$('lives').addEventListener('change', e => { S.settings.lives = +e.target.value; commit(); });
$('laps').addEventListener('change', e => { S.settings.laps = +e.target.value; commit(); });
$('keep').addEventListener('change', e => { S.settings.keep = e.target.checked; commit(); });
$('start').addEventListener('click', () => { if (!isClient() && S.players.length) { startGame(); commit(); } });

$('cshow').addEventListener('click', () => {
  const i = $('cword'), show = i.type === 'password';
  i.type = show ? 'text' : 'password';
  $('cshow').textContent = show ? 'Cacher' : 'Voir';
});
$('cgo').addEventListener('click', submitCustom);
$('cword').addEventListener('keydown', e => { if (e.key === 'Enter') submitCustom(); });
$('chint').addEventListener('keydown', e => { if (e.key === 'Enter') submitCustom(); });

$('hoGo').addEventListener('click', () => act({k: 'ready'}));
$('wgo').addEventListener('click', sendWord);
$('wguess').addEventListener('keydown', e => { if (e.key === 'Enter') sendWord(); });
$('rNext').addEventListener('click', () => act({k: 'next'}));

$('quit').addEventListener('click', () => {
  $('cfTitle').textContent = online() ? 'Quitter la salle ?' : 'Quitter la partie ?';
  $('cfSub').textContent = NET.role === 'host' ? 'Tu es l\'hôte : la partie s\'arrêtera pour tout le monde.'
    : isClient() ? 'Tu pourras revenir avec le même prénom et retrouver ton score.' : 'Les scores en cours seront perdus.';
  $('confirm').hidden = false; $('cfNo').focus();
});
$('cfNo').addEventListener('click', () => { $('confirm').hidden = true; });
$('cfYes').addEventListener('click', () => {
  $('confirm').hidden = true;
  if (online()) return leave();
  S.screen = 'setup'; S.g = null; S.round = 0;
  S.players.forEach(p => p.score = 0);
  commit();
});
$('nOk').addEventListener('click', () => { $('notice').hidden = true; });
$('again').addEventListener('click', () => { if (!isClient()) { startGame(); commit(); } });
$('newgame').addEventListener('click', () => {
  if (isClient()) return;
  S.screen = 'setup'; S.g = null; S.round = 0;
  S.players = S.players.filter(p => !p.off);
  if (NET.role === 'host') {
    // les joueurs déconnectés sont retirés : on renumérote les connexions
    const names = S.players.map(p => p.name);
    const old = [...NET.conns];
    NET.conns = new Map();
    for (const [c] of old) {
      const k = names.indexOf(c.pName);
      if (k >= 0) { NET.conns.set(c, k); if (c.open) c.send({t: 'welcome', me: k, code: NET.code}); }
    }
  }
  S.players.forEach(p => p.score = 0);
  commit();
});

// fermer proprement la connexion quand la page se ferme : les autres le voient tout de suite
addEventListener('pagehide', () => { if (online() && NET.peer) try { NET.peer.destroy(); } catch (e) {} });

$('journalBtn').addEventListener('click', openJournal);
$('endJournal').addEventListener('click', openJournal);
$('jClose').addEventListener('click', () => { $('journal').hidden = true; });
$('jCopy').addEventListener('click', async () => {
  const txt = journalText();
  let done = false;
  try { await navigator.clipboard.writeText(txt); done = true; } catch (e) {
    const ta = document.createElement('textarea');
    ta.value = txt; ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select();
    try { done = document.execCommand('copy'); } catch (e2) {}
    ta.remove();
  }
  $('jCopy').textContent = done ? 'Journal copié !' : 'Copie impossible';
  setTimeout(() => { $('jCopy').textContent = 'Copier le journal'; }, 2500);
});
$('chatBtn').addEventListener('click', () => toggleChat(true));
$('chatPeek').addEventListener('click', () => toggleChat(true));
$('chatClose').addEventListener('click', () => toggleChat(false));
$('chatForm').addEventListener('submit', e => { e.preventDefault(); sendChat(); });
$('emoBtn').addEventListener('click', () => emoPick($('emoPop').hidden));
$('emoPop').addEventListener('click', e => { const b = e.target.closest('[data-e]'); if (b) insertEmoji(b.dataset.e); });
document.addEventListener('pointerdown', e => { if (!$('emoPop').hidden && !e.target.closest('#emoPop,#emoBtn')) emoPick(false); });

document.addEventListener('keydown', e => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.key === 'Escape' && !$('emoPop').hidden) { emoPick(false); $('chatInput').focus(); return; }
  if (e.key === 'Escape') { $('confirm').hidden = true; $('notice').hidden = true; $('journal').hidden = true; if (chatOpen) toggleChat(false); return; }
  if (S.screen !== 'play' || /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
  const g = S.g;
  if (g.over && e.key === 'Enter') { if (!isClient()) act({k: 'next'}); e.preventDefault(); return; }
  if (!g.ready && e.key === 'Enter') { act({k: 'ready'}); e.preventDefault(); return; }
  const k = norm(e.key);
  if (k.length === 1 && isL(k) && myTurn()) { act({k: 'guess', L: k}); e.preventDefault(); }
});

/* ---------- démarrage ---------- */
for (const id of ['heroArt', 'art', 'waitArt']) mountArt($(id));
if (innerWidth >= 820) $('rulesBox').open = true;

let saved = null;
try { saved = JSON.parse(localStorage.getItem('pendu.state')); } catch (e) {}
S = saved && saved.screen && Array.isArray(saved.players) && !saved.online ? saved : freshWithNames();
if (S.screen === 'play' && !S.g) S.screen = 'choose';
if (!Array.isArray(S.journal)) S.journal = [];
try { $('oname').value = localStorage.getItem('pendu.me') || ''; } catch (e) {}

// lien d'invitation : ?salle=CODE
const invite = new URLSearchParams(location.search).get('salle');
if (invite) {
  tab = 'online';
  S = freshWithNames();
  $('ocode').value = invite.toUpperCase().slice(0, 5);
  history.replaceState(null, '', location.pathname);
  status($('oname').value ? 'Tu es invité dans la salle ' + $('ocode').value + '. Clique sur Rejoindre.' : 'Tu es invité dans la salle ' + $('ocode').value + '. Indique ton prénom puis clique sur Rejoindre.', true);
}
render();
if (invite && !$('oname').value) $('oname').focus();
}
