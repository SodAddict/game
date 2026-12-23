{
const NIM = window.NIM;
const {t, th} = I18N;
const LAYOUTS = ['rows', 'heap']; // pyramide 1-3-5-7, tas de 21
const HUB = '../../'; // le hub, deux dossiers au-dessus (games/<jeu>/)
const PEER_LIB = '../../js/vendor/peerjs.min.js'; // PeerJS 1.5.4, hébergé sur le site
// empreinte du fichier : s'il était modifié, le navigateur refuserait de l'exécuter
const PEER_SRI = 'sha384-nlUQ8ZqCbvStErob+biJNzSgltf6urV3VGqhfIfzhmg9RXmpeRm76ELw0pYnKlTR';
const PREFIX = 'nblab-allumettes-';
const CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const KEY = 'nim.';

const $ = id => document.getElementById(id);
const esc = I18N.esc;
const pts = v => t('pts', {n: Math.trunc(+v) || 0});
const cleanName = s => String(s || '').trim().replace(/\s+/g, ' ').slice(0, 16);
const disc = v => `<i class="tok p${v}" aria-hidden="true"></i>`;
// une allumette : bâton couleur bois au trait d'encre, tête rouge
const STICK = '<svg viewBox="0 0 12 50" aria-hidden="true"><rect class="wood" x="3.7" y="10" width="4.6" height="38" rx="1.6"/><ellipse class="head" cx="6" cy="8" rx="3.4" ry="5"/></svg>';

/* ---------- état ----------
   S : état de la partie (en ligne, l'hôte détient le vrai, les invités en reçoivent une copie)
   NET : connexion réseau (local, hôte ou invité)
   S.queue : ordre de passage ; à chaque manche, les deux premiers joueurs connectés s'affrontent
   S.g.rows : allumettes restantes par rangée ; on prend toujours celles de droite, si bien que
   les places vides d'une rangée sont à sa fin.
   Journal, derniers coups et messages système sont rangés en codes (m) + valeurs (v) :
   chacun les lit dans sa langue, et les joueurs y sont désignés par leur numéro. */
let S;
let NET = {role: 'local'};
let tab = 'local';
let lastScreen = null;
let sel = null;      // allumettes choisies : {row, n} (les n dernières de la rangée)
let animKey = '';    // dernier coup déjà animé (les allumettes ne repartent pas à chaque affichage)
let botT = 0, botKey = '';
let lastStatus = null;
const fresh = () => ({screen: 'setup', online: false, players: [], settings: {laps: 2, layout: 'rows', misere: true, level: 2}, round: 0, queue: [], prev: null, g: null, journal: []});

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
  // paires [joueur, points] : un hôte modifié pourrait y glisser autre chose (un nombre ferait planter l'affichage)
  if (Array.isArray(v.d)) o.d = v.d.filter(Array.isArray).map(([i, x]) => `${pn(i)} +${x}`).join(', ');
  if (Array.isArray(v.rank)) o.rank = v.rank.filter(Array.isArray).map(([i, x], k) => `${k + 1}. ${pn(i)} (${pts(x)})`).join(', ');
  return o;
}
const jText = e => t('j.' + e.m, vars(e.v || {}));
const logText = l => t('log.' + l.m, vars(l.v || {}));

/* ---------- dessin d'accueil : la pyramide, dont deux allumettes déjà barrées ---------- */
function heroSVG() {
  let s = '<svg viewBox="0 0 84 76" aria-hidden="true">';
  for (let r = 0; r < 4; r++) for (let k = 0; k <= 2 * r; k++) {
    const x = 42 + (k - r) * 10, y = 3 + r * 18;
    s += `<rect class="wood" x="${x - 1.1}" y="${y + 3}" width="2.2" height="12" rx=".8"/><ellipse class="head" cx="${x}" cy="${y + 2.8}" rx="1.8" ry="2.5"/>`;
  }
  return s + '<path class="strike" d="M56 73 78 57"/></svg>';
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
  // petit écran : quand ton tour arrive, la discussion se replie pour libérer le plateau,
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
  let secret = false;
  try { secret = localStorage.getItem(KEY + 'secret') === '1'; } catch (e) {}
  $('secretBox').hidden = !secret;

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
  $('layout').value = S.settings.layout;
  $('lastRule').value = S.settings.misere ? 'lose' : 'win';
  $('level').value = S.settings.level;
  $('levelField').hidden = !solo;
  // à deux : un nombre de manches ; à plus : des tours, où chacun entre au moins une fois en jeu
  const m = Math.max(n + (solo ? 1 : 0), 2);
  $('laps').innerHTML = [1, 2, 3, 4].map(k => `<option value="${k}">${esc(m <= 2
    ? t('laps.rounds', {n: [1, 3, 5, 7][k - 1]})
    : t('laps.tours', {k, n: k * (m - 1)}))}</option>`).join('');
  $('laps').value = S.settings.laps;
  for (const id of ['layout', 'lastRule', 'laps', 'level']) $(id).disabled = client;
  $('start').hidden = client;
  $('start').disabled = inRoom ? n < 2 : n === 0;
  $('start').textContent = t(inRoom && n < 2 ? 'start.wait2' : solo ? 'start.bot' : 'start');
  $('waitTxt').hidden = !client;
  $('leaveRoom').hidden = !inRoom;
}

// nombre d'allumettes choisies en touchant l'allumette k d'une rangée qui en a v : elle et celles à sa droite
// (au tas, 3 au plus : les 3 dernières)
const tapCount = (g, v, k) => Math.min(v - k, NIM.MAXTAKE[g.mode]);

function renderPlay() {
  const g = S.g, pz = pausedBy();
  const you = i => online() && i === me() ? ` <em>${esc(t('tag.you'))}</em>` : '';
  $('match').innerHTML = `<span class="who${!g.over && g.turn === 1 ? ' now' : ''}">${disc(1)}<b>${esc(pn(g.a))}</b>${you(g.a)}</span>`
    + `<span class="vs">${esc(t('vs'))}</span>`
    + `<span class="who${!g.over && g.turn === 2 ? ' now' : ''}">${disc(2)}<b>${esc(pn(g.b))}</b>${you(g.b)}</span>`;

  // le plateau : une allumette = un bouton ; les places vides gardent la forme de la pyramide
  const can = myTurn();
  const key = S.round + ':' + g.moves;
  const anim = g.last && animKey !== key ? g.last : null;
  animKey = key;
  if (!can || (sel && !NIM.legal(g.rows, g.mode, sel.row, sel.n))) sel = null;
  const O = NIM.start(g.mode), heap = g.mode === 'heap';
  const board = $('board');
  board.dataset.mode = g.mode;
  board.classList.toggle('locked', !can && !g.over);
  let html = '';
  g.rows.forEach((v, r) => {
    html += `<div class="srow${heap ? ' heap' : ''}" role="group" aria-label="${esc(t(heap ? 'heap.aria' : 'row.aria', {r: r + 1, n: v}))}">`;
    for (let k = 0; k < O[r]; k++) {
      if (k < v) {
        const on = !!sel && sel.row === r && k >= v - sel.n;
        const lab = t(heap ? 'stick.heap' : 'stick.aria', {r: r + 1, n: tapCount(g, v, k)});
        html += `<button class="stick${on ? ' sel' : ''}" data-r="${r}" data-k="${k}"${can ? '' : ' disabled'} aria-pressed="${on}" aria-label="${esc(lab)}">${STICK}</button>`;
      } else {
        // les allumettes du dernier coup glissent hors de la table
        const out = anim && anim.row === r && k < v + anim.n;
        html += `<span class="slot">${out ? `<i class="stick out" style="--i:${k - v}">${STICK}</i>` : ''}</span>`;
      }
    }
    html += '</div>';
  });
  // garder le focus clavier sur la même allumette après le nouveau dessin
  const fa = document.activeElement;
  const fk = fa && board.contains(fa) && fa.dataset.k != null ? [fa.dataset.r, fa.dataset.k] : null;
  board.innerHTML = html;
  if (fk) { const b = board.querySelector(`.stick[data-r="${fk[0]}"][data-k="${fk[1]}"]`); if (b && !b.disabled) b.focus(); }

  $('takeRow').style.visibility = can ? '' : 'hidden'; // la place reste prise : rien ne saute sous le plateau
  $('take').disabled = !sel;
  $('take').textContent = sel ? t('take', {n: sel.n}) : t('take.none');
  $('unsel').hidden = !sel;
  // la règle reste écrite sous le plateau pendant toute la manche
  $('ruleNow').innerHTML = `<b>${esc(t('left', {n: NIM.left(g.rows)}))}</b> ${esc(t(g.misere ? 'rule.lose' : 'rule.win'))} ${esc(t(heap ? 'rule.heap' : 'rule.rows'))}`;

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

  // fin de manche (jamais de match nul)
  $('result').hidden = !g.over;
  $('secretBtn').hidden = true;
  if (g.over) {
    const last = S.round + 1 >= totalRounds();
    const W = g.winner === 1 ? g.a : g.b, Lp = g.winner === 1 ? g.b : g.a;
    const wp = S.players[W];
    $('rTitle').innerHTML = (online() && W === me()) || (!online() && !wp.bot && S.players.some(p => p.bot))
      ? esc(t('res.youWin')) : th('res.wins', {_disc: disc(g.winner), name: pName(wp)});
    $('rSub').textContent = g.forfeit === 'abandon' ? t('res.resigned', {name: pn(Lp)})
      : g.forfeit === 'depart' ? t('res.left', {name: pn(Lp)})
      : t(g.misere ? 'res.lastLose' : 'res.lastWin', {name: pn(g.last ? g.last.p : W)});
    // battu par l'ordinateur imbattable : il dévoile sa méthode
    $('secretBtn').hidden = online() || !wp.bot || S.settings.level < 3 || !!g.forfeit;
    $('rDeltas').innerHTML = Object.entries(g.delta).filter(([, v]) => v).sort((a, b) => b[1] - a[1])
      .map(([i, v]) => `<li><span>${esc(pn(+i))}</span><b>+${esc(pts(v))}</b></li>`).join('');
    $('rNext').disabled = isClient();
    $('rNext').textContent = t(isClient() ? 'next.wait' : last ? 'next.rank' : 'next.round');
  }

  // le coup s'écrit dans les derniers coups une fois les allumettes parties
  $('log').innerHTML = g.log.slice(-4).reverse().map(l => `<li>${esc(logText(l))}</li>`).join('');
  $('log').classList.toggle('late', !!anim);
  const waiting = S.queue.filter(i => !inMatch(i) && S.players[i] && !S.players[i].off).map(pn);
  $('queue').hidden = !waiting.length;
  $('queue').textContent = t('queue', {list: waiting.join(', ')});
  // abandonner : sur le même écran, le joueur dont c'est le tour ; en ligne, chacun des deux joueurs
  $('resign').hidden = !!g.over || pz >= 0 || (online() ? !inMatch(me()) : P.bot);

  $('scores').innerHTML = S.players.map((p, i) => {
    const col = colorOf(i);
    const cls = 'chip' + (!g.over && i === curP() ? ' now' : '') + (col ? '' : ' out') + (p.off ? ' out' : '');
    const tags = [online() && i === me() ? t('tag.you') : '', p.off ? t('tag.off') : ''].filter(Boolean).join(' · ');
    return `<div class="${cls}">${col ? disc(col) : ''}<b>${esc(pName(p))}</b><span>${esc(pts(p.score))}</span>${tags ? `<em>${esc(tags)}</em>` : ''}</div>`;
  }).join('');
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
  S.round = 0; S.prev = null; S.g = null;
  S.queue = S.players.map((_, i) => i);
  S.journal = [];
  const bot = S.players.some(p => p.bot);
  jr('sys', 'start', {ps: S.players.map((_, i) => i), lvl: bot ? S.settings.level : 0, lay: S.settings.layout, mis: S.settings.misere ? 1 : 0, n: totalRounds()});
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
  const mode = LAYOUTS.includes(S.settings.layout) ? S.settings.layout : 'rows';
  S.g = {a: pair[0], b: pair[1], turn: 1, mode, misere: !!S.settings.misere, rows: NIM.start(mode), moves: 0,
    last: null, over: false, winner: 0, forfeit: '', delta: {}, log: []};
  S.prev = {a: pair[0], b: pair[1]};
  S.screen = 'play';
  sel = null;
  jr('round', 'round', {r: S.round + 1, a: pair[0], b: pair[1]});
  jr('sys', 'first', {p: pair[0]});
}

function addPts(i, p) { S.players[i].score += p; S.g.delta[i] = (S.g.delta[i] || 0) + p; }

function playTake(row, n) {
  const g = S.g, who = g.turn, p = curP();
  g.rows[row] -= n; g.moves++;
  g.last = {p, row, n};
  const left = NIM.left(g.rows);
  const v = {p, n, r: g.mode === 'heap' ? 0 : row + 1, left};
  g.log.push({m: 'take', v});
  jr('move', 'take', v);
  // la dernière allumette : perdue en misère, gagnée sinon
  if (!left) return finish(g.misere ? 3 - who : who, '');
  g.turn = 3 - who;
}

// color : couleur gagnante (1 ou 2) ; forfeit : '', 'abandon' ou 'depart'
function finish(color, forfeit) {
  const g = S.g;
  g.over = true; g.winner = color; g.forfeit = forfeit;
  const w = color === 1 ? g.a : g.b, l = color === 1 ? g.b : g.a;
  addPts(w, 3);
  if (forfeit === 'abandon') jr('win', 'resign', {w, l});
  else if (forfeit === 'depart') jr('win', 'left', {w, l});
  else jr('win', g.misere ? 'winlose' : 'winlast', {w, l});
  g.log.push({m: 'win', v: {p: w}});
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

// Toute action de jeu passe par ici. actor = index du joueur qui agit (null sur le même écran).
function apply(a, actor) {
  const free = actor == null, g = S.g;
  const playing = S.screen === 'play' && g && !g.over && pausedBy() < 0;
  // une action refusée ne change rien et n'envoie rien (sinon chaque message invalide renverrait l'état à tous)
  switch (a && a.k) {
    case 'take': {
      // son tour, une seule rangée, 1 ≤ n ≤ ce qui reste (et 3 au plus au tas)
      const row = Math.trunc(+a.row), n = Math.trunc(+a.n);
      if (!(playing && NIM.legal(g.rows, g.mode, row, n) && (free ? !S.players[curP()].bot : actor === curP()))) return;
      playTake(row, n);
      break;
    }
    case 'resign': {
      if (!playing) return;
      const who = free ? curP() : actor;
      if (!inMatch(who) || S.players[who].bot) return;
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

// Enregistre, envoie l'état à tous les invités, redessine.
function commit() {
  save();
  if (NET.role === 'host') {
    const s = view();
    for (const [c] of NET.conns) if (c.open) c.send({t: 'state', s});
  }
  render();
}
// rien de secret aux allumettes : tout le monde reçoit la même copie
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
    const m = NIM.bestMove(g.rows, g.mode, g.misere, S.settings.level);
    if (m && NIM.legal(g.rows, g.mode, m.row, m.n)) { playTake(m.row, m.n); commit(); }
  }, 900);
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
// (sinon une 2e salle restait ouverte en douce, branchée sur la même partie)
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
      if (NET.conns.has(conn)) return; // une connexion = un seul joueur (un 2e hello laisserait un joueur fantôme)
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
   Tout est revérifié (types, bornes, rangées d'allumettes, numéros de joueurs) avant affichage :
   un hôte au jeu modifié ne peut ni injecter de code ni faire planter la page des invités. */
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
function cleanState(s) {
  if (!s || typeof s !== 'object' || !Array.isArray(s.players)) return null;
  const players = s.players.slice(0, 10).map(p => ({name: cleanName(p && p.name) || '?', score: num(p && p.score), off: !!(p && p.off)}));
  if (!players.length) return null;
  const pi = v => { const i = num(v, -1); return i >= 0 && i < players.length ? i : -1; };
  const set = s.settings || {};
  const settings = {laps: [1, 2, 3, 4].includes(+set.laps) ? +set.laps : 2, layout: LAYOUTS.includes(set.layout) ? set.layout : 'rows',
    misere: set.misere !== false, level: [1, 2, 3].includes(+set.level) ? +set.level : 2};
  const screen = ['setup', 'play', 'end'].includes(s.screen) ? s.screen : 'setup';
  let g = null;
  if (s.g && typeof s.g === 'object') {
    const G = s.g, mode = LAYOUTS.includes(G.mode) ? G.mode : null;
    const a = pi(G.a), b = pi(G.b);
    if (mode && a >= 0 && b >= 0 && a !== b && Array.isArray(G.rows)) {
      // chaque rangée garde entre 0 et son nombre de départ
      const O = NIM.start(mode);
      const rows = O.map((m, r) => Math.min(Math.max(0, num(G.rows[r])), m));
      const L = G.last && typeof G.last === 'object' ? G.last : null;
      const lr = L ? num(L.row, -1) : -1, lp = L ? pi(L.p) : -1;
      const last = lr >= 0 && lr < O.length && lp >= 0 ? {p: lp, row: lr, n: Math.min(Math.max(1, num(L.n)), O[lr] - rows[lr])} : null;
      const delta = {};
      for (const [k, v] of Object.entries(G.delta && typeof G.delta === 'object' ? G.delta : {})) { const i = pi(k); if (i >= 0) delta[i] = num(v); }
      const over = !!G.over;
      g = {a, b, turn: num(G.turn) === 2 ? 2 : 1, mode, misere: G.misere !== false, rows,
        moves: Math.min(Math.max(0, num(G.moves)), NIM.left(O)), last: last && last.n >= 1 ? last : null,
        over, winner: over ? (num(G.winner) === 2 ? 2 : 1) : 0,
        forfeit: ['abandon', 'depart'].includes(G.forfeit) ? G.forfeit : '', delta,
        log: (Array.isArray(G.log) ? G.log : []).slice(-10).map(l => l && typeof l === 'object' ? {m: code(l.m), v: cleanVars(l.v)} : null).filter(l => l && l.m)};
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

// toucher une allumette la choisit avec celles à sa droite ; la retoucher annule
function tapStick(r, k) {
  const g = S.g;
  if (!myTurn() || !(k >= 0 && k < g.rows[r])) return;
  const n = tapCount(g, g.rows[r], k);
  sel = sel && sel.row === r && sel.n === n ? null : {row: r, n};
  render();
}
function takeSel() {
  if (!sel || !myTurn()) return;
  const a = {k: 'take', row: sel.row, n: sel.n};
  sel = null;
  act(a);
  if (isClient()) render(); // la sélection s'efface tout de suite, même si l'hôte refuse le coup
}
function openSecret() {
  try { localStorage.setItem(KEY + 'secret', '1'); } catch (e) {}
  $('secretBox').hidden = false;
  $('secret').hidden = false; $('sClose').focus();
}

$('heroArt').innerHTML = heroSVG();
$('langBtn').addEventListener('click', switchLang);
// Un vrai toucher ou clic sur une allumette commence sur cette allumette : un défilement de la page
// ne choisit rien. Sur téléphone, un « clic fantôme » peut aussi tomber sur le plateau quand le clavier
// se ferme (après « Envoyer » dans la discussion) : il est ignoré. Les clics au clavier (detail 0) restent acceptés.
let downStick = null, downAt = 0;
const stickId = b => b.dataset.r + ':' + b.dataset.k;
$('board').addEventListener('pointerdown', e => { const b = e.target.closest('button.stick'); downStick = b ? stickId(b) : null; downAt = Date.now(); });
$('board').addEventListener('click', e => {
  const b = e.target.closest('button.stick');
  if (!b || b.disabled) return;
  if (e.detail > 0 && (downStick !== stickId(b) || Date.now() - downAt > 3000)) return;
  downStick = null;
  tapStick(+b.dataset.r, +b.dataset.k);
});
$('take').addEventListener('click', takeSel);
$('unsel').addEventListener('click', () => { sel = null; render(); });
$('secretBtn').addEventListener('click', openSecret);
$('sClose').addEventListener('click', () => { $('secret').hidden = true; });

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
$('layout').addEventListener('change', e => { S.settings.layout = LAYOUTS.includes(e.target.value) ? e.target.value : 'rows'; commit(); });
$('lastRule').addEventListener('change', e => { S.settings.misere = e.target.value !== 'win'; commit(); });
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

/* Au clavier : flèches haut et bas pour la rangée, gauche et droite pour le nombre
   (gauche en prend une de plus, comme si on touchait l'allumette d'à côté), un chiffre pour le nombre, Entrée pour prendre. */
document.addEventListener('keydown', e => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.key === 'Escape' && !$('emoPop').hidden) { emoPick(false); $('chatInput').focus(); return; }
  if (e.key === 'Escape') {
    const open = ['confirm', 'notice', 'journal', 'secret'].some(id => !$(id).hidden);
    for (const id of ['confirm', 'notice', 'journal', 'secret']) $(id).hidden = true;
    if (chatOpen) toggleChat(false);
    else if (!open && sel) { sel = null; render(); }
    return;
  }
  if (S.screen !== 'play' || !$('confirm').hidden || !$('journal').hidden || !$('secret').hidden || typingIn(e)) return;
  const g = S.g;
  if (g.over) { if (e.key === 'Enter' && !isClient()) { act({k: 'next'}); e.preventDefault(); } return; }
  if (!myTurn()) return;
  const full = g.rows.map((v, i) => v ? i : -1).filter(i => i >= 0);
  const max = r => NIM.maxTake(g.rows, g.mode, r);
  if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
    const d = e.key === 'ArrowUp' ? -1 : 1, L = full.length;
    let i = sel ? full.indexOf(sel.row) : -1;
    i = i < 0 ? (d > 0 ? 0 : L - 1) : (i + d + L) % L;
    const r = full[i];
    sel = {row: r, n: Math.min(sel ? sel.n : 1, max(r))};
    render(); e.preventDefault(); return;
  }
  if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
    if (!sel) sel = {row: full[full.length - 1], n: 1};
    else sel = {row: sel.row, n: Math.min(Math.max(1, sel.n + (e.key === 'ArrowLeft' ? 1 : -1)), max(sel.row))};
    render(); e.preventDefault(); return;
  }
  const n = +e.key;
  if (n >= 1 && n <= 9) {
    const r = sel ? sel.row : full.length === 1 ? full[0] : -1;
    if (r >= 0 && n <= max(r)) { sel = {row: r, n}; render(); e.preventDefault(); }
    return;
  }
  if ((e.key === 'Enter' || e.key === ' ') && sel && !e.target.closest('button')) { takeSel(); e.preventDefault(); }
});

/* ---------- démarrage ---------- */
I18N.apply();
if (innerWidth >= 820) $('rulesBox').open = true;

let saved = null;
try { saved = JSON.parse(localStorage.getItem(KEY + 'state')); } catch (e) {}
const okSave = saved && saved.screen && Array.isArray(saved.players) && !saved.online && saved.settings
  && (saved.screen !== 'play' || (saved.g && Array.isArray(saved.g.rows) && LAYOUTS.includes(saved.g.mode)))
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
// une sauvegarde abîmée (ancienne version, modifiée à la main) ne doit pas bloquer la page à chaque visite
try { render(); } catch (e) { S = freshWithNames(); render(); }
if (invite && !$('oname').value) $('oname').focus();
}
