{
const E = window.NAVAL;
const {N, FLEET} = E;
const {t, th} = I18N;
const HUB = '../../'; // le hub, deux dossiers au-dessus (games/<jeu>/)
const PEER_LIB = '../../js/vendor/peerjs.min.js'; // PeerJS 1.5.4, hébergé sur le site
// empreinte du fichier : s'il était modifié, le navigateur refuserait de l'exécuter
const PEER_SRI = 'sha384-nlUQ8ZqCbvStErob+biJNzSgltf6urV3VGqhfIfzhmg9RXmpeRm76ELw0pYnKlTR';
const PREFIX = 'nblab-bataille-';
const CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const KEY = 'naval.';
const COLS = 'ABCDEFGHIJ';

const $ = id => document.getElementById(id);
const esc = I18N.esc;
const pts = v => t('pts', {n: Math.trunc(+v) || 0});
const cleanName = s => String(s || '').trim().replace(/\s+/g, ' ').slice(0, 16);
const at = (r, c) => COLS[c] + (r + 1);

/* ---------- état ----------
   S : état de la partie (en ligne, l'hôte détient le vrai, les invités en reçoivent une copie filtrée : viewFor)
   NET : connexion réseau (local, hôte ou invité)
   S.queue : ordre de passage ; à chaque manche, les deux premiers joueurs connectés s'affrontent
   S.g : la manche. Camps 1 (g.a, tire en premier) et 2 (g.b) :
     phase 'place' | 'fire', ready {1, 2}, fleets {1, 2} (SECRET : null ou 5 bateaux, voir engine.js),
     shots {s: [[r, c, res]]} les tirs du camp s sur l'autre (res 0 eau, 1 touché, 2 coulé),
     sunk {s: [numéros des bateaux coulés du camp s]}, turn, n (nombre de tirs), last, over, winner (camp), forfeit, delta, log,
     cover : sur le même écran, écran de passage en cours (camp dont la vue reste affichée dessous, 3 = aucun), why : start | placed | shot
   Journal, derniers tirs et messages système sont rangés en codes (m) + valeurs (v) :
   chacun les lit dans sa langue, et les joueurs y sont désignés par leur numéro. */
let S;
let NET = {role: 'local'};
let tab = 'local';
let lastScreen = null;
let lastStatus = null;
let botT = 0, botKey = '';
let coverT = 0, coverKey = '', coverOk = '';  // délai avant l'écran de passage, pour voir le résultat de son tir
let boomT = 0, boomKey = null;                // annonce « Touché ! »
// placement : le brouillon reste sur l'appareil, seule la flotte finie part à l'hôte (« Prêt »)
let draft = null, draftKey = '', sel = null, pdir = 'h', drag = null, down = null, hover = null, placeErr = '';
const aim = {L: [4, 4], R: [4, 4]};           // case visée au clavier sur chaque grille
let typed = '';                               // case tapée au clavier : « B », puis « B7 »
const fresh = () => ({screen: 'setup', online: false, gid: 0, players: [], settings: {laps: 2, level: 2, noTouch: true, replay: false, screen: true},
  round: 0, queue: [], prev: null, g: null, journal: []});

const online = () => NET.role !== 'local';
const isClient = () => NET.role === 'client';
const me = () => NET.me;
const pName = p => !p ? '?' : p.bot ? t('bot') : p.name;
const pn = i => pName(S.players[i]);
const nt = () => !!S.settings.noTouch;

function save() {
  if (online()) return;
  try { localStorage.setItem(KEY + 'state', JSON.stringify(S)); } catch (e) {}
}
function totalRounds(n = S.players.length) {
  const k = S.settings.laps;
  return n <= 2 ? [1, 3, 5, 7][k - 1] || 3 : k * (n - 1);
}
const sideP = s => s === 1 ? S.g.a : S.g.b;   // joueur d'un camp
const curP = () => sideP(S.g.turn);
const inMatch = i => !!S.g && (i === S.g.a || i === S.g.b);
const colorOf = i => !S.g ? 0 : i === S.g.a ? 1 : i === S.g.b ? 2 : 0;  // camp d'un joueur (0 : il regarde)
const isBot = s => !!(S.players[sideP(s)] || {}).bot;
// sur le même écran, deux joueurs (pas l'ordinateur) : il faut se passer l'appareil
const humans2 = () => !online() && !!S.g && !isBot(1) && !isBot(2);
// en ligne, la manche s'arrête si l'un des deux joueurs s'est déconnecté
const pausedBy = () => { const g = S.g; if (!g || g.over) return -1; return S.players[g.a].off ? g.a : S.players[g.b].off ? g.b : -1; };
// sur le même écran, le camp qui place en ce moment : le 2 d'abord, puis le 1, qui tire aussitôt après
const placingSide = () => { const g = S.g; return g.phase !== 'place' ? 0 : !g.ready[2] ? 2 : !g.ready[1] ? 1 : 0; };
const activeSide = () => S.g.phase === 'place' ? placingSide() : S.g.turn;
// le camp dont cet écran montre la flotte : 1 ou 2, ou 0 (spectateur, ou personne pendant le passage de l'appareil)
function viewer() {
  const g = S.g;
  if (!g) return 0;
  if (online()) return colorOf(me());
  if (isBot(1)) return 2;
  if (isBot(2)) return 1;
  if (g.over) return 0;
  if (g.cover) return g.cover === 3 ? 0 : g.cover;
  return activeSide();
}
// le camp dont cet appareil place la flotte en ce moment (0 : personne)
function editSide() {
  const g = S.g;
  if (S.screen !== 'play' || !g || g.over || g.phase !== 'place' || pausedBy() >= 0) return 0;
  if (online()) { const s = colorOf(me()); return s && !g.ready[s] ? s : 0; }
  const s = placingSide();
  return s && !isBot(s) && !g.cover ? s : 0;
}
const myTurn = () => {
  const g = S.g;
  if (!g || g.over || g.phase !== 'fire' || pausedBy() >= 0) return false;
  return online() ? curP() === me() : !isBot(g.turn) && !g.cover;
};
// les bateaux d'un camp que cet écran a le droit de montrer : les siens, les coulés, et tout en fin de manche
function shownShips(s) {
  const g = S.g, f = Array.isArray(g.fleets[s]) ? g.fleets[s] : [];
  return f.map((x, k) => x && (g.over || s === viewer() || g.sunk[s].includes(k)) ? x : null);
}
const hits = s => S.g.shots[s].filter(x => x[2]).length;

// valeurs du journal : numéros de joueurs -> prénoms, listes -> texte
function vars(v) {
  const o = {...v};
  for (const k of ['p', 'w', 'l', 'a', 'b']) if (k in o) o[k] = pn(o[k]);
  if (Array.isArray(v.ps)) o.ps = v.ps.map(pn).join(', ');
  // des paires [joueur, points] ; autre chose (hôte modifié) ne doit pas faire planter l'affichage
  const pair = y => Array.isArray(y) ? y : [-1, 0];
  if (Array.isArray(v.d)) o.d = v.d.map(pair).map(([i, x]) => `${pn(i)} +${x}`).join(', ');
  if (Array.isArray(v.rank)) o.rank = v.rank.map(pair).map(([i, x], k) => `${k + 1}. ${pn(i)} (${pts(x)})`).join(', ');
  return o;
}
const jText = e => t('j.' + e.m, vars(e.v || {}));
const logText = l => t('log.' + l.m, vars(l.v || {}));

/* ---------- dessin d'accueil : une grille, un bateau touché deux fois, des tirs à l'eau ---------- */
function heroSVG() {
  let s = '<svg viewBox="0 0 8 6" aria-hidden="true">';
  for (let c = 0; c < 7; c++) s += `<text class="lab" x="${c + 1.5}" y=".78">${COLS[c]}</text>`;
  for (let r = 0; r < 5; r++) s += `<text class="lab" x=".5" y="${r + 1.78}">${r + 1}</text>`;
  for (let r = 0; r < 5; r++) for (let c = 0; c < 7; c++) s += `<rect class="sq" x="${c + 1}" y="${r + 1}" width="1" height="1"/>`;
  s += '<rect class="boat" x="2.1" y="3.1" width="2.8" height=".8" rx=".4"/>';
  for (const [r, c] of [[0, 4], [3, 5], [4, 1], [1, 6], [2, 4]]) s += `<circle class="dot" cx="${c + 1.5}" cy="${r + 1.5}" r=".14"/>`;
  for (const c of [1, 2]) s += `<path class="x" d="M${c + 1.27} 3.27l.46 .46M${c + 1.73} 3.27l-.46 .46"/>`;
  return s + '<circle class="aimr" cx="5.5" cy="2.5" r=".36"/></svg>';
}

/* ---------- les grilles : construites une fois (100 cases + un dessin par-dessus), repeintes à chaque affichage ---------- */
function buildBoard(key) {
  const el = $('grid' + key);
  let h = '<span class="corner"></span>' + [...COLS].map(x => `<span class="lab">${x}</span>`).join('');
  for (let r = 0; r < N; r++) {
    h += `<span class="lab">${r + 1}</span>`;
    for (let c = 0; c < N; c++) h += `<button class="cell" data-r="${r}" data-c="${c}" tabindex="-1"></button>`;
  }
  el.innerHTML = h + '<svg class="marks" viewBox="0 0 10 10" preserveAspectRatio="none" aria-hidden="true"></svg>';
  el.cells = [...el.querySelectorAll('.cell')];
  el.svg = el.querySelector('.marks');
}
// le quadrillage et le cadre de la grille
const GRID_SVG = `<path class="gl" d="${Array.from({length: N - 1}, (_, k) => `M0 ${k + 1}H${N}M${k + 1} 0V${N}`).join('')}" vector-effect="non-scaling-stroke"/>`
  + `<rect class="frm" width="${N}" height="${N}" vector-effect="non-scaling-stroke"/>`;
function shipSVG(s, cls) {
  const w = s.dir === 'h' ? s.len : 1, h = s.dir === 'v' ? s.len : 1;
  return `<rect class="ship ${cls}" x="${s.c + .1}" y="${s.r + .1}" width="${w - .2}" height="${h - .2}" rx=".38" vector-effect="non-scaling-stroke"/>`;
}
const strikeSVG = s => s.dir === 'h'
  ? `<line class="strike" x1="${s.c + .3}" y1="${s.r + .5}" x2="${s.c + s.len - .3}" y2="${s.r + .5}"/>`
  : `<line class="strike" x1="${s.c + .5}" y1="${s.r + .3}" x2="${s.c + .5}" y2="${s.r + s.len - .3}"/>`;
// o : {ships, cls (classe de chaque bateau), shots, mode : '' | 'edit' | 'fire', ghost, last}
function paintBoard(key, o) {
  const el = $('grid' + key);
  const occ = E.occupancy(o.ships), shot = new Map(o.shots.map(([r, c, v]) => [r * N + c, v]));
  el.classList.toggle('editing', o.mode === 'edit');
  el.classList.toggle('firing', o.mode === 'fire');
  const a = aim[key], typedAim = o.mode === 'fire' && typed.length > 0;
  el.cells.forEach((b, i) => {
    const r = Math.floor(i / N), c = i % N, v = shot.get(i), here = a[0] === r && a[1] === c;
    b.setAttribute('aria-label', v != null ? t('cell.' + v, {at: at(r, c)}) : occ[i] ? t('cell.ship', {at: at(r, c)}) : at(r, c));
    b.disabled = !o.mode;
    b.setAttribute('aria-disabled', o.mode === 'fire' && v != null ? 'true' : 'false');
    b.classList.toggle('done', v != null);
    b.classList.toggle('aim', here && typedAim);
    b.tabIndex = o.mode && here ? 0 : -1;
  });
  let s = GRID_SVG;
  o.ships.forEach((x, k) => { if (x) s += shipSVG(x, o.cls(k)); });
  if (o.ghost) s += shipSVG(o.ghost, 'ghost' + (o.ghost.bad ? ' bad' : ''));
  for (const [r, c, v] of o.shots) s += v
    ? `<path class="hit" d="M${c + .25} ${r + .25}L${c + .75} ${r + .75}M${c + .75} ${r + .25}L${c + .25} ${r + .75}" vector-effect="non-scaling-stroke"/>`
    : `<circle class="miss" cx="${c + .5}" cy="${r + .5}" r=".13"/>`;
  o.ships.forEach((x, k) => { if (x && o.sunk.includes(k)) s += strikeSVG(x); });
  if (o.last) s += `<circle class="lastshot" cx="${o.last[1] + .5}" cy="${o.last[0] + .5}" r=".42" vector-effect="non-scaling-stroke"/>`;
  el.svg.innerHTML = s;
}
// les bateaux d'une flotte en petit, les coulés barrés
function fleetLeft(s, own) {
  const g = S.g, sunk = g.sunk[s], n = FLEET.length - sunk.length;
  return FLEET.map((len, k) => `<i class="pill${sunk.includes(k) ? ' sunk' : ''}" style="--n:${len}" title="${esc(t('shipLen', {k, n: len}))}"></i>`).join('')
    + ` <span>${esc(t(own ? 'left.own' : 'left.target', {n}))}</span>`;
}

/* ---------- rendu ---------- */
function render() {
  for (const s of ['setup', 'play', 'end']) $('s-' + s).hidden = S.screen !== s;
  if (S.screen !== 'play') $('handoff').hidden = true;
  if (S.screen !== lastScreen) { lastScreen = S.screen; scrollTo(0, 0); }
  $('quit').hidden = S.screen === 'setup';
  $('journalBtn').hidden = S.screen === 'setup' || !(S.journal || []).length;
  if (S.screen === 'setup') $('journal').hidden = true;
  if (!$('journal').hidden) renderJournal();
  $('quit').textContent = t(online() ? 'quitRoom' : 'quit');
  $('net').hidden = !online();
  // petit écran : quand ton tour arrive, la discussion se replie pour libérer les grilles,
  // sauf si tu es en train d'écrire (sinon la suite de ta frappe partirait dans le jeu)
  const turnNow = online() && S.screen === 'play' && (myTurn() || !!editSide());
  if (turnNow && !wasMyTurn && chatOpen && innerWidth < 1000 && !typing()) chatOpen = false;
  wasMyTurn = turnNow;
  document.body.classList.toggle('online', online());
  document.body.classList.toggle('chat-open', online() && chatOpen);
  $('chatBtn').hidden = !online() || chatOpen;
  $('chat').hidden = !online() || !chatOpen;
  $('net').textContent = online() ? t('net', {code: NET.code}) : '';
  $('info').textContent = S.screen === 'play' ? t('info', {r: S.round + 1, n: totalRounds()}) : '';
  $('hubLink').href = HUB + '?lang=' + I18N.lang;
  ({setup: renderSetup, play: renderPlay, end: renderEnd})[S.screen]();
  maybeBot();
  coverTick();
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
    const tags = [inRoom && i === 0 ? t('tag.host') : '', inRoom && i === me() ? t('tag.you') : '', p.off ? t('tag.off') : ''].filter(Boolean).join(' · ');
    const rm = inRoom ? '' : `<button class="btn ghost" data-rm="${i}" aria-label="${esc(t('removeAria', {name: p.name}))}">${esc(t('remove'))}</button>`;
    return `<li class="${p.off ? 'off' : ''}"><span class="num">${i + 1}.</span><b>${esc(p.name)}</b>${tags ? `<em>${esc(tags)}</em>` : ''}${rm}</li>`;
  }).join('') || `<li class="muted" style="border-style:dotted">${esc(t('plist.empty'))}</li>`;

  const client = isClient(), solo = !inRoom && n === 1;
  $('level').value = S.settings.level;
  $('levelField').hidden = !solo;
  // à deux : un nombre de manches ; à plus : des tours, où chacun entre au moins une fois en jeu
  const m = Math.max(n + (solo ? 1 : 0), 2);
  $('laps').innerHTML = [1, 2, 3, 4].map(k => `<option value="${k}">${esc(m <= 2
    ? t('laps.rounds', {n: [1, 3, 5, 7][k - 1]})
    : t('laps.tours', {k, n: k * (m - 1)}))}</option>`).join('');
  $('laps').value = S.settings.laps;
  $('noTouch').checked = !!S.settings.noTouch;
  $('replay').checked = !!S.settings.replay;
  $('screenOpt').checked = S.settings.screen !== false;
  // l'écran de passage ne sert que sur le même écran, à deux joueurs ou plus
  $('screenField').hidden = inRoom || n < 2;
  for (const id of ['laps', 'level', 'noTouch', 'replay', 'screenOpt']) $(id).disabled = client;
  $('start').hidden = client;
  $('start').disabled = inRoom ? n < 2 : n === 0;
  $('start').textContent = t(inRoom && n < 2 ? 'start.wait2' : solo ? 'start.bot' : 'start');
  $('waitTxt').hidden = !client;
  $('leaveRoom').hidden = !inRoom;
}

function renderPlay() {
  const g = S.g, pz = pausedBy(), v = viewer(), es = editSide(), mine = myTurn();
  syncDraft(es);
  if (!es) { drag = down = null; }
  if (!mine) typed = '';

  // les deux joueurs de la manche
  const you = i => online() && i === me() ? ` <em>${esc(t('tag.you'))}</em>` : '';
  const ready = s => g.phase === 'place' && !g.over && g.ready[s] ? ` <em>${esc(t('tag.ready'))}</em>` : '';
  const who = s => `<span class="who${!g.over && g.phase === 'fire' && g.turn === s ? ' now' : ''}"><b>${esc(pn(sideP(s)))}</b>${you(sideP(s))}${ready(s)}</span>`;
  $('match').innerHTML = who(1) + `<span class="vs">${esc(t('vs'))}</span>` + who(2);

  // les grilles : à gauche la flotte de ce camp (ou du camp 1 pour un spectateur), à droite celle d'en face
  const Ls = v || 1, Rs = 3 - Ls;
  const placeView = g.phase === 'place' && !g.over && (online() ? !!v && pz < 0 : !!es);
  const editing = !!es;
  const shipCls = s => k => [g.sunk[s].includes(k) ? 'sunk' : '', g.over && s !== v && !g.sunk[s].includes(k) && v ? 'reveal' : ''].join(' ');
  if (editing) {
    const ghost = ghostShip();
    paintBoard('L', {ships: draft.map((x, k) => drag && drag.k === k && drag.pos ? null : x), cls: k => sel === k ? 'sel' : '',
      shots: [], sunk: [], mode: 'edit', ghost, last: null});
  } else {
    paintBoard('L', {ships: shownShips(Ls), cls: shipCls(Ls), shots: g.shots[Rs], sunk: g.sunk[Ls], mode: '',
      last: g.last && g.last.s === Rs && !g.over ? [g.last.r, g.last.c] : null});
  }
  paintBoard('R', {ships: shownShips(Rs), cls: shipCls(Rs), shots: g.shots[Ls], sunk: g.sunk[Rs], mode: mine && v === Ls ? 'fire' : '',
    last: g.last && g.last.s === Ls && !g.over ? [g.last.r, g.last.c] : null});
  $('boardR').hidden = placeView;
  const name = s => `<small>${esc(pn(sideP(s)))}</small>`;
  $('titleL').innerHTML = v ? `${esc(t('b.mine'))} ${name(Ls)}` : esc(t('b.of', {name: pn(sideP(Ls))}));
  $('titleR').innerHTML = v ? esc(t('b.theirs', {name: pn(sideP(Rs))})) : esc(t('b.of', {name: pn(sideP(Rs))}));
  $('leftL').hidden = $('leftR').hidden = g.phase === 'place';
  if (g.phase === 'fire') { $('leftL').innerHTML = fleetLeft(Ls, true); $('leftR').innerHTML = fleetLeft(Rs, !v); }
  // téléphone : la grille qui sert à ce tour est agrandie
  // (pendant le délai avant l'écran de passage, le tireur regarde le résultat de son tir)
  $('boards').dataset.focus = g.phase === 'fire' && !g.over && v && pz < 0 ? (mine || g.cover ? 'R' : g.turn !== v ? 'L' : '') : '';
  $('boards').classList.toggle('placing', placeView);

  // placement
  $('placeBox').hidden = !placeView;
  if (placeView) {
    const other = 3 - (es || v);
    $('placeHelp').textContent = editing ? t('pl.help') : t(g.ready[other] ? 'pl.waitOk' : 'pl.waitOther', {name: pn(sideP(other))});
    $('fleetPal').hidden = !editing;
    if (editing) $('fleetPal').innerHTML = FLEET.map((len, k) => `<button class="pal${sel === k ? ' sel' : ''}${draft[k] ? ' done' : ''}" data-k="${k}" aria-pressed="${sel === k}">`
      + `<i class="pill" style="--n:${len}"></i><span>${esc(t('ship', {k}))} <small>(${len})</small></span><em>${esc(t(draft[k] ? 'pl.placed' : 'pl.todo'))}</em></button>`).join('');
    for (const id of ['rotateBtn', 'randomBtn', 'clearBtn', 'readyBtn']) $(id).hidden = !editing;
    $('readyBtn').disabled = !editing || draft.some(x => !x);
    $('unreadyBtn').hidden = !(online() && v && g.ready[v] && !g.ready[3 - v]);
    const full = editing && draft.every(Boolean);
    $('placeErr').textContent = editing ? (placeErr ? t(placeErr) : full ? t('pl.done') : '') : '';
    $('placeErr').classList.toggle('ok', !placeErr);
  }

  // à qui de jouer
  let tt = '';
  if (g.over) tt = '';
  else if (pz >= 0) tt = esc(t('turn.paused'));
  // même écran, juste après un tir : la vue du tireur est encore affichée, on n'invite pas l'autre à regarder
  else if (!online() && g.cover) tt = '';
  else if (g.phase === 'place') {
    if (online()) tt = !v ? esc(t('turn.placing')) : g.ready[v] ? th('turn.waitFleet', {name: pn(sideP(3 - v))}) : t('turn.place');
    else if (es) tt = humans2() ? th('turn.placeOf', {name: pn(sideP(es))}) : t('turn.place');
  } else if (!online() && isBot(g.turn)) tt = esc(t('turn.bot'));
  else if (online()) tt = curP() === me() ? t('turn.me') : th('turn.other', {name: pn(curP())});
  else tt = humans2() ? th('turn.meOf', {name: pn(curP())}) : t('turn.me');
  $('turn').innerHTML = tt;
  $('spect').hidden = !(online() && !inMatch(me()) && !g.over);
  $('keysHelp').hidden = !(editing || mine);
  $('keysHelp').textContent = t(editing ? 'keys.place' : 'keys.fire');
  $('coordTyped').textContent = mine && typed ? t('coord', {at: typed}) : '';

  $('pauseBox').hidden = pz < 0;
  if (pz >= 0) {
    $('pauseTxt').textContent = t('pause', {name: pn(pz)});
    $('forfeit').hidden = NET.role !== 'host';
    $('forfeit').textContent = t('forfeit', {name: pn(pz === g.a ? g.b : g.a)});
  }

  // annonce du dernier tir (en grand, et pour les lecteurs d'écran)
  const bk = S.round + ':' + g.n;
  if (boomKey === null) boomKey = bk; // premier affichage : rien à annoncer
  if (bk !== boomKey) { boomKey = bk; if (g.last && g.n) boom(g.last); }

  // passage de l'appareil (même écran)
  const ho = !online() && !!g.cover && !g.over && S.settings.screen !== false && (g.why !== 'shot' || coverOk === bk);
  const hoWas = $('handoff').hidden;
  $('handoff').hidden = !ho;
  if (ho) {
    const nx = activeSide(), name = pn(sideP(nx));
    $('hoTitle').textContent = t(g.phase === 'place' ? 'ho.t.place' : 'ho.t.fire', {name});
    $('hoSub').textContent = g.why === 'shot' && g.last ? t('ho.s.shot', {prev: pn(sideP(g.last.s)), at: at(g.last.r, g.last.c), r: g.last.res, name})
      : g.why === 'placed' ? t('ho.s.placed', {prev: pn(sideP(g.cover)), name}) : t('ho.s.start', {name});
    $('hoGo').textContent = t('ho.go', {name});
    if (hoWas) $('hoGo').focus();
  }

  // fin de manche
  $('result').hidden = !g.over;
  if (g.over) {
    const last = S.round + 1 >= totalRounds();
    const W = sideP(g.winner), Lp = sideP(3 - g.winner), wp = S.players[W];
    $('rTitle').textContent = (online() && W === me()) || (!online() && !wp.bot && S.players.some(p => p.bot)) ? t('res.youWin') : t('res.wins', {name: pName(wp)});
    $('rSub').textContent = g.forfeit === 'abandon' ? t('res.resigned', {name: pn(Lp)})
      : g.forfeit === 'depart' ? t('res.left', {name: pn(Lp)})
      : t('res.sunkAll', {l: pn(Lp), n: g.shots[g.winner].length, h: hits(g.winner)});
    $('rDeltas').innerHTML = Object.entries(g.delta).filter(([, x]) => x).sort((a, b) => b[1] - a[1])
      .map(([i, x]) => `<li><span>${esc(pn(+i))}</span><b>+${esc(pts(x))}</b></li>`).join('');
    $('rNext').disabled = isClient();
    $('rNext').textContent = t(isClient() ? 'next.wait' : last ? 'next.rank' : 'next.round');
  }

  $('log').innerHTML = g.log.slice(-4).reverse().map(l => `<li>${esc(logText(l))}</li>`).join('');
  const waiting = S.queue.filter(i => !inMatch(i) && S.players[i] && !S.players[i].off).map(pn);
  $('queue').hidden = !waiting.length;
  $('queue').textContent = t('queue', {list: waiting.join(', ')});
  // abandonner : sur le même écran, le joueur qui a l'appareil ; en ligne, chacun des deux joueurs
  $('resign').hidden = !!g.over || pz >= 0 || (online() ? !inMatch(me()) : !!g.cover || !activeSide() || isBot(activeSide()));

  $('scores').innerHTML = S.players.map((p, i) => {
    const s = colorOf(i);
    const cls = 'chip' + (!g.over && g.phase === 'fire' && i === curP() ? ' now' : '') + (s ? '' : ' out') + (p.off ? ' out' : '');
    const tags = [online() && i === me() ? t('tag.you') : '', p.off ? t('tag.off') : ''].filter(Boolean).join(' · ');
    return `<div class="${cls}"><b>${esc(pName(p))}</b><span>${esc(pts(p.score))}</span>${tags ? `<em>${esc(tags)}</em>` : ''}</div>`;
  }).join('');
}

function boom(l) {
  const el = $('boom');
  el.innerHTML = `<span class="sr">${esc(t('say', {p: pn(sideP(l.s)), at: at(l.r, l.c), r: l.res}))}</span><b aria-hidden="true">${esc(t('boom.' + l.res))}</b>`;
  el.className = '';
  void el.offsetWidth; // relance l'animation même si la précédente n'est pas finie
  el.className = 'show r' + l.res;
  clearTimeout(boomT);
  boomT = setTimeout(() => { el.className = ''; }, 800);
}

function renderEnd() {
  const list = [...S.players].sort((a, b) => b.score - a.score);
  const max = Math.max(1, list[0].score);
  const top = list.filter(p => p.score === list[0].score);
  const vsBot = S.players.some(p => p.bot);
  if (top.length > 1) $('endTitle').innerHTML = th('end.tie', {_list: top.map(p => `<span class="hl">${esc(pName(p))}</span>`).join(esc(t('and')))});
  else if (vsBot) $('endTitle').innerHTML = top[0].bot ? esc(t('end.botWins')) : t('end.youWin');
  else $('endTitle').innerHTML = th('end.wins', {name: pName(top[0])});
  let pos = 0, prev = null;
  $('rank').innerHTML = list.map((p, i) => {
    if (p.score !== prev) { pos = i + 1; prev = p.score; }
    return `<div class="rk"><span class="pos">${pos}.</span><div class="bar"><i style="width:${Math.max(6, p.score / max * 100)}%"></i><span>${esc(pName(p))}</span></div><span class="pts">${esc(pts(p.score))}</span></div>`;
  }).join('');
  $('again').hidden = $('newgame').hidden = isClient();
  $('newgame').textContent = t(online() ? 'lobby' : 'newgame');
  $('endWait').textContent = isClient() ? t('endWait') : '';
}

/* ---------- placement de la flotte (sur l'appareil du joueur) ---------- */
// un nouveau brouillon à chaque manche ; on repart de la flotte déjà envoyée si on revient la modifier
function syncDraft(es) {
  if (!es) return;
  const key = S.gid + ':' + S.round + ':' + es;
  if (draftKey === key && draft) return;
  draftKey = key;
  const f = S.g.fleets[es];
  draft = Array.isArray(f) && f.every(Boolean) ? f.map(x => ({len: x.len, r: x.r, c: x.c, dir: x.dir, hits: 0})) : FLEET.map(() => null);
  sel = draft.findIndex(x => !x);
  if (sel < 0) sel = null;
  placeErr = ''; hover = null; drag = down = null;
}
// pose le bateau k (ramené dans la grille) si la place est libre
function put(k, s) {
  const o = E.clamp({len: FLEET[k], r: s.r, c: s.c, dir: s.dir, hits: 0});
  if (E.fits(draft, k, o, nt())) { draft[k] = o; placeErr = ''; return true; }
  placeErr = nt() && E.fits(draft, k, o, false) ? 'pl.noTouch' : 'pl.noRoom';
  return false;
}
function nextFree(from) {
  for (let d = 1; d <= FLEET.length; d++) { const k = (from + d) % FLEET.length; if (!draft[k]) return k; }
  return null;
}
// toucher une case : prendre le bateau qui s'y trouve (le tourner s'il est déjà pris), ou y poser le bateau choisi
function tapCell(r, c) {
  const k = E.shipAt(draft, r, c);
  if (k >= 0) {
    if (sel === k) return rotate();
    sel = k; placeErr = '';
    return render();
  }
  if (sel == null) { placeErr = 'pl.pick'; return render(); }
  const cur = draft[sel];
  if (put(sel, {r, c, dir: cur ? cur.dir : pdir}) && !cur) sel = nextFree(sel);
  render();
}
// tourner : autour de la première case, ou décalé pour la garder si la place manque
function rotate() {
  if (sel == null) return;
  const s = draft[sel];
  if (!s) { pdir = pdir === 'h' ? 'v' : 'h'; return render(); }
  const dir = s.dir === 'h' ? 'v' : 'h';
  let ok = false;
  for (let d = 0; d < s.len && !ok; d++) {
    const o = E.clamp({...s, dir, r: dir === 'v' ? s.r - d : s.r, c: dir === 'h' ? s.c - d : s.c});
    if (E.fits(draft, sel, o, nt())) { draft[sel] = o; ok = true; }
  }
  if (ok) placeErr = ''; else put(sel, {...s, dir});
  render();
}
// aperçu du bateau en cours de déplacement, ou du bateau choisi sous la souris (ou le viseur du clavier)
function ghostShip() {
  if (drag && drag.pos) return {...drag.pos, bad: !E.fits(draft, drag.k, drag.pos, nt())};
  if (sel == null || !hover) return null;
  const cur = draft[sel];
  if (cur && E.shipAt(draft, hover[0], hover[1]) === sel) return null;
  if (E.shipAt(draft, hover[0], hover[1]) >= 0) return null;
  const o = E.clamp({len: FLEET[sel], r: hover[0], c: hover[1], dir: cur ? cur.dir : pdir, hits: 0});
  return {...o, bad: !E.fits(draft, sel, o, nt())};
}
function sendFleet() {
  if (!editSide() || draft.some(x => !x) || !E.validFleet(draft, nt())) return;
  hover = null;
  act({k: 'fleet', ships: draft.map(x => ({len: x.len, r: x.r, c: x.c, dir: x.dir}))});
}

/* ---------- journal de la partie ----------
   k : round (début de manche), move, win, pts, sys ; m : texte à traduire (j.m) ; v : ses valeurs */
function jr(k, m, v = {}) {
  if (!Array.isArray(S.journal)) S.journal = [];
  S.journal.push({r: S.round + 1, k, m, v, at: Date.now()});
  if (S.journal.length > 1500) S.journal.shift();
}
const deltaList = d => Object.entries(d).filter(([, v]) => v).sort((a, b) => b[1] - a[1]).map(([i, v]) => [+i, v]);

/* ---------- règles du jeu (exécutées par l'hôte, ou sur le même écran) ---------- */
function startGame() {
  S.players = S.players.filter(p => !p.bot);
  if (!online() && S.players.length === 1) S.players.push({name: 'Ordinateur', bot: true, score: 0});
  if (S.players.length < 2) return;
  S.players.forEach(p => p.score = 0);
  S.round = 0; S.prev = null; S.g = null; S.gid = Date.now();
  S.queue = S.players.map((_, i) => i);
  S.journal = [];
  const bot = S.players.some(p => p.bot);
  jr('sys', 'start', {ps: S.players.map((_, i) => i), lvl: bot ? S.settings.level : 0, n: totalRounds(), nt: nt() ? 1 : 0, rp: S.settings.replay ? 1 : 0});
  if (!online()) try { localStorage.setItem(KEY + 'names', JSON.stringify(S.players.filter(p => !p.bot).map(p => p.name))); } catch (e) {}
  beginRound();
}

// les deux premiers joueurs connectés de la file ; celui qui n'a pas commencé la dernière fois commence
function pickPair() {
  const q = S.queue.filter(i => S.players[i] && !S.players[i].off);
  if (q.length < 2) return null;
  const [x, y] = q, prev = S.prev;
  if (!prev) return [x, y];
  const was = i => i === prev.a || i === prev.b;
  if (was(x) && was(y)) return x === prev.a ? [y, x] : [x, y];
  return was(x) ? [y, x] : [x, y]; // le nouveau venu commence
}

function beginRound() {
  const pair = pickPair();
  if (!pair) return endGame(true);
  S.g = {a: pair[0], b: pair[1], phase: 'place', ready: {1: false, 2: false}, fleets: {1: null, 2: null}, shots: {1: [], 2: []}, sunk: {1: [], 2: []},
    turn: 1, n: 0, last: null, over: null, winner: 0, forfeit: '', delta: {}, log: [], cover: 0, why: ''};
  S.prev = {a: pair[0], b: pair[1]};
  S.screen = 'play';
  typed = '';
  jr('round', 'round', {r: S.round + 1, a: pair[0], b: pair[1]});
  // l'ordinateur place sa flotte tout de suite, au hasard
  for (const s of [1, 2]) if (isBot(s)) { S.g.fleets[s] = E.randomFleet(nt()); S.g.ready[s] = true; }
  if (humans2() && S.settings.screen !== false) { S.g.cover = 3; S.g.why = 'start'; }
}

function setFleet(s, ships) {
  const g = S.g;
  g.fleets[s] = ships.map(x => ({len: x.len, r: x.r, c: x.c, dir: x.dir, hits: 0}));
  g.ready[s] = true;
  jr('sys', 'placed', {p: sideP(s)});
  if (g.ready[1] && g.ready[2]) {
    g.phase = 'fire'; g.turn = 1; g.cover = 0; g.why = '';
    jr('sys', 'fire', {p: g.a});
  } else if (humans2() && S.settings.screen !== false) { g.cover = s; g.why = 'placed'; }
}

// un tir du camp dont c'est le tour ; false si la case était déjà visée
function fireAt(r, c) {
  const g = S.g, s = g.turn, o = 3 - s, p = sideP(s);
  if (g.shots[s].some(([y, x]) => y === r && x === c)) return false;
  const f = g.fleets[o] || [], k = E.shipAt(f, r, c);
  let res = 0;
  if (k >= 0) {
    f[k].hits = Math.min(f[k].len, (f[k].hits || 0) + 1);
    res = f[k].hits >= f[k].len ? 2 : 1;
    if (res === 2) g.sunk[o].push(k);
  }
  g.shots[s].push([r, c, res]); g.n++;
  // le numéro du bateau n'est donné que s'il est coulé (sinon il trahirait sa longueur)
  g.last = {s, r, c, res, k: res === 2 ? k : -1};
  g.log.push({m: 'shot', v: {p, at: at(r, c), r: res}});
  jr('move', 'shot', {p, at: at(r, c), r: res, sh: res === 2 ? k : -1});
  if (g.sunk[o].length >= FLEET.length) { finish(s, ''); return true; }
  if (!(res && S.settings.replay)) {
    g.turn = o;
    if (humans2()) { g.cover = s; g.why = 'shot'; }
  }
  return true;
}

function addPts(i, p) { S.players[i].score += p; S.g.delta[i] = (S.g.delta[i] || 0) + p; }

// s : camp gagnant ; forfeit : '', 'abandon' ou 'depart'
function finish(s, forfeit) {
  const g = S.g;
  g.over = 'win'; g.winner = s; g.forfeit = forfeit; g.cover = 0; g.why = '';
  const w = sideP(s), l = sideP(3 - s);
  addPts(w, 3);
  if (forfeit === 'abandon') jr('win', 'resign', {w, l});
  else if (forfeit === 'depart') jr('win', 'left', {w, l});
  else jr('win', 'win', {w, l, n: g.shots[s].length});
  g.log.push({m: 'win', v: {p: w}});
  if (g.n) jr('sys', 'acc', {a: g.a, ah: hits(1), an: g.shots[1].length, b: g.b, bh: hits(2), bn: g.shots[2].length});
  // le gagnant reste en tête de file, le perdant passe derrière
  S.queue = [w, ...S.queue.filter(i => i !== w && i !== l), l];
  const d = deltaList(g.delta);
  if (d.length) jr('pts', 'pts', {d});
}

function endGame(why) {
  S.screen = 'end';
  const rank = S.players.map((p, i) => [i, p.score]).sort((a, b) => b[1] - a[1]);
  jr('sys', 'end', {why: why ? 1 : 0, rank});
}

function nextRound() {
  if (S.round + 1 >= totalRounds()) return endGame(false);
  S.round++;
  S.g = null;
  beginRound();
  if (S.screen === 'end') S.round--; // l'arrêt anticipé appartient à la dernière manche jouée
}

// une flotte reçue d'un joueur : seulement des nombres et des sens, tout le reste est recalculé
function cleanShips(a) {
  if (!Array.isArray(a) || a.length !== FLEET.length) return null;
  return a.map(x => x && typeof x === 'object' ? {len: num(x.len), r: num(x.r, -1), c: num(x.c, -1), dir: x.dir === 'v' ? 'v' : x.dir === 'h' ? 'h' : '', hits: 0} : null);
}

// Toute action de jeu passe par ici. actor = index du joueur qui agit (null sur le même écran).
// Une action refusée ne change rien et n'envoie rien (return) : un invité ne peut pas faire renvoyer l'état à tous en boucle.
function apply(a, actor) {
  const free = actor == null, g = S.g;
  const playing = S.screen === 'play' && g && !g.over && pausedBy() < 0;
  const mine = free ? 0 : colorOf(actor);
  switch (a && a.k) {
    case 'fleet': {
      // l'hôte vérifie entièrement la flotte : longueurs, grille, chevauchements, contacts
      if (!playing || g.phase !== 'place') return;
      const s = free ? editSide() : mine;
      if (!s || g.ready[s] || isBot(s)) return;
      const ships = cleanShips(a.ships);
      if (!ships || !E.validFleet(ships, nt())) return;
      setFleet(s, ships);
      break;
    }
    case 'unready': {
      // revenir au placement, tant que l'autre n'est pas prêt (en ligne seulement)
      if (!playing || g.phase !== 'place' || free || !mine || !g.ready[mine] || g.ready[3 - mine]) return;
      g.ready[mine] = false;
      jr('sys', 'unready', {p: actor});
      break;
    }
    case 'fire': {
      if (!playing || g.phase !== 'fire') return;
      if (free ? isBot(g.turn) || !!g.cover : actor !== curP()) return;
      const r = Math.trunc(+a.r), c = Math.trunc(+a.c);
      if (!(r >= 0 && r < N && c >= 0 && c < N)) return;
      if (!fireAt(r, c)) return;
      break;
    }
    case 'ready': {
      // fin de l'écran de passage (même écran seulement)
      if (!free || online() || !g || !g.cover) return;
      g.cover = 0; g.why = '';
      break;
    }
    case 'resign': {
      if (!playing) return;
      const who = free ? (g.cover || !activeSide() ? -1 : sideP(activeSide())) : actor;
      if (who < 0 || !inMatch(who) || S.players[who].bot) return;
      finish(who === g.a ? 2 : 1, 'abandon');
      break;
    }
    case 'forfeit': {
      // l'hôte attribue la victoire quand un joueur de la manche ne revient pas
      const pz = pausedBy();
      if (NET.role !== 'host' || actor !== 0 || pz < 0) return;
      finish(pz === g.a ? 2 : 1, 'depart');
      break;
    }
    case 'next': if (!(S.screen === 'play' && g && g.over && (free || actor === 0))) return; nextRound(); break;
    default: return;
  }
  commit();
}

// Une action venant de l'interface : sur le même écran ou chez l'hôte elle s'applique, chez un invité elle part à l'hôte.
function act(a) {
  if (isClient()) { try { NET.conn.send({t: 'act', a}); } catch (e) {} }
  else apply(a, online() ? me() : null);
}

// Enregistre, envoie à chaque invité sa propre copie de l'état, redessine.
function commit() {
  save();
  if (NET.role === 'host') for (const [c, i] of NET.conns) if (c.open) c.send({t: 'state', s: viewFor(i)});
  render();
}

/* Copie de l'état pour l'invité i. Le secret du jeu : les flottes.
   - un joueur de la manche reçoit sa flotte entière ; de l'autre, seulement les bateaux coulés ;
   - un spectateur ne reçoit aucune flotte, seulement les tirs et les bateaux coulés (sinon il pourrait souffler) ;
   - à la fin de la manche, tout le monde reçoit tout.
   L'hôte, lui, a les deux flottes en mémoire : c'est un jeu entre amis (voir README). */
function viewFor(i, st = S) {
  const s = JSON.parse(JSON.stringify(st));
  delete s.prev;
  for (const p of s.players) delete p.key; // la clé d'appareil de chacun reste chez l'hôte
  const g = s.g;
  if (g) {
    g.cover = 0; g.why = '';
    if (!g.over) {
      const mine = i === g.a ? 1 : i === g.b ? 2 : 0;
      for (const k of [1, 2]) {
        if (k === mine) continue;
        const f = g.fleets && g.fleets[k], sunk = (g.sunk && g.sunk[k]) || [];
        g.fleets[k] = Array.isArray(f) ? f.map((x, j) => sunk.includes(j) ? x : null) : null;
      }
    }
  }
  return s;
}

/* ---------- l'ordinateur (seulement sur le même écran) ---------- */
function maybeBot() {
  const g = S.g;
  if (online() || S.screen !== 'play' || !g || g.over || g.phase !== 'fire' || !isBot(g.turn)) return;
  const key = S.gid + ':' + S.round + ':' + g.n;
  if (botKey === key) return;
  botKey = key;
  clearTimeout(botT);
  botT = setTimeout(() => {
    if (S.g !== g || g.over || S.gid + ':' + S.round + ':' + g.n !== key || !isBot(g.turn)) return;
    const s = g.turn, o = 3 - s;
    const [r, c] = E.aiShot(S.settings.level, g.shots[s], g.sunk[o].map(k => g.fleets[o][k]), nt());
    if (fireAt(r, c)) commit();
  }, 750);
}
function stopBot() { clearTimeout(botT); botKey = ''; }

/* ---------- écran de passage après un tir (même écran) ----------
   Le tireur voit d'abord le résultat de son tir, puis l'écran de passage cache tout.
   Sans écran de passage (réglage), la vue passe toute seule à l'autre joueur. */
function coverTick() {
  const g = S.g;
  if (online() || S.screen !== 'play' || !g || !g.cover || g.why !== 'shot' || g.over) return;
  const key = S.round + ':' + g.n;
  if (coverKey === key) return;
  coverKey = key;
  clearTimeout(coverT);
  coverT = setTimeout(() => {
    if (S.g !== g || !g.cover || S.round + ':' + g.n !== key) return;
    if (S.settings.screen !== false) { coverOk = key; render(); }
    else act({k: 'ready'});
  }, 1300);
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
// key : texte à traduire (gardé pour pouvoir changer de langue), '' pour effacer
function status(key, v, ok) {
  lastStatus = key ? [key, v, ok] : null;
  $('ostatus').textContent = key ? t(key, v) : '';
  $('ostatus').classList.toggle('ok', !!ok);
}
function notice(title, sub) { $('nTitle').textContent = t(title); $('nSub').textContent = sub ? t(sub) : ''; $('notice').hidden = false; $('nOk').focus(); }

async function createRoom() {
  const name = cleanName($('oname').value);
  if (!name) { status('st.name'); $('oname').focus(); return; }
  remember(name);
  status('st.creating', {}, true);
  try { await loadPeer(); } catch (e) { status('st.lib'); return; }
  const code = genCode();
  const peer = new Peer(PREFIX + code);
  peer.on('open', () => {
    stopBot();
    NET = {role: 'host', peer, code, me: 0, conns: new Map()};
    CHAT = []; unread = 0;
    const keep = S.settings;
    S = fresh();
    S.settings = {...keep};
    S.online = true;
    S.players = [{name, score: 0}];
    status('');
    commit();
  });
  peer.on('connection', hostConn);
  peer.on('disconnected', () => { if (!peer.destroyed) peer.reconnect(); });
  peer.on('error', e => {
    if (e.type === 'unavailable-id') { peer.destroy(); createRoom(); return; }
    if (NET.role !== 'host') { status('st.net', {type: e.type}); peer.destroy(); }
  });
}

function hostConn(conn) {
  const refuse = code => { conn.send({t: 'err', code}); setTimeout(() => conn.close(), 500); };
  conn.on('data', m => {
    if (!m || typeof m !== 'object') return;
    if (m.t === 'hello') {
      if (NET.conns.has(conn)) return; // déjà accueilli : pas de deuxième place pour la même connexion
      const name = cleanName(m.name), key = /^[0-9a-f]{32}$/.test(m.key) ? m.key : '';
      if (!name) return conn.close();
      let i = S.players.findIndex(p => p.name.toLowerCase() === name.toLowerCase());
      if (i >= 0) {
        const p = S.players[i], same = !!key && p.key === key;
        if (!p.off && !same) return refuse('nameTaken');
        // en pleine manche, la place d'un joueur (et sa flotte secrète) ne se reprend que depuis son appareil :
        // sinon l'adversaire ou un spectateur pourrait prendre son prénom pendant son absence et voir sa flotte
        if (!same && S.screen === 'play' && inMatch(i) && !S.g.over) return refuse('locked');
        // même appareil mais l'ancienne connexion n'est pas encore tombée (réseau coupé) : la nouvelle la remplace
        for (const [c, j] of NET.conns) if (j === i) { NET.conns.delete(c); try { c.close(); } catch (e) {} }
        p.off = false; // retour d'un joueur déconnecté : il retrouve son score, sa place et sa flotte
        if (key) p.key = key;
        conn.back = true;
      } else {
        if (S.players.length >= 10) return refuse('full');
        S.players.push({name, score: 0, key});
        i = S.players.length - 1;
        if (S.screen !== 'setup') S.queue.push(i); // il entrera en jeu à son tour
      }
      NET.conns.set(conn, i);
      conn.pName = S.players[i].name;
      conn.send({t: 'welcome', me: i, code: NET.code});
      conn.send({t: 'history', list: CHAT.slice(-50)});
      if (S.screen !== 'setup') jr('sys', conn.back ? 'back' : 'joined', {p: i});
      commit();
      sysChat(conn.back ? 'back' : 'joined', S.players[i].name);
    } else if (m.t === 'act') {
      const i = NET.conns.get(conn), now = Date.now();
      if (i == null) return;
      conn.actT = (conn.actT || []).filter(x => now - x < 5000);
      if (conn.actT.length >= 40) return; // anti-rafale : 40 actions max par tranche de 5 s
      conn.actT.push(now);
      apply(m.a, i);
    } else if (m.t === 'chat') {
      const i = NET.conns.get(conn), now = Date.now();
      if (i == null) return;
      conn.chatT = (conn.chatT || []).filter(x => now - x < 5000);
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
      jr('sys', 'off', {p: i, paused: S.screen === 'play' && S.g && !S.g.over && inMatch(i) ? 1 : 0});
    }
    commit();
    if (gone) sysChat('left', gone);
  };
  conn.on('close', drop);
  conn.on('error', drop);
}

/* ---------- un invité ne fait pas confiance à ce que l'hôte envoie ----------
   Tout est revérifié (types, bornes, cases de la grille, numéros de joueurs) avant affichage :
   un hôte au jeu modifié ne peut ni injecter de code ni faire planter la page des invités.
   Les flottes peuvent être absentes ou partielles (celles des autres sont cachées). */
const num = (v, d = 0) => Number.isFinite(+v) ? Math.trunc(+v) : d;
const str = (v, n) => String(v ?? '').slice(0, n);
const code = (v, n = 12) => str(v, n).replace(/[^a-z]/g, '');
function cleanMsg(m) {
  if (!m || typeof m !== 'object') return null;
  if (m.from == null && m.m) {
    const k = code(m.m);
    return k ? {from: null, m: k, v: {name: cleanName(m.v && m.v.name)}, at: num(m.at)} : null;
  }
  const text = str(m.text, 220);
  return text ? {from: m.from == null ? null : str(m.from, 16), text, at: num(m.at)} : null;
}
// valeurs d'une entrée de journal : nombres, petits textes, listes de nombres ou de paires
function cleanVars(v) {
  const o = {};
  if (!v || typeof v !== 'object') return o;
  for (const [k, x] of Object.entries(v).slice(0, 10)) {
    if (!/^[a-z]{1,6}$/.test(k)) continue;
    if (typeof x === 'number') o[k] = num(x);
    else if (typeof x === 'string') o[k] = str(x, 12).replace(/[^a-z0-9]/gi, '');
    else if (Array.isArray(x)) o[k] = x.slice(0, 10).map(y => Array.isArray(y) ? [num(y[0], -1), num(y[1])] : num(y, -1));
  }
  return o;
}
const inN = v => v >= 0 && v < N;
function cleanShip(x, k) {
  if (!x || typeof x !== 'object') return null;
  const s = {len: FLEET[k], r: num(x.r, -1), c: num(x.c, -1), dir: x.dir === 'v' ? 'v' : 'h', hits: Math.min(Math.max(0, num(x.hits)), FLEET[k])};
  return E.inGrid(s) ? s : null;
}
function cleanState(s) {
  if (!s || typeof s !== 'object' || !Array.isArray(s.players)) return null;
  const players = s.players.slice(0, 10).map(p => ({name: cleanName(p && p.name) || '?', score: num(p && p.score), off: !!(p && p.off)}));
  if (!players.length) return null;
  const pi = v => { const i = num(v, -1); return i >= 0 && i < players.length ? i : -1; };
  const side = v => num(v) === 2 ? 2 : 1;
  const set = s.settings || {};
  const settings = {laps: [1, 2, 3, 4].includes(+set.laps) ? +set.laps : 2, level: [1, 2, 3].includes(+set.level) ? +set.level : 2,
    noTouch: !!set.noTouch, replay: !!set.replay, screen: set.screen !== false};
  const screen = ['setup', 'play', 'end'].includes(s.screen) ? s.screen : 'setup';
  let g = null;
  if (s.g && typeof s.g === 'object') {
    const G = s.g, a = pi(G.a), b = pi(G.b);
    const per = (o, f) => { const x = o && typeof o === 'object' ? o : {}; return {1: f(x[1]), 2: f(x[2])}; };
    if (a >= 0 && b >= 0 && a !== b) {
      const fleets = per(G.fleets, f => Array.isArray(f) ? FLEET.map((_, k) => cleanShip(f[k], k)) : null);
      const shots = per(G.shots, l => (Array.isArray(l) ? l : []).slice(0, N * N)
        .map(p => Array.isArray(p) && inN(num(p[0], -1)) && inN(num(p[1], -1)) ? [num(p[0]), num(p[1]), [1, 2].includes(num(p[2])) ? num(p[2]) : 0] : null).filter(Boolean));
      const sunk = per(G.sunk, l => [...new Set((Array.isArray(l) ? l : []).slice(0, FLEET.length).map(k => num(k, -1)).filter(k => k >= 0 && k < FLEET.length))]);
      const L = G.last && typeof G.last === 'object' ? G.last : null;
      const last = L && inN(num(L.r, -1)) && inN(num(L.c, -1)) ? {s: side(L.s), r: num(L.r), c: num(L.c), res: [1, 2].includes(num(L.res)) ? num(L.res) : 0, k: num(L.k, -1)} : null;
      if (last && !(last.k >= 0 && last.k < FLEET.length)) last.k = -1;
      const delta = {};
      for (const [k, v] of Object.entries(G.delta && typeof G.delta === 'object' ? G.delta : {})) { const i = pi(k); if (i >= 0) delta[i] = num(v); }
      const over = G.over === 'win' ? 'win' : null;
      g = {a, b, phase: G.phase === 'fire' ? 'fire' : 'place', ready: {1: !!(G.ready && G.ready[1]), 2: !!(G.ready && G.ready[2])}, fleets, shots, sunk,
        turn: side(G.turn), n: Math.min(Math.max(0, num(G.n)), 2 * N * N), last, over, winner: over ? side(G.winner) : 0,
        forfeit: ['abandon', 'depart'].includes(G.forfeit) ? G.forfeit : '', delta,
        log: (Array.isArray(G.log) ? G.log : []).slice(-10).map(l => l && typeof l === 'object' ? {m: code(l.m), v: cleanVars(l.v)} : null).filter(l => l && l.m),
        cover: 0, why: ''};
    }
  }
  if (screen === 'play' && !g) return null;
  const queue = [...new Set((Array.isArray(s.queue) ? s.queue : []).slice(0, 10).map(pi).filter(i => i >= 0))];
  const journal = (Array.isArray(s.journal) ? s.journal : []).slice(-1500)
    .map(e => e && typeof e === 'object' ? {r: num(e.r), k: code(e.k, 10), m: code(e.m), v: cleanVars(e.v), at: num(e.at)} : null).filter(e => e && e.m);
  return {screen, online: true, gid: num(s.gid), players, settings, round: Math.min(Math.max(0, num(s.round)), 1000), queue, prev: null, g, journal};
}

// clé de cet appareil, envoyée à l'hôte avec le prénom : elle seule permet de reprendre sa place en pleine manche
let devK = '';
function devKey() {
  if (devK) return devK;
  try { devK = localStorage.getItem(KEY + 'key') || ''; } catch (e) {}
  if (!/^[0-9a-f]{32}$/.test(devK)) {
    devK = Array.from(crypto.getRandomValues(new Uint8Array(16)), x => x.toString(16).padStart(2, '0')).join('');
    try { localStorage.setItem(KEY + 'key', devK); } catch (e) {}
  }
  return devK;
}

async function joinRoom(codeArg) {
  const name = cleanName($('oname').value);
  const rc = String(codeArg || $('ocode').value).trim().toUpperCase();
  if (!name) { status('st.name'); $('oname').focus(); return; }
  if (!/^[A-Z0-9]{5}$/.test(rc)) { status('st.code5'); $('ocode').focus(); return; }
  remember(name);
  status('st.connecting', {code: rc}, true);
  try { await loadPeer(); } catch (e) { status('st.lib'); return; }
  const peer = new Peer();
  let welcomed = false;
  const timer = setTimeout(() => { if (!welcomed) { status('st.noAnswer', {code: rc}); peer.destroy(); } }, 15000);
  peer.on('open', () => {
    const conn = peer.connect(PREFIX + rc, {reliable: true});
    conn.on('open', () => conn.send({t: 'hello', name, key: devKey()}));
    conn.on('data', m => {
      if (!m || typeof m !== 'object') return;
      if (m.t === 'welcome') {
        const me = Math.trunc(+m.me);
        if (!(me >= 0 && me < 10)) return;
        if (!welcomed) { welcomed = true; clearTimeout(timer); stopBot(); NET = {role: 'client', peer, conn, code: rc, me}; status(''); }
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
        status(['nameTaken', 'full', 'locked'].includes(m.code) ? 'err.' + m.code : 'st.refused');
        welcomed = false;
        peer.destroy();
      }
    });
    conn.on('close', () => {
      if (NET.role === 'client' && NET.conn === conn) { leave(); notice('lost.t', 'lost.s'); }
    });
  });
  peer.on('error', e => {
    clearTimeout(timer);
    if (NET.role === 'client') return;
    if (e.type === 'peer-unavailable') status('st.notFound', {code: rc});
    else status('st.net', {type: e.type});
    peer.destroy();
  });
}

/* ---------- affichage du journal ---------- */
const hhmm = at => new Date(at || 0).toLocaleTimeString(I18N.lang === 'fr' ? 'fr-FR' : 'en-GB', {hour: '2-digit', minute: '2-digit'});
function renderJournal() {
  const list = S.journal || [];
  $('jList').innerHTML = list.map(e => `<li class="j-${esc(e.k)}"><time>${hhmm(e.at)}</time><span>${esc(jText(e))}</span></li>`).join('')
    || `<li class="j-sys"><span>${esc(t('jEmpty'))}</span></li>`;
  $('jCount').textContent = list.length ? t('jCount', {n: list.length}) : '';
  $('jList').scrollTop = $('jList').scrollHeight;
}
function journalText() {
  return t('jHead') + '\n' + (S.journal || []).map(e => `[${hhmm(e.at)}] ${e.k === 'round' ? '\n== ' + jText(e) + ' ==' : jText(e)}`).join('\n');
}
function openJournal() { $('journal').hidden = false; renderJournal(); $('jClose').focus(); }

/* ---------- discussion (en ligne seulement ; l'hôte relaie tous les messages) ---------- */
let CHAT = [], unread = 0, chatOpen = false, peekT = 0, wasMyTurn = false;
const myName = () => (S.players[me()] || {}).name;
// un message est en cours d'écriture
const typing = () => document.activeElement === $('chatInput') || !!$('chatInput').value.trim();
// une touche qui va dans un champ de texte (ou la discussion, ou une saisie en cours au clavier du téléphone) ne joue pas
function typingIn(e) {
  if (e.isComposing || e.keyCode === 229) return true;
  return [e.target, document.activeElement].some(x => x && x.closest
    && (x.closest('#chat') || /^(INPUT|TEXTAREA|SELECT)$/.test(x.tagName) || x.isContentEditable));
}

function broadcastChat(m) {
  for (const [c] of NET.conns) if (c.open) c.send({t: 'chat', m});
  pushChat(m);
}
function hostChat(i, text) {
  const tx = String(text || '').replace(/\s+/g, ' ').trim().slice(0, 200);
  if (!tx || !S.players[i]) return;
  broadcastChat({from: S.players[i].name, text: tx, at: Date.now()});
}
// message système : un code (joined, back, left) traduit chez chacun
function sysChat(m, name) { if (NET.role === 'host') broadcastChat({from: null, m, v: {name}, at: Date.now()}); }
const msgText = m => m.from == null && m.m ? t('chat.' + m.m, m.v || {}) : m.text;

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
    const tm = hhmm(m.at);
    if (!m.from) return `<li class="sys">${esc(msgText(m))} · ${tm}</li>`;
    const cls = [m.from === mine ? 'mine' : '', onlyEmoji(m.text) ? 'emo' : ''].filter(Boolean).join(' ');
    return `<li class="${cls}"><b>${esc(m.from)} <span>${tm}</span></b>${esc(m.text)}</li>`;
  }).join('') || `<li class="sys">${esc(t('chat.empty'))}</li>`;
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
  '👍','👎','👏','🙌','🤝','🙏','💪','👀','🤞','✌️','👋','😜','❤️','💔','💋','🔥','✨','💯','🎉','🏆','🥇','🍀','💀','🤡','👻','🙈','🎯','❓','⏳','⚓','🚢','💥','🌊'];
// smileys texte convertis à l'envoi (seulement s'ils sont isolés : « :) », pas « http://x:) »)
const SMILEYS = [[":'(", '😢'], [':-)', '🙂'], [':)', '🙂'], [':-D', '😄'], [':D', '😄'], ['xD', '😆'], ['XD', '😆'], [';-)', '😉'], [';)', '😉'],
  [':-P', '😛'], [':P', '😛'], [':p', '😛'], [':-(', '🙁'], [':(', '🙁'], [':o', '😮'], [':O', '😮'], [':*', '😘'], ['<3', '❤️'], ['</3', '💔'], ['^^', '😊'], ['B-)', '😎'], [":'D", '😂']];
function smileys(tx) {
  for (const [a, e] of SMILEYS) tx = tx.split(' ').map(w => w === a ? e : w).join(' ');
  return tx;
}
const onlyEmoji = tx => !/[\p{L}\p{N}]/u.test(tx) && /\p{Extended_Pictographic}/u.test(tx) && [...tx.replace(/\s/g, '')].length <= 16;
function emoPick(open) {
  const pop = $('emoPop');
  if (open && !pop.childElementCount) pop.innerHTML = EMOJIS.map(e => `<button type="button" data-e="${e}" aria-label="${e}">${e}</button>`).join('');
  pop.hidden = !open;
  $('emoBtn').setAttribute('aria-expanded', open);
}
function insertEmoji(e) {
  const i = $('chatInput');
  if (i.value.length + e.length > 200) return;
  const a = i.selectionStart ?? i.value.length, b = i.selectionEnd ?? a;
  i.setRangeText(e, a, b, 'end');
  // sur téléphone, ne pas rouvrir le clavier à chaque émoji
  if (!(window.matchMedia && matchMedia('(pointer: coarse)').matches)) i.focus();
}
function sendChat() {
  const tx = smileys($('chatInput').value.trim());
  if (!tx || !online()) return;
  $('chatInput').value = '';
  emoPick(false);
  if (isClient()) { try { NET.conn.send({t: 'chat', text: tx}); } catch (e) {} }
  else hostChat(me(), tx);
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

function remember(name) { try { localStorage.setItem(KEY + 'me', name); } catch (e) {} }
function freshWithNames() {
  const s = fresh();
  try {
    const st = JSON.parse(localStorage.getItem(KEY + 'state'));
    if (st && st.settings) s.settings = {...s.settings, ...st.settings};
  } catch (e) {}
  try { (JSON.parse(localStorage.getItem(KEY + 'names')) || []).map(cleanName).filter(Boolean).slice(0, 10).forEach(name => s.players.push({name, score: 0})); } catch (e) {}
  return s;
}

// retour au salon : on retire l'ordinateur et les joueurs partis, et on remet les scores à zéro
function toLobby() {
  stopBot();
  S.screen = 'setup'; S.g = null; S.round = 0; S.prev = null; S.queue = [];
  S.players = S.players.filter(p => !p.bot && !p.off);
  if (NET.role === 'host') {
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
}

/* ---------- interface ---------- */
function addPlayer() {
  const name = cleanName($('pname').value);
  $('perr').textContent = '';
  if (!name) return;
  if (S.players.length >= 10) { $('perr').textContent = t('e.max'); return; }
  if (S.players.some(p => p.name.toLowerCase() === name.toLowerCase())) { $('perr').textContent = t('e.taken'); return; }
  if (['ordinateur', 'computer'].includes(name.toLowerCase())) { $('perr').textContent = t('e.reserved'); return; }
  S.players.push({name, score: 0});
  $('pname').value = '';
  $('pname').focus();
  commit();
}

function switchLang() {
  I18N.set(I18N.other);
  if (lastStatus) status(...lastStatus);
  $('perr').textContent = '';
  render();
  renderChat();
}

// case sous le pointeur (ou null hors de la grille)
function cellAt(key, e) {
  const b = $('grid' + key).svg.getBoundingClientRect();
  const c = Math.floor((e.clientX - b.left) / b.width * N), r = Math.floor((e.clientY - b.top) / b.height * N);
  return inN(r) && inN(c) ? [r, c] : null;
}
const focusCell = key => { const [r, c] = aim[key], b = $('grid' + key).cells[r * N + c]; if (b && !b.disabled) b.focus(); };
function fire(r, c) {
  const g = S.g;
  if (!myTurn() || g.shots[viewer()].some(([y, x]) => y === r && x === c)) return;
  typed = '';
  aim.R = [r, c];
  act({k: 'fire', r, c});
}

$('heroArt').innerHTML = heroSVG();
buildBoard('L');
buildBoard('R');
$('langBtn').addEventListener('click', switchLang);

// placement : toucher, faire glisser (souris ou doigt) ; le clavier passe par le clic (detail 0)
$('gridL').addEventListener('pointerdown', e => {
  if (!editSide() || e.button > 0) return;
  const p = cellAt('L', e);
  if (!p) return;
  e.preventDefault();
  const k = E.shipAt(draft, p[0], p[1]);
  down = {p, moved: false};
  drag = k >= 0 ? {k, dr: p[0] - draft[k].r, dc: p[1] - draft[k].c, pos: null} : null;
  try { $('gridL').setPointerCapture(e.pointerId); } catch (x) {}
});
$('gridL').addEventListener('pointermove', e => {
  if (!editSide()) return;
  const p = cellAt('L', e);
  if (down && drag) {
    if (p && (p[0] !== down.p[0] || p[1] !== down.p[1])) down.moved = true;
    if (down.moved && p) drag.pos = E.clamp({...draft[drag.k], r: p[0] - drag.dr, c: p[1] - drag.dc});
    renderPlay();
  } else if (!down && e.pointerType === 'mouse') {
    const same = hover && p && hover[0] === p[0] && hover[1] === p[1];
    if (!same) { hover = p; renderPlay(); }
  }
});
$('gridL').addEventListener('pointerup', e => {
  if (!down || !editSide()) { down = drag = null; return; }
  const d = down, dg = drag;
  down = drag = null;
  if (dg && d.moved && dg.pos) { put(dg.k, dg.pos); sel = dg.k; render(); }
  else tapCell(d.p[0], d.p[1]);
});
$('gridL').addEventListener('pointercancel', () => { down = drag = null; if (editSide()) renderPlay(); });
$('gridL').addEventListener('pointerleave', e => { if (e.pointerType === 'mouse' && hover && !down) { hover = null; if (editSide()) renderPlay(); } });
$('gridL').addEventListener('click', e => {
  const b = e.target.closest('.cell');
  if (!b || e.detail > 0 || !editSide()) return;
  aim.L = [+b.dataset.r, +b.dataset.c];
  tapCell(+b.dataset.r, +b.dataset.c);
});
$('fleetPal').addEventListener('click', e => {
  const b = e.target.closest('[data-k]');
  if (!b || !editSide()) return;
  sel = +b.dataset.k; placeErr = '';
  render();
});
$('rotateBtn').addEventListener('click', () => { if (editSide()) rotate(); });
$('randomBtn').addEventListener('click', () => {
  if (!editSide()) return;
  draft = E.randomFleet(nt()); sel = null; placeErr = '';
  render();
});
$('clearBtn').addEventListener('click', () => {
  if (!editSide()) return;
  draft = FLEET.map(() => null); sel = 0; placeErr = '';
  render();
});
$('readyBtn').addEventListener('click', sendFleet);
$('unreadyBtn').addEventListener('click', () => act({k: 'unready'}));

// tir : un vrai toucher ou clic commence sur la case visée. Sur téléphone, un « clic fantôme » peut tomber sur la grille
// quand le clavier se ferme (après « Envoyer » dans la discussion) : il est ignoré. Les clics au clavier (detail 0) restent acceptés.
let downCell = null, downAt = 0;
$('gridR').addEventListener('pointerdown', e => { const b = e.target.closest('.cell'); downCell = b ? b.dataset.r + ',' + b.dataset.c : null; downAt = Date.now(); });
$('gridR').addEventListener('click', e => {
  const b = e.target.closest('.cell');
  if (!b || b.disabled) return;
  if (e.detail > 0 && (downCell !== b.dataset.r + ',' + b.dataset.c || Date.now() - downAt > 3000)) return;
  downCell = null;
  fire(+b.dataset.r, +b.dataset.c);
});
$('hoGo').addEventListener('click', () => act({k: 'ready'}));

$('tabs').addEventListener('click', e => {
  const b = e.target.closest('.tab'); if (!b) return;
  tab = b.dataset.m; status(''); render();
  if (tab === 'online') loadPeer().catch(() => {}); // le module en ligne se charge pendant qu'on écrit son prénom
  if (tab === 'online' && !$('oname').value) $('oname').focus();
});
$('ocreate').addEventListener('click', createRoom);
$('ojoin').addEventListener('click', () => joinRoom());
$('ocode').addEventListener('keydown', e => { if (e.key === 'Enter') joinRoom(); });
$('oname').addEventListener('keydown', e => { if (e.key === 'Enter') ($('ocode').value ? joinRoom() : createRoom()); });
$('rcopy').addEventListener('click', async () => {
  try { await navigator.clipboard.writeText($('rlink').value); $('rcopy').textContent = t('linkCopied'); }
  catch (e) { $('rlink').select(); $('rcopy').textContent = t('copyCtrlC'); }
  setTimeout(() => { $('rcopy').textContent = t('copyLink'); }, 2500);
});
$('leaveRoom').addEventListener('click', leave);

$('padd').addEventListener('click', addPlayer);
$('pname').addEventListener('keydown', e => { if (e.key === 'Enter') addPlayer(); });
$('plist').addEventListener('click', e => {
  const b = e.target.closest('[data-rm]'); if (!b || online()) return;
  S.players.splice(+b.dataset.rm, 1); commit();
});
$('laps').addEventListener('change', e => { S.settings.laps = +e.target.value; commit(); });
$('level').addEventListener('change', e => { S.settings.level = +e.target.value; commit(); });
$('noTouch').addEventListener('change', e => { S.settings.noTouch = e.target.checked; commit(); });
$('replay').addEventListener('change', e => { S.settings.replay = e.target.checked; commit(); });
$('screenOpt').addEventListener('change', e => { S.settings.screen = e.target.checked; commit(); });
$('start').addEventListener('click', () => {
  if (isClient() || (online() ? S.players.length < 2 : !S.players.length)) return;
  startGame(); commit();
});

$('rNext').addEventListener('click', () => act({k: 'next'}));
$('resign').addEventListener('click', () => {
  const g = S.g, mineP = online() ? me() : sideP(activeSide()), other = mineP === g.a ? g.b : g.a;
  $('cfTitle').textContent = t('cf.resignT');
  $('cfSub').textContent = t('cf.resignS', {name: pn(other)});
  $('cfYes').textContent = t('cf.resign');
  $('confirm').dataset.what = 'resign';
  $('confirm').hidden = false; $('cfNo').focus();
});
$('forfeit').addEventListener('click', () => act({k: 'forfeit'}));

$('quit').addEventListener('click', () => {
  $('cfTitle').textContent = t(online() ? 'cf.quitRoom' : 'cf.quitGame');
  $('cfSub').textContent = t(NET.role === 'host' ? 'cf.host' : isClient() ? 'cf.client' : 'cf.local');
  $('cfYes').textContent = t('cf.quit');
  $('confirm').dataset.what = 'quit';
  $('confirm').hidden = false; $('cfNo').focus();
});
$('cfNo').addEventListener('click', () => { $('confirm').hidden = true; });
$('cfYes').addEventListener('click', () => {
  $('confirm').hidden = true;
  if ($('confirm').dataset.what === 'resign') return act({k: 'resign'});
  if (online()) return leave();
  toLobby();
});
$('nOk').addEventListener('click', () => { $('notice').hidden = true; });
$('again').addEventListener('click', () => { if (!isClient()) { startGame(); commit(); } });
$('newgame').addEventListener('click', () => { if (!isClient()) toLobby(); });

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
  $('jCopy').textContent = t(done ? 'jCopied' : 'jFail');
  setTimeout(() => { $('jCopy').textContent = t('jCopy'); }, 2500);
});
$('chatBtn').addEventListener('click', () => toggleChat(true));
$('chatPeek').addEventListener('click', () => toggleChat(true));
$('chatClose').addEventListener('click', () => toggleChat(false));
$('chatForm').addEventListener('submit', e => { e.preventDefault(); sendChat(); });
$('emoBtn').addEventListener('click', () => emoPick($('emoPop').hidden));
$('emoPop').addEventListener('click', e => { const b = e.target.closest('[data-e]'); if (b) insertEmoji(b.dataset.e); });
document.addEventListener('pointerdown', e => { if (!$('emoPop').hidden && !e.target.closest('#emoPop,#emoBtn')) emoPick(false); });

const ARROWS = {ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1]};
document.addEventListener('keydown', e => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.key === 'Escape' && !$('emoPop').hidden) { emoPick(false); $('chatInput').focus(); return; }
  if (e.key === 'Escape') {
    $('confirm').hidden = true; $('notice').hidden = true; $('journal').hidden = true; if (chatOpen) toggleChat(false);
    if (typed) { typed = ''; render(); }
    return;
  }
  if (S.screen !== 'play' || !$('confirm').hidden || !$('journal').hidden || !$('notice').hidden || typingIn(e)) return;
  const g = S.g;
  if (!$('handoff').hidden) { if (e.key === 'Enter' && !e.target.closest('button')) { act({k: 'ready'}); e.preventDefault(); } return; }
  if (g.over) { if (e.key === 'Enter' && !isClient() && !e.target.closest('button')) { act({k: 'next'}); e.preventDefault(); } return; }
  const mv = ARROWS[e.key];
  // placement : flèches, Entrée (pose ou prend), R (tourne), 1 à 5 (choisit un bateau)
  if (editSide()) {
    if (mv) {
      aim.L = [Math.max(0, Math.min(N - 1, aim.L[0] + mv[0])), Math.max(0, Math.min(N - 1, aim.L[1] + mv[1]))];
      hover = aim.L; render(); focusCell('L'); e.preventDefault(); return;
    }
    if (e.key === 'r' || e.key === 'R') { rotate(); e.preventDefault(); return; }
    const n = +e.key;
    if (n >= 1 && n <= FLEET.length) { sel = n - 1; placeErr = ''; render(); e.preventDefault(); return; }
    if ((e.key === 'Enter' || e.key === ' ') && !e.target.closest('button')) { tapCell(...aim.L); e.preventDefault(); }
    return;
  }
  if (!myTurn()) return;
  // tir : flèches et Entrée, ou une case tapée (lettre, puis chiffre)
  if (mv) {
    typed = '';
    aim.R = [Math.max(0, Math.min(N - 1, aim.R[0] + mv[0])), Math.max(0, Math.min(N - 1, aim.R[1] + mv[1]))];
    render(); focusCell('R'); e.preventDefault(); return;
  }
  const k = e.key.toUpperCase();
  if (k.length === 1 && COLS.includes(k)) { typed = k; aim.R = [aim.R[0], COLS.indexOf(k)]; render(); e.preventDefault(); return; }
  if (/^[0-9]$/.test(e.key) && typed) {
    const nx = /^[A-J]1$/.test(typed) && e.key === '0' ? typed + '0' : /^[A-J]$/.test(typed) && e.key !== '0' ? typed + e.key : typed;
    if (nx !== typed) { typed = nx; aim.R = [+typed.slice(1) - 1, COLS.indexOf(typed[0])]; render(); }
    e.preventDefault(); return;
  }
  if (e.key === 'Backspace' && typed) { typed = typed.slice(0, -1); render(); e.preventDefault(); return; }
  if (e.key === 'Enter' || e.key === ' ') {
    if (/^[A-J](10|[1-9])$/.test(typed)) { e.preventDefault(); fire(+typed.slice(1) - 1, COLS.indexOf(typed[0])); return; }
    if (!e.target.closest('button')) { e.preventDefault(); fire(...aim.R); }
  }
});

/* ---------- démarrage ---------- */
I18N.apply();
if (innerWidth >= 820) $('rulesBox').open = true;

let saved = null;
try { saved = JSON.parse(localStorage.getItem(KEY + 'state')); } catch (e) {}
const okSave = saved && saved.screen && Array.isArray(saved.players) && !saved.online && saved.settings
  && (saved.screen !== 'play' || (saved.g && saved.g.fleets && saved.g.shots && saved.g.sunk && saved.g.ready))
  && (!Array.isArray(saved.journal) || saved.journal.every(e => e && e.m));
S = okSave ? saved : freshWithNames();
if (!Array.isArray(S.journal)) S.journal = [];
if (!Array.isArray(S.queue)) S.queue = [];
// rechargée pendant un passage d'appareil après un tir : l'écran de passage revient tout de suite
// (sans attendre le délai du tireur, la flotte de celui-ci resterait visible pour celui qui a l'appareil)
if (S.screen === 'play' && S.g && S.g.cover && S.g.why === 'shot') coverOk = S.round + ':' + S.g.n;
try { $('oname').value = localStorage.getItem(KEY + 'me') || ''; } catch (e) {}

// lien d'invitation : ?salle=CODE ; ?lang= est lu par i18n.js
const params = new URLSearchParams(location.search);
const invite = params.get('salle') || params.get('room');
if (invite || params.has('lang')) history.replaceState(null, '', location.pathname);
if (invite) {
  tab = 'online';
  S = freshWithNames();
  $('ocode').value = invite.toUpperCase().slice(0, 5);
  status($('oname').value ? 'st.invited' : 'st.invitedName', {code: $('ocode').value}, true);
  loadPeer().catch(() => {});
}
try { render(); } catch (e) {
  // sauvegarde abîmée (ou d'une autre version) : on repart d'un salon neuf plutôt que de planter à chaque visite
  try { localStorage.removeItem(KEY + 'state'); } catch (x) {}
  stopBot();
  S = freshWithNames();
  render();
}
if (invite && !$('oname').value) $('oname').focus();
}
