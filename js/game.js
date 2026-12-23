{
const C4 = window.C4;
const SIZES = {'7x6': [6, 7], '9x7': [7, 9]}; // [lignes, colonnes]
const LEVELS = {1: 'facile', 2: 'moyen', 3: 'difficile'};
const COLOR = {1: 'rouge', 2: 'bleu'};
const PEER_LIB = 'https://cdn.jsdelivr.net/npm/peerjs@1.5.4/dist/peerjs.min.js';
// empreinte du fichier : si le CDN servait un fichier modifié, le navigateur refuserait de l'exécuter
const PEER_SRI = 'sha384-nlUQ8ZqCbvStErob+biJNzSgltf6urV3VGqhfIfzhmg9RXmpeRm76ELw0pYnKlTR';
const PREFIX = 'nblab-4enligne-';
const CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const KEY = 'q4.';

const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const pts = v => { const n = Math.trunc(+v) || 0; return n + (Math.abs(n) > 1 ? ' pts' : ' pt'); };
const cleanName = s => String(s || '').trim().replace(/\s+/g, ' ').slice(0, 16);
const disc = v => `<i class="tok p${v}" aria-hidden="true"></i>`;

/* ---------- état ----------
   S : état de la partie (en ligne, l'hôte détient le vrai, les invités en reçoivent une copie)
   NET : connexion réseau (local, hôte ou invité)
   S.queue : ordre de passage ; à chaque manche, les deux premiers joueurs connectés s'affrontent */
let S;
let NET = {role: 'local'};
let tab = 'local';
let lastScreen = null;
let cursor = null;   // colonne choisie au clavier
let animKey = '';    // dernier coup déjà animé (le pion ne retombe pas à chaque affichage)
let botT = 0, botKey = '';
const fresh = () => ({screen: 'setup', online: false, players: [], settings: {laps: 2, size: '7x6', level: 2}, round: 0, queue: [], prev: null, g: null, journal: []});

const online = () => NET.role !== 'local';
const isClient = () => NET.role === 'client';
const me = () => NET.me;

function save() {
  if (online()) return;
  try { localStorage.setItem(KEY + 'state', JSON.stringify(S)); } catch (e) {}
}
const humans = () => S.players.filter(p => !p.bot).length;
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
  $('quit').textContent = online() ? 'Quitter la salle' : 'Quitter la partie';
  $('net').hidden = !online();
  // petit écran : quand ton tour arrive, la discussion se replie pour libérer la grille
  const turnNow = online() && S.screen === 'play' && myTurn();
  if (turnNow && !wasMyTurn && chatOpen && innerWidth < 1000) chatOpen = false;
  wasMyTurn = turnNow;
  document.body.classList.toggle('online', online());
  document.body.classList.toggle('chat-open', online() && chatOpen);
  $('chatBtn').hidden = !online() || chatOpen;
  $('chat').hidden = !online() || !chatOpen;
  $('net').textContent = online() ? 'En ligne · salle ' + NET.code : '';
  $('info').textContent = S.screen === 'play' ? 'Manche ' + (S.round + 1) + ' / ' + totalRounds() : '';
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
    const tags = [inRoom && i === 0 ? 'hôte' : '', inRoom && i === me() ? 'toi' : '', p.off ? 'hors ligne' : ''].filter(Boolean).join(' · ');
    const rm = inRoom ? '' : `<button class="btn ghost" data-rm="${i}" aria-label="Retirer ${esc(p.name)}">Retirer</button>`;
    return `<li class="${p.off ? 'off' : ''}"><span class="num">${i + 1}.</span><b>${esc(p.name)}</b>${tags ? `<em>${tags}</em>` : ''}${rm}</li>`;
  }).join('') || '<li class="muted" style="border-style:dotted">Ajoute un joueur pour jouer contre l\'ordinateur, ou deux pour jouer entre amis.</li>';

  const client = isClient(), solo = !inRoom && n === 1;
  $('size').value = S.settings.size;
  $('level').value = S.settings.level;
  $('levelField').hidden = !solo;
  const m = Math.max(n + (solo ? 1 : 0), 2);
  // à deux : un nombre de manches ; à plus : des tours, où chacun entre au moins une fois en jeu
  $('laps').innerHTML = [1, 2, 3, 4].map(k => `<option value="${k}">${m <= 2
    ? `${[1, 3, 5, 7][k - 1]} manche${k > 1 ? 's' : ''}`
    : `${k} tour${k > 1 ? 's' : ''} (${k * (m - 1)} manches)`}</option>`).join('');
  $('laps').value = S.settings.laps;
  for (const id of ['size', 'laps', 'level']) $(id).disabled = client;
  $('start').hidden = client;
  $('start').disabled = inRoom ? n < 2 : n === 0;
  $('start').textContent = inRoom && n < 2 ? 'En attente d\'un deuxième joueur…' : solo ? 'Jouer contre l\'ordinateur' : 'Commencer la partie';
  $('waitTxt').hidden = !client;
  $('leaveRoom').hidden = !inRoom;
}

function renderPlay() {
  const g = S.g, A = S.players[g.a], B = S.players[g.b], pz = pausedBy();
  const you = i => online() && i === me() ? ' <em>toi</em>' : '';
  $('match').innerHTML = `<span class="who${!g.over && g.turn === 1 ? ' now' : ''}">${disc(1)}<b>${esc(A.name)}</b>${you(g.a)}</span>`
    + '<span class="vs">contre</span>'
    + `<span class="who${!g.over && g.turn === 2 ? ' now' : ''}">${disc(2)}<b>${esc(B.name)}</b>${you(g.b)}</span>`;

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
    html += `<button class="col${cursor === c ? ' cur' : ''}" data-c="${c}"${can && land >= 0 ? '' : ' disabled'} aria-label="Colonne ${c + 1}${land < 0 ? ', pleine' : ''}">`;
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
  let t = '';
  if (g.over) t = '';
  else if (pz >= 0) t = 'Manche en pause';
  else if (!online() && P.bot) t = `${disc(g.turn)} L'ordinateur réfléchit…`;
  else if (online() && curP() === me()) t = `${disc(g.turn)} <span class="hl">À toi de jouer !</span>`;
  else t = `${disc(g.turn)} Au tour de <span class="hl">${esc(P.name)}</span>`;
  $('turn').innerHTML = t;
  $('spect').hidden = !(online() && !inMatch(me()) && !g.over);
  $('spect').textContent = 'Tu regardes cette manche. Ton tour viendra !';

  $('pauseBox').hidden = pz < 0;
  if (pz >= 0) {
    const other = S.players[pz === g.a ? g.b : g.a];
    $('pauseTxt').textContent = `${S.players[pz].name} s'est déconnecté. La manche reprend dès son retour (même prénom).`;
    $('forfeit').hidden = NET.role !== 'host';
    $('forfeit').textContent = `Donner la victoire à ${other.name}`;
  }

  // fin de manche
  $('result').hidden = !g.over;
  if (g.over) {
    const last = S.round + 1 >= totalRounds();
    const W = g.winner ? (g.winner === 1 ? g.a : g.b) : -1, Lp = g.winner ? (g.winner === 1 ? g.b : g.a) : -1;
    if (g.over === 'draw') { $('rTitle').textContent = 'Match nul'; $('rSub').textContent = 'La grille est pleine, personne n\'a aligné quatre pions.'; }
    else {
      const wp = S.players[W];
      $('rTitle').innerHTML = (online() && W === me()) || (!online() && !wp.bot && S.players.some(p => p.bot))
        ? 'Tu as gagné !' : `${disc(g.winner)} ${esc(wp.name)} gagne !`;
      $('rSub').textContent = g.forfeit === 'abandon' ? `${S.players[Lp].name} a abandonné la manche.`
        : g.forfeit === 'depart' ? `${S.players[Lp].name} n'est pas revenu.`
        : `Quatre pions alignés ${C4.lineKind(g.line)}.`;
    }
    $('rDeltas').innerHTML = Object.entries(g.delta).filter(([, v]) => v).sort((a, b) => b[1] - a[1])
      .map(([i, v]) => `<li><span>${esc(S.players[i].name)}</span><b>+${pts(v)}</b></li>`).join('');
    $('rNext').disabled = isClient();
    $('rNext').textContent = isClient() ? 'L\'hôte lance la suite…' : last ? 'Voir le classement' : 'Manche suivante';
  }

  $('log').innerHTML = g.log.slice(-4).reverse().map(l => `<li>${esc(l)}</li>`).join('');
  const waiting = S.queue.filter(i => !inMatch(i) && S.players[i] && !S.players[i].off).map(i => S.players[i].name);
  $('queue').hidden = !waiting.length;
  $('queue').textContent = 'Prochains joueurs : ' + waiting.join(', ');
  // abandonner : sur le même écran, le joueur dont c'est le tour ; en ligne, chacun des deux joueurs
  $('resign').hidden = !!g.over || pz >= 0 || (online() ? !inMatch(me()) : P.bot);

  $('scores').innerHTML = S.players.map((p, i) => {
    const col = colorOf(i);
    const cls = 'chip' + (!g.over && i === curP() ? ' now' : '') + (col ? '' : ' out') + (p.off ? ' out' : '');
    const tags = [col ? COLOR[col] : '', online() && i === me() ? 'toi' : '', p.off ? 'hors ligne' : ''].filter(Boolean).join(' · ');
    return `<div class="${cls}">${col ? disc(col) : ''}<b>${esc(p.name)}</b><span>${pts(p.score)}</span>${tags ? `<em>${tags}</em>` : ''}</div>`;
  }).join('');
}

function renderEnd() {
  const list = [...S.players].sort((a, b) => b.score - a.score);
  const max = Math.max(1, list[0].score);
  const top = list.filter(p => p.score === list[0].score);
  const vsBot = S.players.some(p => p.bot);
  if (top.length > 1) $('endTitle').innerHTML = `Égalité entre ${top.map(p => `<span class="hl">${esc(p.name)}</span>`).join(' et ')} !`;
  else if (vsBot) $('endTitle').innerHTML = top[0].bot ? 'L\'ordinateur remporte la partie.' : '<span class="hl">Bravo</span>, tu remportes la partie !';
  else $('endTitle').innerHTML = `<span class="hl">${esc(top[0].name)}</span> remporte la partie !`;
  let pos = 0, prev = null;
  $('rank').innerHTML = list.map((p, i) => {
    if (p.score !== prev) { pos = i + 1; prev = p.score; }
    return `<div class="rk"><span class="pos">${pos}.</span><div class="bar"><i style="width:${Math.max(6, p.score / max * 100)}%"></i><span>${esc(p.name)}</span></div><span class="pts">${pts(p.score)}</span></div>`;
  }).join('');
  $('again').hidden = $('newgame').hidden = isClient();
  $('newgame').textContent = online() ? 'Retour au salon' : 'Changer les joueurs';
  $('endWait').textContent = isClient() ? 'L\'hôte peut relancer une partie.' : '';
}

/* ---------- journal de la partie ----------
   k : round (début de manche), move, win, draw, pts, sys */
function jr(k, t) {
  if (!Array.isArray(S.journal)) S.journal = [];
  S.journal.push({r: S.round + 1, k, t, at: Date.now()});
  if (S.journal.length > 1500) S.journal.shift();
}
const ptsList = d => Object.entries(d).filter(([, v]) => v).sort((a, b) => b[1] - a[1]).map(([i, v]) => `${S.players[i].name} +${v}`).join(', ');

/* ---------- règles du jeu (exécutées par l'hôte, ou sur le même écran) ---------- */
function startGame() {
  S.players = S.players.filter(p => !p.bot);
  if (!online() && S.players.length === 1) S.players.push({name: 'Ordinateur', bot: true, score: 0});
  if (S.players.length < 2) return;
  S.players.forEach(p => p.score = 0);
  S.round = 0; S.prev = null; S.g = null;
  S.queue = S.players.map((_, i) => i);
  S.journal = [];
  const bot = S.players.find(p => p.bot);
  jr('sys', `Début de la partie · ${S.players.map(p => p.name).join(', ')}${bot ? ` (niveau ${LEVELS[S.settings.level]})` : ''} · grille ${S.settings.size.replace('x', ' × ')} · ${totalRounds()} manche${totalRounds() > 1 ? 's' : ''}`);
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
  if (!pair) return endGame('plus assez de joueurs connectés');
  const [R, C] = SIZES[S.settings.size] || SIZES['7x6'];
  S.g = {R, C, board: C4.emptyBoard(R, C), a: pair[0], b: pair[1], turn: 1, moves: 0, over: null, winner: 0, line: [], last: null, forfeit: '', delta: {}, log: []};
  S.prev = {a: pair[0], b: pair[1]};
  S.screen = 'play';
  cursor = null;
  jr('round', `Manche ${S.round + 1} · ${S.players[pair[0]].name} (rouge) contre ${S.players[pair[1]].name} (bleu)`);
  jr('sys', `${S.players[pair[0]].name} commence`);
}

function addPts(i, p) { S.players[i].score += p; S.g.delta[i] = (S.g.delta[i] || 0) + p; }

function playCol(c) {
  const g = S.g, r = C4.landRow(g.board, c);
  if (r < 0) return;
  const who = g.turn, name = S.players[curP()].name;
  g.board[r][c] = who; g.moves++; g.last = [r, c];
  g.log.push(`${name} : colonne ${c + 1}`);
  jr('move', `${name} joue en colonne ${c + 1}`);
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
    const wn = S.players[w].name, ln = S.players[l].name;
    jr('win', forfeit === 'abandon' ? `${ln} abandonne : ${wn} gagne la manche (+3)`
      : forfeit === 'depart' ? `${ln} n'est pas revenu : ${wn} gagne la manche (+3)`
      : `${wn} aligne ${line.length} pions ${C4.lineKind(line)} et gagne la manche (+3)`);
    g.log.push(`${wn} gagne la manche`);
    // le gagnant reste en tête de file, le perdant passe derrière
    S.queue = [w, ...S.queue.filter(i => i !== w && i !== l), l];
  } else {
    addPts(g.a, 1); addPts(g.b, 1);
    jr('draw', 'Grille pleine : match nul (+1 chacun)');
    g.log.push('Match nul');
    S.queue = [...S.queue.filter(i => i !== g.a && i !== g.b), g.a, g.b];
  }
  const pl = ptsList(g.delta);
  if (pl) jr('pts', 'Points de la manche : ' + pl);
}

function endGame(why) {
  S.screen = 'end';
  jr('sys', 'Fin de la partie' + (why ? ` (${why})` : '') + ' · ' + [...S.players].sort((a, b) => b.score - a.score).map((p, i) => `${i + 1}. ${p.name} (${pts(p.score)})`).join(', '));
}

function nextRound() {
  if (S.round + 1 >= totalRounds()) return endGame('');
  S.round++;
  S.g = null;
  beginRound();
  if (S.screen === 'end') S.round--; // l'arrêt anticipé appartient à la dernière manche jouée
}

// Toute action de jeu passe par ici. actor = index du joueur qui agit (null sur le même écran).
function apply(a, actor) {
  const free = actor == null, g = S.g;
  const playing = S.screen === 'play' && g && !g.over && pausedBy() < 0;
  switch (a && a.k) {
    case 'drop': {
      const c = Math.trunc(+a.c);
      if (playing && c >= 0 && c < g.C && (free ? !S.players[curP()].bot : actor === curP())) playCol(c);
      break;
    }
    case 'resign': {
      if (!playing) break;
      const who = free ? curP() : actor;
      if (!inMatch(who) || S.players[who].bot) break;
      finish(who === g.a ? 2 : 1, [], 'abandon');
      break;
    }
    case 'forfeit': {
      // l'hôte attribue la victoire quand un joueur de la manche ne revient pas
      const pz = pausedBy();
      if (NET.role !== 'host' || actor !== 0 || pz < 0) break;
      finish(pz === g.a ? 2 : 1, [], 'depart');
      break;
    }
    case 'next': if (S.screen === 'play' && g && g.over && (free || actor === 0)) nextRound(); break;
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
        S.players[i].off = false; // retour d'un joueur déconnecté : il retrouve son score et sa place
        conn.back = true;
      } else {
        if (S.players.length >= 10) { conn.send({t: 'err', msg: 'La salle est pleine (10 joueurs).'}); setTimeout(() => conn.close(), 500); return; }
        S.players.push({name, score: 0});
        i = S.players.length - 1;
        if (S.screen !== 'setup') S.queue.push(i); // il entrera en jeu à son tour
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
      const playing = S.screen === 'play' && S.g && !S.g.over && inMatch(i);
      jr('sys', `${gone} s'est déconnecté${playing ? ', la manche est en pause' : ''}`);
    }
    commit();
    if (gone) sysChat(`${gone} a quitté la salle`);
  };
  conn.on('close', drop);
  conn.on('error', drop);
}

/* ---------- un invité ne fait pas confiance à ce que l'hôte envoie ----------
   Tout est revérifié (types, bornes, cases de la grille, numéros de joueurs) avant affichage :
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
  const settings = {laps: [1, 2, 3, 4].includes(+set.laps) ? +set.laps : 2, size: SIZES[set.size] ? set.size : '7x6', level: [1, 2, 3].includes(+set.level) ? +set.level : 2};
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
        log: (Array.isArray(G.log) ? G.log : []).slice(-10).map(x => str(x, 200))};
      if (over === 'win' && !g.forfeit && g.line.length < 2) g.forfeit = 'abandon';
    }
  }
  if (screen === 'play' && !g) return null;
  const queue = [...new Set((Array.isArray(s.queue) ? s.queue : []).slice(0, 10).map(pi).filter(i => i >= 0))];
  const journal = (Array.isArray(s.journal) ? s.journal : []).slice(-1500)
    .map(e => e && typeof e === 'object' ? {r: num(e.r), k: str(e.k, 10).replace(/[^a-z]/g, ''), t: str(e.t, 300), at: num(e.at)} : null).filter(Boolean);
  return {screen, online: true, players, settings, round: Math.min(Math.max(0, num(s.round)), 1000), queue, prev: null, g, journal};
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
        if (!welcomed) { welcomed = true; clearTimeout(timer); stopBot(); NET = {role: 'client', peer, conn, code, me}; status(''); }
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
  return 'Journal de la partie · 4 en ligne\n' + (S.journal || []).map(e => `[${hhmm(e.at)}] ${e.k === 'round' ? '\n== ' + e.t + ' ==' : e.t}`).join('\n');
}
function openJournal() { $('journal').hidden = false; renderJournal(); $('jClose').focus(); }

/* ---------- discussion (en ligne seulement ; l'hôte relaie tous les messages) ---------- */
let CHAT = [], unread = 0, chatOpen = false, peekT = 0, wasMyTurn = false;
const myName = () => (S.players[me()] || {}).name;

function broadcastChat(m) {
  for (const [c] of NET.conns) if (c.open) c.send({t: 'chat', m});
  pushChat(m);
}
function hostChat(i, text) {
  const t = String(text || '').replace(/\s+/g, ' ').trim().slice(0, 200);
  if (!t || !S.players[i]) return;
  broadcastChat({from: S.players[i].name, text: t, at: Date.now()});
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
    const t = hhmm(m.at);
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

function remember(name) { try { localStorage.setItem(KEY + 'me', name); } catch (e) {} }
function freshWithNames() {
  const s = fresh();
  try {
    const st = JSON.parse(localStorage.getItem(KEY + 'state'));
    if (st && st.settings) s.settings = {...s.settings, ...st.settings};
  } catch (e) {}
  try { (JSON.parse(localStorage.getItem(KEY + 'names')) || []).forEach(name => s.players.push({name, score: 0})); } catch (e) {}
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
  if (S.players.length >= 10) { $('perr').textContent = '10 joueurs maximum.'; return; }
  if (S.players.some(p => p.name.toLowerCase() === name.toLowerCase())) { $('perr').textContent = 'Ce prénom est déjà pris.'; return; }
  if (name.toLowerCase() === 'ordinateur') { $('perr').textContent = 'Ce prénom est réservé à l\'ordinateur.'; return; }
  S.players.push({name, score: 0});
  $('pname').value = '';
  $('pname').focus();
  commit();
}

$('heroArt').innerHTML = heroSVG();
$('grid').addEventListener('click', e => {
  const b = e.target.closest('.col');
  if (b && !b.disabled) { cursor = null; act({k: 'drop', c: +b.dataset.c}); }
});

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
$('size').addEventListener('change', e => { S.settings.size = e.target.value; commit(); });
$('laps').addEventListener('change', e => { S.settings.laps = +e.target.value; commit(); });
$('level').addEventListener('change', e => { S.settings.level = +e.target.value; commit(); });
$('start').addEventListener('click', () => {
  if (isClient() || (online() ? S.players.length < 2 : !S.players.length)) return;
  startGame(); commit();
});

$('rNext').addEventListener('click', () => act({k: 'next'}));
$('resign').addEventListener('click', () => {
  $('cfTitle').textContent = 'Abandonner la manche ?';
  const g = S.g, other = S.players[online() ? (me() === g.a ? g.b : g.a) : (curP() === g.a ? g.b : g.a)];
  $('cfSub').textContent = `${other.name} gagne la manche et marque 3 points.`;
  $('cfYes').textContent = 'Abandonner';
  $('confirm').dataset.what = 'resign';
  $('confirm').hidden = false; $('cfNo').focus();
});
$('forfeit').addEventListener('click', () => act({k: 'forfeit'}));

$('quit').addEventListener('click', () => {
  $('cfTitle').textContent = online() ? 'Quitter la salle ?' : 'Quitter la partie ?';
  $('cfSub').textContent = NET.role === 'host' ? 'Tu es l\'hôte : la partie s\'arrêtera pour tout le monde.'
    : isClient() ? 'Tu pourras revenir avec le même prénom et retrouver ton score.' : 'Les scores en cours seront perdus.';
  $('cfYes').textContent = 'Quitter';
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
  if (S.screen !== 'play' || !$('confirm').hidden || !$('journal').hidden || /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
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
if (innerWidth >= 820) $('rulesBox').open = true;

let saved = null;
try { saved = JSON.parse(localStorage.getItem(KEY + 'state')); } catch (e) {}
const okSave = saved && saved.screen && Array.isArray(saved.players) && !saved.online && saved.settings
  && (saved.screen !== 'play' || (saved.g && Array.isArray(saved.g.board)));
S = okSave ? saved : freshWithNames();
if (!Array.isArray(S.journal)) S.journal = [];
if (!Array.isArray(S.queue)) S.queue = [];
try { $('oname').value = localStorage.getItem(KEY + 'me') || ''; } catch (e) {}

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
