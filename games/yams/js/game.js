{
const Y = window.YAMS;
const {t, th} = I18N;
const HUB = '../../'; // le hub, deux dossiers au-dessus (games/<jeu>/)
const PEER_LIB = '../../js/vendor/peerjs.min.js'; // PeerJS 1.5.4, hébergé sur le site
// empreinte du fichier : s'il était modifié, le navigateur refuserait de l'exécuter
const PEER_SRI = 'sha384-nlUQ8ZqCbvStErob+biJNzSgltf6urV3VGqhfIfzhmg9RXmpeRm76ELw0pYnKlTR';
const PREFIX = 'nblab-yams-';
const CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const KEY = 'yams.';
const BOT_MS = 600;  // l'ordinateur joue lentement, pour qu'on suive ce qu'il garde
const LENS = ['full', 'express'];

const $ = id => document.getElementById(id);
const esc = I18N.esc;
const pts = v => t('pts', {n: Math.trunc(+v) || 0});
const cleanName = s => String(s || '').trim().replace(/\s+/g, ' ').slice(0, 16);

/* ---------- état ----------
   S : état de la partie (en ligne, l'hôte détient le vrai, les invités en reçoivent une copie)
   NET : connexion réseau (local, hôte ou invité)
   S.g.order : ordre de jeu (numéros de joueurs) ; S.g.cur : position dans order (-1 = en attente d'un joueur déconnecté)
   S.g.sheets[i] : feuille du joueur i (null pour un joueur arrivé en cours de partie, qui regarde)
   Journal, derniers coups et messages système sont rangés en codes (m) + valeurs (v) :
   chacun les lit dans sa langue, et les joueurs y sont désignés par leur numéro. */
let S;
let NET = {role: 'local'};
let tab = 'local';
let lastScreen = null;
let animKey = '';    // dernier lancer déjà animé (les dés ne tremblent pas à chaque affichage)
let centerKey = '';  // dernier tour sur lequel la feuille a été centrée
let inkKey = -1;     // dernière inscription déjà animée
let spaceDown = false;
let botT = 0, botKey = '', botPlan = null;
let lastStatus = null;
let mineOnly = false; // « Ma feuille seule »
const fresh = () => ({screen: 'setup', online: false, players: [], settings: {len: 'full', auto: true, extra: true, bots: 0, level: 2}, g: null, journal: [], rec: null});

const online = () => NET.role !== 'local';
const isClient = () => NET.role === 'client';
const me = () => NET.me;
const nBots = () => S.players.filter(p => p.bot).length;
const pName = p => !p ? '?' : p.bot ? (nBots() > 1 ? t('botN', {n: p.bot}) : t('bot')) : p.name;
const pn = i => Number.isInteger(i) ? pName(S.players[i]) : '?';

function save() {
  if (online()) return;
  try { localStorage.setItem(KEY + 'state', JSON.stringify(S)); } catch (e) {}
}

/* ---------- tours ---------- */
const curP = () => S.g && S.g.cur >= 0 ? S.g.order[S.g.cur] : -1;
const sheetOf = i => S.g && S.g.sheets[i] || null;
const leftOf = i => { const s = sheetOf(i); return s ? Y.empties(s).length : 0; };
const filledOf = i => { const s = sheetOf(i); return s ? Y.catsOf(s).length - Y.empties(s).length : 0; };
// peut jouer : connecté, n'a pas abandonné, a encore des cases vides
const canPlay = i => !!S.players[i] && !S.players[i].off && !S.players[i].quit && leftOf(i) > 0;
const myTurn = () => {
  const g = S.g;
  if (S.screen !== 'play' || !g || g.cur < 0) return false;
  return online() ? curP() === me() : !S.players[curP()].bot;
};
const humans = () => S.players.filter(p => !p.bot).length;
const playingHumans = () => S.players.filter(p => !p.bot && !p.quit).length;
const isSolo = () => !online() && S.players.length === 1;
// en retard : a manqué des tours (déconnecté quand venait son tour), il les rattrape à la fin
// (on compare aux joueurs qui n'ont pas abandonné ; ceux déjà passés ce tour-ci comptent une case de plus)
function isLate(i) {
  const g = S.g;
  if (!g || leftOf(i) === 0 || S.players[i].quit) return false;
  const c = g.cur, pos = j => g.order.indexOf(j);
  const adj = j => leftOf(j) + (c >= 0 && pos(j) < c ? 1 : 0);
  const base = Math.min(...g.order.filter(j => !S.players[j].quit).map(adj));
  return adj(i) > base;
}

// valeurs du journal : numéros de joueurs -> prénoms, cases -> leur nom, listes -> texte
function vars(v) {
  const o = {...v};
  for (const k of ['p']) if (k in o) o[k] = pn(o[k]);
  if (typeof v.c === 'string') o.c = t('cat.' + v.c);
  if (typeof v.len === 'string') o.len = t('jlen.' + v.len);
  if (Array.isArray(v.ps)) o.ps = v.ps.map(pn).join(', ');
  if (Array.isArray(v.rank)) o.rank = v.rank.filter(Array.isArray).map(([i, x], k) => `${k + 1}. ${pn(i)} (${pts(x)})`).join(', ');
  return o;
}
const jText = e => t('j.' + e.m, vars(e.v || {}));
const logText = l => t('log.' + l.m, vars(l.v || {}));

/* ---------- dessins ---------- */
// un dé à l'encre : le contour un peu tremblé, les points posés à la main
const PIPS = {1: [[20, 20]], 2: [[12, 12], [28, 28]], 3: [[12, 12], [20, 20], [28, 28]], 4: [[12, 12], [28, 12], [12, 28], [28, 28]],
  5: [[12, 12], [28, 12], [20, 20], [12, 28], [28, 28]], 6: [[12, 11], [28, 11], [12, 20], [28, 20], [12, 29], [28, 29]]};
const JIT = [[.5, -.4, 12], [-.6, .3, -20], [.3, .6, 35], [-.4, -.5, -8], [.6, .2, 50], [-.2, .5, -30]];
function dieSVG(v) {
  const body = '<path class="body" d="M8.4 3.6Q20 2.6 31.7 3.9Q36.4 4.2 36.3 8.6Q37.1 20 36.1 31.5Q35.9 36.2 31.4 36.3Q20 37.2 8.4 36.1Q3.8 35.9 3.7 31.3Q2.9 20 3.9 8.3Q4.1 3.7 8.4 3.6Z"/>';
  const pips = (PIPS[v] || []).map(([x, y], k) => {
    const [dx, dy, r] = JIT[k];
    return `<ellipse class="pip" cx="${x + dx}" cy="${y + dy}" rx="3.4" ry="3" transform="rotate(${r} ${x + dx} ${y + dy})"/>`;
  }).join('');
  return `<svg viewBox="0 0 40 40" aria-hidden="true">${body}${pips}</svg>`;
}
// dessin d'accueil (le même que la carte du hub) : trois dés, dont un rouge sur un 6, sur un coin de feuille
function heroSVG() {
  const dot = (x, y) => `<path class="ink" d="M${x} ${y}h0"/>`;
  return `<svg viewBox="0 0 120 80" aria-hidden="true">
    <g transform="rotate(3 82 40)"><rect class="frame" x="50" y="4" width="64" height="72" rx="5"/>
      <path class="line" d="M50 26h64M50 49h64M50 64h64"/>
      <path class="win" d="M55 43h54"/>
      <text class="txt" x="55" y="21">Full</text><text class="txt" x="109" y="21" text-anchor="end">25</text>
      <text class="txt" x="55" y="41">Yams</text><text class="txt" x="109" y="41" text-anchor="end">50</text></g>
    <g transform="rotate(-10 18 52)"><rect class="frame" x="6" y="40" width="24" height="24" rx="5"/>${dot(12, 46)}${dot(24, 58)}${dot(18, 52)}</g>
    <g transform="rotate(8 46 62)"><rect class="frame" x="34" y="50" width="24" height="24" rx="5"/>${dot(40, 56)}${dot(52, 56)}${dot(40, 68)}${dot(52, 68)}</g>
    <g transform="rotate(-6 30 22)"><rect class="frame" x="17" y="9" width="26" height="26" rx="5"/><rect class="red" x="17" y="9" width="26" height="26" rx="5"/>
      ${[[23.5, 15], [36.5, 15], [23.5, 22], [36.5, 22], [23.5, 29], [36.5, 29]].map(([x, y]) => `<circle class="redd" cx="${x}" cy="${y}" r="2.1"/>`).join('')}</g>
  </svg>`;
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
  // petit écran : quand ton tour arrive, la discussion se replie pour libérer les dés,
  // sauf si tu es en train d'écrire (sinon la suite de ta frappe partirait dans le jeu)
  const turnNow = online() && myTurn();
  if (turnNow && !wasMyTurn && chatOpen && innerWidth < 1000 && !typing()) chatOpen = false;
  wasMyTurn = turnNow;
  document.body.classList.toggle('online', online());
  document.body.classList.toggle('chat-open', online() && chatOpen);
  $('chatBtn').hidden = !online() || chatOpen;
  $('chat').hidden = !online() || !chatOpen;
  $('net').textContent = online() ? t('net', {code: NET.code}) : '';
  const p = curP();
  $('info').textContent = S.screen === 'play' && p >= 0 && sheetOf(p) ? t('info', {r: filledOf(p) + 1, n: Y.catsOf(sheetOf(p)).length}) : '';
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

  const client = isClient(), st = S.settings;
  const maxBots = Math.min(9, 10 - n);
  if (!inRoom && st.bots > maxBots) st.bots = Math.max(0, maxBots);
  $('len').value = st.len;
  $('extra').value = st.extra ? '1' : '0';
  $('bots').innerHTML = Array.from({length: Math.max(0, maxBots) + 1}, (_, k) => `<option value="${k}">${esc(t('bots.n', {n: k}))}</option>`).join('');
  $('bots').value = st.bots;
  $('level').value = st.level;
  $('botsField').hidden = inRoom;
  $('levelField').hidden = inRoom || !st.bots;
  const total = n + (inRoom ? 0 : st.bots);
  $('lenTip').hidden = total < 6 || st.len === 'express';
  for (const id of ['len', 'extra', 'bots', 'level']) $(id).disabled = client;
  $('start').hidden = client;
  $('start').disabled = inRoom ? n < 2 : n === 0;
  $('start').textContent = t(inRoom && n < 2 ? 'start.wait2' : inRoom ? 'start' : n === 1 && !st.bots ? 'start.solo' : st.bots ? 'start.bot' : 'start');
  $('waitTxt').hidden = !client;
  $('leaveRoom').hidden = !inRoom;
  // en solo : le record
  const top = !inRoom && n === 1 && !st.bots ? bestList(st.len) : [];
  $('bestTxt').hidden = !top.length;
  if (top.length) $('bestTxt').textContent = t('best.setup', {n: top[0].s, len: t('jlen.' + st.len)});
}

function renderPlay() {
  const g = S.g, p = curP(), P = S.players[p], can = myTurn();
  // garder le focus clavier (dé, case) d'un affichage à l'autre
  const f = document.activeElement, fk = f && f.dataset ? (f.dataset.cat ? `[data-cat="${f.dataset.cat}"]` : f.dataset.d != null ? `[data-d="${f.dataset.d}"]` : f.id === 'rollBtn' ? '#rollBtn' : '') : '';

  // à qui de jouer
  let tt = '';
  if (g.cur < 0) tt = esc(t('turn.wait'));
  else if (isSolo()) tt = esc(t('turn.solo'));
  else if (!online() && P.bot) tt = esc(t('turn.bot', {name: pName(P)}));
  else if (can && online()) tt = t('turn.me');
  else tt = th('turn.other', {name: pName(P)});
  $('turn').innerHTML = tt;

  // les dés (au premier affichage de la page, après un rechargement ou en arrivant, rien ne s'anime)
  const key = g.turn + ':' + g.rid, first = !animKey;
  const shake = !first && animKey !== key && g.rolls ? g.rolled : null;
  animKey = key;
  const canKeep = can && g.rolls >= 1 && g.rolls < 3;
  $('dice').innerHTML = g.dice.map((v, i) => {
    const kept = !!g.keep[i] && g.rolls > 0;
    const cls = 'die' + (kept ? ' kept' : '') + (shake && shake[i] ? ' shake' : '') + (v ? '' : ' blank');
    const label = v ? t(kept ? 'die.kept' : 'die', {n: i + 1, v}) : t('die.none', {n: i + 1});
    return `<button class="${cls}" data-d="${i}" data-kl="${esc(t('kept'))}" aria-pressed="${kept}" aria-label="${esc(label)}"${canKeep ? '' : ' disabled'}>${dieSVG(v)}</button>`;
  }).join('');
  $('rollBtn').hidden = !can;
  $('rollBtn').disabled = !can || g.rolls >= 3;
  $('rollBtn').textContent = g.rolls === 0 ? t('roll.first') : g.rolls < 3 ? t('roll.again', {n: 3 - g.rolls}) : t('roll.none');
  $('rollInfo').textContent = g.cur < 0 ? '' : !g.rolls ? (can ? '' : t('roll.wait')) : can && g.rolls < 3 ? t('roll.keep') : t('roll.n', {r: g.rolls});
  $('keysHelp').hidden = !can;

  // en attente d'un joueur déconnecté
  const away = g.cur < 0 ? g.order.filter(i => S.players[i].off && !S.players[i].quit && leftOf(i) > 0) : [];
  $('pauseBox').hidden = !away.length;
  if (away.length) {
    $('pauseTxt').textContent = t('pause', {names: away.map(pn).join(t('and'))});
    $('finish').hidden = NET.role !== 'host';
  }
  $('spect').hidden = !(online() && !sheetOf(me()));

  $('log').innerHTML = g.log.slice(-4).reverse().map(l => `<li class="${l.m === 'yams' || l.m === 'extra' ? 'big' : ''}">${esc(logText(l))}</li>`).join('');
  // abandonner : en ligne, chacun pour soi ; sur le même écran, le joueur dont c'est le tour, s'il reste d'autres joueurs
  const who = online() ? me() : p;
  $('resign').hidden = !(who >= 0 && sheetOf(who) && canPlay(who) && (online() || (can && playingHumans() > 1)));

  // la feuille de score
  const cols = g.order.filter(i => sheetOf(i));
  const mine = online() ? me() : p;
  $('mineBtn').hidden = cols.length < 3 || !sheetOf(mine);
  $('mineBtn').textContent = t(mineOnly ? 'sheet.all' : online() ? 'sheet.mine' : 'sheet.cur');
  $('mineBtn').setAttribute('aria-pressed', mineOnly);
  const ink = !first && g.last && inkKey !== g.last.t ? g.last : null;
  if (g.last) inkKey = g.last.t;
  $('sheet').innerHTML = sheetHTML(mineOnly && sheetOf(mine) ? [mine] : cols, true, ink);
  // sur téléphone, le tableau défile : on le centre sur le joueur dont c'est le tour
  const ck = g.turn + ':' + g.cur;
  if (centerKey !== ck) {
    centerKey = ck;
    const w = $('sheetWrap'), c = w.querySelector('th.now');
    if (c && w.scrollWidth > w.clientWidth) w.scrollLeft = c.offsetLeft - (w.clientWidth + c.offsetWidth) / 2 + c.offsetWidth;
  }
  if (fk) { const el = document.querySelector(fk); if (el && !el.disabled && !el.hidden) el.focus({preventScroll: true}); }
}

// la feuille : une ligne par case, une colonne par joueur ; live : pendant la partie (scores possibles au crayon)
function sheetHTML(cols, live, ink) {
  const g = S.g, cur = live ? curP() : -1, can = live && myTurn();
  const s0 = sheetOf(cols[0]) || Y.newSheet(S.settings.len), upper = Y.hasUpper(s0);
  const poss = cur >= 0 && g.rolls ? Y.possible(sheetOf(cur), g.dice) : {};
  const xNow = cur >= 0 && g.rolls && S.settings.extra && sheetOf(cur).yams === 50 && Y.isYams(g.dice);
  const last = ink || {};
  const col = (i, inner, cls = '') => `<td class="${[i === cur ? 'now' : '', cls].filter(Boolean).join(' ')}">${inner}</td>`;
  const head = cols.map(i => {
    const P = S.players[i];
    const tags = [online() && i === me() ? t('tag.you') : '', P.off ? t('tag.off') : '', P.quit ? t('tag.quit') : '', live && isLate(i) ? t('tag.late') : ''].filter(Boolean).join(' · ');
    return `<th scope="col" class="${[i === cur ? 'now' : '', P.off || P.quit ? 'off' : ''].filter(Boolean).join(' ')}"><b>${esc(pName(P))}</b>${tags ? `<em>${esc(tags)}</em>` : ''}</th>`;
  }).join('');
  const row = k => `<tr><th scope="row" class="cat"><span>${esc(t('cat.' + k))}</span><small>${esc(t('catd.' + k))}</small></th>${cols.map(i => {
    const sh = sheetOf(i), v = sh[k];
    if (v != null) return col(i, v ? String(v) : '<span class="sr">0</span>', (v ? '' : 'zero') + (last.p === i && last.c === k ? ' new' : ''));
    if (i !== cur || !(k in poss)) return col(i, '');
    const n = poss[k], x = xNow ? `<small>+${Y.EXTRA}</small>` : '';
    if (!can) return col(i, `<span class="pen">${n}${x}</span>`, 'open');
    const label = t(n ? 'pick' : 'pick.zero', {c: t('cat.' + k), n});
    return col(i, `<button class="pick${n ? '' : ' nil'}" data-cat="${k}" aria-label="${esc(label)}">${n}${x}</button>`, 'open');
  }).join('')}</tr>`;
  let h = `<table class="sheet"><thead><tr><th scope="col" class="cat corner">${esc(t('sheet.cat'))}</th>${head}</tr></thead><tbody>`;
  if (upper) {
    h += Y.UPPER.map(row).join('');
    h += `<tr class="sub"><th scope="row" class="cat"><span>${esc(t('sub'))}</span>${cols.length > 2 ? `<small>${esc(t('sub.d'))}</small>` : ''}</th>${cols.map(i => {
      const sh = sheetOf(i), u = Y.upperSum(sh), done = Y.UPPER.every(k => sh[k] != null);
      // « encore 12 pour la prime » ; en version courte quand les colonnes sont étroites
      const note = u >= Y.BONUS_AT ? t('sub.ok') : done ? '' : t(cols.length > 2 ? 'sub.short' : 'sub.need', {n: Y.BONUS_AT - u});
      return col(i, `${u}${note ? `<small>${esc(note)}</small>` : ''}`);
    }).join('')}</tr>`;
    h += `<tr class="sub"><th scope="row" class="cat"><span>${esc(t('bonus'))}</span><small>${esc(t('bonus.d'))}</small></th>${cols.map(i => {
      const sh = sheetOf(i), b = Y.bonusOf(sh), done = Y.UPPER.every(k => sh[k] != null);
      return col(i, b ? '+' + b : done ? '0' : '');
    }).join('')}</tr>`;
  }
  h += Y.LOWER.map(row).join('');
  if (S.settings.extra) h += `<tr class="sub"><th scope="row" class="cat"><span>${esc(t('extra.row'))}</span><small>${esc(t('extra.d'))}</small></th>${cols.map(i => col(i, sheetOf(i).extra ? '+' + sheetOf(i).extra : '')).join('')}</tr>`;
  h += `<tr class="tot"><th scope="row" class="cat"><span>${esc(t('total'))}</span></th>${cols.map(i => col(i, String(Y.total(sheetOf(i))))).join('')}</tr>`;
  return h + '</tbody></table>';
}

function renderEnd() {
  const list = S.players.map((p, i) => ({p, i})).filter(x => sheetOf(x.i)).sort((a, b) => b.p.score - a.p.score);
  if (!list.length) return;
  const max = Math.max(1, list[0].p.score);
  const top = list.filter(x => x.p.score === list[0].p.score);
  const vsBot = S.players.some(p => p.bot);
  const solo = list.length === 1;
  if (solo) $('endTitle').innerHTML = th('end.solo', {n: list[0].p.score});
  else if (top.length > 1) $('endTitle').innerHTML = th('end.tie', {_list: top.map(x => `<span class="hl">${esc(pName(x.p))}</span>`).join(esc(t('and')))});
  else if (vsBot && humans() === 1) $('endTitle').innerHTML = top[0].p.bot ? esc(t('end.botWins', {name: pName(top[0].p)})) : t('end.youWin');
  else if (online() && top[0].i === me()) $('endTitle').innerHTML = t('end.youWin');
  else $('endTitle').innerHTML = th('end.wins', {name: pName(top[0].p)});
  let pos = 0, prev = null;
  $('rank').innerHTML = list.map(({p}, k) => {
    if (p.score !== prev) { pos = k + 1; prev = p.score; }
    return `<div class="rk"><span class="pos">${pos}.</span><div class="bar"><i style="width:${Math.max(6, p.score / max * 100)}%"></i><span>${esc(pName(p))}</span></div><span class="pts">${esc(pts(p.score))}</span></div>`;
  }).join('');
  $('rank').hidden = solo;
  // solo : le record et les 5 meilleures parties
  const rec = S.rec, best = solo && !online() ? bestList(S.settings.len) : [];
  $('endSub').hidden = !rec;
  if (rec) $('endSub').textContent = rec.pos === 0 ? t(best.length > 1 ? 'rec.new' : 'rec.first')
    : rec.pos > 0 ? t('rec.top', {k: rec.pos + 1, n: best[0].s}) : t('rec.best', {n: best.length ? best[0].s : rec.s});
  $('bestBox').hidden = !best.length;
  $('bestTitle').textContent = t('best.title', {len: t('jlen.' + S.settings.len)});
  $('bestList').innerHTML = best.map((b, k) => `<li class="${rec && rec.pos === k ? 'me' : ''}"><b>${esc(pts(b.s))}</b><span class="muted">${esc(new Date(b.at).toLocaleDateString(I18N.lang === 'fr' ? 'fr-FR' : 'en-GB'))}</span></li>`).join('');
  $('endSheet').innerHTML = sheetHTML(S.g.order.filter(i => sheetOf(i)), false);
  $('again').hidden = $('newgame').hidden = isClient();
  $('newgame').textContent = t(online() ? 'lobby' : 'newgame');
  $('endWait').textContent = isClient() ? t('endWait') : '';
}

/* ---------- records en solo : les 5 meilleures parties, pour chaque durée ---------- */
function bestAll() {
  try { const b = JSON.parse(localStorage.getItem(KEY + 'best')); if (b && typeof b === 'object') return b; } catch (e) {}
  return {};
}
const bestList = len => (Array.isArray(bestAll()[len]) ? bestAll()[len] : []).filter(b => b && Number.isFinite(b.s)).slice(0, 5);
function addBest(len, s) {
  const all = bestAll(), at = Date.now();
  const list = [...bestList(len), {s, at}].sort((a, b) => b.s - a.s || a.at - b.at).slice(0, 5);
  all[len] = list;
  try { localStorage.setItem(KEY + 'best', JSON.stringify(all)); } catch (e) {}
  return list.findIndex(b => b.at === at && b.s === s);
}

/* ---------- journal de la partie ----------
   k : round (nouveau tour de table), score, yams, sys ; m : texte à traduire (j.m) ; v : ses valeurs */
function jr(k, m, v = {}) {
  if (!Array.isArray(S.journal)) S.journal = [];
  S.journal.push({r: S.g ? S.g.lap : 0, k, m, v, at: Date.now()});
  if (S.journal.length > 1500) S.journal.shift();
}

/* ---------- règles du jeu (exécutées par l'hôte, ou sur le même écran) ---------- */
function shuffle(a) {
  const r = new Uint32Array(a.length);
  crypto.getRandomValues(r);
  for (let i = a.length - 1; i > 0; i--) { const j = r[i] % (i + 1); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

function startGame() {
  stopBot();
  if (online() && S.players.filter(p => !p.off).length < 2) return;
  prune(); // « Rejouer » en ligne : sans les joueurs partis entre-temps
  if (!online()) for (let k = 1; k <= S.settings.bots && S.players.length < 10; k++) S.players.push({name: 'Ordinateur', bot: k, score: 0});
  if (!S.players.length || (online() && S.players.length < 2)) return;
  S.players.forEach(p => { p.score = 0; delete p.quit; });
  const order = shuffle(S.players.map((_, i) => i));
  S.g = {order, cur: -1, dice: [0, 0, 0, 0, 0], keep: [false, false, false, false, false], rolled: [false, false, false, false, false],
    rolls: 0, rid: 0, turn: 0, lap: 0, sheets: S.players.map(() => Y.newSheet(S.settings.len)), last: null, log: []};
  S.journal = [];
  S.rec = null;
  S.screen = 'play';
  mineOnly = false;
  jr('sys', 'start', {ps: order, lvl: nBots() ? S.settings.level : 0, len: S.settings.len, x: S.settings.extra ? 1 : 0});
  if (!online()) try { localStorage.setItem(KEY + 'names', JSON.stringify(S.players.filter(p => !p.bot).map(p => p.name))); } catch (e) {}
  nextTurn();
}

// au suivant : le prochain joueur dans l'ordre qui est là et a encore des cases vides
// (un joueur déconnecté est sauté ; il rattrape ses tours en revenant, à la fin s'il le faut)
function nextTurn() {
  const g = S.g, n = g.order.length;
  for (let k = 1; k <= n; k++) {
    const pos = ((g.cur + k) % n + n) % n, i = g.order[pos];
    if (canPlay(i)) return beginTurn(pos);
    // tour sauté : seulement s'il lui reste des cases et qu'il n'a pas abandonné
    if (S.players[i].off && !S.players[i].quit && leftOf(i) > 0 && g.cur >= 0) {
      g.log.push({m: 'skip', v: {p: i}});
      jr('sys', 'skip', {p: i});
    }
  }
  // plus personne ne peut jouer : la partie se termine, sauf s'il manque des joueurs déconnectés (en ligne)
  g.cur = -1;
  resetDice();
  const away = g.order.some(i => S.players[i].off && !S.players[i].quit && leftOf(i) > 0);
  if (!away) endGame();
  else jr('sys', 'wait', {});
}
function resetDice() { const g = S.g; g.dice = [0, 0, 0, 0, 0]; g.keep = [false, false, false, false, false]; g.rolled = [false, false, false, false, false]; g.rolls = 0; }
function beginTurn(pos) {
  const g = S.g;
  g.cur = pos;
  resetDice();
  const r = filledOf(curP()) + 1;
  if (r > g.lap) { g.lap = r; jr('round', 'lap', {r}); }
}

function doRoll() {
  const g = S.g;
  g.rolled = g.dice.map((v, i) => !(g.keep[i] && v));
  g.dice = g.dice.map((v, i) => g.rolled[i] ? Y.die() : v);
  g.rolls++; g.rid++;
}

function doScore(cat) {
  const g = S.g, p = curP(), sh = sheetOf(p);
  const {n, x} = Y.write(sh, cat, g.dice, S.settings.extra);
  S.players[p].score = Y.total(sh);
  const yams = cat === 'yams' && n === 50;
  const m = yams ? 'yams' : x ? 'extra' : n ? 'score' : 'cross';
  const v = {p, c: cat, n, r: g.rolls};
  g.last = {p, c: cat, n, x, t: g.turn};
  g.log.push({m, v});
  if (g.log.length > 20) g.log.shift();
  jr(yams || x ? 'yams' : 'score', m, v);
  // dans la discussion, seulement les Yams (pour qu'elle reste lisible)
  if (yams || x) sysChat('yams', S.players[p].name);
  g.turn++;
  nextTurn();
}

// abandon : les cases vides valent 0, le joueur ne joue plus
function doQuit(i) {
  const sh = sheetOf(i);
  for (const k of Y.empties(sh)) sh[k] = 0;
  S.players[i].quit = true;
  S.players[i].score = Y.total(sh);
  jr('sys', 'quit', {p: i});
  if (S.g.cur < 0 || curP() === i) nextTurn();
}

function endGame() {
  const g = S.g;
  g.cur = -1;
  // les joueurs qui ne sont pas revenus : leurs cases vides valent 0
  for (const i of g.order) {
    const sh = sheetOf(i), e = sh ? Y.empties(sh) : [];
    if (!e.length) continue;
    for (const k of e) sh[k] = 0;
    S.players[i].score = Y.total(sh);
    jr('sys', 'zero', {p: i, n: e.length});
  }
  S.screen = 'end';
  const rank = g.order.map(i => [i, S.players[i].score]).sort((a, b) => b[1] - a[1]);
  jr('sys', 'end', {rank});
  if (isSolo()) {
    const pos = addBest(S.settings.len, S.players[0].score);
    S.rec = {s: S.players[0].score, pos};
    if (pos === 0) jr('sys', 'record', {n: S.players[0].score});
  }
}

// Toute action de jeu passe par ici. actor = index du joueur qui agit (null sur le même écran).
function apply(a, actor) {
  const free = actor == null, g = S.g;
  const playing = S.screen === 'play' && g && g.cur >= 0;
  const p = playing ? curP() : -1;
  const mine = playing && (free ? !S.players[p].bot : actor === p);
  switch (a && a.k) {
    case 'roll': if (!mine || g.rolls >= 3) return; doRoll(); break;
    case 'keep': {
      const d = Math.trunc(+a.d);
      if (!mine || g.rolls < 1 || g.rolls >= 3 || !(d >= 0 && d < 5)) return;
      g.keep[d] = !g.keep[d];
      break;
    }
    case 'score': {
      // le score se calcule ici, jamais celui qu'enverrait un invité
      const c = String(a.cat || ''), sh = mine ? sheetOf(p) : null;
      if (!sh || g.rolls < 1 || !Y.CATS.includes(c) || !(c in sh) || sh[c] !== null) return;
      doScore(c);
      break;
    }
    case 'quit': {
      if (S.screen !== 'play' || !g) return;
      const who = free ? p : actor;
      if (!(who >= 0) || !sheetOf(who) || S.players[who].bot || !canPlay(who)) return;
      if (free && playingHumans() < 2) return;
      doQuit(who);
      break;
    }
    case 'finish': {
      // l'hôte termine la partie sans les joueurs déconnectés qui ne reviennent pas
      if (NET.role !== 'host' || actor !== 0 || S.screen !== 'play' || !g || g.cur >= 0) return;
      endGame();
      break;
    }
    default: return;
  }
  commit();
}

// Une action venant de l'interface : sur le même écran ou chez l'hôte elle s'applique, chez un invité elle part à l'hôte.
function act(a) {
  if (isClient()) { try { NET.conn.send({t: 'act', a}); } catch (e) {} }
  else apply(a, online() ? me() : null);
}

// à partir de 6 joueurs, la partie express est proposée d'office (tant qu'on n'a pas choisi soi-même)
function autoLen() {
  const st = S.settings;
  if (S.screen !== 'setup' || isClient() || !st.auto) return;
  st.len = S.players.length + (online() ? 0 : st.bots) >= 6 ? 'express' : 'full';
}

// Enregistre, envoie l'état à tous les invités, redessine.
function commit() {
  autoLen();
  save();
  if (NET.role === 'host') {
    const s = view();
    for (const [c] of NET.conns) if (c.open) c.send({t: 'state', s});
  }
  render();
}
// rien de secret au Yams : tout le monde reçoit la même copie
function view() { const s = JSON.parse(JSON.stringify(S)); delete s.rec; return s; }

/* ---------- l'ordinateur (seulement sur le même écran) ----------
   Une action toutes les 600 ms : lancer, garder un dé à la fois (bien visible), puis inscrire. */
function maybeBot() {
  const g = S.g;
  if (online() || S.screen !== 'play' || !g || g.cur < 0 || !S.players[curP()].bot) return;
  const key = g.turn + ':' + g.rolls + ':' + g.keep.join();
  if (botKey === key) return;
  botKey = key;
  clearTimeout(botT);
  botT = setTimeout(() => {
    if (S.g !== g || g.cur < 0 || g.turn + ':' + g.rolls + ':' + g.keep.join() !== key || !S.players[curP()].bot) return;
    botStep();
    commit();
  }, g.rolls && !botPlan ? BOT_MS + 400 : BOT_MS); // après un lancer, on laisse les dés s'arrêter
}
function botStep() {
  const g = S.g, p = curP();
  if (!g.rolls) { botPlan = null; return doRoll(); }
  const pk = g.turn + ':' + g.rolls;
  if (!botPlan || botPlan.k !== pk) botPlan = {k: pk, a: Y.decide(sheetOf(p), g.dice, g.keep, g.rolls, S.settings.level, S.settings.extra)};
  const a = botPlan.a;
  if (a.k === 'score') { botPlan = null; return doScore(a.cat); }
  const i = a.keep.findIndex((v, k) => v !== !!g.keep[k]);
  if (i >= 0) g.keep[i] = !g.keep[i];
  else { botPlan = null; doRoll(); }
}
function stopBot() { clearTimeout(botT); botKey = ''; botPlan = null; }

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
    S.settings = {...keep, bots: 0};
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
      if (NET.conns.has(conn)) return; // un seul prénom par connexion (sinon : des joueurs fantômes, que personne ne fait jouer)
      const name = cleanName(m.name);
      if (!name) return conn.close();
      let i = S.players.findIndex(p => p.name.toLowerCase() === name.toLowerCase());
      if (i >= 0) {
        if (!S.players[i].off) return refuse('nameTaken');
        S.players[i].off = false; // retour d'un joueur déconnecté : il retrouve sa feuille et rattrape ses tours
        conn.back = true;
      } else {
        if (S.players.length >= 10) return refuse('full');
        S.players.push({name, score: 0});
        i = S.players.length - 1;
        if (S.g) S.g.sheets[i] = null; // arrivé en cours de partie : il regarde, et jouera à la suivante
      }
      NET.conns.set(conn, i);
      conn.pName = S.players[i].name;
      conn.send({t: 'welcome', me: i, code: NET.code});
      conn.send({t: 'history', list: CHAT.slice(-50)});
      if (S.screen !== 'setup') jr('sys', conn.back ? 'back' : 'joined', {p: i});
      // la partie attendait ce joueur : elle reprend avec lui
      if (conn.back && S.screen === 'play' && S.g && S.g.cur < 0 && canPlay(i)) nextTurn();
      commit();
      sysChat(conn.back ? 'back' : 'joined', S.players[i].name);
    } else if (m.t === 'act') {
      const i = NET.conns.get(conn), now = Date.now();
      if (i == null) return;
      // anti-saturation : chaque action renvoie tout l'état à tous ; 20 par seconde suffisent largement
      conn.actT = (conn.actT || []).filter(t => now - t < 1000);
      if (conn.actT.length >= 20) return;
      conn.actT.push(now);
      apply(m.a, i);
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
      const skip = S.screen === 'play' && curP() === i;
      jr('sys', 'off', {p: i, skip: skip ? 1 : 0});
      if (skip) nextTurn(); // son tour est sauté, les dés repartent à zéro pour le suivant
    }
    commit();
    if (gone) sysChat('left', gone);
  };
  conn.on('close', drop);
  conn.on('error', drop);
}

/* ---------- un invité ne fait pas confiance à ce que l'hôte envoie ----------
   Tout est revérifié (types, bornes, dés, cases de la feuille, numéros de joueurs) avant affichage :
   un hôte au jeu modifié ne peut ni injecter de code ni faire planter la page des invités. */
const num = (v, d = 0) => Number.isFinite(+v) ? Math.trunc(+v) : d;
const str = (v, n) => String(v ?? '').slice(0, n);
const code = (v, n = 12) => str(v, n).replace(/[^a-z]/g, '');
const clamp = (v, a, b) => Math.min(Math.max(a, num(v)), b);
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
const bools = a => Array.from({length: 5}, (_, k) => !!(Array.isArray(a) && a[k]));
function cleanSheet(s, len) {
  if (!s || typeof s !== 'object') return null;
  const o = Y.newSheet(len);
  for (const k of Y.catsOf(o)) o[k] = s[k] == null ? null : clamp(s[k], 0, 50);
  o.extra = clamp(s.extra, 0, 50 * 13);
  return o;
}
function cleanState(s) {
  if (!s || typeof s !== 'object' || !Array.isArray(s.players)) return null;
  const players = s.players.slice(0, 10).map(p => ({name: cleanName(p && p.name) || '?', score: num(p && p.score), off: !!(p && p.off), quit: !!(p && p.quit)}));
  if (!players.length) return null;
  const pi = v => { const i = num(v, -1); return i >= 0 && i < players.length ? i : -1; };
  const set = s.settings || {};
  const settings = {len: LENS.includes(set.len) ? set.len : 'full', auto: !!set.auto, extra: !!set.extra, bots: 0, level: [1, 2, 3].includes(+set.level) ? +set.level : 2};
  const screen = ['setup', 'play', 'end'].includes(s.screen) ? s.screen : 'setup';
  let g = null;
  if (s.g && typeof s.g === 'object') {
    const G = s.g;
    const order = [...new Set((Array.isArray(G.order) ? G.order : []).slice(0, 10).map(pi).filter(i => i >= 0))];
    const sheets = players.map((_, i) => order.includes(i) && Array.isArray(G.sheets) ? cleanSheet(G.sheets[i], settings.len) : null);
    if (order.length && order.every(i => sheets[i])) {
      const L = G.last && typeof G.last === 'object' ? G.last : null;
      g = {order, cur: clamp(G.cur, -1, order.length - 1),
        dice: Array.from({length: 5}, (_, k) => clamp(Array.isArray(G.dice) ? G.dice[k] : 0, 0, 6)),
        keep: bools(G.keep), rolled: bools(G.rolled), rolls: clamp(G.rolls, 0, 3), rid: num(G.rid), turn: Math.max(0, num(G.turn)), lap: clamp(G.lap, 0, 13), sheets,
        last: L && pi(L.p) >= 0 && Y.CATS.includes(L.c) ? {p: pi(L.p), c: L.c, n: clamp(L.n, 0, 50), x: clamp(L.x, 0, 50), t: num(L.t)} : null,
        log: (Array.isArray(G.log) ? G.log : []).slice(-10).map(l => l && typeof l === 'object' ? {m: code(l.m), v: cleanVars(l.v)} : null).filter(l => l && l.m)};
      if (g.rolls && !Y.okDice(g.dice)) g.rolls = 0;
    }
  }
  if (screen !== 'setup' && !g) return null;
  const journal = (Array.isArray(s.journal) ? s.journal : []).slice(-1500)
    .map(e => e && typeof e === 'object' ? {r: num(e.r), k: code(e.k, 10), m: code(e.m), v: cleanVars(e.v), at: num(e.at)} : null).filter(e => e && e.m);
  return {screen, online: true, players, settings, g, journal, rec: null};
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
// message système : un code (joined, back, left, yams) traduit chez chacun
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
    if (!m.from) return `<li class="sys${m.m === 'yams' ? ' yams' : ''}">${esc(msgText(m))} · ${tm}</li>`;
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
  try { (JSON.parse(localStorage.getItem(KEY + 'names')) || []).slice(0, 10).forEach(name => s.players.push({name: cleanName(name), score: 0})); } catch (e) {}
  return s;
}

// retour au salon : on retire l'ordinateur et les joueurs partis, et on remet les scores à zéro
function toLobby() {
  stopBot();
  S.screen = 'setup'; S.g = null; S.rec = null;
  prune();
  S.players.forEach(p => { p.score = 0; delete p.quit; });
  commit();
}
// retire l'ordinateur et les joueurs partis ; en ligne, chaque invité reçoit son nouveau numéro
function prune() {
  S.players = S.players.filter(p => !p.bot && !p.off);
  if (NET.role !== 'host') return;
  const names = S.players.map(p => p.name);
  const old = [...NET.conns];
  NET.conns = new Map();
  for (const [c] of old) {
    const k = names.indexOf(c.pName);
    if (k >= 0) { NET.conns.set(c, k); if (c.open) c.send({t: 'welcome', me: k, code: NET.code}); }
  }
}

/* ---------- interface ---------- */
function addPlayer() {
  const name = cleanName($('pname').value);
  $('perr').textContent = '';
  if (!name) return;
  if (S.players.length + S.settings.bots >= 10) { $('perr').textContent = t('e.max'); return; }
  if (S.players.some(p => p.name.toLowerCase() === name.toLowerCase())) { $('perr').textContent = t('e.taken'); return; }
  if (/^(ordinateur|computer)( \d+)?$/i.test(name)) { $('perr').textContent = t('e.reserved'); return; }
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

// inscrire : une case à 0 demande confirmation (on la barre)
function pick(cat) {
  const g = S.g;
  if (!myTurn() || !g.rolls) return;
  const sh = sheetOf(curP());
  if (!sh || sh[cat] !== null) return;
  // (un Yams en plus rapporte +50 même dans une case qui vaut 0 : pas de confirmation)
  if (Y.scoreOf(cat, g.dice) > 0 || (S.settings.extra && sh.yams === 50 && Y.isYams(g.dice))) return act({k: 'score', cat});
  $('cfTitle').textContent = t('cf.crossT', {c: t('cat.' + cat)});
  $('cfSub').textContent = t('cf.crossS');
  $('cfYes').textContent = t('cf.cross');
  $('confirm').dataset.what = 'cross';
  $('confirm').dataset.cat = cat;
  $('confirm').hidden = false; $('cfNo').focus();
}

$('heroArt').innerHTML = heroSVG();
$('langBtn').addEventListener('click', switchLang);
// Un vrai toucher ou clic commence sur le même bouton. Sur téléphone, un « clic fantôme » peut tomber
// sur la feuille quand le clavier se ferme (après « Envoyer » dans la discussion) : il est ignoré.
// Les clics au clavier (Entrée, Espace : detail 0) restent acceptés.
let downEl = null, downAt = 0;
const realClick = (e, b) => e.detail === 0 || (downEl === b && Date.now() - downAt < 3000);
document.addEventListener('pointerdown', e => { downEl = e.target.closest && e.target.closest('.pick,.die'); downAt = Date.now(); });
$('dice').addEventListener('click', e => {
  const b = e.target.closest('.die');
  if (!b || b.disabled || !realClick(e, b)) return;
  act({k: 'keep', d: +b.dataset.d});
});
$('sheet').addEventListener('click', e => {
  const b = e.target.closest('.pick');
  if (!b || !realClick(e, b)) return;
  pick(b.dataset.cat);
});
$('rollBtn').addEventListener('click', () => act({k: 'roll'}));
$('mineBtn').addEventListener('click', () => { mineOnly = !mineOnly; centerKey = ''; render(); });
$('finish').addEventListener('click', () => act({k: 'finish'}));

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
$('len').addEventListener('change', e => { S.settings.len = e.target.value; S.settings.auto = false; commit(); });
$('extra').addEventListener('change', e => { S.settings.extra = e.target.value === '1'; commit(); });
$('bots').addEventListener('change', e => { S.settings.bots = +e.target.value; commit(); });
$('level').addEventListener('change', e => { S.settings.level = +e.target.value; commit(); });
$('start').addEventListener('click', () => {
  if (isClient() || (online() ? S.players.length < 2 : !S.players.length)) return;
  startGame(); commit();
});

$('resign').addEventListener('click', () => {
  const who = online() ? me() : curP();
  $('cfTitle').textContent = t('cf.resignT');
  $('cfSub').textContent = online() ? t('cf.resignS') : t('cf.resignL', {name: pn(who)});
  $('cfYes').textContent = t('cf.resign');
  $('confirm').dataset.what = 'resign';
  $('confirm').hidden = false; $('cfNo').focus();
});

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
  const what = $('confirm').dataset.what;
  if (what === 'cross') return act({k: 'score', cat: $('confirm').dataset.cat});
  if (what === 'resign') return act({k: 'quit'});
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

// au clavier : 1 à 5 gardent un dé, Espace lance ; Tab passe d'une case à l'autre et Entrée inscrit
document.addEventListener('keydown', e => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.key === 'Escape' && !$('emoPop').hidden) { emoPick(false); $('chatInput').focus(); return; }
  if (e.key === 'Escape') { $('confirm').hidden = true; $('notice').hidden = true; $('journal').hidden = true; if (chatOpen) toggleChat(false); return; }
  if (S.screen !== 'play' || !$('confirm').hidden || !$('journal').hidden || typingIn(e) || !myTurn()) return;
  const g = S.g, n = +e.key;
  if (n >= 1 && n <= 5 && g.rolls >= 1 && g.rolls < 3) { act({k: 'keep', d: n - 1}); e.preventDefault(); return; }
  // Espace lance, même si un dé ou une case a le focus (le relâchement est bloqué plus bas pour ne pas cliquer dessus)
  if (e.key === ' ' && g.rolls < 3) { if (!e.repeat) act({k: 'roll'}); spaceDown = true; e.preventDefault(); }
});
document.addEventListener('keyup', e => { if (e.key === ' ' && spaceDown) { spaceDown = false; e.preventDefault(); } });

/* ---------- démarrage ---------- */
I18N.apply();
if (innerWidth >= 820) $('rulesBox').open = true;

let saved = null;
try { saved = JSON.parse(localStorage.getItem(KEY + 'state')); } catch (e) {}
const okSave = saved && saved.screen && Array.isArray(saved.players) && !saved.online && saved.settings
  && (saved.screen === 'setup' || (saved.g && Array.isArray(saved.g.sheets) && Array.isArray(saved.g.order) && Array.isArray(saved.g.dice)))
  && (!Array.isArray(saved.journal) || saved.journal.every(e => e && e.m));
S = okSave ? saved : freshWithNames();
if (!Array.isArray(S.journal)) S.journal = [];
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
  // sauvegarde abîmée (ancienne version, modifiée à la main…) : on repart de l'accueil plutôt que planter à chaque visite
  if (S !== saved) throw e;
  try { localStorage.removeItem(KEY + 'state'); } catch (e2) {}
  stopBot(); S = freshWithNames(); lastScreen = null; render();
}
if (invite && !$('oname').value) $('oname').focus();
}
