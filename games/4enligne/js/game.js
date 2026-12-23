{
const C4 = window.C4;
const {t, th} = I18N;
const SIZES = {'7x6': [6, 7], '9x7': [7, 9]}; // [lignes, colonnes]
const HUB = '../../'; // le hub, deux dossiers au-dessus (games/<jeu>/)
const PEER_LIB = '../../js/vendor/peerjs.min.js'; // PeerJS 1.5.4, hébergé sur le site
// empreinte du fichier : s'il était modifié, le navigateur refuserait de l'exécuter
const PEER_SRI = 'sha384-nlUQ8ZqCbvStErob+biJNzSgltf6urV3VGqhfIfzhmg9RXmpeRm76ELw0pYnKlTR';
const PREFIX = 'nblab-4enligne-';
const CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const KEY = 'q4.';

const $ = id => document.getElementById(id);
const esc = I18N.esc;
const pts = v => t('pts', {n: Math.trunc(+v) || 0});
// prénom : du texte seulement, sans caractères invisibles ni de direction (ils permettraient d'imiter un prénom déjà pris)
const cleanName = s => (typeof s === 'string' ? s : '').normalize('NFC').replace(/[\u200b-\u200f\u202a-\u202e\u2060-\u2064\u2066-\u2069\ufeff]/g, '')
  .replace(/\s+/g, ' ').replace(/\p{Cc}/gu, '').trim().slice(0, 16);
const disc = v => `<i class="tok p${v}" aria-hidden="true"></i>`;

/* ---------- état ----------
   S : état de la partie (en ligne, l'hôte détient le vrai, les invités en reçoivent une copie)
   NET : connexion réseau (local, hôte ou invité)
   S.queue : ordre de passage ; à chaque manche, les deux premiers joueurs connectés s'affrontent
   Journal, derniers coups et messages système sont rangés en codes (m) + valeurs (v) :
   chacun les lit dans sa langue, et les joueurs y sont désignés par leur numéro. */
let S;
let NET = {role: 'local'};
let tab = 'local';
let lastScreen = null;
let cursor = null;   // colonne choisie au clavier
let animKey = '';    // dernier coup déjà animé (le pion ne retombe pas à chaque affichage)
let botT = 0, botKey = '';
let lastStatus = null;
const fresh = () => ({screen: 'setup', online: false, players: [], settings: {laps: 2, size: '7x6', level: 2}, round: 0, queue: [], prev: null, g: null, journal: []});

const online = () => NET.role !== 'local';
const isClient = () => NET.role === 'client';
const me = () => NET.me;
const pName = p => !p ? '?' : p.bot ? t('bot') : p.name;
const pn = i => pName(S.players[i]);

function save() {
  if (online()) return;
  try { localStorage.setItem(KEY + 'state', JSON.stringify(S)); } catch (e) {}
}
function totalRounds(n = S.players.length) {
  const k = S.settings.laps;
  return n <= 2 ? [1, 3, 5, 7][k - 1] || 3 : k * (n - 1);
}
const curP = () => S.g.turn === 1 ? S.g.a : S.g.b;
const inMatch = i => !!S.g && (i === S.g.a || i === S.g.b);
const colorOf = i => !S.g ? 0 : i === S.g.a ? 1 : i === S.g.b ? 2 : 0;
// en ligne, la manche s'arrête si l'un des deux joueurs s'est déconnecté
const pausedBy = () => { const g = S.g; if (!g || g.over) return -1; return S.players[g.a].off ? g.a : S.players[g.b].off ? g.b : -1; };
const myTurn = () => {
  const g = S.g;
  if (!g || g.over || pausedBy() >= 0) return false;
  return online() ? curP() === me() : !S.players[curP()].bot;
};

// valeurs du journal : numéros de joueurs -> prénoms, listes -> texte
function vars(v) {
  const o = {...v};
  for (const k of ['p', 'w', 'l', 'a', 'b']) if (k in o) o[k] = pn(o[k]);
  if (Array.isArray(v.ps)) o.ps = v.ps.map(pn).join(', ');
  // seulement les paires [joueur, points] (un hôte modifié pourrait envoyer autre chose)
  if (Array.isArray(v.d)) o.d = v.d.filter(Array.isArray).map(([i, x]) => `${pn(i)} +${x}`).join(', ');
  if (Array.isArray(v.rank)) o.rank = v.rank.filter(Array.isArray).map(([i, x], k) => `${k + 1}. ${pn(i)} (${pts(x)})`).join(', ');
  if (typeof v.size === 'string') o.size = v.size.replace('x', ' × ');
  return o;
}
const jText = e => t('j.' + e.m, vars(e.v || {}));
const logText = l => t('log.' + l.m, vars(l.v || {}));

/* ---------- dessin d'accueil : une petite grille avec une diagonale gagnante ---------- */
function heroSVG() {
  const P = ['.......', '.......', '...1...', '..12...', '.1211..', '122212.'];
  let s = '<svg viewBox="0 0 7 6" aria-hidden="true">';
  P.forEach((row, r) => [...row].forEach((v, c) => {
    s += v === '.' ? `<circle class="hole" cx="${c + .5}" cy="${r + .5}" r=".36"/>` : `<circle class="d${v}" cx="${c + .5}" cy="${r + .5}" r=".4"/>`;
  }));
  return s + '<line class="win" x1=".5" y1="5.5" x2="3.5" y2="2.5"/></svg>';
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
  // petit écran : quand ton tour arrive, la discussion se replie pour libérer la grille,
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
  $('level').value = S.settings.level;
  $('levelField').hidden = !solo;
  // à deux : un nombre de manches ; à plus : des tours, où chacun entre au moins une fois en jeu
  const m = Math.max(n + (solo ? 1 : 0), 2);
  $('laps').innerHTML = [1, 2, 3, 4].map(k => `<option value="${k}">${esc(m <= 2
    ? t('laps.rounds', {n: [1, 3, 5, 7][k - 1]})
    : t('laps.tours', {k, n: k * (m - 1)}))}</option>`).join('');
  $('laps').value = S.settings.laps;
  for (const id of ['size', 'laps', 'level']) $(id).disabled = client;
  $('start').hidden = client;
  $('start').disabled = inRoom ? n < 2 : n === 0;
  $('start').textContent = t(inRoom && n < 2 ? 'start.wait2' : solo ? 'start.bot' : 'start');
  $('waitTxt').hidden = !client;
  $('leaveRoom').hidden = !inRoom;
}

function renderPlay() {
  const g = S.g, pz = pausedBy();
  const you = i => online() && i === me() ? ` <em>${esc(t('tag.you'))}</em>` : '';
  $('match').innerHTML = `<span class="who${!g.over && g.turn === 1 ? ' now' : ''}">${disc(1)}<b>${esc(pn(g.a))}</b>${you(g.a)}</span>`
    + `<span class="vs">${esc(t('vs'))}</span>`
    + `<span class="who${!g.over && g.turn === 2 ? ' now' : ''}">${disc(2)}<b>${esc(pn(g.b))}</b>${you(g.b)}</span>`;

  // la grille : une colonne = un bouton
  const can = myTurn();
  const key = S.round + ':' + g.moves;
  const anim = g.last && animKey !== key ? g.last : null;
  animKey = key;
  if (cursor != null && cursor >= g.C) cursor = null;
  const win = new Set((g.line || []).map(([r, c]) => r + ',' + c));
  const grid = $('grid');
  grid.parentElement.style.setProperty('--cols', g.C);
  grid.parentElement.style.setProperty('--rows', g.R);
  grid.dataset.turn = g.turn;
  grid.classList.toggle('locked', !can && !g.over);
  let html = '';
  for (let c = 0; c < g.C; c++) {
    const land = C4.landRow(g.board, c);
    html += `<button class="col${cursor === c ? ' cur' : ''}" data-c="${c}"${can && land >= 0 ? '' : ' disabled'} aria-label="${esc(t(land < 0 ? 'col.full' : 'col', {n: c + 1}))}">`;
    for (let r = 0; r < g.R; r++) {
      const v = g.board[r][c];
      const cls = 'cell' + (r === land && can ? ' land' : '') + (win.has(r + ',' + c) ? ' win' : '');
      const drop = anim && anim[0] === r && anim[1] === c;
      html += `<span class="${cls}">${v ? `<i class="tok p${v}${drop ? ' drop' : ''}" style="--d:${r + 1}"></i>` : ''}</span>`;
    }
    html += '</button>';
  }
  grid.innerHTML = html;
  const L = g.line || [];
  const svg = $('winLine');
  svg.setAttribute('viewBox', `0 0 ${g.C} ${g.R}`);
  const seg = cls => `<line class="${cls}" x1="${L[0][1] + .5}" y1="${L[0][0] + .5}" x2="${L[L.length - 1][1] + .5}" y2="${L[L.length - 1][0] + .5}" vector-effect="non-scaling-stroke"/>`;
  svg.innerHTML = L.length >= 2 ? seg('under') + seg('over') : '';
  svg.classList.toggle('late', !!anim);

  // à qui de jouer
  const P = S.players[curP()];
  let tt = '';
  if (g.over) tt = '';
  else if (pz >= 0) tt = esc(t('turn.paused'));
  else if (!online() && P.bot) tt = `${disc(g.turn)} ${esc(t('turn.bot'))}`;
  else if (online() && curP() === me()) tt = `${disc(g.turn)} ${t('turn.me')}`;
  else tt = `${disc(g.turn)} <span>${th('turn.other', {name: pName(P)})}</span>`;
  $('turn').innerHTML = tt;
  $('spect').hidden = !(online() && !inMatch(me()) && !g.over);

  $('pauseBox').hidden = pz < 0;
  if (pz >= 0) {
    $('pauseTxt').textContent = t('pause', {name: pn(pz)});
    $('forfeit').hidden = NET.role !== 'host';
    $('forfeit').textContent = t('forfeit', {name: pn(pz === g.a ? g.b : g.a)});
  }

  // fin de manche
  $('result').hidden = !g.over;
  if (g.over) {
    const last = S.round + 1 >= totalRounds();
    const W = g.winner ? (g.winner === 1 ? g.a : g.b) : -1, Lp = g.winner ? (g.winner === 1 ? g.b : g.a) : -1;
    if (g.over === 'draw') { $('rTitle').textContent = t('res.draw'); $('rSub').textContent = t('res.drawSub'); }
    else {
      const wp = S.players[W];
      $('rTitle').innerHTML = (online() && W === me()) || (!online() && !wp.bot && S.players.some(p => p.bot))
        ? esc(t('res.youWin')) : th('res.wins', {_disc: disc(g.winner), name: pName(wp)});
      $('rSub').textContent = g.forfeit === 'abandon' ? t('res.resigned', {name: pn(Lp)})
        : g.forfeit === 'depart' ? t('res.left', {name: pn(Lp)})
        : t('res.line', {kind: lineKind(g.line)});
    }
    $('rDeltas').innerHTML = Object.entries(g.delta).filter(([, v]) => v).sort((a, b) => b[1] - a[1])
      .map(([i, v]) => `<li><span>${esc(pn(+i))}</span><b>+${esc(pts(v))}</b></li>`).join('');
    $('rNext').disabled = isClient();
    $('rNext').textContent = t(isClient() ? 'next.wait' : last ? 'next.rank' : 'next.round');
  }

  $('log').innerHTML = g.log.slice(-4).reverse().map(l => `<li>${esc(logText(l))}</li>`).join('');
  const waiting = S.queue.filter(i => !inMatch(i) && S.players[i] && !S.players[i].off).map(pn);
  $('queue').hidden = !waiting.length;
  $('queue').textContent = t('queue', {list: waiting.join(', ')});
  // abandonner : sur le même écran, le joueur dont c'est le tour ; en ligne, chacun des deux joueurs
  $('resign').hidden = !!g.over || pz >= 0 || (online() ? !inMatch(me()) : P.bot);

  $('scores').innerHTML = S.players.map((p, i) => {
    const col = colorOf(i);
    const cls = 'chip' + (!g.over && i === curP() ? ' now' : '') + (col ? '' : ' out') + (p.off ? ' out' : '');
    const tags = [col ? t('color.' + col) : '', online() && i === me() ? t('tag.you') : '', p.off ? t('tag.off') : ''].filter(Boolean).join(' · ');
    return `<div class="${cls}">${col ? disc(col) : ''}<b>${esc(pName(p))}</b><span>${esc(pts(p.score))}</span>${tags ? `<em>${esc(tags)}</em>` : ''}</div>`;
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
  S.round = 0; S.prev = null; S.g = null;
  S.queue = S.players.map((_, i) => i);
  S.journal = [];
  const bot = S.players.some(p => p.bot);
  jr('sys', 'start', {ps: S.players.map((_, i) => i), lvl: bot ? S.settings.level : 0, size: S.settings.size, n: totalRounds()});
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
  const [R, C] = SIZES[S.settings.size] || SIZES['7x6'];
  S.g = {R, C, board: C4.emptyBoard(R, C), a: pair[0], b: pair[1], turn: 1, moves: 0, over: null, winner: 0, line: [], last: null, forfeit: '', delta: {}, log: []};
  S.prev = {a: pair[0], b: pair[1]};
  S.screen = 'play';
  cursor = null;
  jr('round', 'round', {r: S.round + 1, a: pair[0], b: pair[1]});
  jr('sys', 'first', {p: pair[0]});
}

function addPts(i, p) { S.players[i].score += p; S.g.delta[i] = (S.g.delta[i] || 0) + p; }

function playCol(c) {
  const g = S.g, r = C4.landRow(g.board, c);
  if (r < 0) return;
  const who = g.turn, p = curP();
  g.board[r][c] = who; g.moves++; g.last = [r, c];
  g.log.push({m: 'move', v: {p, c: c + 1}});
  jr('move', 'move', {p, c: c + 1});
  const line = C4.lineAt(g.board, r, c);
  if (line) return finish(who, line, '');
  if (C4.full(g.board)) return finish(0, [], '');
  g.turn = 3 - who;
}

// color : couleur gagnante (0 = match nul) ; forfeit : '', 'abandon' ou 'depart'
function finish(color, line, forfeit) {
  const g = S.g;
  g.over = color ? 'win' : 'draw';
  g.winner = color; g.line = line; g.forfeit = forfeit;
  if (color) {
    const w = color === 1 ? g.a : g.b, l = color === 1 ? g.b : g.a;
    addPts(w, 3);
    if (forfeit === 'abandon') jr('win', 'resign', {w, l});
    else if (forfeit === 'depart') jr('win', 'left', {w, l});
    else jr('win', 'win', {w, n: line.length, kind: lineKind(line)});
    g.log.push({m: 'win', v: {p: w}});
    // le gagnant reste en tête de file, le perdant passe derrière
    S.queue = [w, ...S.queue.filter(i => i !== w && i !== l), l];
  } else {
    addPts(g.a, 1); addPts(g.b, 1);
    jr('draw', 'draw');
    g.log.push({m: 'draw', v: {}});
    S.queue = [...S.queue.filter(i => i !== g.a && i !== g.b), g.a, g.b];
  }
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
// Une action refusée ne change rien : rien à enregistrer ni à renvoyer (sinon une rafale d'actions invalides
// renverrait l'état complet, journal compris, à tous les invités).
function apply(a, actor) {
  const free = actor == null, g = S.g;
  const playing = S.screen === 'play' && g && !g.over && pausedBy() < 0;
  switch (a && a.k) {
    case 'drop': {
      const c = typeof a.c === 'number' ? Math.trunc(a.c) : -1;
      if (!(playing && c >= 0 && c < g.C && C4.landRow(g.board, c) >= 0 && (free ? !S.players[curP()].bot : actor === curP()))) return;
      playCol(c);
      break;
    }
    case 'resign': {
      if (!playing) return;
      const who = free ? curP() : actor;
      if (!inMatch(who) || S.players[who].bot) return;
      finish(who === g.a ? 2 : 1, [], 'abandon');
      break;
    }
    case 'forfeit': {
      // l'hôte attribue la victoire quand un joueur de la manche ne revient pas
      const pz = pausedBy();
      if (NET.role !== 'host' || actor !== 0 || pz < 0) return;
      finish(pz === g.a ? 2 : 1, [], 'depart');
      break;
    }
    case 'next': if (!(S.screen === 'play' && g && g.over && (free || actor === 0))) return; nextRound(); break;
    default: return;
  }
  commit();
}

// Une action venant de l'interface : sur le même écran ou chez l'hôte elle s'applique, chez un invité elle part à l'hôte.
function act(a) {
  // chez l'invité, on redessine tout de suite (la colonne choisie s'efface) : une action refusée par l'hôte ne renvoie rien
  if (isClient()) { try { NET.conn.send({t: 'act', a}); } catch (e) {} render(); }
  else apply(a, online() ? me() : null);
}

// Enregistre, envoie l'état à tous les invités, redessine.
function commit() {
  save();
  if (NET.role === 'host') {
    const s = view();
    for (const [c] of NET.conns) if (c.open) c.send({t: 'state', s});
  }
  render();
}
// rien de secret au 4 en ligne : tout le monde reçoit la même copie
function view() { const s = JSON.parse(JSON.stringify(S)); delete s.prev; return s; }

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
    const c = C4.bestMove(g.board, g.turn, S.settings.level);
    if (c >= 0) { playCol(c); commit(); }
  }, 650);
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

// connexion en cours (salle créée ou rejointe) : un 2e clic n'en lance pas une autre
// (sinon une 2e salle restait ouverte en douce) ; relâchée quand la connexion est détruite (échec, « Quitter »)
let pend = null;
const busy = () => !!pend && !pend.destroyed;
async function createRoom() {
  const name = cleanName($('oname').value);
  if (!name) { status('st.name'); $('oname').focus(); return; }
  if (busy()) return;
  pend = {destroyed: false};
  remember(name);
  status('st.creating', {}, true);
  try { await loadPeer(); } catch (e) { pend = null; status('st.lib'); return; }
  const code = genCode();
  const peer = pend = new Peer(PREFIX + code);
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
      // une seule présentation par connexion (sinon un invité modifié créerait des joueurs fantômes, jamais marqués hors ligne)
      if (conn.hi) return;
      conn.hi = true;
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
   Tout est revérifié (types, bornes, cases de la grille, numéros de joueurs) avant affichage :
   un hôte au jeu modifié ne peut ni injecter de code ni faire planter la page des invités. */
// seulement des nombres et des textes (un objet piégé ferait lever une exception à la conversion)
const num = (v, d = 0) => (typeof v === 'number' || typeof v === 'string') && Number.isFinite(+v) ? Math.trunc(+v) : d;
const str = (v, n) => (typeof v === 'number' || typeof v === 'string' ? String(v) : '').slice(0, n);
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
function cleanState(s) {
  if (!s || typeof s !== 'object' || !Array.isArray(s.players)) return null;
  const players = s.players.slice(0, 10).map(p => ({name: cleanName(p && p.name) || '?', score: num(p && p.score), off: !!(p && p.off)}));
  if (!players.length) return null;
  const pi = v => { const i = num(v, -1); return i >= 0 && i < players.length ? i : -1; };
  const set = s.settings || {};
  const settings = {laps: [1, 2, 3, 4].includes(num(set.laps)) ? num(set.laps) : 2, size: Object.keys(SIZES).includes(set.size) ? set.size : '7x6', level: [1, 2, 3].includes(num(set.level)) ? num(set.level) : 2};
  const screen = ['setup', 'play', 'end'].includes(s.screen) ? s.screen : 'setup';
  let g = null;
  if (s.g && typeof s.g === 'object') {
    const G = s.g, size = Object.values(SIZES).find(([R, C]) => R === num(G.R) && C === num(G.C));
    const a = pi(G.a), b = pi(G.b);
    if (size && a >= 0 && b >= 0 && a !== b && Array.isArray(G.board)) {
      const [R, C] = size;
      const board = Array.from({length: R}, (_, r) => Array.from({length: C}, (_, c) => {
        const v = num(Array.isArray(G.board[r]) ? G.board[r][c] : 0);
        return v === 1 || v === 2 ? v : 0;
      }));
      const rc = p => Array.isArray(p) && num(p[0], -1) >= 0 && num(p[0]) < R && num(p[1], -1) >= 0 && num(p[1]) < C ? [num(p[0]), num(p[1])] : null;
      const delta = {};
      for (const [k, v] of Object.entries(G.delta && typeof G.delta === 'object' ? G.delta : {})) { const i = pi(k); if (i >= 0) delta[i] = num(v); }
      const over = G.over === 'win' || G.over === 'draw' ? G.over : null;
      const winner = over === 'win' ? (num(G.winner) === 2 ? 2 : 1) : 0;
      g = {R, C, board, a, b, turn: num(G.turn) === 2 ? 2 : 1, moves: Math.min(Math.max(0, num(G.moves)), R * C), over, winner,
        line: (Array.isArray(G.line) ? G.line : []).slice(0, 9).map(rc).filter(Boolean), last: rc(G.last),
        forfeit: ['abandon', 'depart'].includes(G.forfeit) ? G.forfeit : '', delta,
        log: (Array.isArray(G.log) ? G.log : []).slice(-10).map(l => l && typeof l === 'object' ? {m: code(l.m), v: cleanVars(l.v)} : null).filter(l => l && l.m)};
      if (over === 'win' && !g.forfeit && g.line.length < 2) g.forfeit = 'abandon';
    }
  }
  if (screen === 'play' && !g) return null;
  const queue = [...new Set((Array.isArray(s.queue) ? s.queue : []).slice(0, 10).map(pi).filter(i => i >= 0))];
  const journal = (Array.isArray(s.journal) ? s.journal : []).slice(-1500)
    .map(e => e && typeof e === 'object' ? {r: num(e.r), k: code(e.k, 10), m: code(e.m), v: cleanVars(e.v), at: num(e.at)} : null).filter(e => e && e.m);
  return {screen, online: true, players, settings, round: Math.min(Math.max(0, num(s.round)), 1000), queue, prev: null, g, journal};
}

async function joinRoom(codeArg) {
  const name = cleanName($('oname').value);
  const rc = String(codeArg || $('ocode').value).trim().toUpperCase();
  if (!name) { status('st.name'); $('oname').focus(); return; }
  if (!/^[A-Z0-9]{5}$/.test(rc)) { status('st.code5'); $('ocode').focus(); return; }
  if (busy()) return;
  pend = {destroyed: false};
  remember(name);
  status('st.connecting', {code: rc}, true);
  try { await loadPeer(); } catch (e) { pend = null; status('st.lib'); return; }
  const peer = pend = new Peer();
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
    if (st && st.settings) s.settings = {...s.settings, ...st.settings};
  } catch (e) {}
  // prénoms retenus : seulement des prénoms valides et distincts
  try { (JSON.parse(localStorage.getItem(KEY + 'names')) || []).slice(0, 10).forEach(name => { name = cleanName(name); if (name && !s.players.some(p => p.name.toLowerCase() === name.toLowerCase())) s.players.push({name, score: 0}); }); } catch (e) {}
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

$('heroArt').innerHTML = heroSVG();
$('langBtn').addEventListener('click', switchLang);
// Un vrai toucher ou clic sur une colonne commence sur cette colonne. Sur téléphone, un « clic fantôme »
// peut tomber sur la grille quand le clavier se ferme (après « Envoyer » dans la discussion) : il est ignoré.
// Les clics au clavier (Entrée, Espace : detail 0) restent acceptés.
let downCol = null, downAt = 0;
$('grid').addEventListener('pointerdown', e => { const b = e.target.closest('.col'); downCol = b ? b.dataset.c : null; downAt = Date.now(); });
$('grid').addEventListener('click', e => {
  const b = e.target.closest('.col');
  if (!b || b.disabled) return;
  if (e.detail > 0 && (downCol !== b.dataset.c || Date.now() - downAt > 3000)) return;
  downCol = null;
  cursor = null; act({k: 'drop', c: +b.dataset.c});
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
$('laps').addEventListener('change', e => { S.settings.laps = +e.target.value; commit(); });
$('level').addEventListener('change', e => { S.settings.level = +e.target.value; commit(); });
$('start').addEventListener('click', () => {
  if (isClient() || (online() ? S.players.length < 2 : !S.players.length)) return;
  startGame(); commit();
});

$('rNext').addEventListener('click', () => act({k: 'next'}));
$('resign').addEventListener('click', () => {
  const g = S.g, other = online() ? (me() === g.a ? g.b : g.a) : (curP() === g.a ? g.b : g.a);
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

document.addEventListener('keydown', e => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.key === 'Escape' && !$('emoPop').hidden) { emoPick(false); $('chatInput').focus(); return; }
  if (e.key === 'Escape') { $('confirm').hidden = true; $('notice').hidden = true; $('journal').hidden = true; if (chatOpen) toggleChat(false); return; }
  if (S.screen !== 'play' || !$('confirm').hidden || !$('journal').hidden || typingIn(e)) return;
  const g = S.g;
  if (g.over) { if (e.key === 'Enter' && !isClient()) { act({k: 'next'}); e.preventDefault(); } return; }
  if (!myTurn()) return;
  const n = +e.key;
  if (n >= 1 && n <= g.C) { cursor = null; act({k: 'drop', c: n - 1}); e.preventDefault(); return; }
  if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
    const d = e.key === 'ArrowLeft' ? -1 : 1;
    cursor = cursor == null ? Math.floor(g.C / 2) : (cursor + d + g.C) % g.C;
    render(); e.preventDefault(); return;
  }
  if ((e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowDown') && cursor != null && !e.target.closest('button')) {
    act({k: 'drop', c: cursor}); e.preventDefault();
  }
});

/* ---------- démarrage ---------- */
I18N.apply();
if (innerWidth >= 820) $('rulesBox').open = true;

let saved = null;
try { saved = JSON.parse(localStorage.getItem(KEY + 'state')); } catch (e) {}
// une sauvegarde d'avant les traductions (journal en texte) n'est pas reprise
const okSave = saved && saved.screen && Array.isArray(saved.players) && !saved.online && saved.settings
  && (saved.screen !== 'play' || (saved.g && Array.isArray(saved.g.board)))
  && (!Array.isArray(saved.journal) || saved.journal.every(e => e && e.m));
S = okSave ? saved : freshWithNames();
if (!Array.isArray(S.journal)) S.journal = [];
if (!Array.isArray(S.queue)) S.queue = [];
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
  // sauvegarde abîmée (elle ferait planter chaque visite) : on l'efface et on repart d'une partie neuve, avec les prénoms retenus
  try { localStorage.removeItem(KEY + 'state'); } catch (e2) {}
  stopBot();
  S = freshWithNames();
  render();
}
if (invite && !$('oname').value) $('oname').focus();
}
