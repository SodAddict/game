{
const {t, th} = I18N;
// listes de mots par langue (mêmes identifiants de thèmes dans les deux)
const LISTS = {fr: window.THEMES, en: window.THEMES_EN || window.THEMES};
const LAYOUTS = {fr: ['AZERTYUIOP', 'QSDFGHJKLM', 'WXCVBN'], en: ['QWERTYUIOP', 'ASDFGHJKL', 'ZXCVBNM']};
const PARTS = 10;
const HUB = '../../'; // le hub, deux dossiers au-dessus (games/<jeu>/)
const PEER_LIB = '../../js/vendor/peerjs.min.js'; // PeerJS 1.5.4, hébergé sur le site
// empreinte du fichier : s'il était modifié, le navigateur refuserait de l'exécuter
const PEER_SRI = 'sha384-nlUQ8ZqCbvStErob+biJNzSgltf6urV3VGqhfIfzhmg9RXmpeRm76ELw0pYnKlTR';
const PREFIX = 'nblab-pendu-';
const CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

const $ = id => document.getElementById(id);
const esc = I18N.esc;
const norm = s => String(s).replace(/œ/gi, 'oe').replace(/æ/gi, 'ae').replace(/[’`]/g, "'")
  .normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase();
const isL = c => c >= 'A' && c <= 'Z';
const pts = v => t('pts', {n: Math.trunc(+v) || 0});
// prénom : du texte seulement, sans caractères invisibles ni de direction (ils permettraient d'imiter un prénom déjà pris)
const cleanName = s => (typeof s === 'string' ? s : '').normalize('NFC').replace(/[\u200b-\u200f\u202a-\u202e\u2060-\u2064\u2066-\u2069\ufeff]/g, '')
  .replace(/\s+/g, ' ').replace(/\p{Cc}/gu, '').trim().slice(0, 16);
const asText = v => typeof v === 'string' ? v : ''; // texte reçu du réseau (un objet piégé ferait lever une exception à la conversion)
// nom d'un thème dans la langue de l'affichage
const themeName = id => ((LISTS[I18N.lang] || LISTS.fr).find(x => x.id === id) || {}).name || '';

/* ---------- état ----------
   S : état de la partie (en ligne, l'hôte détient le vrai, les invités reçoivent une copie masquée)
   S.wl : langue des mots (celle de l'hôte en ligne) ; l'affichage, lui, suit la langue de chacun
   NET : connexion réseau (local, hôte ou invité)
   Journal, derniers coups et messages système sont rangés en codes (m) + valeurs (v) :
   chacun les lit dans sa langue, et les joueurs y sont désignés par leur numéro. */
let S;
let NET = {role: 'local'};
let tab = 'local';
let lastScreen = null;
let lastStatus = null;
const fresh = () => ({screen: 'setup', online: false, wl: I18N.lang, players: [], settings: {lives: 8, laps: 1, keep: true}, round: 0, used: [], g: null, journal: []});

const online = () => NET.role !== 'local';
const isClient = () => NET.role === 'client';
const me = () => NET.me;
const pn = i => (S.players[i] || {name: '?'}).name;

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

// valeurs du journal : numéros de joueurs -> prénoms, thème -> son nom, listes -> texte
function vars(v) {
  const o = {...v};
  if ('p' in o) o.p = pn(o.p);
  if (typeof v.tid === 'string') o.theme = themeName(v.tid);
  if (Array.isArray(v.ps)) o.ps = v.ps.map(pn).join(', ');
  // seulement les paires [joueur, points] (un hôte modifié pourrait envoyer autre chose)
  if (Array.isArray(v.d)) o.d = v.d.filter(Array.isArray).map(([i, x]) => `${pn(i)} +${x}`).join(', ');
  if (Array.isArray(v.rank)) o.rank = v.rank.filter(Array.isArray).map(([i, x], k) => `${k + 1}. ${pn(i)} (${pts(x)})`).join(', ');
  return o;
}
const jText = e => t('j.' + e.m, vars(e.v || {}));
const logText = l => t('log.' + l.m, vars(l.v || {}));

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

/* ---------- clavier et thèmes (refaits quand la langue change) ---------- */
function buildKb() {
  $('kb').innerHTML = LAYOUTS[I18N.lang].map(r => `<div class="kr">${[...r].map(c => `<button class="key" data-k="${c}">${c}</button>`).join('')}</div>`).join('');
}
function buildThemes() {
  const list = LISTS[I18N.lang] || LISTS.fr;
  $('themes').innerHTML = list.map(x => `<button class="theme${x.adult ? ' adult' : ''}" data-id="${esc(x.id)}">${esc(x.name)}${x.adult ? '<small>18+</small>' : ''}</button>`).join('')
    + `<button class="theme all" data-id="all">${esc(t('all'))}<small>${esc(t('all.sub'))}</small></button>`;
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
  $('quit').textContent = t(online() ? 'quitRoom' : 'quit');
  $('net').hidden = !online();
  // petit écran : quand ton tour arrive, la discussion se replie pour libérer le clavier,
  // sauf si tu es en train d'écrire (sinon la suite de ta frappe partirait dans le jeu)
  const turnNow = online() && S.screen === 'play' && !!S.g && !S.g.over && myTurn();
  if (turnNow && !wasMyTurn && chatOpen && innerWidth < 1000 && !typing()) chatOpen = false;
  wasMyTurn = turnNow;
  document.body.classList.toggle('online', online());
  document.body.classList.toggle('chat-open', online() && chatOpen);
  $('chatBtn').hidden = !online() || chatOpen;
  $('chat').hidden = !online() || !chatOpen;
  $('net').textContent = online() ? t('net', {code: NET.code}) : '';
  const n = S.players.length;
  $('info').textContent = (S.screen === 'choose' || S.screen === 'play')
    ? t(n === 1 ? 'info.word' : 'info.round', {r: S.round + 1, n: totalRounds()}) : '';
  $('hubLink').href = HUB + '?lang=' + I18N.lang;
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
    // un invité qui joue dans une autre langue que l'hôte est prévenu
    $('wordsLang').hidden = S.wl === I18N.lang;
    $('wordsLang').textContent = t('wordsLang', {lang: t('lang.' + S.wl)});
  }

  $('plist').innerHTML = S.players.map((p, i) => {
    const tags = [inRoom && i === 0 ? t('tag.host') : '', inRoom && i === me() ? t('tag.you') : '', p.off ? t('tag.off') : ''].filter(Boolean).join(' · ');
    const rm = inRoom ? '' : `<button class="btn ghost" data-rm="${i}" aria-label="${esc(t('removeAria', {name: p.name}))}">${esc(t('remove'))}</button>`;
    return `<li class="${p.off ? 'off' : ''}"><span class="num">${i + 1}.</span><b>${esc(p.name)}</b>${tags ? `<em>${esc(tags)}</em>` : ''}${rm}</li>`;
  }).join('') || `<li class="muted" style="border-style:dotted">${esc(t('plist.empty'))}</li>`;

  const client = isClient();
  $('lives').value = S.settings.lives;
  $('keep').checked = S.settings.keep;
  const unit = n === 1 ? 5 : Math.max(n, 2);
  $('laps').innerHTML = [1, 2, 3].map(k => `<option value="${k}">${esc(n === 1 ? t('laps.solo', {n: unit * k}) : t('laps.multi', {k, n: unit * k}))}</option>`).join('');
  $('laps').value = S.settings.laps;
  for (const id of ['lives', 'laps', 'keep']) $(id).disabled = client;
  $('start').hidden = client;
  $('start').disabled = n === 0;
  $('start').textContent = t(n === 1 ? (inRoom ? 'start.wait' : 'start.solo') : 'start');
  $('waitTxt').hidden = !client;
  $('leaveRoom').hidden = !inRoom;
  drawArt($('heroArt'), PARTS, 'happy');
}

function renderChoose() {
  const n = S.players.length, L = leaderIdx(), mine = canChoose();
  $('choices').hidden = !mine;
  $('chWait').hidden = mine;
  if (!mine) {
    $('chTitle').textContent = t('ch.ready');
    $('chSub').textContent = '';
    $('chWaitTxt').textContent = t('ch.waiting', {name: pn(chooser())});
    drawArt($('waitArt'), 4, 'calm');
    return;
  }
  if (n === 1) {
    $('chTitle').textContent = t('ch.solo');
    $('chSub').textContent = t('ch.soloSub');
    $('rndSub').textContent = t('ch.rndSolo');
  } else {
    $('chTitle').innerHTML = online() ? esc(t('ch.titleMe')) : th('ch.title', {name: pn(L)});
    $('chSub').textContent = t(online() ? 'ch.subOnline' : 'ch.subLocal');
    $('rndSub').textContent = t('ch.rnd');
  }
  $('customSub').textContent = t(online() ? 'ch.customOnline' : 'ch.customLocal');
  $('customCard').hidden = n === 1;
  $('cshow').textContent = t($('cword').type === 'password' ? 'show' : 'hide');
}

function renderPlay() {
  const g = S.g, lives = S.settings.lives;
  const stress = g.errors / lives;
  drawArt($('art'), PARTS - lives + g.errors, g.over === 'lose' ? 'dead' : g.over === 'win' ? 'happy' : stress > .6 ? 'worry' : 'calm');
  $('lifes').innerHTML = Array.from({length: lives}, (_, i) => `<i class="${i < g.errors ? 'lost' : ''}"></i>`).join('');
  $('errTxt').textContent = t('errs', {e: g.errors, l: lives});
  $('themeTag').textContent = g.custom ? t('wordOf', {name: pn(g.leader)}) : themeName(g.tid);
  $('hint').textContent = g.hint ? t('hint', {hint: g.hint}) : '';
  $('hint').hidden = !g.hint;
  const iLead = online() && g.leader === me() && !g.over;
  $('mine').hidden = !iLead;
  if (iLead) $('mine').innerHTML = th('mine', {word: g.raw.toUpperCase()});

  // le mot, découpé par groupes pour ne jamais couper un mot en fin de ligne
  $('word').innerHTML = g.word.split(' ').map(w => `<span class="wg">${[...w].map(c => {
    if (c === '*') return '<span class="slot"></span>';
    if (!isL(c)) return `<span class="slot sep">${esc(c)}</span>`;
    if (g.found.includes(c)) return `<span class="slot${c === g.last ? ' pop' : ''}">${c}</span>`;
    if (g.over) return `<span class="slot miss">${c}</span>`;
    return '<span class="slot"></span>';
  }).join('')}</span>`).join('');
  $('word').setAttribute('aria-label', [...g.word].map(c => isL(c) && (g.found.includes(c) || g.over) ? c : isL(c) || c === '*' ? '_' : c).join(' '));

  const turnP = cur(), mineTurn = myTurn();
  if (g.over) $('turn').textContent = '';
  else if (S.players.length === 1) $('turn').textContent = t('turn.solo');
  else if (online() && mineTurn) $('turn').innerHTML = t('turn.me');
  else if (online() && g.leader === me()) $('turn').textContent = t('turn.thinking', {name: pn(turnP)});
  else $('turn').innerHTML = th('turn.other', {name: pn(turnP)});

  const locked = !!g.over || !mineTurn || !g.ready;
  $('kb').classList.toggle('locked', !g.over && !mineTurn);
  document.querySelectorAll('.key').forEach(k => {
    const c = k.dataset.k, ok = g.found.includes(c), ko = g.wrong.includes(c);
    k.className = 'key' + (ok ? ' ok' : ko ? ' ko' : '');
    k.disabled = ok || ko || locked;
  });
  $('guessRow').hidden = online() && !mineTurn && !g.over;
  $('wguess').disabled = $('wgo').disabled = locked;
  $('wrong').innerHTML = g.wrong.length ? th('wrong', {list: g.wrong.join(' ')}) : '';
  $('log').innerHTML = g.log.slice(-4).reverse().map(l => `<li>${esc(logText(l))}</li>`).join('');

  $('scores').innerHTML = S.players.map((p, i) => {
    const cls = 'chip' + (!g.over && i === turnP && S.players.length > 1 ? ' now' : '') + (g.guessers.includes(i) && !p.off ? '' : ' out');
    const tags = [i === g.leader ? t('tag.leader') : '', online() && i === me() ? t('tag.you') : '', p.off ? t('tag.off') : ''].filter(Boolean).join(' · ');
    return `<div class="${cls}"><b>${esc(p.name)}</b><span>${esc(pts(p.score))}</span>${tags ? `<em>${esc(tags)}</em>` : ''}</div>`;
  }).join('');

  // passage de l'appareil (même écran, mot secret)
  $('handoff').hidden = g.ready;
  if (!g.ready) $('hoSub').textContent = t('ho.sub', {leader: pn(g.leader), first: pn(g.guessers[0])});

  // fin de manche
  $('result').hidden = !g.over;
  if (g.over) {
    const last = S.round + 1 >= totalRounds();
    if (g.over === 'win') {
      $('rTitle').textContent = t('res.win');
      $('rSub').textContent = S.players.length === 1 ? t('res.winSolo') : t('res.winBy', {name: pn(g.winner)});
    } else {
      $('rTitle').textContent = t('res.lose');
      $('rSub').textContent = t('res.loseSub');
    }
    $('rWord').textContent = g.raw.toUpperCase();
    $('rDeltas').innerHTML = Object.entries(g.delta).filter(([, v]) => v)
      .sort((a, b) => b[1] - a[1])
      .map(([i, v]) => `<li><span>${esc(pn(+i))}</span><b>+${esc(pts(v))}</b></li>`).join('');
    $('rNext').disabled = isClient();
    $('rNext').textContent = t(isClient() ? 'next.wait' : last ? 'next.rank' : S.players.length === 1 ? 'next.word' : 'next.round');
  }
}

function renderEnd() {
  const list = [...S.players].sort((a, b) => b.score - a.score);
  const max = Math.max(1, list[0].score);
  if (S.players.length === 1) $('endTitle').innerHTML = th('end.solo', {_pts: esc(pts(list[0].score))});
  else {
    const top = list.filter(p => p.score === list[0].score);
    $('endTitle').innerHTML = top.length > 1
      ? th('end.tie', {_list: top.map(p => `<span class="hl">${esc(p.name)}</span>`).join(esc(t('and')))})
      : th('end.wins', {name: top[0].name});
  }
  let pos = 0, prev = null;
  $('rank').innerHTML = list.map((p, i) => {
    if (p.score !== prev) { pos = i + 1; prev = p.score; }
    return `<div class="rk"><span class="pos">${pos}.</span><div class="bar"><i style="width:${Math.max(6, p.score / max * 100)}%"></i><span>${esc(p.name)}</span></div><span class="pts">${esc(pts(p.score))}</span></div>`;
  }).join('');
  $('again').hidden = $('newgame').hidden = isClient();
  $('newgame').textContent = t(online() ? 'lobby' : 'newgame');
  $('endWait').textContent = isClient() ? t('endWait') : '';
}

/* ---------- règles du jeu (exécutées par l'hôte, ou sur le même écran) ---------- */
function validWord(raw) {
  const n = norm(raw);
  if (!/^[A-Z' -]+$/.test(n)) return 'v.chars';
  if (n.replace(/[^A-Z]/g, '').length < 2) return 'v.short';
  return '';
}

/* ---------- journal de la partie ----------
   k : round (début de manche), ok, ko, win, lose, pts, sys ; m : texte à traduire (j.m) ; v : ses valeurs.
   Jamais le mot secret avant la fin de la manche. */
function jr(k, m, v = {}) {
  if (!Array.isArray(S.journal)) S.journal = [];
  S.journal.push({r: S.round + 1, k, m, v, at: Date.now()});
  if (S.journal.length > 800) S.journal.shift();
}
const deltaList = d => Object.entries(d).filter(([, v]) => v).sort((a, b) => b[1] - a[1]).map(([i, v]) => [+i, v]);

function startGame() {
  S.players.forEach(p => p.score = 0);
  S.round = 0; S.used = []; S.g = null; S.screen = 'choose';
  S.wl = I18N.lang; // les mots seront dans la langue de celui qui lance la partie (l'hôte en ligne)
  S.journal = [];
  jr('sys', 'start', {ps: S.players.map((_, i) => i), lives: S.settings.lives, n: totalRounds(), solo: S.players.length === 1 ? 1 : 0});
  if (!online()) try { localStorage.setItem('pendu.names', JSON.stringify(S.players.map(p => p.name))); } catch (e) {}
}

function fixTurn() {
  const g = S.g;
  for (let k = 0; k < g.guessers.length && S.players[cur()].off; k++) g.turn = (g.turn + 1) % g.guessers.length;
}
function nextTurn() { S.g.turn = (S.g.turn + 1) % S.g.guessers.length; fixTurn(); }

function beginRound(raw, tid, hint, setter) {
  const n = S.players.length, L = leaderIdx();
  let order = [];
  for (let k = 1; k <= n; k++) order.push(((L + k) % n + n) % n);
  const custom = setter != null;
  if (custom) order = order.filter(i => i !== setter);
  if (!order.length) return;
  S.g = {raw, word: norm(raw), tid, hint, custom, leader: custom ? setter : -1, guessers: order, turn: 0,
    found: [], wrong: [], errors: 0, over: null, winner: -1, delta: {}, log: [], last: null, ready: !custom || online()};
  fixTurn();
  S.screen = 'play';
  if (custom) jr('round', 'rcustom', {r: S.round + 1, p: setter, len: [...S.g.word].filter(isL).length, hint});
  else jr('round', 'rrandom', {r: S.round + 1, solo: S.players.length === 1 ? 1 : 0, tid});
  if (S.players.length > 1) jr('sys', 'first', {p: cur()});
}

function pickRandom(id) {
  const list = LISTS[S.wl] || LISTS.fr;
  const themes = id === 'all' ? list.filter(x => !x.adult) : list.filter(x => x.id === id);
  if (!themes.length) return false;
  const pool = themes.flatMap(x => x.w.map(w => [w, x.id]));
  let free = pool.filter(([w]) => !S.used.includes(w));
  if (!free.length) { S.used = S.used.filter(w => !pool.some(([x]) => x === w)); free = pool; }
  const [w, tid] = free[Math.floor(Math.random() * free.length)];
  S.used.push(w);
  beginRound(w, tid, '', null);
}

const hiddenCount = () => [...S.g.word].filter(c => isL(c) && !S.g.found.includes(c)).length;
function addPts(i, p) { S.players[i].score += p; S.g.delta[i] = (S.g.delta[i] || 0) + p; }

function guessLetter(L) {
  const g = S.g;
  if (!/^[A-Z]$/.test(L) || g.found.includes(L) || g.wrong.includes(L)) return;
  const p = cur();
  const c = [...g.word].filter(x => x === L).length;
  g.last = null;
  if (c) {
    g.found.push(L); g.last = L;
    addPts(p, 10 * c);
    g.log.push({m: 'ok', v: {p, ch: L, n: 10 * c}});
    jr('ok', 'ok', {p, ch: L, c, n: 10 * c});
    if (!hiddenCount()) return finish(true, p);
    if (!S.settings.keep) nextTurn();
  } else {
    g.wrong.push(L); g.errors++;
    g.log.push({m: 'ko', v: {p, ch: L}});
    jr('ko', 'ko', {p, ch: L, e: g.errors, l: S.settings.lives});
    if (g.errors >= S.settings.lives) return finish(false);
    nextTurn();
  }
}

function guessWord(tx) {
  const g = S.g;
  const v = norm(tx).replace(/[^A-Z]/g, '');
  if (!v) return;
  const p = cur();
  g.last = null;
  if (v === g.word.replace(/[^A-Z]/g, '')) {
    const h = hiddenCount();
    addPts(p, 10 * h);
    for (const c of g.word) if (isL(c) && !g.found.includes(c)) g.found.push(c);
    g.log.push({m: 'okw', v: {p, n: 10 * h}});
    jr('ok', 'okw', {p, n: 10 * h});
    return finish(true, p);
  }
  g.errors++;
  const word = String(tx).slice(0, 30);
  g.log.push({m: 'kow', v: {p, word}});
  jr('ko', 'kow', {p, word, e: g.errors, l: S.settings.lives});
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
  const word = g.raw.toUpperCase();
  if (won) jr('win', 'win', {p, word, e: g.errors});
  else jr('lose', 'lose', {word});
  const d = deltaList(g.delta);
  if (d.length) jr('pts', 'pts', {d});
}

function nextRound() {
  S.round++;
  S.g = null;
  S.screen = S.round >= totalRounds() ? 'end' : 'choose';
  if (S.screen === 'end') {
    S.round--; // l'entrée appartient à la dernière manche jouée
    jr('sys', 'end', {rank: S.players.map((x, i) => [i, x.score]).sort((a, b) => b[1] - a[1])});
    S.round++;
  }
}

// Toute action de jeu passe par ici. actor = index du joueur qui agit (null sur le même écran).
// Une action refusée ne change rien : rien à enregistrer ni à renvoyer (sinon une rafale d'actions invalides
// renverrait l'état complet, journal compris, à tous les invités).
function apply(a, actor) {
  const free = actor == null, g = S.g;
  const playing = S.screen === 'play' && g && !g.over && g.ready;
  switch (a && a.k) {
    case 'guess': {
      const L = asText(a.L);
      if (!(playing && (free || actor === cur()) && /^[A-Z]$/.test(L) && !g.found.includes(L) && !g.wrong.includes(L))) return;
      guessLetter(L);
      break;
    }
    case 'word': {
      const w = asText(a.t);
      if (!(playing && (free || actor === cur()) && norm(w).replace(/[^A-Z]/g, ''))) return;
      guessWord(w);
      break;
    }
    case 'custom': {
      const raw = asText(a.raw);
      if (!(S.screen === 'choose' && (free || actor === chooser()) && S.players.length > 1 && !validWord(raw))) return;
      beginRound(raw.trim().replace(/\s+/g, ' ').slice(0, 30), '', asText(a.hint).trim().slice(0, 60), free ? leaderIdx() : actor);
      break;
    }
    case 'random': if (!(S.screen === 'choose' && (free || actor === chooser())) || pickRandom(asText(a.id)) === false) return; break;
    case 'next': if (!(S.screen === 'play' && g && g.over && (free || actor === 0))) return; nextRound(); break;
    case 'ready': if (!(free && g && !g.ready)) return; g.ready = true; break;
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

// hôte : clé de l'appareil de chaque joueur (voir devKey), rangée à part pour ne jamais partir chez les invités
const KEYS = new WeakMap();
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
      const key = typeof m.key === 'string' && /^[a-z0-9]{16,64}$/.test(m.key) ? m.key : '';
      let i = S.players.findIndex(p => p.name.toLowerCase() === name.toLowerCase()), swap = false;
      if (i >= 0) {
        const same = !!key && KEYS.get(S.players[i]) === key; // même appareil que la première fois
        if (!S.players[i].off) {
          // depuis le même appareil, la nouvelle connexion remplace l'ancienne (pas encore tombée) ; sinon le prénom est pris
          if (i === 0 || !same) return refuse('nameTaken');
          for (const [c, j] of NET.conns) if (j === i) { NET.conns.delete(c); try { c.close(); } catch (e) {} }
          swap = true;
        } else if (S.screen === 'play' && S.g && !S.g.over && S.g.custom && S.g.leader === i && !same) {
          return refuse('seat'); // le meneur connaît le mot : pendant sa manche, sa place ne se reprend que depuis son appareil
        }
        S.players[i].off = false; // retour d'un joueur déconnecté : il retrouve son score
        if (S.g && !S.g.over) fixTurn();
        conn.back = true;
      } else {
        if (S.players.length >= 10) return refuse('full');
        S.players.push({name, score: 0});
        i = S.players.length - 1;
      }
      if (key) KEYS.set(S.players[i], key); // gardée chez l'hôte seulement (jamais dans l'état envoyé)
      NET.conns.set(conn, i);
      conn.pName = S.players[i].name;
      conn.send({t: 'welcome', me: i, code: NET.code});
      conn.send({t: 'history', list: CHAT.slice(-50)});
      if (S.screen !== 'setup' && !swap) jr('sys', conn.back ? 'back' : 'joined', {p: i});
      commit();
      if (!swap) sysChat(conn.back ? 'back' : 'joined', S.players[i].name);
    } else if (m.t === 'act') {
      const i = NET.conns.get(conn);
      if (i != null) apply(m.a, i);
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
      const skip = !!(S.g && !S.g.over && cur() === i);
      jr('sys', 'off', {p: i, skip: skip ? 1 : 0});
      if (skip) nextTurn();
    }
    commit();
    if (gone) sysChat('left', gone);
  };
  conn.on('close', drop);
  conn.on('error', drop);
}

/* ---------- un invité ne fait pas confiance à ce que l'hôte envoie ----------
   Tout est revérifié (types, bornes, lettres A-Z, numéros de joueurs) avant affichage :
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
  if (m.from != null && m.masked) return {from: str(m.from, 16), masked: true, text: '', at: num(m.at)};
  const text = str(m.text, 220);
  return text ? {from: m.from == null ? null : str(m.from, 16), text, at: num(m.at)} : null;
}
// valeurs d'une entrée de journal : nombres, textes courts (affichés échappés), listes de nombres ou de paires
function cleanVars(v) {
  const o = {};
  if (!v || typeof v !== 'object') return o;
  for (const [k, x] of Object.entries(v).slice(0, 12)) {
    if (!/^[a-z]{1,6}$/.test(k)) continue;
    if (typeof x === 'number') o[k] = num(x);
    else if (typeof x === 'string') o[k] = str(x, 60);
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
  const settings = {lives: [6, 8, 10].includes(num(set.lives)) ? num(set.lives) : 8, laps: [1, 2, 3].includes(num(set.laps)) ? num(set.laps) : 1, keep: !!set.keep};
  const screen = ['setup', 'choose', 'play', 'end'].includes(s.screen) ? s.screen : 'setup';
  const letters = a => Array.isArray(a) ? [...new Set(a.filter(x => typeof x === 'string' && /^[A-Z]$/.test(x)))] : [];
  let g = null;
  if (s.g && typeof s.g === 'object') {
    const G = s.g, guessers = (Array.isArray(G.guessers) ? G.guessers : []).slice(0, 10).map(pi).filter(i => i >= 0);
    if (guessers.length) {
      const delta = {};
      for (const [k, v] of Object.entries(G.delta && typeof G.delta === 'object' ? G.delta : {})) { const i = pi(k); if (i >= 0) delta[i] = num(v); }
      const leader = pi(G.leader), over = G.over === 'win' || G.over === 'lose' ? G.over : null;
      g = {raw: str(G.raw, 30), word: str(G.word, 30).replace(/[^A-Z*' -]/g, ''), tid: code(G.tid, 20), hint: str(G.hint, 60),
        custom: !!G.custom && leader >= 0, leader, guessers, turn: Math.min(Math.max(0, num(G.turn)), guessers.length - 1),
        found: letters(G.found), wrong: letters(G.wrong), errors: Math.min(Math.max(0, num(G.errors)), settings.lives),
        over, winner: over === 'win' ? (pi(G.winner) >= 0 ? pi(G.winner) : guessers[0]) : -1, delta,
        log: (Array.isArray(G.log) ? G.log : []).slice(-10).map(l => l && typeof l === 'object' ? {m: code(l.m), v: cleanVars(l.v)} : null).filter(l => l && l.m),
        last: typeof G.last === 'string' && /^[A-Z]$/.test(G.last) ? G.last : null, ready: true};
      if (!g.word) g = null;
    }
  }
  if (screen === 'play' && !g) return null;
  const journal = (Array.isArray(s.journal) ? s.journal : []).slice(-800)
    .map(e => e && typeof e === 'object' ? {r: num(e.r), k: code(e.k, 10), m: code(e.m), v: cleanVars(e.v), at: num(e.at)} : null).filter(e => e && e.m);
  return {screen, online: true, wl: s.wl === 'en' ? 'en' : 'fr', players, settings, round: Math.min(Math.max(0, num(s.round)), 1000), used: [], g, journal};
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
    conn.on('open', () => conn.send({t: 'hello', name, key: devKey()}));
    conn.on('data', m => {
      if (!m || typeof m !== 'object') return;
      if (m.t === 'welcome') {
        const me = num(m.me, -1);
        if (!(me >= 0 && me < 10)) return;
        if (!welcomed) { welcomed = true; clearTimeout(timer); NET = {role: 'client', peer, conn, code: rc, me}; status(''); }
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
        status(['nameTaken', 'full', 'seat'].includes(m.code) ? 'err.' + m.code : 'st.refused');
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

// Pendant une manche, un message qui contient le mot secret est masqué pour tout le monde.
function hasSecret(text) {
  const g = S.g;
  if (S.screen !== 'play' || !g || g.over) return false;
  const w = g.word.replace(/[^A-Z]/g, '');
  return w.length >= 3 && norm(text).replace(/[^A-Z]/g, '').includes(w);
}
function broadcastChat(m) {
  for (const [c] of NET.conns) if (c.open) c.send({t: 'chat', m});
  pushChat(m);
}
function hostChat(i, text) {
  const tx = asText(text).replace(/\s+/g, ' ').trim().slice(0, 200);
  if (!tx || !S.players[i]) return;
  broadcastChat(hasSecret(tx) ? {from: S.players[i].name, masked: true, text: '', at: Date.now()} : {from: S.players[i].name, text: tx, at: Date.now()});
}
// message système : un code (joined, back, left) traduit chez chacun
function sysChat(m, name) { if (NET.role === 'host') broadcastChat({from: null, m, v: {name}, at: Date.now()}); }
const msgText = m => m.from == null && m.m ? t('chat.' + m.m, m.v || {}) : m.masked ? t('chat.masked') : m.text;

function pushChat(m) {
  CHAT.push(m);
  if (CHAT.length > 150) CHAT.shift();
  if (!chatOpen && m.from && m.from !== myName()) {
    unread++;
    $('chatPeek').innerHTML = `<b>${esc(m.from)}</b> ${esc(msgText(m))}`;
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
    if (!m.from) return `<li class="sys">${esc(tx)} · ${tm}</li>`;
    const cls = [m.from === mine ? 'mine' : '', !m.masked && onlyEmoji(tx) ? 'emo' : ''].filter(Boolean).join(' ');
    return `<li class="${cls}"><b>${esc(m.from)} <span>${tm}</span></b>${esc(tx)}</li>`;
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
  // insertion à l'endroit du curseur (le champ garde sa position même sans le focus)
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

// clé aléatoire de cet appareil (gardée dans le navigateur) : elle seule permet au meneur de reprendre sa place pendant sa manche
function devKey() {
  let k = '';
  try { k = localStorage.getItem('pendu.key') || ''; } catch (e) {}
  if (!/^[a-z0-9]{16,64}$/.test(k)) {
    k = Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, '0')).join('');
    try { localStorage.setItem('pendu.key', k); } catch (e) {}
  }
  return k;
}
function remember(name) { try { localStorage.setItem('pendu.me', name); } catch (e) {} }
function freshWithNames() {
  const s = fresh();
  // prénoms retenus : seulement des prénoms valides et distincts
  try { (JSON.parse(localStorage.getItem('pendu.names')) || []).slice(0, 10).forEach(name => { name = cleanName(name); if (name && !s.players.some(p => p.name.toLowerCase() === name.toLowerCase())) s.players.push({name, score: 0}); }); } catch (e) {}
  return s;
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

function submitCustom() {
  const raw = $('cword').value.trim().replace(/\s+/g, ' ');
  const err = validWord(raw);
  $('cerr').textContent = err ? t(err) : '';
  if (err) return;
  const hint = $('chint').value.trim();
  $('cword').value = ''; $('chint').value = ''; $('cword').type = 'password'; $('cshow').textContent = t('show');
  act({k: 'custom', raw, hint});
}

function sendWord() {
  const tx = $('wguess').value.trim();
  if (!tx) return;
  $('wguess').value = '';
  act({k: 'word', t: tx});
}

function switchLang() {
  I18N.set(I18N.other);
  buildKb(); buildThemes();
  if (lastStatus) status(...lastStatus);
  $('perr').textContent = ''; $('cerr').textContent = '';
  render();
  renderChat();
}

$('langBtn').addEventListener('click', switchLang);
// Un vrai toucher ou clic sur une touche commence sur cette touche. Sur téléphone, un « clic fantôme »
// peut tomber sur le clavier du jeu quand celui du téléphone se ferme (après « Envoyer ») : il est ignoré.
// Les clics au clavier (Entrée, Espace : detail 0) restent acceptés.
let downKey = null, downAt = 0;
$('kb').addEventListener('pointerdown', e => { const k = e.target.closest('.key'); downKey = k ? k.dataset.k : null; downAt = Date.now(); });
$('kb').addEventListener('click', e => {
  const k = e.target.closest('.key');
  if (!k || k.disabled) return;
  if (e.detail > 0 && (downKey !== k.dataset.k || Date.now() - downAt > 3000)) return;
  downKey = null;
  act({k: 'guess', L: k.dataset.k});
});
$('themes').addEventListener('click', e => { const b = e.target.closest('.theme'); if (b) act({k: 'random', id: b.dataset.id}); });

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
$('lives').addEventListener('change', e => { S.settings.lives = +e.target.value; commit(); });
$('laps').addEventListener('change', e => { S.settings.laps = +e.target.value; commit(); });
$('keep').addEventListener('change', e => { S.settings.keep = e.target.checked; commit(); });
$('start').addEventListener('click', () => { if (!isClient() && S.players.length) { startGame(); commit(); } });

$('cshow').addEventListener('click', () => {
  const i = $('cword'), show = i.type === 'password';
  i.type = show ? 'text' : 'password';
  $('cshow').textContent = t(show ? 'hide' : 'show');
});
$('cgo').addEventListener('click', submitCustom);
$('cword').addEventListener('keydown', e => { if (e.key === 'Enter') submitCustom(); });
$('chint').addEventListener('keydown', e => { if (e.key === 'Enter') submitCustom(); });

$('hoGo').addEventListener('click', () => act({k: 'ready'}));
$('wgo').addEventListener('click', sendWord);
$('wguess').addEventListener('keydown', e => { if (e.key === 'Enter') sendWord(); });
$('rNext').addEventListener('click', () => act({k: 'next'}));

$('quit').addEventListener('click', () => {
  $('cfTitle').textContent = t(online() ? 'cf.quitRoom' : 'cf.quitGame');
  $('cfSub').textContent = t(NET.role === 'host' ? 'cf.host' : isClient() ? 'cf.client' : 'cf.local');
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
  if (S.screen !== 'play' || typingIn(e)) return;
  const g = S.g;
  if (g.over && e.key === 'Enter') { if (!isClient()) act({k: 'next'}); e.preventDefault(); return; }
  if (!g.ready && e.key === 'Enter') { act({k: 'ready'}); e.preventDefault(); return; }
  const k = norm(e.key);
  if (k.length === 1 && isL(k) && myTurn()) { act({k: 'guess', L: k}); e.preventDefault(); }
});

/* ---------- démarrage ---------- */
I18N.apply();
buildKb(); buildThemes();
for (const id of ['heroArt', 'art', 'waitArt']) mountArt($(id));
if (innerWidth >= 820) $('rulesBox').open = true;

let saved = null;
try { saved = JSON.parse(localStorage.getItem('pendu.state')); } catch (e) {}
// une sauvegarde d'avant les traductions (sans langue des mots) n'est pas reprise, sauf les prénoms
S = saved && saved.wl && saved.screen && Array.isArray(saved.players) && !saved.online ? saved : freshWithNames();
if (S.screen === 'play' && !S.g) S.screen = 'choose';
if (!Array.isArray(S.journal)) S.journal = [];
try { $('oname').value = localStorage.getItem('pendu.me') || ''; } catch (e) {}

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
  try { localStorage.removeItem('pendu.state'); } catch (e2) {}
  S = freshWithNames();
  render();
}
if (invite && !$('oname').value) $('oname').focus();
}
