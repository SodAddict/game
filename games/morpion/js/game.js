{
const M5 = window.M5;
const {t, th} = I18N;
const SIZES = ['15', '19']; // côté de la feuille
const HUB = '../../'; // le hub, deux dossiers au-dessus (games/<jeu>/)
const PEER_LIB = '../../js/vendor/peerjs.min.js'; // PeerJS 1.5.4, hébergé sur le site
// empreinte du fichier : s'il était modifié, le navigateur refuserait de l'exécuter
const PEER_SRI = 'sha384-nlUQ8ZqCbvStErob+biJNzSgltf6urV3VGqhfIfzhmg9RXmpeRm76ELw0pYnKlTR';
const PREFIX = 'nblab-morpion-';
const CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const KEY = 'm5.';
const SYMS = ['✕', '◯', '△', '▢']; // pour le journal (texte)

const $ = id => document.getElementById(id);
const esc = I18N.esc;
const pts = v => t('pts', {n: Math.trunc(+v) || 0});
// prénom : texte seulement, sans caractères invisibles ni de contrôle (qui permettraient d'imiter le prénom d'un autre)
const cleanName = s => (typeof s === 'string' ? s : '').replace(/[\p{Cc}\u200b\u200c\u200e\u200f\u202a-\u202e\u2060-\u2064\u2066-\u2069\ufeff]/gu, '').trim().replace(/\s+/g, ' ').slice(0, 16);
// les quatre symboles ✕ ◯ △ ▢, dessinés « à la main » (pathLength=1 pour l'animation du tracé)
const SYM_D = [null, ['M2.3 2.2C3.9 3.9 5.9 5.9 7.8 7.9', 'M7.7 2.3C5.8 4 4 5.9 2.2 7.8'], ['M5.3 1.9C7.3 1.8 8.3 3.5 8.2 5.2 8.1 7.1 6.6 8.3 4.9 8.2 3 8.1 1.8 6.7 1.9 4.9 2 3.2 3.4 2 5.8 2.2'], ['M5.1 1.8 8.3 7.9C6.2 8.1 4 8 1.8 7.8L5.3 2.2'], ['M2.1 2.3C4 2.1 6 2.1 7.9 2.2L7.8 7.9C6 8 4 8 2.2 7.8L2.3 2.6']];
// symbole dessiné, k = 1 à 4 (numéro de place + 1)
const sym = (k, cls = '') => `<svg class="sym s${k}${cls}" viewBox="0 0 10 10" aria-hidden="true">${(SYM_D[k] || []).map(d => `<path pathLength="1" d="${d}"/>`).join('')}</svg>`;
// case en coordonnées de feuille : colonne en lettre, ligne en chiffre (A1 en haut à gauche)
const coord = (r, c) => String.fromCharCode(65 + c) + (r + 1);

/* ---------- état ----------
   S : état de la partie (en ligne, l'hôte détient le vrai, les invités en reçoivent une copie)
   NET : connexion réseau (local, hôte ou invité)
   S.queue : ordre de passage ; à deux, les deux premiers joueurs connectés s'affrontent,
   tous ensemble, les quatre premiers jouent et la file tourne d'un cran à chaque manche.
   S.g.seats : joueurs de la manche dans l'ordre de jeu (place 0 = ✕, qui commence) ; S.g.out : places sorties.
   Journal, derniers coups et messages système sont rangés en codes (m) + valeurs (v) :
   chacun les lit dans sa langue, et les joueurs y sont désignés par leur numéro. */
let S;
let NET = {role: 'local'};
let tab = 'local';
let lastScreen = null;
let cursor = -1;     // case choisie au clavier
let aim = -1, aimKey = ''; // case visée (validation en deux touches)
let zoom = false;
let botT = 0, botKey = '';
let lastStatus = null;
let tap2 = (() => {
  try { const v = localStorage.getItem(KEY + 'tap2'); if (v === '1' || v === '0') return v === '1'; } catch (e) {}
  return !!(window.matchMedia && matchMedia('(pointer: coarse)').matches);
})();
const fresh = () => ({screen: 'setup', online: false, players: [], settings: {laps: 2, size: '15', level: 2, mode: 'duel'}, mode: 'duel', round: 0, queue: [], prev: null, g: null, journal: []});

const online = () => NET.role !== 'local';
const isClient = () => NET.role === 'client';
const me = () => NET.me;
const pName = p => !p ? '?' : p.bot ? t('bot') : p.name;
const pn = i => pName(S.players[i]);

function save() {
  if (online()) return;
  try { localStorage.setItem(KEY + 'state', JSON.stringify(S)); } catch (e) {}
}
// « tous ensemble » n'est proposé que de 3 à 4 joueurs
const effMode = n => S.settings.mode === 'all' && n >= 3 && n <= 4 ? 'all' : 'duel';
function totalRounds(n = S.players.length) {
  const k = S.settings.laps;
  if ((S.screen === 'setup' ? effMode(n) : S.mode) === 'all') return k * n; // un tour : chacun commence une fois
  return n <= 2 ? [1, 3, 5, 7][k - 1] || 3 : k * (n - 1);
}
const curP = () => S.g.seats[S.g.turn];
const seatOf = i => S.g ? S.g.seats.indexOf(i) : -1;
const activeSeat = k => k >= 0 && !!S.g && !S.g.out.includes(k);
const inMatch = i => activeSeat(seatOf(i));
const colorOf = i => seatOf(i) + 1; // numéro du symbole, 0 hors de la manche
const actives = () => S.g.seats.map((_, k) => k).filter(k => !S.g.out.includes(k));
// places encore en jeu après la place k, dans l'ordre de jeu
const activeAfter = k => { const n = S.g.seats.length; return Array.from({length: n - 1}, (_, d) => (k + d + 1) % n).filter(j => !S.g.out.includes(j)); };
const nextActive = k => activeAfter(k)[0] ?? k;
// en ligne, la manche s'arrête si l'un des joueurs encore en jeu s'est déconnecté
const pausedBy = () => {
  const g = S.g;
  if (!g || g.over) return -1;
  for (const k of actives()) if (S.players[g.seats[k]] && S.players[g.seats[k]].off) return g.seats[k];
  return -1;
};
const myTurn = () => {
  const g = S.g;
  if (!g || g.over || pausedBy() >= 0) return false;
  return online() ? curP() === me() : !S.players[curP()].bot;
};

// valeurs du journal : numéros de joueurs -> prénoms, listes -> texte
function vars(v) {
  const o = {...v};
  for (const k of ['p', 'w', 'l', 'a', 'b', 'q']) if (k in o) o[k] = pn(o[k]);
  if (Array.isArray(v.ps)) o.ps = v.ps.map(pn).join(', ');
  if (Array.isArray(v.sq)) o.sq = v.sq.map((i, k) => `${pn(i)} ${SYMS[k] || ''}`).join(', ');
  // (seulement les paires : un hôte modifié pourrait envoyer de simples nombres)
  if (Array.isArray(v.d)) o.d = v.d.filter(Array.isArray).map(([i, x]) => `${pn(i)} +${x}`).join(', ');
  if (Array.isArray(v.rank)) o.rank = v.rank.filter(Array.isArray).map(([i, x], k) => `${k + 1}. ${pn(i)} (${pts(x)})`).join(', ');
  if (typeof v.size === 'string') o.size = `${v.size} × ${v.size}`;
  return o;
}
const jText = e => t('j.' + e.m, vars(e.v || {}));
const logText = l => t('log.' + l.m, vars(l.v || {}));

/* ---------- dessin d'accueil : un bout de feuille à carreaux, cinq ✕ en diagonale barrés au surligneur ---------- */
function heroSVG() {
  const W = 9, H = 6;
  let d = '';
  for (let x = 0; x <= W; x++) d += `M${x} 0V${H}`;
  for (let y = 0; y <= H; y++) d += `M0 ${y}H${W}`;
  const X = [[5, 2], [4, 3], [3, 4], [2, 5], [1, 6], [4, 1], [1, 3]], O = [[3, 3], [2, 4], [4, 4], [1, 5], [2, 2], [4, 6], [3, 1]];
  const x = ([r, c]) => `M${c + .25} ${r + .25}l.5 .5M${c + .75} ${r + .25}l-.5 .5`;
  return `<svg viewBox="0 0 ${W} ${H}" aria-hidden="true"><path class="gl" d="${d}"/>`
    + '<line class="hlr" x1="2.2" y1="5.8" x2="6.8" y2="1.2"/>'
    + `<path class="x" d="${X.map(x).join('')}"/>`
    + O.map(([r, c]) => `<circle class="o" cx="${c + .5}" cy="${r + .5}" r=".29"/>`).join('') + '</svg>';
}

/* ---------- rendu ---------- */
function render() {
  for (const s of ['setup', 'play', 'end']) $('s-' + s).hidden = S.screen !== s;
  if (S.screen !== lastScreen) { lastScreen = S.screen; scrollTo(0, 0); }
  $('quit').hidden = S.screen === 'setup';
  $('journalBtn').hidden = S.screen === 'setup' || !(S.journal || []).length;
  if (S.screen === 'setup') $('journal').hidden = true;
  if (!$('journal').hidden) renderJournal();
  $('quit').textContent = t(online() ? 'quitRoom' : 'quit');
  $('net').hidden = !online();
  // petit écran : quand ton tour arrive, la discussion se replie pour libérer la feuille,
  // sauf si tu es en train d'écrire (sinon la suite de ta frappe partirait dans le jeu)
  const turnNow = online() && S.screen === 'play' && myTurn();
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
  $('size').value = S.settings.size;
  $('mode').value = S.settings.mode;
  $('level').value = S.settings.level;
  $('levelField').hidden = !solo;
  $('modeField').hidden = !(n >= 3 && n <= 4);
  // à deux : un nombre de manches ; à plus : des tours, où chacun entre au moins une fois en jeu (ou commence une fois, tous ensemble)
  const m = Math.max(n + (solo ? 1 : 0), 2), all = effMode(n) === 'all';
  $('laps').innerHTML = [1, 2, 3, 4].map(k => `<option value="${k}">${esc(m <= 2
    ? t('laps.rounds', {n: [1, 3, 5, 7][k - 1]})
    : t('laps.tours', {k, n: k * (all ? m : m - 1)}))}</option>`).join('');
  $('laps').value = S.settings.laps;
  for (const id of ['size', 'mode', 'laps', 'level']) $(id).disabled = client;
  $('start').hidden = client;
  $('start').disabled = inRoom ? n < 2 : n === 0;
  $('start').textContent = t(inRoom && n < 2 ? 'start.wait2' : solo ? 'start.bot' : 'start');
  $('waitTxt').hidden = !client;
  $('leaveRoom').hidden = !inRoom;
}

/* ---------- la feuille ----------
   Les N × N cases sont créées une fois par taille ; ensuite on ne retouche que les cases qui changent
   (symbole posé, case visée, dernier coup, curseur, ligne gagnante). */
let BD = null;
function drawBoard(can) {
  const g = S.g, N = g.N, NN = N * N, box = $('cells');
  if (!BD || BD.N !== N || box.childElementCount !== NN) {
    $('board').style.setProperty('--n', N);
    $('board').style.setProperty('--n2', N + 2);
    box.innerHTML = Array.from({length: NN}, (_, i) => `<span class="c" data-i="${i}"></span>`).join('');
    BD = {N, el: [...box.children], k: Array(NN).fill(''), cls: new Map(), anim: null, line: null};
  }
  const key = S.round + ':' + g.moves;
  const lastI = g.last ? g.last[0] * N + g.last[1] : -1;
  const anim = lastI >= 0 && BD.anim !== key ? lastI : -1;
  BD.anim = key;
  if (aim >= 0 && (aimKey !== key || !can || !tap2)) aim = -1;
  const ghost = aim >= 0 && !g.board[Math.floor(aim / N)][aim % N] ? aim : -1;
  const turnSym = g.turn + 1;
  for (let i = 0; i < NN; i++) {
    const v = g.board[Math.floor(i / N)][i % N];
    const k = v ? 'v' + v : i === ghost ? 'g' + turnSym : '';
    if (BD.k[i] !== k || i === anim) {
      BD.el[i].innerHTML = v ? sym(v, i === anim ? ' new' : '') : k ? sym(turnSym, ' ghost') : '';
      BD.k[i] = k;
    }
  }
  const want = new Map();
  const add = (i, c) => want.set(i, (want.get(i) || '') + ' ' + c);
  if (lastI >= 0) add(lastI, 'last');
  for (const [r, c] of g.line || []) add(r * N + c, 'win');
  if (cursor >= 0 && cursor < NN && can) add(cursor, 'cur');
  if (ghost >= 0) add(ghost, 'aim');
  for (const i of new Set([...BD.cls.keys(), ...want.keys()])) {
    const c = want.get(i) || '';
    if ((BD.cls.get(i) || '') !== c) BD.el[i].className = 'c' + c;
  }
  BD.cls = want;
  box.dataset.turn = turnSym;
  box.classList.toggle('locked', !can);
  $('board').setAttribute('aria-label', t('board', {n: N}));
  // la ligne gagnante, barrée au surligneur
  const L = g.line || [];
  const ln = L.length >= 2 ? `${L[0][1] + .5},${L[0][0] + .5},${L[L.length - 1][1] + .5},${L[L.length - 1][0] + .5}` : '';
  if (BD.line !== N + ':' + ln) {
    BD.line = N + ':' + ln;
    const svg = $('winLine'), [x1, y1, x2, y2] = ln.split(',');
    svg.setAttribute('viewBox', `0 0 ${N} ${N}`);
    svg.innerHTML = ln ? `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/>` : '';
  }
  // à la loupe, le nouveau coup reste en vue
  if (zoom && anim >= 0) keepInView(anim);
}
// fait défiler la feuille (à la loupe) pour que la case i soit visible
function keepInView(i, center) {
  const f = $('frame');
  if (!zoom || !BD || !BD.el[i]) return;
  const a = f.getBoundingClientRect(), b = BD.el[i].getBoundingClientRect();
  if (!center && b.left >= a.left && b.right <= a.right && b.top >= a.top && b.bottom <= a.bottom) return;
  f.scrollLeft += (b.left + b.width / 2) - (a.left + a.width / 2);
  f.scrollTop += (b.top + b.height / 2) - (a.top + a.height / 2);
}

function renderPlay() {
  const g = S.g, pz = pausedBy(), can = myTurn(), cp = curP();
  const you = i => online() && i === me() ? ` <em>${esc(t('tag.you'))}</em>` : '';
  $('match').innerHTML = g.seats.map((i, k) => `<span class="who${!g.over && k === g.turn ? ' now' : ''}${g.out.includes(k) ? ' gone' : ''}">${sym(k + 1)}<b>${esc(pn(i))}</b>${you(i)}</span>`)
    .join(g.seats.length === 2 ? `<span class="vs">${esc(t('vs'))}</span>` : '')
    + `<span class="need">${esc(t('need', {n: g.need}))}</span>`;

  $('frame').classList.toggle('zoom', zoom);
  drawBoard(can);
  $('zoomBtn').setAttribute('aria-pressed', zoom);
  $('tap2').checked = tap2;
  $('tapHelp').hidden = !tap2 || g.over;

  // à qui de jouer
  const P = S.players[cp], s = sym(g.turn + 1);
  let tt = '';
  if (g.over) tt = '';
  else if (pz >= 0) tt = esc(t('turn.paused'));
  else if (!online() && P.bot) tt = `${s} ${esc(t('turn.bot'))}`;
  else if (online() && cp === me()) tt = `${s} ${t('turn.me')}`;
  else tt = `${s} <span>${th('turn.other', {name: pName(P)})}</span>`;
  $('turn').innerHTML = tt;
  $('spect').hidden = !(online() && !inMatch(me()) && !g.over);

  $('pauseBox').hidden = pz < 0;
  if (pz >= 0) {
    $('pauseTxt').textContent = t('pause', {name: pn(pz)});
    $('forfeit').hidden = NET.role !== 'host';
    $('forfeit').textContent = g.seats.length === 2 ? t('forfeit', {name: pn(g.seats[1 - seatOf(pz)])}) : t('forfeit.out', {name: pn(pz)});
  }

  // fin de manche
  $('result').hidden = !g.over;
  if (g.over) {
    const last = S.round + 1 >= totalRounds();
    const W = g.winner >= 0 ? g.seats[g.winner] : -1;
    if (g.over === 'draw') { $('rTitle').textContent = t('res.draw'); $('rSub').textContent = t('res.drawSub', {n: g.need}); }
    else {
      const wp = S.players[W];
      $('rTitle').innerHTML = (online() && W === me()) || (!online() && !wp.bot && S.players.some(p => p.bot))
        ? esc(t('res.youWin')) : th('res.wins', {_sym: sym(g.winner + 1), name: pName(wp)});
      const duo = g.seats.length === 2;
      $('rSub').textContent = g.forfeit && !duo ? t('res.alone')
        : g.forfeit === 'abandon' ? t('res.resigned', {name: pn(g.loser)})
        : g.forfeit === 'depart' ? t('res.left', {name: pn(g.loser)})
        : t('res.line', {n: g.line.length, kind: lineKind(g.line)});
    }
    $('rDeltas').innerHTML = Object.entries(g.delta).filter(([, v]) => v).sort((a, b) => b[1] - a[1])
      .map(([i, v]) => `<li><span>${esc(pn(+i))}</span><b>+${esc(pts(v))}</b></li>`).join('');
    $('rNext').disabled = isClient();
    $('rNext').textContent = t(isClient() ? 'next.wait' : last ? 'next.rank' : 'next.round');
  }

  $('log').innerHTML = g.log.slice(-4).reverse().map(l => `<li>${esc(logText(l))}</li>`).join('');
  const waiting = S.queue.filter(i => seatOf(i) < 0 && S.players[i] && !S.players[i].off).map(pn);
  $('queue').hidden = !waiting.length;
  $('queue').textContent = t('queue', {list: waiting.join(', ')});
  // abandonner : sur le même écran, le joueur dont c'est le tour ; en ligne, chaque joueur encore en jeu
  $('resign').hidden = !!g.over || pz >= 0 || (online() ? !inMatch(me()) : P.bot);

  $('scores').innerHTML = S.players.map((p, i) => {
    const col = colorOf(i), gone = col && g.out.includes(col - 1);
    const cls = 'chip' + (!g.over && i === cp ? ' now' : '') + (!col || p.off || gone ? ' out' : '');
    const tags = [col ? t('sym.' + col) : '', gone ? t('tag.out') : '', online() && i === me() ? t('tag.you') : '', p.off ? t('tag.off') : ''].filter(Boolean).join(' · ');
    return `<div class="${cls}">${col ? sym(col) : ''}<b>${esc(pName(p))}</b><span>${esc(pts(p.score))}</span>${tags ? `<em>${esc(tags)}</em>` : ''}</div>`;
  }).join('');
}
// sens de l'alignement : h, v ou d
function lineKind(cells) {
  if (!cells || cells.length < 2) return '';
  const a = cells[0], z = cells[cells.length - 1];
  return a[0] === z[0] ? 'h' : a[1] === z[1] ? 'v' : 'd';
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

/* ---------- journal de la partie ----------
   k : round (début de manche), move, win, draw, pts, sys ; m : texte à traduire (j.m) ; v : ses valeurs */
let JN = 0; // nombre d'entrées ajoutées au journal (en ligne, l'hôte n'envoie à chaque invité que les nouvelles)
function jr(k, m, v = {}) {
  if (!Array.isArray(S.journal)) S.journal = [];
  S.journal.push({r: S.round + 1, k, m, v, at: Date.now()}); JN++;
  if (S.journal.length > 1500) S.journal.shift();
}
const deltaList = d => Object.entries(d).filter(([, v]) => v).sort((a, b) => b[1] - a[1]).map(([i, v]) => [+i, v]);
function glog(m, v) { const g = S.g; g.log.push({m, v}); if (g.log.length > 12) g.log.shift(); }

/* ---------- règles du jeu (exécutées par l'hôte, ou sur le même écran) ---------- */
function startGame() {
  S.players = S.players.filter(p => !p.bot);
  if (!online() && S.players.length === 1) S.players.push({name: 'Ordinateur', bot: true, score: 0});
  if (S.players.length < 2) return;
  S.players.forEach(p => p.score = 0);
  S.round = 0; S.prev = null; S.g = null;
  S.mode = effMode(S.players.length);
  S.queue = S.players.map((_, i) => i);
  S.journal = [];
  const bot = S.players.some(p => p.bot);
  jr('sys', 'start', {ps: S.players.map((_, i) => i), lvl: bot ? S.settings.level : 0, size: S.settings.size, n: totalRounds(), all: S.mode === 'all' ? 1 : 0});
  if (!online()) try { localStorage.setItem(KEY + 'names', JSON.stringify(S.players.filter(p => !p.bot).map(p => p.name))); } catch (e) {}
  beginRound();
}

// les joueurs de la manche, dans l'ordre de jeu
function pickSeats() {
  const q = S.queue.filter(i => S.players[i] && !S.players[i].off);
  if (q.length < 2) return null;
  if (S.mode === 'all') return q.slice(0, 4); // la file tourne à chaque manche : chacun commence à son tour
  // à deux : les deux premiers de la file ; celui qui n'a pas commencé la dernière fois commence
  const [x, y] = q, prev = S.prev;
  if (!prev) return [x, y];
  const was = i => i === prev.a || i === prev.b;
  if (was(x) && was(y)) return x === prev.a ? [y, x] : [x, y];
  return was(x) ? [y, x] : [x, y]; // le nouveau venu commence
}

function beginRound() {
  const seats = pickSeats();
  if (!seats) return endGame(true);
  const N = S.settings.size === '19' ? 19 : 15, need = seats.length >= 3 ? 4 : 5;
  S.g = {N, need, seats, turn: 0, board: M5.emptyBoard(N), moves: 0, over: null, winner: -1, loser: -1, line: [], last: null,
    forfeit: '', out: [], blocks: seats.map(() => 0), delta: {}, log: []};
  S.prev = {a: seats[0], b: seats[1]};
  S.screen = 'play';
  cursor = -1; aim = -1;
  jr('round', 'round', {r: S.round + 1, sq: seats, need});
  jr('sys', 'first', {p: seats[0]});
}

function addPts(i, p) { S.players[i].score += p; S.g.delta[i] = (S.g.delta[i] || 0) + p; }

function markCell(r, c) {
  const g = S.g, k = g.turn, p = g.seats[k], cc = coord(r, c);
  if (g.board[r][c]) return;
  // à plusieurs : poser là où un autre aurait aligné, c'est le bloquer
  const blocked = g.seats.length >= 3 ? activeAfter(k).filter(j => M5.winsAt(g.board, r, c, j + 1, g.need)) : [];
  g.board[r][c] = k + 1; g.moves++; g.last = [r, c];
  glog('move', {p, c: cc});
  jr('move', 'move', {p, c: cc});
  for (const j of blocked) { g.blocks[k]++; glog('block', {p, q: g.seats[j]}); jr('move', 'block', {p, q: g.seats[j], c: cc}); }
  const line = M5.lineAt(g.board, r, c, g.need);
  if (line) return finish(k, line, '');
  if (M5.full(g.board)) return finish(-1, [], '');
  g.turn = nextActive(k);
}

// la place k quitte la manche (why : 'abandon' ou 'depart') ; à deux, l'autre gagne
function leaveRound(k, why) {
  const g = S.g;
  g.loser = g.seats[k];
  if (g.seats.length === 2) return finish(1 - k, [], why);
  g.out.push(k);
  jr('sys', why === 'abandon' ? 'out' : 'gone', {p: g.seats[k]});
  glog('out', {p: g.seats[k]});
  const left = actives();
  if (left.length === 1) return finish(left[0], [], why);
  if (g.turn === k) g.turn = nextActive(k);
}

// win : place gagnante (-1 = match nul) ; forfeit : '', 'abandon' ou 'depart'
function finish(win, line, forfeit) {
  const g = S.g, duo = g.seats.length === 2;
  g.over = win >= 0 ? 'win' : 'draw';
  g.winner = win; g.line = line; g.forfeit = forfeit;
  if (win >= 0) {
    const w = g.seats[win];
    addPts(w, 3);
    if (forfeit && duo) jr('win', forfeit === 'abandon' ? 'resign' : 'left', {w, l: g.seats[1 - win]});
    else if (forfeit) jr('win', 'alone', {w});
    else jr('win', 'win', {w, n: line.length, kind: lineKind(line)});
    glog('win', {p: w});
    // à plusieurs : +1 à ceux qui ont bloqué au moins un alignement
    if (!duo) {
      const bl = g.seats.filter((i, k) => k !== win && !g.out.includes(k) && g.blocks[k] > 0);
      bl.forEach(i => addPts(i, 1));
      if (bl.length) jr('pts', 'bonus', {ps: bl});
    }
    if (S.mode !== 'all') {
      // le gagnant reste en tête de file, le perdant passe derrière
      const l = g.seats[1 - win];
      S.queue = [w, ...S.queue.filter(i => i !== w && i !== l), l];
    }
  } else {
    actives().forEach(k => addPts(g.seats[k], 1));
    jr('draw', 'draw');
    glog('draw', {});
    if (S.mode !== 'all') S.queue = [...S.queue.filter(i => !g.seats.includes(i)), ...g.seats];
  }
  if (S.mode === 'all') S.queue = [...S.queue.slice(1), S.queue[0]];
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

// Toute action de jeu passe par ici. actor = index du joueur qui agit (null sur le même écran).
// Une action refusée ne change rien et n'est pas renvoyée à tous (sinon un invité pourrait faire renvoyer l'état en boucle).
function apply(a, actor) {
  const free = actor == null, g = S.g;
  const playing = S.screen === 'play' && g && !g.over && pausedBy() < 0;
  switch (a && typeof a === 'object' && a.k) {
    case 'mark': {
      const r = num(a.r, -1), c = num(a.c, -1);
      if (!(playing && r >= 0 && r < g.N && c >= 0 && c < g.N && !g.board[r][c]
        && (free ? !S.players[curP()].bot : actor === curP()))) return;
      markCell(r, c);
      break;
    }
    case 'resign': {
      if (!playing) return;
      const who = free ? curP() : actor, k = seatOf(who);
      if (!activeSeat(k) || S.players[who].bot) return;
      leaveRound(k, 'abandon');
      break;
    }
    case 'forfeit': {
      // l'hôte attribue la victoire (ou continue sans lui) quand un joueur de la manche ne revient pas
      const pz = pausedBy();
      if (NET.role !== 'host' || actor !== 0 || pz < 0) return;
      leaveRound(seatOf(pz), 'depart');
      break;
    }
    case 'next': if (!(S.screen === 'play' && g && g.over && (free || actor === 0))) return; nextRound(); break;
    default: return;
  }
  commit();
}

// Une action venant de l'interface : sur le même écran ou chez l'hôte elle s'applique, chez un invité elle part à l'hôte.
function act(a) {
  // chez l'invité, on redessine tout de suite (la case visée s'efface) : une action refusée par l'hôte ne renvoie rien
  if (isClient()) { try { NET.conn.send({t: 'act', a}); } catch (e) {} render(); }
  else apply(a, online() ? me() : null);
}

// Enregistre, envoie l'état à tous les invités, redessine.
function commit() {
  save();
  if (NET.role === 'host') {
    const s = view();
    for (const [c] of NET.conns) if (c.open) c.send({t: 'state', s, j: jFor(c)});
  }
  render();
}
// rien de secret au morpion : tout le monde reçoit la même copie, sans le journal (envoyé à part, par morceaux)
function view() { return JSON.parse(JSON.stringify({...S, prev: undefined, journal: undefined})); }
// les entrées du journal que l'invité de la connexion c n'a pas encore ; tout le journal la première fois ou après une remise à zéro
function jFor(c) {
  const J = S.journal, n = JN - (c.jn || 0), all = c.jRef !== J || n > J.length;
  c.jRef = J; c.jn = JN;
  return all ? {all: 1, list: J} : n ? {list: J.slice(J.length - n)} : null;
}

/* ---------- l'ordinateur (seulement sur le même écran) ---------- */
function maybeBot() {
  const g = S.g;
  if (online() || S.screen !== 'play' || !g || g.over || !S.players[curP()].bot) return;
  const key = S.round + ':' + g.moves;
  if (botKey === key) return;
  botKey = key;
  clearTimeout(botT);
  botT = setTimeout(() => {
    if (S.g !== g || g.over || S.round + ':' + g.moves !== key || !S.players[curP()].bot) return;
    const m = M5.bestMove(g.board, g.turn + 1, activeAfter(g.turn).map(j => j + 1), g.need, S.settings.level);
    if (m && !g.board[m[0]][m[1]]) { markCell(m[0], m[1]); commit(); }
  }, 450);
}
function stopBot() { clearTimeout(botT); botKey = ''; }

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
    if (online()) { peer.destroy(); return; } // double clic : une seule salle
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
      // une seule présentation par connexion (sinon un invité modifié créerait des joueurs fantômes qui bloquent la partie)
      if (NET.conns.has(conn)) return;
      const name = cleanName(m.name);
      if (!name) return conn.close();
      let i = S.players.findIndex(p => p.name.toLowerCase() === name.toLowerCase());
      if (i >= 0) {
        if (!S.players[i].off) return refuse('nameTaken');
        S.players[i].off = false; // retour d'un joueur déconnecté : il retrouve son score et sa place
        conn.back = true;
      } else {
        if (S.players.length >= 10) return refuse('full');
        S.players.push({name, score: 0});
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
      jr('sys', 'off', {p: i, paused: S.screen === 'play' && S.g && !S.g.over && inMatch(i) ? 1 : 0});
    }
    commit();
    if (gone) sysChat('left', gone);
  };
  conn.on('close', drop);
  conn.on('error', drop);
}
/* ---------- un invité ne fait pas confiance à ce que l'hôte envoie ----------
   Tout est revérifié (types, bornes, cases de la feuille, numéros de joueurs) avant affichage :
   un hôte au jeu modifié ne peut ni injecter de code ni faire planter la page des invités. */
// nombres et textes seulement (un objet comme {toString: 1} ferait planter String() ou +v)
const num = (v, d = 0) => (typeof v === 'number' || typeof v === 'string') && Number.isFinite(+v) ? Math.trunc(+v) : d;
const str = (v, n) => (typeof v === 'string' || typeof v === 'number' ? String(v) : '').slice(0, n);
const code = (v, n = 12) => str(v, n).replace(/[^a-z]/g, '');
function cleanMsg(m) {
  if (!m || typeof m !== 'object') return null;
  if (m.from == null && m.m) {
    const k = code(m.m);
    return ['joined', 'back', 'left'].includes(k) ? {from: null, m: k, v: {name: cleanName(m.v && m.v.name)}, at: num(m.at)} : null;
  }
  const text = str(m.text, 220);
  return text ? {from: m.from == null ? null : str(m.from, 16), text, at: num(m.at)} : null;
}
function cleanSettings(set) {
  set = set && typeof set === 'object' ? set : {};
  return {laps: [1, 2, 3, 4].includes(num(set.laps)) ? num(set.laps) : 2, size: SIZES.includes(str(set.size, 2)) ? str(set.size, 2) : '15',
    level: [1, 2, 3].includes(num(set.level)) ? num(set.level) : 2, mode: set.mode === 'all' ? 'all' : 'duel'};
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
}function cleanState(s) {
  if (!s || typeof s !== 'object' || !Array.isArray(s.players)) return null;
  const players = s.players.slice(0, 10).map(p => ({name: cleanName(p && p.name) || '?', score: num(p && p.score), off: !!(p && p.off)}));
  if (!players.length) return null;
  const pi = v => { const i = num(v, -1); return i >= 0 && i < players.length ? i : -1; };
  const settings = cleanSettings(s.settings);
  const screen = ['setup', 'play', 'end'].includes(s.screen) ? s.screen : 'setup';
  let g = null;
  if (s.g && typeof s.g === 'object') {
    const G = s.g, N = [15, 19].includes(num(G.N)) ? num(G.N) : 0;
    const seats = (Array.isArray(G.seats) ? G.seats : []).slice(0, 4).map(pi);
    if (N && seats.length >= 2 && seats.every(i => i >= 0) && new Set(seats).size === seats.length && Array.isArray(G.board)) {
      const n = seats.length, clamp = (v, a, b) => Math.min(Math.max(a, num(v)), b);
      const board = Array.from({length: N}, (_, r) => Array.from({length: N}, (_, c) => {
        const v = num(Array.isArray(G.board[r]) ? G.board[r][c] : 0);
        return v >= 1 && v <= n ? v : 0;
      }));
      const rc = p => Array.isArray(p) && num(p[0], -1) >= 0 && num(p[0]) < N && num(p[1], -1) >= 0 && num(p[1]) < N ? [num(p[0]), num(p[1])] : null;
      const delta = {};
      for (const [k, v] of Object.entries(G.delta && typeof G.delta === 'object' ? G.delta : {})) { const i = pi(k); if (i >= 0) delta[i] = num(v); }
      const over = G.over === 'win' || G.over === 'draw' ? G.over : null;
      const out = [...new Set((Array.isArray(G.out) ? G.out : []).slice(0, 4).map(k => num(k, -1)).filter(k => k >= 0 && k < n))];
      g = {N, need: num(G.need) === 4 ? 4 : 5, seats, turn: clamp(G.turn, 0, n - 1), board, moves: clamp(G.moves, 0, N * N), over,
        winner: over === 'win' ? clamp(G.winner, 0, n - 1) : -1, loser: pi(G.loser),
        line: (Array.isArray(G.line) ? G.line : []).slice(0, 19).map(rc).filter(Boolean), last: rc(G.last),
        forfeit: ['abandon', 'depart'].includes(G.forfeit) ? G.forfeit : '', out,
        blocks: seats.map((_, k) => Math.max(0, num(Array.isArray(G.blocks) ? G.blocks[k] : 0))), delta,
        log: (Array.isArray(G.log) ? G.log : []).slice(-12).map(l => l && typeof l === 'object' ? {m: code(l.m), v: cleanVars(l.v)} : null).filter(l => l && l.m)};
      if (over === 'win' && !g.forfeit && g.line.length < 2) g.forfeit = 'abandon';
    }
  }
  if (screen === 'play' && !g) return null;
  const queue = [...new Set((Array.isArray(s.queue) ? s.queue : []).slice(0, 10).map(pi).filter(i => i >= 0))];
  return {screen, online: true, players, settings, mode: s.mode === 'all' ? 'all' : 'duel', round: Math.min(Math.max(0, num(s.round)), 1000), queue, prev: null, g, journal: JOUR};
}
// entrées du journal reçues de l'hôte
const cleanJournal = list => (Array.isArray(list) ? list : []).slice(-1500)
  .map(e => e && typeof e === 'object' ? {r: num(e.r), k: code(e.k, 10), m: code(e.m), v: cleanVars(e.v), at: num(e.at)} : null).filter(e => e && e.m);
let JOUR = []; // le journal, chez l'invité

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
    conn.on('open', () => conn.send({t: 'hello', name}));
    conn.on('data', m => {
      if (!m || typeof m !== 'object') return;
      if (m.t === 'welcome') {
        const me = num(m.me, -1);
        if (!(me >= 0 && me < 10)) return;
        if (!welcomed) {
          if (online()) { peer.destroy(); return; } // déjà dans une salle (double clic)
          welcomed = true; clearTimeout(timer); stopBot(); NET = {role: 'client', peer, conn, code: rc, me}; JOUR = []; status('');
        }
        NET.me = me;
      } else if (m.t === 'state' && welcomed) {
        // le journal d'abord : seulement les nouvelles entrées, ou tout ({all: 1})
        const j = m.j && typeof m.j === 'object' ? m.j : {}, list = cleanJournal(j.list);
        JOUR = (j.all ? list : JOUR.concat(list)).slice(-1500);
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
        status(['nameTaken', 'full'].includes(m.code) ? 'err.' + m.code : 'st.refused');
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
  const tx = (typeof text === 'string' ? text : '').replace(/\s+/g, ' ').trim().slice(0, 200);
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
  '👍','👎','👏','🙌','🤝','🙏','💪','👀','🤞','✌️','👋','😜','❤️','💔','💋','🔥','✨','💯','🎉','🏆','🥇','🍀','💀','🤡','👻','🙈','🎯','❓','⏳','🎲'];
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
    if (st && st.settings) s.settings = cleanSettings(st.settings);
  } catch (e) {}
  try {
    const names = JSON.parse(localStorage.getItem(KEY + 'names'));
    (Array.isArray(names) ? names : []).map(cleanName).filter(Boolean).slice(0, 10).forEach(name => s.players.push({name, score: 0}));
  } catch (e) {}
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

// touche ou clic sur une case ; sure : vient du clavier (pas besoin de viser d'abord)
function tapCell(i, sure) {
  const g = S.g;
  if (!g || !myTurn()) return;
  const r = Math.floor(i / g.N), c = i % g.N;
  if (g.board[r][c]) return;
  if (tap2 && !sure && aim !== i) {
    aim = i; aimKey = S.round + ':' + g.moves; cursor = -1;
    render(); say(i);
    return;
  }
  aim = -1;
  act({k: 'mark', r, c});
}
// la case sous le curseur, lue par les lecteurs d'écran
function say(i) {
  const g = S.g, v = g.board[Math.floor(i / g.N)][i % g.N], c = coord(Math.floor(i / g.N), i % g.N);
  $('curTxt').textContent = v ? t('cur.full', {c, sym: t('sym.' + v), name: pn(g.seats[v - 1])}) : t('cur.empty', {c});
}

$('heroArt').innerHTML = heroSVG();
$('langBtn').addEventListener('click', switchLang);
// Un vrai toucher ou clic sur une case commence sur cette case. Sur téléphone, un « clic fantôme »
// peut tomber sur la feuille quand le clavier se ferme (après « Envoyer » dans la discussion) : il est ignoré.
let downCell = null, downAt = 0;
$('cells').addEventListener('pointerdown', e => { const b = e.target.closest('.c'); downCell = b ? b.dataset.i : null; downAt = Date.now(); });
$('cells').addEventListener('click', e => {
  const b = e.target.closest('.c');
  if (!b) return;
  if (e.detail > 0 && (downCell !== b.dataset.i || Date.now() - downAt > 3000)) return;
  downCell = null;
  cursor = -1;
  tapCell(+b.dataset.i, false);
});
$('zoomBtn').addEventListener('click', () => {
  zoom = !zoom;
  render();
  const g = S.g;
  if (zoom && g) keepInView(aim >= 0 ? aim : cursor >= 0 ? cursor : g.last ? g.last[0] * g.N + g.last[1] : ((g.N * g.N) >> 1), true);
});
$('tap2').addEventListener('change', e => {
  tap2 = e.target.checked; aim = -1;
  try { localStorage.setItem(KEY + 'tap2', tap2 ? '1' : '0'); } catch (err) {}
  render();
});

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
$('size').addEventListener('change', e => { S.settings.size = e.target.value; commit(); });
$('mode').addEventListener('change', e => { S.settings.mode = e.target.value; commit(); });
$('laps').addEventListener('change', e => { S.settings.laps = +e.target.value; commit(); });
$('level').addEventListener('change', e => { S.settings.level = +e.target.value; commit(); });
$('start').addEventListener('click', () => {
  if (isClient() || (online() ? S.players.length < 2 : !S.players.length)) return;
  startGame(); commit();
});

$('rNext').addEventListener('click', () => act({k: 'next'}));
$('resign').addEventListener('click', () => {
  const g = S.g, who = online() ? me() : curP(), k = seatOf(who);
  $('cfTitle').textContent = t('cf.resignT');
  $('cfSub').textContent = g.seats.length === 2 ? t('cf.resignS', {name: pn(g.seats[1 - k])}) : t('cf.resignOut', {name: pn(who)});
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

const ARROWS = {ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [-1, 0], ArrowDown: [1, 0]};
document.addEventListener('keydown', e => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.key === 'Escape' && !$('emoPop').hidden) { emoPick(false); $('chatInput').focus(); return; }
  if (e.key === 'Escape') { $('confirm').hidden = true; $('notice').hidden = true; $('journal').hidden = true; if (chatOpen) toggleChat(false); return; }
  if (S.screen !== 'play' || !$('confirm').hidden || !$('journal').hidden || typingIn(e)) return;
  const g = S.g;
  if (g.over) { if (e.key === 'Enter' && !isClient() && !e.target.closest('button')) { act({k: 'next'}); e.preventDefault(); } return; }
  if (!myTurn()) return;
  const N = g.N;
  if (ARROWS[e.key]) {
    // le curseur part du dernier coup (ou du centre) et reste sur la feuille
    if (cursor < 0) cursor = aim >= 0 ? aim : g.last ? g.last[0] * N + g.last[1] : (N >> 1) * N + (N >> 1);
    else {
      const [dr, dc] = ARROWS[e.key], r = Math.min(N - 1, Math.max(0, Math.floor(cursor / N) + dr)), c = Math.min(N - 1, Math.max(0, cursor % N + dc));
      cursor = r * N + c;
    }
    aim = -1;
    render(); keepInView(cursor); say(cursor);
    e.preventDefault(); return;
  }
  if ((e.key === 'Enter' || e.key === ' ') && cursor >= 0 && !e.target.closest('button,a,summary,label')) {
    tapCell(cursor, true); e.preventDefault();
  }
});

/* ---------- démarrage ---------- */
I18N.apply();
if (innerWidth >= 820) $('rulesBox').open = true;

let saved = null;
try { saved = JSON.parse(localStorage.getItem(KEY + 'state')); } catch (e) {}
// la manche sauvegardée doit être complète (une sauvegarde abîmée ferait planter chaque visite)
const okG = (g, ps) => !!g && [15, 19].includes(g.N) && Array.isArray(g.board) && g.board.length === g.N && g.board.every(r => Array.isArray(r) && r.length === g.N)
  && Array.isArray(g.seats) && g.seats.length >= 2 && g.seats.every(i => Number.isInteger(i) && !!ps[i]) && Number.isInteger(g.turn) && g.seats[g.turn] != null
  && Array.isArray(g.out) && Array.isArray(g.log) && Array.isArray(g.blocks) && !!g.delta && typeof g.delta === 'object' && Array.isArray(g.line);
const okSave = saved && ['setup', 'play', 'end'].includes(saved.screen) && Array.isArray(saved.players) && !saved.online
  && saved.players.every(p => p && typeof p.name === 'string' && Number.isFinite(p.score)) && (saved.screen === 'setup' || saved.players.length >= 2)
  && (saved.screen !== 'play' || okG(saved.g, saved.players))
  && (!Array.isArray(saved.journal) || saved.journal.every(e => e && e.m));
S = okSave ? saved : freshWithNames();
if (!Array.isArray(S.journal)) S.journal = [];
if (!Array.isArray(S.queue)) S.queue = [];
if (S.mode !== 'all') S.mode = 'duel';
S.settings = cleanSettings(S.settings);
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
  // sauvegarde illisible malgré tout : on repart d'une partie neuve plutôt que de rester bloqué
  try { localStorage.removeItem(KEY + 'state'); } catch (e2) {}
  S = freshWithNames(); render();
}
if (invite && !$('oname').value) $('oname').focus();
}
