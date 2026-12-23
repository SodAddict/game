{
const {t, th} = I18N;
const DG = window.DG;
// les mots viennent du Pendu (mis en cache d'un jeu à l'autre) : seulement les thèmes qu'on peut dessiner
const DRAW_THEMES = ['animaux', 'cuisine', 'metiers', 'sports', 'maison', 'nature', 'corps', 'transports', 'musique'];
const drawable = L => (Array.isArray(L) ? L : []).filter(x => DRAW_THEMES.includes(x.id));
const LISTS = {fr: drawable(window.THEMES), en: drawable(window.THEMES_EN || window.THEMES)};
const HUB = '../../'; // le hub, deux dossiers au-dessus (games/<jeu>/)
const PEER_LIB = '../../js/vendor/peerjs.min.js'; // PeerJS 1.5.4, hébergé sur le site
// empreinte du fichier : s'il était modifié, le navigateur refuserait de l'exécuter
const PEER_SRI = 'sha384-nlUQ8ZqCbvStErob+biJNzSgltf6urV3VGqhfIfzhmg9RXmpeRm76ELw0pYnKlTR';
const PREFIX = 'nblab-dessin-';
const CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const KEY = 'dessin.';
const TIMES = [60, 80, 120];
const CHOOSE_MS = 15000, REVEAL_MS = 6000, OFF_MS = 15000;
const TOOL_COLS = ['ink', 'black', 'red', 'blue', 'green', 'brown', 'hl', 'eraser'];

const $ = id => document.getElementById(id);
const esc = I18N.esc;
const pts = v => t('pts', {n: Math.trunc(+v) || 0});
const cleanName = s => String(s || '').trim().replace(/\s+/g, ' ').slice(0, 16);
// nom d'un thème dans la langue de l'affichage
const themeName = id => id === 'mine' ? t('theme.mine') : ((LISTS[I18N.lang] || LISTS.fr).find(x => x.id === id) || {}).name || '';
// hasard tiré chez l'hôte (ou sur le même écran)
const rnd = () => crypto.getRandomValues(new Uint32Array(1))[0] / 4294967296;

/* ---------- état ----------
   S : état de la partie (en ligne, l'hôte détient le vrai, les invités reçoivent une copie masquée)
   S.plan : qui dessine à chaque manche ; S.round : la manche en cours dans ce plan
   S.g : la manche (phase choose, draw ou reveal) ; chez l'hôte seulement : g.dl (échéance), g.ink (les traits), g.tids, g.offAt
   S.settings.words : les mots ajoutés par l'hôte (jamais envoyés aux invités, qui n'en reçoivent que le nombre)
   S.wl : langue des mots (celle de l'hôte en ligne) ; l'affichage, lui, suit la langue de chacun
   Journal, derniers événements et messages système sont rangés en codes (m) + valeurs (v) :
   chacun les lit dans sa langue, et les joueurs y sont désignés par leur numéro. */
let S;
let NET = {role: 'local'};
let tab = 'online'; // le vrai jeu se joue en ligne : onglet ouvert d'office
let lastScreen = null;
let lastStatus = null;
let padKey = '';       // manche affichée sur le cahier (feuille blanche à chaque nouvelle)
let clientEnd = 0;     // invité : fin du chrono, recalculée à chaque état reçu
let ALBUM = [], albumKey = '', albumDrawn = '';
const fresh = () => ({screen: 'setup', online: false, wl: I18N.lang, players: [], settings: {time: 80, laps: 1, theme: 'all', words: []}, round: 0, plan: [], used: [], g: null, journal: []});

const online = () => NET.role !== 'local';
const isClient = () => NET.role === 'client';
const me = () => NET.me;
const pn = i => (S.players[i] || {name: '?'}).name;
const hasFound = i => !!S.g && S.g.found.some(f => f.p === i);
const iDraw = () => !!S.g && (!online() || S.g.drawer === me());
// peut encore proposer : en phase de dessin, ni dessinateur ni déjà trouvé
const isGuesser = i => !!S.g && S.g.phase === 'draw' && i !== S.g.drawer && !!S.players[i] && !hasFound(i);
const others = () => S.players.map((_, i) => i).filter(i => i !== S.g.drawer && !S.players[i].off);
const allFound = () => { const o = others(); return o.length > 0 && o.every(hasFound); };

function save() {
  if (online()) return;
  try { localStorage.setItem(KEY + 'state', JSON.stringify(S)); } catch (e) {}
}

// valeurs du journal : numéros de joueurs -> prénoms, thème -> son nom, listes -> texte
function vars(v) {
  const o = {...v};
  if ('p' in o) o.p = pn(o.p);
  if (typeof v.tid === 'string') o.theme = themeName(v.tid);
  if (Array.isArray(v.ps)) o.ps = v.ps.map(pn).join(', ');
  if (Array.isArray(v.d)) o.d = v.d.map(([i, x]) => `${pn(i)} +${x}`).join(', ');
  if (Array.isArray(v.rank)) o.rank = v.rank.map(([i, x], k) => `${k + 1}. ${pn(i)} (${pts(x)})`).join(', ');
  return o;
}
const jText = e => t('j.' + e.m, vars(e.v || {}));
const logText = l => t('log.' + l.m, vars(l.v || {}));

/* ---------- le cahier ---------- */
const pad = Pad($('pad'), {
  onInk: m => {
    if (NET.role === 'host') hostInk(me(), m);
    else if (isClient()) { try { NET.conn.send({t: 'ink', ...m}); } catch (e) {} }
  },
  onFull: () => { if (!fullShown) { fullShown = true; notice('full.t', 'full.s'); } }
});
let fullShown = false;

const ICONS = {
  eraser: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 16l9-9 6 6-6 6H8z M8 19h12" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/></svg>',
  undo: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 7L4 12l5 5M4 12h10a6 6 0 0 1 0 12" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" transform="translate(0 -3)"/></svg>',
  clear: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>'
};
function buildTools() {
  $('swatches').innerHTML = TOOL_COLS.map(c => `<button class="sw" type="button" data-col="${c}" style="--c:${DG.COLORS[c]}" aria-label="${esc(t('col.' + c))}" title="${esc(t('col.' + c))}">${c === 'eraser' ? ICONS.eraser : ''}</button>`).join('');
  $('sizes').innerHTML = DG.SIZES.map((w, k) => `<button class="sz" type="button" data-w="${w}" aria-label="${esc(t('size.' + k))}" title="${esc(t('size.' + k))}"><i style="--d:${[5, 11, 19][k]}px"></i></button>`).join('');
  $('undoBtn').innerHTML = ICONS.undo; $('clearBtn').innerHTML = ICONS.clear;
  markTools();
}
function markTools() {
  document.querySelectorAll('#swatches .sw').forEach(b => b.setAttribute('aria-pressed', b.dataset.col === pad.col));
  document.querySelectorAll('#sizes .sz').forEach(b => b.setAttribute('aria-pressed', +b.dataset.w === pad.w));
  $('sizes').dataset.col = pad.col;
}
function buildThemes() {
  const list = LISTS[I18N.lang] || LISTS.fr, v = S ? S.settings.theme : 'all';
  $('theme').innerHTML = `<option value="all">${esc(t('theme.all'))}</option>`
    + list.map(x => `<option value="${esc(x.id)}">${esc(x.name)}</option>`).join('')
    + `<option value="mine">${esc(t('theme.mineOnly'))}</option>`;
  $('theme').value = v;
}

/* ---------- rendu ---------- */
function render() {
  for (const s of ['setup', 'play', 'end']) $('s-' + s).hidden = S.screen !== s;
  if (S.screen !== 'play') $('result').hidden = $('handoff').hidden = true;
  if (S.screen !== lastScreen) { lastScreen = S.screen; scrollTo(0, 0); }
  // nouvelle manche : feuille blanche (et nouvel album au début d'une partie)
  const key = S.screen === 'play' && S.g ? S.round + ':' + S.g.drawer : '';
  if (key !== padKey) {
    padKey = key; pad.reset(); fullShown = false;
    if (S.screen === 'setup' || (key && ALBUM.some(a => a.r >= S.round))) ALBUM = [];
  }
  $('quit').hidden = S.screen === 'setup';
  $('journalBtn').hidden = S.screen === 'setup' || !(S.journal || []).length;
  if (S.screen === 'setup') $('journal').hidden = true;
  if (!$('journal').hidden) renderJournal();
  $('quit').textContent = t(online() ? 'quitRoom' : 'quit');
  $('net').hidden = !online();
  // petit écran : quand c'est à toi de dessiner, la discussion se replie pour libérer le cahier,
  // sauf si tu es en train d'écrire
  const drawNow = online() && S.screen === 'play' && !!S.g && S.g.phase !== 'reveal' && iDraw();
  if (drawNow && !wasDrawing && chatOpen && innerWidth < 1000 && !typing()) chatOpen = false;
  wasDrawing = drawNow;
  document.body.classList.toggle('online', online());
  document.body.classList.toggle('chat-open', online() && chatOpen);
  $('chatBtn').hidden = !online() || chatOpen;
  $('chat').hidden = !online() || !chatOpen;
  $('net').textContent = online() ? t('net', {code: NET.code}) : '';
  $('info').textContent = S.screen === 'play' ? t('info.round', {r: Math.min(S.round + 1, S.plan.length), n: S.plan.length}) : '';
  $('hubLink').href = HUB + '?lang=' + I18N.lang;
  ({setup: renderSetup, play: renderPlay, end: renderEnd})[S.screen]();
  renderTimer();
}

function renderSetup() {
  const n = S.players.length, inRoom = online(), client = isClient();
  const intro = !inRoom && tab === 'online';
  $('tabs').hidden = inRoom;
  $('tabLocal').setAttribute('aria-selected', tab === 'local');
  $('tabOnline').setAttribute('aria-selected', tab === 'online');
  $('onlineIntro').hidden = !intro;
  $('roomBox').hidden = !inRoom;
  $('playersBox').hidden = intro;
  $('optsBox').hidden = intro;
  $('addRow').hidden = inRoom;
  $('partyNote').hidden = inRoom;

  if (inRoom) {
    $('rcode').textContent = NET.code;
    const link = /^https?:/.test(location.protocol) ? location.origin + location.pathname + '?salle=' + NET.code : '';
    $('linkRow').hidden = !link;
    $('rlink').value = link;
    // un invité qui joue dans une autre langue que l'hôte est prévenu
    $('wordsLang').hidden = S.wl === I18N.lang;
    $('wordsLang').textContent = t('wordsLang', {lang: t('lang.' + S.wl)});
  }

  $('plist').innerHTML = S.players.map((p, i) => {
    const tags = [inRoom && i === 0 ? t('tag.host') : '', inRoom && i === me() ? t('tag.you') : '', p.off ? t('tag.off') : ''].filter(Boolean).join(' · ');
    const rm = inRoom ? '' : `<button class="btn ghost" data-rm="${i}" aria-label="${esc(t('removeAria', {name: p.name}))}">${esc(t('remove'))}</button>`;
    return `<li class="${p.off ? 'off' : ''}"><span class="num">${i + 1}.</span><b>${esc(p.name)}</b>${tags ? `<em>${esc(tags)}</em>` : ''}${rm}</li>`;
  }).join('') || `<li class="muted" style="border-style:dotted">${esc(t('plist.empty'))}</li>`;

  const set = S.settings;
  $('time').value = set.time;
  $('laps').innerHTML = [1, 2, 3].map(k => `<option value="${k}">${esc(t('laps', {k, n: k * Math.max(n, 2)}))}</option>`).join('');
  $('laps').value = set.laps;
  if ($('theme').value !== set.theme) $('theme').value = set.theme;
  for (const id of ['time', 'laps', 'theme']) $(id).disabled = client;
  // les mots ajoutés restent chez l'hôte : les invités n'en voient que le nombre
  $('wordsBox').hidden = client;
  const wn = client ? set.wn || 0 : set.words.length;
  $('wordsCount').textContent = wn ? t('words.count', {n: wn}) : client ? '' : t('words.none');
  $('wordsCount').hidden = client && !wn;
  $('start').hidden = client;
  $('start').disabled = n < 2;
  $('start').textContent = t(n < 2 ? (inRoom ? 'start.wait' : 'start.need') : 'start');
  $('waitTxt').hidden = !client;
  $('leaveRoom').hidden = !inRoom;
}

// le mot en tirets (ou en clair à la révélation), découpé par groupes pour ne jamais couper un mot en fin de ligne
function wordHTML(mask, pop) {
  return mask.split(' ').map(w => `<span class="wg">${[...w].map(c => {
    if (c === '*') return '<span class="slot"></span>';
    if (!DG.isLetter(c)) return `<span class="slot sep">${esc(c)}</span>`;
    return `<span class="slot${pop ? ' pop' : ''}">${esc(c)}</span>`;
  }).join('')}</span>`).join('');
}
let lastMask = '';

function renderPlay() {
  const g = S.g, ph = g.phase, party = !online(), drawing = iDraw(), mine = online() ? me() : -1;
  const drawerOff = online() && !!S.players[g.drawer] && S.players[g.drawer].off;
  const canDraw = ph === 'draw' && drawing && g.ready && !(online() && drawerOff);
  pad.enabled = canDraw;
  $('s-play').classList.toggle('drawing', canDraw);

  // le mot : en tirets pendant le dessin, en clair à la révélation
  $('themeTag').hidden = ph === 'choose' || !g.tid;
  $('themeTag').textContent = themeName(g.tid);
  const full = ph === 'reveal' && g.word ? DG.maskOf(g.word, [...g.word].map((_, i) => i)) : '';
  const mask = ph === 'draw' ? g.mask : full;
  $('word').innerHTML = mask ? wordHTML(mask, false) : '';
  // les lettres révélées par un indice apparaissent avec un petit saut
  if (ph === 'draw' && lastMask && lastMask !== mask && lastMask.length === mask.length)
    $('word').querySelectorAll('.slot').forEach((el, i) => { const c = [...mask.replace(/ /g, '')][i], o = [...lastMask.replace(/ /g, '')][i]; if (c !== o) el.classList.add('pop'); });
  lastMask = ph === 'draw' ? mask : '';
  $('word').setAttribute('aria-label', [...mask].map(c => c === '*' ? '_' : c).join(' '));
  $('letters').textContent = ph === 'draw' ? t('letters', {n: DG.letterCount(mask.replace(/\*/g, 'a'))}) : '';
  // le dessinateur voit le mot en clair (en ligne : sur son appareil ; en soirée : seulement en maintenant « Revoir »)
  const showMine = ph === 'draw' && g.word && ((online() && drawing) || (party && peeking));
  $('mine').hidden = !showMine;
  if (showMine) $('mine').innerHTML = th('mine', {word: g.word.toUpperCase()});

  // au tour de qui
  let turn = '';
  if (ph === 'choose') turn = drawing && (online() || g.ready) ? t('turn.chooseMe') : t('turn.choose', {name: pn(g.drawer)});
  else if (ph === 'draw') turn = online() && drawing ? t('turn.drawMe') : t('turn.draw', {name: pn(g.drawer)});
  $('turn').innerHTML = ph === 'reveal' ? '' : online() && drawing ? `<span class="hl">${esc(turn)}</span>` : esc(turn);

  // la feuille couverte : choix du mot, attente, dessinateur parti
  const chooseMine = ph === 'choose' && (party ? g.ready : drawing);
  $('cover').hidden = !(ph === 'choose' || (ph === 'draw' && drawerOff));
  $('options').hidden = !chooseMine;
  if (ph === 'choose') {
    $('coverTitle').textContent = chooseMine ? t('ch.me') : t('ch.wait', {name: pn(g.drawer)});
    $('coverSub').textContent = chooseMine ? t(party ? 'ch.subParty' : 'ch.subOnline') : party ? '' : t('ch.waitSub');
    const opts = chooseMine ? g.options : [];
    const keyO = opts.join('|') + I18N.lang;
    if ($('options').dataset.k !== keyO) {
      $('options').dataset.k = keyO;
      $('options').innerHTML = opts.map((w, n) => `<button class="opt" type="button" data-n="${n}">${esc(w)}</button>`).join('');
    }
  } else if (drawerOff) {
    $('coverTitle').textContent = t('off.t', {name: pn(g.drawer)});
    $('coverSub').textContent = t('off.s');
  }

  // proposer (en ligne) ; ceux qui ont trouvé discutent entre eux
  const iGuess = online() && isGuesser(mine);
  $('guessRow').hidden = !iGuess;
  const f = online() && g.found.find(x => x.p === mine);
  $('foundNote').hidden = !(f && ph === 'draw');
  if (f) $('foundNote').innerHTML = th('foundMe', {n: f.pts});
  $('drawNote').hidden = !(online() && drawing && ph === 'draw');

  // soirée : le dessinateur touche le prénom de celui qui a trouvé
  $('partyRow').hidden = !(party && ph === 'draw');
  if (party && ph === 'draw') {
    const keyW = S.players.map(p => p.name).join('|') + g.drawer + I18N.lang;
    if ($('whoBtns').dataset.k !== keyW) {
      $('whoBtns').dataset.k = keyW;
      $('whoBtns').innerHTML = S.players.map((p, i) => i === g.drawer ? '' : `<button class="btn" type="button" data-p="${i}">${esc(p.name)}</button>`).join('')
        + `<button class="btn ghost" type="button" data-p="-1">${esc(t('party.nobody'))}</button>`;
    }
  }
  $('skipBtn').hidden = !(NET.role === 'host' && ph !== 'reveal');
  $('log').innerHTML = g.log.slice(-4).reverse().map(l => `<li>${esc(logText(l))}</li>`).join('');

  $('scores').innerHTML = S.players.map((p, i) => {
    const fi = g.found.find(x => x.p === i);
    const cls = 'chip' + (i === g.drawer ? ' now' : '') + (fi ? ' found' : '') + (p.off ? ' out' : '');
    const tags = [i === g.drawer ? t('tag.drawer') : '', online() && i === me() ? t('tag.you') : '', p.off ? t('tag.off') : ''].filter(Boolean).join(' · ');
    const plus = fi && ph !== 'reveal' ? `<i>+${fi.pts}</i>` : '';
    return `<div class="${cls}"><b>${esc(p.name)}</b><span>${esc(pts(p.score))}</span>${plus}${tags ? `<em>${esc(tags)}</em>` : ''}</div>`;
  }).join('');

  // soirée : passage de l'appareil au dessinateur
  $('handoff').hidden = !(party && ph === 'choose' && !g.ready);
  if (party && !g.ready) {
    $('hoTitle').innerHTML = th('ho.t', {name: pn(g.drawer)});
    $('hoSub').textContent = t('ho.sub', {name: pn(g.drawer)});
  }

  // révélation
  $('result').hidden = ph !== 'reveal';
  if (ph === 'reveal') renderReveal();
}

function renderReveal() {
  const g = S.g, last = S.round + 1 >= S.plan.length, n = g.found.length;
  // le dessin rejoint l'album de la partie (sur chaque appareil)
  const key = S.round + ':' + g.drawer;
  if (albumKey !== key) {
    albumKey = key;
    if (pad.count()) { ALBUM.push({r: S.round, word: g.word, drawer: pn(g.drawer), strokes: pad.strokes()}); if (ALBUM.length > 40) ALBUM.shift(); }
    Pad.thumb($('rThumb'), pad.strokes());
  }
  if (g.skipped) {
    $('rTitle').textContent = t('res.skip');
    $('rSub').textContent = t(g.why === 'off' ? 'res.skipOff' : 'res.skipHost', {name: pn(g.drawer)});
  } else {
    $('rTitle').textContent = t(!n ? 'res.none' : allFound() ? 'res.all' : 'res.some', {n});
    $('rSub').textContent = t('res.sub', {name: pn(g.drawer)});
  }
  $('rWord').hidden = !g.word;
  $('rWord').textContent = g.word.toUpperCase();
  $('rThumb').hidden = !pad.count();
  $('rSave').hidden = !pad.count() || !g.word;
  const rows = g.found.map((f, k) => `<li><span>${k + 1}. ${esc(pn(f.p))} <small>${esc(t('res.secs', {s: f.s}))}</small></span><b>+${esc(pts(g.delta[f.p] ?? f.pts))}</b></li>`);
  if (g.delta[g.drawer]) rows.push(`<li class="drw"><span>${esc(pn(g.drawer))} <small>${esc(t('tag.drawer'))}</small></span><b>+${esc(pts(g.delta[g.drawer]))}</b></li>`);
  $('rDeltas').innerHTML = g.skipped ? '' : rows.join('');
  $('rNext').disabled = isClient();
  $('rNext').textContent = t(isClient() ? 'next.wait' : last ? 'next.rank' : 'next.round');
}

// la barre du chrono (rafraîchie toutes les 250 ms, sans tout redessiner)
function leftNow() {
  const g = S.g;
  if (!g) return 0;
  if (isClient()) return Math.max(0, clientEnd - performance.now());
  return g.dl ? Math.max(0, g.dl - Date.now()) : 0;
}
function renderTimer() {
  const g = S.screen === 'play' && S.g;
  const on = !!g && (g.phase === 'draw' || (g.phase === 'choose' && online()));
  $('timer').hidden = !on;
  if (!on) return;
  const total = g.phase === 'draw' ? g.dur : CHOOSE_MS, left = leftNow();
  $('timeBar').style.width = (100 * left / total).toFixed(2) + '%';
  $('timer').classList.toggle('low', g.phase === 'draw' && left < 10000);
  const s = Math.ceil(left / 1000);
  if ($('timeTxt').textContent !== String(s)) $('timeTxt').textContent = s;
}

function renderEnd() {
  const list = [...S.players].sort((a, b) => b.score - a.score);
  const max = Math.max(1, list[0].score);
  const top = list.filter(p => p.score === list[0].score);
  $('endTitle').innerHTML = top.length > 1
    ? th('end.tie', {_list: top.map(p => `<span class="hl">${esc(p.name)}</span>`).join(esc(t('and')))})
    : th('end.wins', {name: top[0].name});
  let pos = 0, prev = null;
  $('rank').innerHTML = list.map((p, i) => {
    if (p.score !== prev) { pos = i + 1; prev = p.score; }
    return `<div class="rk"><span class="pos">${pos}.</span><div class="bar"><i style="width:${Math.max(6, p.score / max * 100)}%"></i><span>${esc(p.name)}</span></div><span class="pts">${esc(pts(p.score))}</span></div>`;
  }).join('');
  $('again').hidden = $('newgame').hidden = isClient();
  $('newgame').textContent = t(online() ? 'lobby' : 'newgame');
  $('endWait').textContent = isClient() ? t('endWait') : '';
  // l'album : les dessins de la partie, gardés sur cet appareil
  $('albumBox').hidden = !ALBUM.length;
  const k = ALBUM.length + ':' + I18N.lang + ':' + (ALBUM[0] || {}).r;
  if (albumDrawn !== k) {
    albumDrawn = k;
    $('album').innerHTML = ALBUM.map((a, n) => `<figure><canvas data-k="${n}"></canvas><figcaption><b>${esc(a.word)}</b> ${esc(t('album.by', {name: a.drawer}))}</figcaption>`
      + `<button class="btn" type="button" data-save="${n}">${esc(t('keep'))}</button></figure>`).join('');
    requestAnimationFrame(() => $('album').querySelectorAll('canvas').forEach(cv => { const a = ALBUM[+cv.dataset.k]; if (a) Pad.thumb(cv, a.strokes); }));
  }
}

/* ---------- journal de la partie ----------
   k : round (début de manche), ok, win, lose, pts, sys ; m : texte à traduire (j.m) ; v : ses valeurs.
   Jamais le mot avant la fin de la manche. */
function jr(k, m, v = {}) {
  if (!Array.isArray(S.journal)) S.journal = [];
  S.journal.push({r: S.round + 1, k, m, v, at: Date.now()});
  if (S.journal.length > 800) S.journal.shift();
}
const deltaList = d => Object.entries(d).filter(([, v]) => v).sort((a, b) => b[1] - a[1]).map(([i, v]) => [+i, v]);
function addPts(i, p) { S.players[i].score += p; S.g.delta[i] = (S.g.delta[i] || 0) + p; }

/* ---------- règles du jeu (exécutées par l'hôte, ou sur le même écran) ---------- */
// les mots possibles : un thème, tous, et/ou ceux de l'hôte
function wordPool() {
  const list = LISTS[S.wl] || LISTS.fr, th = S.settings.theme;
  let p = th === 'mine' ? [] : (th === 'all' ? list : list.filter(x => x.id === th)).flatMap(x => x.w.map(w => ({w, tid: x.id})));
  p = p.concat((S.settings.words || []).map(w => ({w, tid: 'mine'})));
  if (!p.length) p = list.flatMap(x => x.w.map(w => ({w, tid: x.id})));
  return p;
}
function drawOptions() {
  const pool = wordPool();
  let free = pool.filter(o => !S.used.includes(o.w));
  if (free.length < 3) { S.used = []; free = pool; }
  const out = [];
  while (out.length < 3 && free.length) {
    const o = free[Math.floor(rnd() * free.length)];
    out.push(o);
    free = free.filter(x => DG.norm(x.w) !== DG.norm(o.w));
  }
  for (const o of out) S.used.push(o.w);
  if (S.used.length > 600) S.used.splice(0, S.used.length - 600);
  return out;
}

function startGame() {
  S.players.forEach(p => { p.score = 0; });
  S.plan = [];
  for (let k = 0; k < S.settings.laps; k++) S.players.forEach((_, i) => S.plan.push(i));
  S.round = 0; S.used = []; S.g = null;
  S.wl = I18N.lang; // les mots seront dans la langue de celui qui lance la partie (l'hôte en ligne)
  S.journal = [];
  jr('sys', 'start', {ps: S.players.map((_, i) => i), n: S.plan.length, s: S.settings.time});
  if (!online()) try { localStorage.setItem(KEY + 'names', JSON.stringify(S.players.map(p => p.name))); } catch (e) {}
  beginRound();
}

function beginRound() {
  // un joueur parti ne dessine pas : son tour passe
  while (S.round < S.plan.length && (!S.players[S.plan[S.round]] || S.players[S.plan[S.round]].off)) {
    jr('sys', 'nodraw', {p: S.plan[S.round]});
    S.round++;
  }
  if (S.round >= S.plan.length) return endGame();
  const drawer = S.plan[S.round], opts = drawOptions();
  S.g = {drawer, phase: 'choose', options: opts.map(o => o.w), tids: opts.map(o => o.tid), word: '', tid: '', mask: '', shown: [],
    dur: S.settings.time * 1000, left: 0, dl: online() ? Date.now() + CHOOSE_MS : 0, offAt: 0,
    found: [], delta: {}, log: [], skipped: 0, why: '', ready: online()};
  if (NET.role === 'host') S.g.ink = DG.newInk();
  S.screen = 'play';
  jr('round', 'round', {r: S.round + 1, n: S.plan.length, p: drawer});
}

function pick(n, auto) {
  const g = S.g;
  n = Math.min(Math.max(0, Math.trunc(+n) || 0), g.options.length - 1);
  g.word = g.options[n]; g.tid = g.tids[n];
  g.options = []; g.tids = [];
  g.phase = 'draw'; g.shown = []; g.mask = DG.maskOf(g.word, []);
  g.dl = Date.now() + g.dur;
  jr('sys', auto ? 'auto' : 'pick', {p: g.drawer, n: DG.letterCount(g.word), tid: g.tid});
}

// une proposition (en ligne) : trouvé, presque (à lui seul), ou raté (diffusée comme un message normal)
function guess(i, tx) {
  const g = S.g, name = pn(i), r = DG.judge(tx, g.word);
  if (r === 'ok') {
    const left = Math.max(0, g.dl - Date.now()), p = DG.findPts(left, g.dur, !g.found.length);
    const s = Math.round((g.dur - left) / 1000);
    g.found.push({p: i, pts: p, s});
    g.log.push({m: 'found', v: {p: i, n: p}});
    jr('ok', 'found', {p: i, n: p, s});
    sysChat('found', name);
    if (allFound()) reveal();
    commit();
  } else if (r === 'close') {
    const at = Date.now();
    broadcastChat({from: name, text: tx, at}, [i]);
    broadcastChat({from: null, m: 'close', v: {name}, at}, [i]);
  } else broadcastChat(msgFrom(i, tx));
}

// soirée : le dessinateur désigne celui qui a trouvé (p = -1 : personne)
function partyFound(p) {
  const g = S.g;
  if (p >= 0) {
    const left = Math.max(0, g.dl - Date.now()), n = DG.findPts(left, g.dur, true), s = Math.round((g.dur - left) / 1000);
    g.found.push({p, pts: n, s});
    jr('ok', 'found', {p, n, s});
  }
  reveal();
}

// fin de manche : le mot est révélé et les points comptés (rien si le tour est passé)
function reveal(why) {
  const g = S.g;
  g.phase = 'reveal';
  g.dl = online() ? Date.now() + REVEAL_MS : 0;
  if (g.ink) g.ink.open = null;
  if (why) {
    g.skipped = 1; g.why = why;
    jr('lose', 'skip', {p: g.drawer, off: why === 'off' ? 1 : 0, word: g.word});
    return;
  }
  for (const f of g.found) addPts(f.p, f.pts);
  const dp = DG.drawerPts(g.found.length, allFound());
  if (dp) addPts(g.drawer, dp);
  jr(g.found.length ? 'win' : 'lose', 'reveal', {word: g.word, n: g.found.length});
  const d = deltaList(g.delta);
  if (d.length) jr('pts', 'pts', {d});
}

function nextRound() { S.round++; S.g = null; beginRound(); }
function endGame() {
  S.g = null; S.screen = 'end';
  S.round = Math.max(0, S.plan.length - 1); // l'entrée appartient à la dernière manche
  jr('sys', 'end', {rank: S.players.map((x, i) => [i, x.score]).sort((a, b) => b[1] - a[1])});
}

// le chrono, tenu par l'hôte (ou le même écran) : choix du mot, indices, fin du temps, dessinateur parti, suite automatique
function hostTick() {
  const g = S.g, now = Date.now();
  if (g.phase === 'choose') {
    if (!g.dl || now < g.dl) return;
    if (S.players[g.drawer].off) reveal('off'); else pick(0, true);
    return commit();
  }
  if (g.phase === 'draw') {
    if (online() && g.offAt && now - g.offAt >= OFF_MS) { reveal('off'); return commit(); }
    const left = Math.max(0, g.dl - now);
    if (left <= 0) { reveal(); return commit(); }
    const k = DG.hintTarget(left, g.dur, g.word);
    if (g.shown.length < k) {
      while (g.shown.length < k) { const i = DG.pickHint(g.word, g.shown, rnd); if (i < 0) break; g.shown.push(i); }
      g.mask = DG.maskOf(g.word, g.shown);
      g.log.push({m: 'hint', v: {}});
      jr('sys', 'hint', {mask: g.mask.replace(/\*/g, '_')});
      commit();
    }
    return;
  }
  if (g.phase === 'reveal' && online() && g.dl && now >= g.dl) { nextRound(); commit(); }
}

// Toute action de jeu passe par ici. actor = index du joueur qui agit (null sur le même écran).
function apply(a, actor) {
  const free = actor == null, g = S.g, host = free || actor === 0;
  const play = S.screen === 'play' && !!g;
  switch (a && a.k) {
    case 'pick': if (play && g.phase === 'choose' && g.ready && (free || actor === g.drawer) && g.options.length) pick(a.n); else return; break;
    case 'guess': if (play && !free && isGuesser(actor) && typeof a.text === 'string') guess(actor, String(a.text || '').replace(/\s+/g, ' ').trim().slice(0, 200)); return;
    case 'found': { const p = Math.trunc(+a.p); if (play && free && g.phase === 'draw' && (p === -1 || (p !== g.drawer && !!S.players[p]))) partyFound(p); else return; break; }
    case 'ready': if (play && free && !g.ready) { g.ready = true; } else return; break;
    case 'skip': if (play && g.phase !== 'reveal' && host) reveal('host'); else return; break;
    case 'next': if (play && g.phase === 'reveal' && host) nextRound(); else return; break;
    default: return;
  }
  commit();
}

// Une action venant de l'interface : sur le même écran ou chez l'hôte elle s'applique, chez un invité elle part à l'hôte.
function act(a) {
  if (isClient()) { try { NET.conn.send({t: 'act', a}); } catch (e) {} }
  else apply(a, online() ? me() : null);
}

// Enregistre, envoie à chaque invité sa copie de l'état, redessine.
function commit() {
  save();
  if (NET.role === 'host') for (const [c, i] of NET.conns) if (c.open) c.send({t: 'state', s: viewFor(i)});
  render();
}

// Copie de l'état pour l'invité i. Jamais les traits (ils ont leurs messages à eux), l'échéance (remplacée par left),
// ni les mots ajoutés par l'hôte. Le mot et les 3 choix ne vont qu'au dessinateur ; le mot va à tous à la révélation.
const HIDE = new Set(['ink', 'dl', 'offAt', 'tids', 'used', 'shown', 'key']); // key : la clé d'appareil de chaque joueur
function viewFor(i) {
  const s = JSON.parse(JSON.stringify(S, (k, v) => HIDE.has(k) ? undefined : v));
  s.settings.wn = (S.settings.words || []).length;
  s.settings.words = [];
  s.used = [];
  if (s.g) {
    s.g.left = S.g.dl ? Math.max(0, S.g.dl - Date.now()) : 0;
    if (s.g.drawer !== i) {
      s.g.options = [];
      if (s.g.phase !== 'reveal') s.g.word = '';
    }
  }
  return s;
}

/* ---------- les traits en ligne ----------
   Le dessinateur envoie {t: 'ink', op...} à l'hôte, qui vérifie, range dans g.ink et renvoie à tous les autres. */
function hostInk(actor, m) {
  const g = S.g;
  if (S.screen !== 'play' || !g || g.phase !== 'draw' || !g.ink || actor !== g.drawer || S.players[actor].off) return;
  const out = DG.inkStep(g.ink, m);
  if (!out) return;
  if (actor !== me()) pad.apply(out);
  for (const [c, i] of NET.conns) if (c.open && i !== actor) c.send({t: 'ink', ...out});
}
// le dessin complet, pour un joueur qui arrive ou revient
function sendAll(conn) {
  const g = S.g;
  if (S.screen === 'play' && g && g.ink && g.phase !== 'choose' && conn.open)
    conn.send({t: 'ink', op: 'all', strokes: g.ink.strokes, s: g.ink.s, n: g.ink.n});
}
function clientInk(m) {
  const g = S.g;
  if (!g || S.screen !== 'play' || g.drawer === me()) return;
  if (m.op === 'all') {
    const ink = DG.cleanAll(m.strokes);
    pad.load(ink, Math.trunc(+m.s) || 0, Math.trunc(+m.n) || 0);
    if (g.phase === 'reveal') { albumKey = ''; render(); } // arrivé pendant la révélation : la miniature suit
    return;
  }
  const c = DG.cleanInk(m);
  if (c) pad.apply(c);
}
// le dessinateur qui revient retrouve son dessin
function drawerBack(m) {
  const ink = DG.cleanAll(m.strokes);
  pad.load(ink, Math.trunc(+m.s) || 0, Math.trunc(+m.n) || 0);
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
    NET = {role: 'host', peer, code, me: 0, conns: new Map()};
    CHAT = []; HCHAT = []; unread = 0; chatOpen = innerWidth >= 1000; // la discussion est ouverte d'office sur grand écran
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

// le joueur i connaît le mot de la manche en cours (dessinateur, ou il l'a trouvé)
const holdsSecret = i => S.screen === 'play' && !!S.g && S.g.phase !== 'reveal' && (S.g.drawer === i || hasFound(i));
// anti-spam : 8 messages (ou propositions) max par tranche de 5 s et par joueur
function spam(conn) {
  const now = Date.now();
  conn.chatT = (conn.chatT || []).filter(x => now - x < 5000);
  if (conn.chatT.length >= 8) return true;
  conn.chatT.push(now);
  return false;
}
// traits : 100 messages par seconde au plus (un vrai crayon en envoie une trentaine)
function inkFlood(conn) {
  const now = Date.now();
  if (now - (conn.inkT || 0) >= 1000) { conn.inkT = now; conn.inkN = 0; }
  return ++conn.inkN > 100;
}
function hostConn(conn) {
  const refuse = code => { conn.send({t: 'err', code}); setTimeout(() => conn.close(), 500); };
  conn.on('data', m => {
    if (!m || typeof m !== 'object') return;
    if (m.t === 'ink') {
      const i = NET.conns.get(conn);
      if (i != null && !inkFlood(conn)) hostInk(i, m);
    } else if (m.t === 'hello') {
      if (NET.conns.has(conn) || typeof m.name !== 'string') return; // un seul hello par connexion (sinon : joueurs fantômes)
      const name = cleanName(m.name), key = typeof m.key === 'string' && /^[a-z0-9]{16,64}$/.test(m.key) ? m.key : '';
      if (!name) return conn.close();
      let i = S.players.findIndex(p => p.name.toLowerCase() === name.toLowerCase());
      if (i >= 0) {
        const p = S.players[i], same = !!key && p.key === key;
        if (i === 0 || (!p.off && !same)) return refuse('nameTaken');
        // pendant la manche, la place de qui connaît le mot (dessinateur, ou joueur qui a trouvé) ne se reprend que depuis son appareil
        if (!same && holdsSecret(i)) return refuse('keyed');
        // même appareil : la nouvelle connexion remplace l'ancienne, même si celle-ci n'est pas encore tombée
        for (const [c, j] of NET.conns) if (j === i) { NET.conns.delete(c); try { c.close(); } catch (e) {} }
        if (key) p.key = key;
        p.off = false; // retour d'un joueur déconnecté : il retrouve son score
        if (S.g && S.g.drawer === i) S.g.offAt = 0;
        conn.back = true;
      } else {
        if (S.players.length >= 10) return refuse('full');
        S.players.push({name, score: 0, key});
        i = S.players.length - 1;
        if (S.screen === 'play') S.plan.push(i); // il dessinera une fois, à la fin
      }
      NET.conns.set(conn, i);
      conn.pName = S.players[i].name;
      conn.send({t: 'welcome', me: i, code: NET.code});
      conn.send({t: 'history', list: HCHAT.filter(x => !x.to || x.to.includes(i)).slice(-50).map(x => x.m)});
      if (S.screen !== 'setup') jr('sys', conn.back ? 'back' : 'joined', {p: i});
      commit();
      sendAll(conn);
      sysChat(conn.back ? 'back' : 'joined', S.players[i].name);
    } else if (m.t === 'act') {
      const i = NET.conns.get(conn);
      if (i != null && !(m.a && m.a.k === 'guess' && spam(conn))) apply(m.a, i);
    } else if (m.t === 'chat') {
      const i = NET.conns.get(conn);
      if (i == null || typeof m.text !== 'string' || spam(conn)) return;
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
      const g = S.g, drew = S.screen === 'play' && !!g && g.drawer === i && g.phase !== 'reveal';
      if (drew) g.offAt = Date.now(); // le chrono continue ; sans retour dans les 15 s, le tour passe
      jr('sys', 'off', {p: i, d: drew ? 1 : 0});
      // ceux qui restent ont peut-être tous trouvé
      if (S.screen === 'play' && g && g.phase === 'draw' && !drew && g.found.length && allFound()) reveal();
    }
    commit();
    if (gone) sysChat('left', gone);
  };
  conn.on('close', drop);
  conn.on('error', drop);
}

/* ---------- un invité ne fait pas confiance à ce que l'hôte envoie ----------
   Tout est revérifié (types, bornes, numéros de joueurs) avant affichage :
   un hôte au jeu modifié ne peut ni injecter de code ni faire planter la page des invités. */
const num = (v, d = 0) => Number.isFinite(+v) ? Math.trunc(+v) : d;
const str = (v, n) => String(v ?? '').slice(0, n);
const code = (v, n = 12) => str(v, n).replace(/[^a-z]/g, '');
const within = (v, a, b) => Math.min(Math.max(a, num(v)), b);
function cleanMsg(m) {
  if (!m || typeof m !== 'object') return null;
  if (m.from == null && m.m) {
    const k = code(m.m);
    return k ? {from: null, m: k, v: {name: cleanName(m.v && m.v.name)}, at: num(m.at)} : null;
  }
  if (m.from != null && m.masked) return {from: str(m.from, 16), masked: true, text: '', club: !!m.club, at: num(m.at)};
  const text = str(m.text, 220);
  return text ? {from: m.from == null ? null : str(m.from, 16), text, club: !!m.club, at: num(m.at)} : null;
}
// valeurs d'une entrée de journal : nombres, textes courts (affichés échappés), listes de nombres ou de paires
function cleanVars(v) {
  const o = {};
  if (!v || typeof v !== 'object') return o;
  for (const [k, x] of Object.entries(v).slice(0, 12)) {
    if (!/^[a-z]{1,6}$/.test(k)) continue;
    if (typeof x === 'number') o[k] = num(x);
    else if (typeof x === 'string') o[k] = str(x, 60);
    else if (Array.isArray(x)) o[k] = x.slice(0, 10).map(k === 'd' || k === 'rank' ? y => Array.isArray(y) ? [num(y[0], -1), num(y[1])] : [num(y, -1), 0] : y => num(y, -1));
  }
  return o;
}
const THEME_IDS = ['all', 'mine', ...DRAW_THEMES];
function cleanState(s) {
  if (!s || typeof s !== 'object' || !Array.isArray(s.players)) return null;
  const players = s.players.slice(0, 10).map(p => ({name: cleanName(p && p.name) || '?', score: num(p && p.score), off: !!(p && p.off)}));
  if (!players.length) return null;
  const pi = v => { const i = num(v, -1); return i >= 0 && i < players.length ? i : -1; };
  const set = s.settings || {};
  const settings = {time: TIMES.includes(+set.time) ? +set.time : 80, laps: [1, 2, 3].includes(+set.laps) ? +set.laps : 1,
    theme: THEME_IDS.includes(set.theme) ? set.theme : 'all', words: [], wn: within(set.wn, 0, 1000)};
  const screen = ['setup', 'play', 'end'].includes(s.screen) ? s.screen : 'setup';
  const plan = (Array.isArray(s.plan) ? s.plan : []).slice(0, 40).map(pi).filter(i => i >= 0);
  let g = null;
  if (s.g && typeof s.g === 'object') {
    const G = s.g, drawer = pi(G.drawer), phase = ['choose', 'draw', 'reveal'].includes(G.phase) ? G.phase : '';
    if (drawer >= 0 && phase) {
      const found = [];
      for (const f of (Array.isArray(G.found) ? G.found : []).slice(0, 10)) {
        const p = pi(f && f.p);
        if (p >= 0 && p !== drawer && !found.some(x => x.p === p)) found.push({p, pts: within(f.pts, 0, 200), s: within(f.s, 0, 200)});
      }
      const delta = {};
      for (const [k, v] of Object.entries(G.delta && typeof G.delta === 'object' ? G.delta : {})) { const i = pi(k); if (i >= 0) delta[i] = num(v); }
      const dur = TIMES.map(x => x * 1000).includes(+G.dur) ? +G.dur : settings.time * 1000;
      g = {drawer, phase, options: (Array.isArray(G.options) ? G.options : []).slice(0, 3).map(w => str(w, 30)).filter(Boolean),
        tids: [], word: str(G.word, 30), tid: code(G.tid, 20), mask: str(G.mask, 30).replace(/[^\p{L}\p{N}*' -]/gu, ''), shown: [],
        dur, left: within(G.left, 0, 200000), found, delta,
        log: (Array.isArray(G.log) ? G.log : []).slice(-10).map(l => l && typeof l === 'object' ? {m: code(l.m), v: cleanVars(l.v)} : null).filter(l => l && l.m),
        skipped: G.skipped ? 1 : 0, why: code(G.why, 8), ready: true};
    }
  }
  if (screen === 'play' && !g) return null;
  const journal = (Array.isArray(s.journal) ? s.journal : []).slice(-800)
    .map(e => e && typeof e === 'object' ? {r: num(e.r), k: code(e.k, 10), m: code(e.m), v: cleanVars(e.v), at: num(e.at)} : null).filter(e => e && e.m);
  return {screen, online: true, wl: s.wl === 'en' ? 'en' : 'fr', players, settings, round: within(s.round, 0, 1000), plan, used: [], g, journal};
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
    conn.on('open', () => conn.send({t: 'hello', name, key: deviceKey()}));
    conn.on('data', m => {
      if (!m || typeof m !== 'object') return;
      if (m.t === 'welcome') {
        const me = Math.trunc(+m.me);
        if (!(me >= 0 && me < 10)) return;
        if (!welcomed) { welcomed = true; clearTimeout(timer); NET = {role: 'client', peer, conn, code: rc, me}; chatOpen = innerWidth >= 1000; status(''); }
        NET.me = me;
      } else if (m.t === 'state' && welcomed) {
        const s = cleanState(m.s);
        if (s) { S = s; clientEnd = performance.now() + (S.g ? S.g.left : 0); render(); }
      } else if (m.t === 'ink' && welcomed) {
        if (m.op === 'all' && S.g && S.g.drawer === me()) drawerBack(m); else clientInk(m);
      } else if (m.t === 'history' && welcomed) {
        CHAT = (Array.isArray(m.list) ? m.list : []).slice(-150).map(cleanMsg).filter(Boolean);
        renderChat();
      } else if (m.t === 'chat' && welcomed) {
        const c = cleanMsg(m.m);
        if (c) pushChat(c);
      } else if (m.t === 'err') {
        clearTimeout(timer);
        status(['nameTaken', 'full', 'keyed'].includes(m.code) ? 'err.' + m.code : 'st.refused');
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

/* ---------- discussion (en ligne seulement ; l'hôte relaie tous les messages) ----------
   Pendant le dessin, un message d'un joueur qui cherche encore est une proposition. Ceux qui ont trouvé
   et le dessinateur ne parlent qu'entre eux (club) : leurs messages ne vont qu'aux joueurs qui connaissent le mot.
   HCHAT (hôte) : tous les messages avec leurs destinataires, pour l'historique des joueurs qui arrivent. */
let CHAT = [], HCHAT = [], unread = 0, chatOpen = false, peekT = 0, wasDrawing = false, peeking = false;
const myName = () => (S.players[me()] || {}).name;
// un message est en cours d'écriture
const typing = () => [$('chatInput'), $('guess')].some(x => document.activeElement === x || !!x.value.trim());
// une touche qui va dans un champ de texte (ou la discussion, ou une saisie en cours au clavier du téléphone) ne joue pas
function typingIn(e) {
  if (e.isComposing || e.keyCode === 229) return true;
  return [e.target, document.activeElement].some(x => x && x.closest
    && (x.closest('#chat') || /^(INPUT|TEXTAREA|SELECT)$/.test(x.tagName) || x.isContentEditable));
}

// Pendant le dessin, un message qui contient le mot est masqué pour tout le monde (même entre ceux qui ont trouvé).
function hasSecret(text) {
  const g = S.g;
  if (S.screen !== 'play' || !g || g.phase !== 'draw' || !g.word) return false;
  const w = DG.letters(g.word);
  return w.length >= 3 && DG.letters(text).includes(w);
}
const msgFrom = (i, tx) => hasSecret(tx) ? {from: pn(i), masked: true, text: '', at: Date.now()} : {from: pn(i), text: tx, at: Date.now()};
// to : liste des joueurs destinataires (absent : tout le monde)
function broadcastChat(m, to) {
  HCHAT.push({m, to: to || null});
  if (HCHAT.length > 200) HCHAT.shift();
  for (const [c, i] of NET.conns) if (c.open && (!to || to.includes(i))) c.send({t: 'chat', m});
  if (!to || to.includes(me())) pushChat(m);
}
function hostChat(i, text) {
  const tx = String(text || '').replace(/\s+/g, ' ').trim().slice(0, 200);
  if (!tx || !S.players[i]) return;
  const g = S.g;
  if (S.screen === 'play' && g && g.phase === 'draw') {
    if (isGuesser(i)) return guess(i, tx);
    return broadcastChat({...msgFrom(i, tx), club: true}, [g.drawer, ...g.found.map(f => f.p)]);
  }
  broadcastChat(msgFrom(i, tx));
}
// message système : un code (joined, back, left, found, close) traduit chez chacun
function sysChat(m, name) { if (NET.role === 'host') broadcastChat({from: null, m, v: {name}, at: Date.now()}); }
const msgText = m => m.from == null && m.m ? t('chat.' + m.m, m.v || {}) : m.masked ? t('chat.masked') : m.text;

function pushChat(m) {
  CHAT.push(m);
  if (CHAT.length > 150) CHAT.shift();
  // l'aperçu montre aussi les propositions des autres et « X a trouvé ! »
  if (!chatOpen && (m.from ? m.from !== myName() : m.m === 'found' || m.m === 'close')) {
    unread++;
    $('chatPeek').innerHTML = m.from ? `<b>${esc(m.from)}</b> ${esc(msgText(m))}` : `<b>${esc(msgText(m))}</b>`;
    $('chatPeek').hidden = false;
    clearTimeout(peekT);
    peekT = setTimeout(() => { $('chatPeek').hidden = true; }, 4000);
  }
  renderChat();
}
function renderChat() {
  const mine = myName();
  $('chatList').innerHTML = CHAT.map(m => {
    const tm = hhmm(m.at), tx = msgText(m);
    if (!m.from) return `<li class="sys${m.m === 'found' ? ' found' : m.m === 'close' ? ' close' : ''}">${esc(tx)} · ${tm}</li>`;
    const cls = [m.from === mine ? 'mine' : '', !m.masked && onlyEmoji(tx) ? 'emo' : '', m.club ? 'club' : ''].filter(Boolean).join(' ');
    return `<li class="${cls}"><b>${esc(m.from)} <span>${tm}${m.club ? ' · ' + esc(t('chat.club')) : ''}</span></b>${esc(tx)}</li>`;
  }).join('') || `<li class="sys">${esc(t('chat.empty'))}</li>`;
  $('chatList').scrollTop = $('chatList').scrollHeight;
  $('chatBadge').textContent = unread > 9 ? '9+' : unread;
  $('chatBadge').hidden = !unread;
  // la discussion du joueur qui a trouvé : il le sait avant d'écrire
  const club = online() && S.screen === 'play' && S.g && S.g.phase === 'draw' && !isGuesser(me());
  $('chatInput').placeholder = t(club ? 'chat.phClub' : online() && S.g && isGuesser(me()) ? 'chat.phGuess' : 'chat.ph');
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
  '👍','👎','👏','🙌','🤝','🙏','💪','👀','🤞','✌️','👋','😜','❤️','💔','💋','🔥','✨','💯','🎉','🏆','🥇','🍀','💀','🤡','👻','🙈','🎯','❓','⏳','🎨'];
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
  // insertion à l'endroit du curseur (le champ garde sa position même sans le focus)
  const a = i.selectionStart ?? i.value.length, b = i.selectionEnd ?? a;
  i.setRangeText(e, a, b, 'end');
  // sur téléphone, ne pas rouvrir le clavier à chaque émoji
  if (!(window.matchMedia && matchMedia('(pointer: coarse)').matches)) i.focus();
}

// envoie un message ou une proposition (le champ sous le dessin passe par le même chemin)
function say(raw) {
  const tx = smileys(String(raw).trim());
  if (!tx || !online()) return;
  if (isClient()) { try { NET.conn.send({t: 'chat', text: tx}); } catch (e) {} }
  else hostChat(me(), tx);
}
function sendChat() {
  const v = $('chatInput').value;
  $('chatInput').value = '';
  emoPick(false);
  say(v);
}
function sendGuess() {
  const v = $('guess').value;
  if (!v.trim()) return;
  $('guess').value = '';
  say(v);
}

function leave() {
  const peer = NET.peer;
  NET = {role: 'local'};
  if (peer && !peer.destroyed) try { peer.destroy(); } catch (e) {}
  CHAT = []; HCHAT = []; unread = 0; chatOpen = false; clearTimeout(peekT); $('chatPeek').hidden = true;
  S = freshWithNames();
  tab = 'online';
  render();
}

// clé de cet appareil (gardée ici, jamais montrée aux autres) : seule elle permet de reprendre sa place en pleine manche
let devKey = '';
function deviceKey() {
  if (devKey) return devKey;
  try { devKey = localStorage.getItem(KEY + 'key') || ''; } catch (e) {}
  if (!/^[a-z0-9]{16,64}$/.test(devKey)) {
    devKey = Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, '0')).join('');
    try { localStorage.setItem(KEY + 'key', devKey); } catch (e) {}
  }
  return devKey;
}
function remember(name) { try { localStorage.setItem(KEY + 'me', name); } catch (e) {} }
function freshWithNames() {
  const s = fresh();
  try {
    const st = JSON.parse(localStorage.getItem(KEY + 'state'));
    if (st && st.settings) s.settings = cleanSettings(st.settings);
  } catch (e) {}
  try { (JSON.parse(localStorage.getItem(KEY + 'names')) || []).slice(0, 10).forEach(name => { name = cleanName(name); if (name) s.players.push({name, score: 0}); }); } catch (e) {}
  return s;
}
function cleanSettings(set) {
  return {time: TIMES.includes(+set.time) ? +set.time : 80, laps: [1, 2, 3].includes(+set.laps) ? +set.laps : 1,
    theme: THEME_IDS.includes(set.theme) ? set.theme : 'all', words: Array.isArray(set.words) ? parseWords(set.words.join('\n')) : []};
}

// retour au salon : on retire les joueurs partis et on remet les scores à zéro
function toLobby() {
  S.screen = 'setup'; S.g = null; S.round = 0; S.plan = [];
  S.players = S.players.filter(p => !p.off);
  HCHAT = HCHAT.filter(x => !x.to); // les numéros changent : les messages privés ne suivraient plus les bons joueurs
  if (NET.role === 'host') {
    const names = S.players.map(p => p.name);
    const old = [...NET.conns];
    NET.conns = new Map();
    for (const [c] of old) {
      const k = names.indexOf(c.pName);
      if (k >= 0) { NET.conns.set(c, k); if (c.open) c.send({t: 'welcome', me: k, code: NET.code}); }
    }
  }
  S.players.forEach(p => { p.score = 0; });
  commit();
}

/* ---------- interface ---------- */
function addPlayer() {
  const name = cleanName($('pname').value);
  $('perr').textContent = '';
  if (!name) return;
  if (S.players.length >= 10) { $('perr').textContent = t('e.max'); return; }
  if (S.players.some(p => p.name.toLowerCase() === name.toLowerCase())) { $('perr').textContent = t('e.taken'); return; }
  S.players.push({name, score: 0});
  $('pname').value = '';
  $('pname').focus();
  commit();
}

// les mots de l'hôte : un par ligne, 2 à 30 caractères (lettres, espaces, tirets, apostrophes), 200 au plus
function parseWords(text) {
  const out = [], seen = new Set();
  for (let w of String(text || '').split(/[\n,;]+/)) {
    w = w.replace(/\s+/g, ' ').trim().replace(/[’`]/g, "'");
    if (w.length < 2 || w.length > 30 || !/^[\p{L}' -]+$/u.test(w) || DG.letterCount(w) < 2) continue;
    const k = DG.norm(w);
    if (!k || seen.has(k)) continue;
    seen.add(k); out.push(w);
    if (out.length >= 200) break;
  }
  return out;
}

function switchLang() {
  I18N.set(I18N.other);
  // dans le salon, les mots suivront la nouvelle langue de l'hôte : les invités en sont prévenus tout de suite
  if (!isClient() && S.screen === 'setup') { S.wl = I18N.lang; if (NET.role === 'host') commit(); }
  buildTools(); buildThemes();
  $('options').dataset.k = ''; $('whoBtns').dataset.k = '';
  if (lastStatus) status(...lastStatus);
  $('perr').textContent = '';
  render();
  renderChat();
}

// image du dessin : le mot et le prénom du dessinateur en tête
async function savePNG(strokes, word, drawer) {
  try {
    const blob = await Pad.png(strokes, word.toUpperCase(), t('png.sub', {name: drawer}));
    if (!blob) return;
    const url = URL.createObjectURL(blob), a = document.createElement('a');
    a.href = url;
    a.download = (t('png.file') + '-' + DG.letters(word).slice(0, 24)).replace(/-$/, '') + '.png';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  } catch (e) { notice('png.fail'); }
}

$('langBtn').addEventListener('click', switchLang);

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
$('time').addEventListener('change', e => { S.settings.time = +e.target.value; commit(); });
$('laps').addEventListener('change', e => { S.settings.laps = +e.target.value; commit(); });
$('theme').addEventListener('change', e => { S.settings.theme = e.target.value; commit(); });
$('words').addEventListener('change', e => { if (isClient()) return; S.settings.words = parseWords(e.target.value); commit(); });
$('words').addEventListener('input', e => { if (isClient()) return; const n = parseWords(e.target.value).length; $('wordsCount').textContent = n ? t('words.count', {n}) : t('words.none'); });
$('start').addEventListener('click', () => {
  if (isClient() || S.players.length < 2) return;
  if (!$('words').hidden) S.settings.words = parseWords($('words').value);
  ALBUM = []; startGame(); commit();
});

// outils du dessin
$('swatches').addEventListener('click', e => { const b = e.target.closest('[data-col]'); if (b) { pad.col = b.dataset.col; markTools(); } });
$('sizes').addEventListener('click', e => { const b = e.target.closest('[data-w]'); if (b) { pad.w = +b.dataset.w; markTools(); } });
$('undoBtn').addEventListener('click', () => { if (pad.enabled) pad.undo(); });
$('clearBtn').addEventListener('click', () => {
  if (!pad.enabled || !pad.count()) return;
  $('cfTitle').textContent = t('cf.clearT'); $('cfSub').textContent = t('cf.clearS');
  $('cfYes').textContent = t('cf.clear'); $('cfNo').textContent = t('cf.keepDraw');
  $('confirm').dataset.what = 'clear';
  $('confirm').hidden = false; $('cfNo').focus();
});

$('options').addEventListener('click', e => { const b = e.target.closest('[data-n]'); if (b) act({k: 'pick', n: +b.dataset.n}); });
$('hoGo').addEventListener('click', () => act({k: 'ready'}));
$('whoBtns').addEventListener('click', e => { const b = e.target.closest('[data-p]'); if (b) act({k: 'found', p: +b.dataset.p}); });
// soirée : « Revoir mon mot » montre le mot tant qu'on appuie (au clavier : 2 secondes)
const peek = on => { peeking = on; if (S.screen === 'play') renderPlay(); };
let peekKT = 0;
$('peekBtn').addEventListener('pointerdown', e => { e.preventDefault(); peek(true); });
for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) $('peekBtn').addEventListener(ev, () => { if (peeking) peek(false); });
$('peekBtn').addEventListener('click', e => { if (e.detail === 0) { peek(true); clearTimeout(peekKT); peekKT = setTimeout(() => peek(false), 2000); } });
$('peekBtn').addEventListener('contextmenu', e => e.preventDefault());
$('skipBtn').addEventListener('click', () => act({k: 'skip'}));
$('guessGo').addEventListener('click', sendGuess);
$('guess').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); sendGuess(); } });
$('rNext').addEventListener('click', () => act({k: 'next'}));
$('rSave').addEventListener('click', () => { if (S.g) savePNG(pad.strokes(), S.g.word, pn(S.g.drawer)); });
$('album').addEventListener('click', e => { const b = e.target.closest('[data-save]'); const a = b && ALBUM[+b.dataset.save]; if (a) savePNG(a.strokes, a.word, a.drawer); });

$('quit').addEventListener('click', () => {
  $('cfTitle').textContent = t(online() ? 'cf.quitRoom' : 'cf.quitGame');
  $('cfSub').textContent = t(NET.role === 'host' ? 'cf.host' : isClient() ? 'cf.client' : 'cf.local');
  $('cfYes').textContent = t('cf.quit'); $('cfNo').textContent = t('cf.keep');
  $('confirm').dataset.what = 'quit';
  $('confirm').hidden = false; $('cfNo').focus();
});
$('cfNo').addEventListener('click', () => { $('confirm').hidden = true; });
$('cfYes').addEventListener('click', () => {
  $('confirm').hidden = true;
  if ($('confirm').dataset.what === 'clear') { if (pad.enabled) pad.clear(); return; }
  if (online()) return leave();
  toLobby();
});
$('nOk').addEventListener('click', () => { $('notice').hidden = true; });
$('again').addEventListener('click', () => { if (!isClient()) { ALBUM = []; startGame(); commit(); } });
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
  if (e.key === 'Escape' && !$('emoPop').hidden) { emoPick(false); $('chatInput').focus(); return; }
  if (e.key === 'Escape') { $('confirm').hidden = true; $('notice').hidden = true; $('journal').hidden = true; if (chatOpen) toggleChat(false); return; }
  if (S.screen !== 'play' || !S.g || typingIn(e) || !$('confirm').hidden || !$('journal').hidden) return;
  // Ctrl+Z : annuler le dernier trait
  if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 'z' && pad.enabled) { pad.undo(); e.preventDefault(); return; }
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const g = S.g;
  if (g.phase === 'reveal' && e.key === 'Enter' && !isClient() && !e.target.closest('button')) { act({k: 'next'}); e.preventDefault(); return; }
  if (!online() && g.phase === 'choose' && !g.ready && e.key === 'Enter') { act({k: 'ready'}); e.preventDefault(); }
});

// le chrono tourne ici : l'hôte (ou le même écran) fait avancer la manche, chacun rafraîchit sa barre
setInterval(() => { if (S.screen === 'play' && S.g) { if (!isClient()) hostTick(); renderTimer(); } }, 250);

/* ---------- démarrage ---------- */
I18N.apply();
// la sauvegarde (même écran) est revérifiée : abîmée, elle ne doit pas bloquer la page à chaque visite
function cleanSaved(st) {
  if (!st || typeof st !== 'object' || st.online || !Array.isArray(st.players)) return null;
  const players = st.players.slice(0, 10).map(p => ({name: cleanName(p && p.name), score: num(p && p.score)})).filter(p => p.name);
  const screen = ['setup', 'play', 'end'].includes(st.screen) && (st.screen === 'setup' || players.length >= 2) ? st.screen : 'setup';
  const plan = (Array.isArray(st.plan) ? st.plan : []).slice(0, 40).map(v => num(v, -1)).filter(i => i >= 0 && i < players.length);
  const journal = (Array.isArray(st.journal) ? st.journal : []).slice(-800)
    .map(e => e && typeof e === 'object' ? {r: num(e.r), k: code(e.k, 10), m: code(e.m), v: cleanVars(e.v), at: num(e.at)} : null).filter(e => e && e.m);
  const s = {...fresh(), screen, wl: st.wl === 'en' ? 'en' : 'fr', players, settings: cleanSettings(st.settings || {}), plan, journal,
    round: within(st.round, 0, plan.length), used: (Array.isArray(st.used) ? st.used : []).filter(w => typeof w === 'string').slice(-600)};
  // une manche déjà révélée (points comptés) ne se rejoue pas
  if (screen === 'play' && st.g && st.g.phase === 'reveal') s.round++;
  return s;
}
let saved = null;
try { saved = cleanSaved(JSON.parse(localStorage.getItem(KEY + 'state'))); } catch (e) {}
S = saved || freshWithNames();
// le dessin n'est pas gardé : une manche en cours au rechargement repart du choix du mot
if (S.screen === 'play') beginRound();
buildTools(); buildThemes();
$('words').value = S.settings.words.join('\n');
if (innerWidth >= 820) $('rulesBox').open = true;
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
render();
if (invite && !$('oname').value) $('oname').focus();
}
