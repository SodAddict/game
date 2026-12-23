{
const {t, th} = I18N;
const CATS = window.CATEGORIES || [];
const HUB = '../../'; // le hub, deux dossiers au-dessus (games/<jeu>/)
const PEER_LIB = '../../js/vendor/peerjs.min.js'; // PeerJS 1.5.4, hébergé sur le site
// empreinte du fichier : s'il était modifié, le navigateur refuserait de l'exécuter
const PEER_SRI = 'sha384-nlUQ8ZqCbvStErob+biJNzSgltf6urV3VGqhfIfzhmg9RXmpeRm76ELw0pYnKlTR';
const PREFIX = 'nblab-petitbac-';
const CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const TIMES = [60, 90, 120, 180, 0];
const SPIN = 2200;   // roue de la lettre (ms)
const STOPT = 5000;  // délai laissé aux autres après « Stop ! »
const GRACE = 800;   // en ligne : l'hôte attend encore un peu les dernières saisies en route
const MAXA = 40;     // longueur d'une réponse
const PHASES = ['spin', 'write', 'stop', 'review', 'done', 'score'];

const $ = id => document.getElementById(id);
const esc = I18N.esc;
const pts = v => t('pts', {n: Math.trunc(+v) || 0});
const cleanName = s => String(s || '').trim().replace(/\s+/g, ' ').slice(0, 16);
const ctrl = /[\u0000-\u001f\u007f]/g;
const cleanText = s => String(s ?? '').replace(ctrl, '').replace(/\s+/g, ' ').trim().slice(0, MAXA);
const cleanCat = s => String(s ?? '').replace(ctrl, '').replace(/\s+/g, ' ').trim().slice(0, 24);
const isCat = id => typeof id === 'string' && (id.startsWith('c:') ? id.length > 2 && cleanCat(id.slice(2)) === id.slice(2) : CATS.some(c => c.id === id));

/* ---------- état ----------
   S : état de la partie (en ligne, l'hôte détient le vrai, les invités reçoivent une copie sans les réponses des autres pendant l'écriture)
   S.wl : langue des catégories (celle de l'hôte en ligne) ; l'affichage, lui, suit la langue de chacun
   S.g : la manche (voir js/engine.js) ; g.end : échéance chez l'hôte (heure de son appareil), l'invité reçoit g.left (ms restantes)
   NET : connexion réseau (local, hôte ou invité). Sur le même écran, c'est le mode « papier ».
   Journal et messages système sont rangés en codes (m) + valeurs (v) : chacun les lit dans sa langue. */
let S;
let NET = {role: 'local'};
let tab = 'online';
let lastScreen = null;
let lastStatus = null;
let CL = {end: 0};        // invité : fin du chrono, recalculée à chaque état reçu (heure de son appareil)
let hostT = 0, soonT = 0; // hôte : minuteur de la phase, envoi groupé des saisies
const defSettings = () => ({cats: CATS.filter(c => c.def).map(c => c.id), custom: [], time: 120, rounds: 5, hard: false, alone: false});
const fresh = () => ({screen: 'setup', online: false, wl: I18N.lang, gid: 0, players: [], settings: defSettings(), round: 0, used: [], g: null, journal: []});

const online = () => NET.role !== 'local';
const isClient = () => NET.role === 'client';
const me = () => NET.me;
const pn = i => ((Number.isInteger(i) && S.players[i]) || {name: '?'}).name;
// langue des catégories : celle de l'hôte en ligne, celle de l'affichage sur papier
const catLang = () => online() ? S.wl : I18N.lang;
const catName = (id, l = catLang()) => String(id).startsWith('c:') ? id.slice(2) : ((CATS.find(c => c.id === id) || {})[l] || (CATS.find(c => c.id === id) || {}).fr || '?');
const catCount = () => S.settings.cats.length + S.settings.custom.length;
const roundCats = () => [...CATS.filter(c => S.settings.cats.includes(c.id)).map(c => c.id), ...S.settings.custom.map(x => 'c:' + x)];
const inRound = i => !!S.g && S.g.ps.includes(i);
// joueurs connectés de la manche (ceux dont le vote compte) ; figé à la fin de la correction
const liveList = () => S.g.live || S.g.ps.filter(i => S.players[i] && !S.players[i].off);
const filledOf = i => isClient() ? num((S.g.filled || {})[i]) : S.g.cats.filter(c => ((S.g.answers[i] || {})[c] || '').trim()).length;
// échéance de la phase en cours (0 = sans chrono)
const deadline = () => isClient() ? CL.end : (S.g && S.g.end) || 0;
const timed = () => isClient() ? S.g.left >= 0 : !!S.g.end;

function save() {
  if (online()) return;
  try { localStorage.setItem('bac.state', JSON.stringify(S)); } catch (e) {}
}

// valeurs du journal : numéros de joueurs -> prénoms, catégorie -> son nom, listes -> texte
function vars(v) {
  const o = {...v};
  if ('p' in o) o.p = pn(o.p);
  if ('q' in o) o.q = pn(o.q);
  if (typeof v.cat === 'string') o.cat = catName(v.cat);
  if (Array.isArray(v.ps)) o.ps = v.ps.map(pn).join(', ');
  // paires [joueur, points] seulement (un hôte modifié pourrait envoyer autre chose)
  const pairs = a => a.filter(Array.isArray);
  if (Array.isArray(v.d)) o.d = pairs(v.d).map(([i, x]) => `${pn(i)} +${x}`).join(', ') || '—';
  if (Array.isArray(v.rank)) o.rank = pairs(v.rank).map(([i, x], k) => `${k + 1}. ${pn(i)} (${pts(x)})`).join(', ');
  return o;
}
const jText = e => t('j.' + e.m, vars(e.v || {}));

/* ---------- dessins ---------- */
function heroArt() {
  return `<svg viewBox="0 0 240 170" aria-hidden="true">
    <rect class="pg" x="5" y="5" width="230" height="160" rx="14"/>
    <path class="ln" d="M12 62h216M12 96h216M12 130h216"/>
    <path class="mg" d="M74 12v146"/>
    <rect class="hlr" x="166" y="14" width="58" height="64" rx="9" transform="rotate(-5 195 46)"/>
    <text class="big" x="195" y="69" text-anchor="middle">B</text>
    ${[1, 2, 3].map(k => `<text class="lb" x="14" y="${54 + k * 34}">${esc(t('art.c' + k))}</text><text class="an" x="84" y="${54 + k * 34}">${esc(t('art.a' + k))}</text>`).join('')}
    <circle class="ck" cx="34" cy="32" r="17"/><path class="ck" d="M34 21v11l8 5"/>
    <path class="ckb" d="M60 32h86"/><path class="ckr" d="M60 32h40"/>
  </svg>`;
}

/* ---------- rendu ---------- */
let artLang = '';
function render() {
  for (const s of ['setup', 'play', 'end']) $('s-' + s).hidden = S.screen !== s;
  if (!online() && S.screen !== 'setup') tab = 'local'; // une partie sur papier revient au salon sur papier
  if (S.screen !== lastScreen) { lastScreen = S.screen; scrollTo(0, 0); }
  $('quit').hidden = S.screen === 'setup';
  $('journalBtn').hidden = S.screen === 'setup' || !(S.journal || []).length;
  if (S.screen === 'setup') $('journal').hidden = true;
  if (!$('journal').hidden) renderJournal();
  $('quit').textContent = t(online() ? 'quitRoom' : 'quit');
  $('net').hidden = !online();
  // petit écran : quand l'écriture commence, la discussion se replie pour libérer la feuille (sauf si tu écris un message)
  const writeNow = online() && S.screen === 'play' && !!S.g && S.g.phase === 'write' && inRound(me());
  if (writeNow && !wasWriting && chatOpen && innerWidth < 1000 && !typing()) chatOpen = false;
  wasWriting = writeNow;
  document.body.classList.toggle('online', online());
  document.body.classList.toggle('chat-open', online() && chatOpen);
  $('chatBtn').hidden = !online() || chatOpen;
  $('chat').hidden = !online() || !chatOpen;
  $('net').textContent = online() ? t('net', {code: NET.code}) : '';
  $('info').textContent = S.screen === 'play' ? t('info.round', {r: S.round + 1, n: S.settings.rounds}) : '';
  $('hubLink').href = HUB + '?lang=' + I18N.lang;
  if (artLang !== I18N.lang) { artLang = I18N.lang; $('heroArt').innerHTML = heroArt(); }
  ({setup: renderSetup, play: renderPlay, end: renderEnd})[S.screen]();
}

// liste des catégories à cocher (refaite seulement si la langue ou les catégories inventées changent : le focus reste en place)
let catsKey = '';
function buildCats() {
  const l = catLang(), key = l + '|' + S.settings.custom.join('\u0001');
  if (key === catsKey) return;
  catsKey = key;
  $('catList').innerHTML = CATS.map(c => `<label class="cat"><input type="checkbox" data-id="${esc(c.id)}"><span>${esc(c[l] || c.fr)}</span></label>`).join('')
    + S.settings.custom.map((x, k) => `<span class="cat own"><span>${esc(x)}</span><button class="btn ghost" type="button" data-rmc="${k}" aria-label="${esc(t('removeAria', {name: x}))}">×</button></span>`).join('');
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
  $('paperIntro').hidden = inRoom;

  if (inRoom) {
    $('rcode').textContent = NET.code;
    const link = /^https?:/.test(location.protocol) ? location.origin + location.pathname + '?salle=' + NET.code : '';
    $('linkRow').hidden = !link;
    $('rlink').value = link;
    // un invité qui joue dans une autre langue que l'hôte est prévenu
    $('catsLang').hidden = S.wl === I18N.lang;
    $('catsLang').textContent = t('catsLang', {lang: t('lang.' + S.wl)});
  }

  $('plist').innerHTML = S.players.map((p, i) => {
    const tags = [inRoom && i === 0 ? t('tag.host') : '', inRoom && i === me() ? t('tag.you') : '', p.off ? t('tag.off') : ''].filter(Boolean).join(' · ');
    const rm = inRoom ? '' : `<button class="btn ghost" data-rm="${i}" aria-label="${esc(t('removeAria', {name: p.name}))}">${esc(t('remove'))}</button>`;
    return `<li class="${p.off ? 'off' : ''}"><span class="num">${i + 1}.</span><b>${esc(p.name)}</b>${tags ? `<em>${esc(tags)}</em>` : ''}${rm}</li>`;
  }).join('') || `<li class="muted" style="border-style:dotted">${esc(t('plist.empty'))}</li>`;

  buildCats();
  const set = S.settings, total = catCount();
  $('catList').querySelectorAll('input[data-id]').forEach(b => {
    b.checked = set.cats.includes(b.dataset.id);
    b.disabled = client || (!b.checked && total >= 10);
  });
  $('catList').querySelectorAll('[data-rmc]').forEach(b => { b.hidden = client; });
  $('catList').classList.toggle('ro', client); // un invité ne voit que les catégories choisies
  $('catCount').textContent = t('cats.count', {n: total});
  $('catCount').classList.toggle('bad', total < 5);
  $('customRow').hidden = client || set.custom.length >= 3;
  $('cname').disabled = $('cadd').disabled = total >= 10;

  $('time').value = set.time;
  if ($('rounds').dataset.l !== I18N.lang) { // refait seulement au changement de langue (une liste ouverte ne se referme pas à chaque état reçu)
    $('rounds').dataset.l = I18N.lang;
    $('rounds').innerHTML = [3, 4, 5, 6, 7, 8, 9, 10].map(k => `<option value="${k}">${esc(t('rounds.n', {n: k}))}</option>`).join('');
  }
  $('rounds').value = set.rounds;
  $('hard').checked = set.hard;
  $('alone').checked = set.alone;
  $('aloneRow').hidden = !inRoom;
  for (const id of ['time', 'rounds', 'hard', 'alone']) $(id).disabled = client;
  const why = n < 2 ? 'why.players' : total < 5 ? 'why.cats' : '';
  $('start').hidden = client;
  $('start').disabled = !!why;
  $('startWhy').hidden = client || !why;
  $('startWhy').textContent = why ? t(why) : '';
  $('waitTxt').hidden = !client;
  $('leaveRoom').hidden = !inRoom;
}

// feuille de la manche : une ligne par catégorie ; en ligne, une case pour chaque réponse.
// Elle n'est refaite qu'au début d'une manche : ce que tu tapes n'est jamais écrasé par un état reçu.
let sheetKey = '', sent = {}, wasOpen = null;
const pend = new Map(); // saisies en attente d'envoi (numéro de catégorie -> minuteur)
function buildLines() {
  const g = S.g, mine = online() && inRound(me());
  const key = [S.gid, S.round, online() ? me() : 'p', mine ? 1 : 0, catLang(), g.cats.join('\u0001')].join('|');
  if (key === sheetKey) return;
  sheetKey = key; wasOpen = null; sent = {};
  pend.forEach(clearTimeout); pend.clear();
  const ans = (g.answers || {})[me()] || {};
  $('lines').innerHTML = g.cats.map((c, k) => mine
    ? `<li><label for="a${k}">${esc(catName(c))}</label><input type="text" id="a${k}" data-k="${k}" maxlength="${MAXA}" autocomplete="off" autocapitalize="words" spellcheck="false" enterkeyhint="${k < g.cats.length - 1 ? 'next' : 'done'}"></li>`
    : `<li><span class="lab">${esc(catName(c))}</span><span class="blank"></span></li>`).join('');
  if (mine) g.cats.forEach((c, k) => { const v = ans[c] || ''; $('a' + k).value = v; sent[c] = v; });
}
const inputs = () => [...$('lines').querySelectorAll('input')];
const allFilled = () => { const l = inputs(); return !!l.length && l.every(i => i.value.trim()); };
// les cases sont-elles ouvertes (en ligne, joueur de la manche, avant la fin du temps chez soi) ?
function sheetOpen() {
  const g = S.g;
  if (!online() || S.screen !== 'play' || !g || (g.phase !== 'write' && g.phase !== 'stop') || !inRound(me()) || (S.players[me()] || {}).off) return false;
  const end = deadline();
  return !end || Date.now() < end;
}
// réponse qui ne commence pas par la lettre : signalée tout de suite
function markBad() {
  const L = S.g && S.g.letter;
  inputs().forEach(i => i.classList.toggle('bad', !!L && !!i.value.trim() && !BAC.fits(i.value, L)));
}
function renderStop() {
  const g = S.g;
  $('stopBtn').disabled = online() ? !(g.phase === 'write' && sheetOpen() && allFilled()) : g.phase !== 'write';
}

let lastPhase = '';
function renderPlay() {
  const g = S.g, ph = g.phase, paper = !online(), inR = online() && inRound(me()), lead = !isClient();
  const writing = ph === 'spin' || ph === 'write' || ph === 'stop';

  if (ph !== 'spin') $('letter').textContent = g.letter;
  $('letter').classList.toggle('spin', ph === 'spin');
  // changement de phase : un petit son, la lettre qui « tombe »
  const pk = S.gid + '|' + S.round + '|' + ph;
  if (pk !== lastPhase) {
    const was = lastPhase;
    lastPhase = pk;
    if (ph === 'write') { $('letter').classList.remove('pop'); void $('letter').offsetWidth; $('letter').classList.add('pop'); }
    if (was) { if (ph === 'write') sound('go'); else if (ph === 'stop') sound('stop'); }
  }

  let title, sub = '';
  if (ph === 'spin') title = t('ph.spin');
  else if (ph === 'write') { title = t('ph.write'); sub = paper ? t('sub.paper') : inR ? t('sub.write', {l: g.letter}) : t('sub.spect'); }
  else if (ph === 'stop') { title = t('ph.stop'); sub = g.stopBy >= 0 ? t('sub.stopBy', {name: pn(g.stopBy)}) : t(paper ? 'sub.stopPaper' : 'sub.halt'); }
  else if (ph === 'review') {
    title = t('ph.review');
    const others = liveList().filter(i => i !== me()).length;
    sub = !inR ? t('sub.reviewSpect') : others <= 1 ? t('sub.review2') : t('sub.review');
  } else if (ph === 'done') title = t('ph.done');
  else { title = t('ph.score'); sub = t('sub.score'); }
  $('phTitle').textContent = title;
  $('phSub').textContent = sub;
  $('phSub').hidden = !sub;

  const clock = (ph === 'write' || ph === 'stop');
  $('timer').hidden = !clock || !timed();
  $('timerTxt').hidden = !clock;
  if (clock && !timed()) $('timerTxt').textContent = t('noTimer');
  $('sheet').classList.toggle('stopping', ph === 'stop');
  if (!clock) $('count').textContent = '';

  $('lines').hidden = !writing;
  if (writing) buildLines();
  $('review').hidden = ph !== 'review';
  if (ph === 'review') renderReview();
  $('done').hidden = !(ph === 'done' && online());
  if (ph === 'done' && online()) renderDone();
  $('paperList').hidden = ph !== 'score';
  if (ph === 'score') renderPaper();
  $('rDeltas').hidden = !(ph === 'done' && paper);
  if (ph === 'done' && paper) $('rDeltas').innerHTML = [...g.ps].sort((a, b) => (g.delta[b] || 0) - (g.delta[a] || 0))
    .map(i => `<li><span>${esc(pn(i))}</span><b>+${esc(pts(g.delta[i] || 0))}</b></li>`).join('');

  // boutons
  const last = S.round + 1 >= S.settings.rounds;
  $('stopBtn').hidden = !(ph === 'write' && (paper || inR));
  renderStop();
  $('haltBtn').hidden = !(ph === 'write' && NET.role === 'host');
  $('prevBtn').hidden = !(ph === 'review' && lead);
  $('prevBtn').disabled = g.reviewCat === 0;
  $('nextBtn').hidden = !lead || !['review', 'done', 'score'].includes(ph);
  $('nextBtn').textContent = t(ph === 'review' ? (g.reviewCat + 1 >= g.cats.length ? 'rv.points' : 'rv.next') : ph === 'score' ? 'paper.ok' : last ? 'next.rank' : 'next.round');
  $('playWait').textContent = isClient() ? (ph === 'review' ? t('wait.review') : ph === 'done' ? t('next.wait') : '') : '';
  $('playWait').hidden = !$('playWait').textContent;

  // à côté : scores, avancement de chacun pendant l'écriture (« 6/8 »), lettres déjà sorties
  $('scores').innerHTML = S.players.map((p, i) => {
    const playing = inRound(i);
    const prog = online() && (ph === 'write' || ph === 'stop') && playing ? `${filledOf(i)}/${g.cats.length}` : '';
    const stopper = ph === 'stop' && i === g.stopBy;
    const tags = [online() && i === 0 ? t('tag.host') : '', online() && i === me() ? t('tag.you') : '', p.off ? t('tag.off') : '',
      online() && !playing ? t('tag.spect') : '', stopper ? t('tag.stop') : ''].filter(Boolean).join(' · ');
    const cls = 'chip' + (stopper ? ' now' : '') + (playing && !p.off ? '' : ' out');
    return `<div class="${cls}"><b>${esc(p.name)}</b><span>${esc(pts(p.score))}</span>${prog ? `<i class="prog">${esc(prog)}</i>` : ''}${tags ? `<em>${esc(tags)}</em>` : ''}</div>`;
  }).join('');
  const used = S.used.filter(x => x !== g.letter);
  $('used').textContent = used.length ? t('used', {list: used.join(' ')}) : '';
  $('soundBtn').textContent = t(soundOn ? 'sound.on' : 'sound.off');
  $('soundBtn').setAttribute('aria-pressed', soundOn);
  tick();
}

// correction : une catégorie à la fois, réponses de chacun, points provisoires, contestations, décisions de l'hôte
function renderReview() {
  const g = S.g, c = g.cats[g.reviewCat], {res} = BAC.judge(g, liveList(), S.settings.alone);
  const canVote = inRound(me()) && !(S.players[me()] || {}).off, host = NET.role === 'host';
  $('rvTitle').innerHTML = th('rv.cat', {k: g.reviewCat + 1, n: g.cats.length, cat: catName(c), l: g.letter});
  $('rvList').innerHTML = g.ps.map(i => {
    const r = res[i][c], vs = ((g.votes[i] || {})[c] || []);
    const cls = ['st-' + r.st, r.dup >= 0 ? 'dup' + (r.dup % 5) : '', i === me() ? 'me' : ''].filter(Boolean).join(' ');
    const tag = r.st === 'ok' ? (r.f ? t('st.forced') : r.dup >= 0 ? t('st.dup') : '') : t('st.' + r.st);
    let btns = '';
    if (r.t && i !== me() && canVote && r.f === null && BAC.fits(r.t, g.letter)) {
      const on = vs.includes(me());
      btns += `<button class="btn vote" data-v="${i}" aria-pressed="${on}" aria-label="${esc(t(on ? 'rv.unvote' : 'rv.vote', {name: pn(i)}))}">👎 ${r.n}</button>`;
    } else if (r.n) btns += `<span class="vn" aria-label="${esc(t('rv.count', {n: r.n}))}">👎 ${r.n}</span>`;
    if (host && r.t) btns += `<button class="btn force" data-f="1" data-p="${i}" aria-pressed="${r.f === true}" aria-label="${esc(t('rv.ok', {name: pn(i)}))}">✓</button>`
      + `<button class="btn force" data-f="0" data-p="${i}" aria-pressed="${r.f === false}" aria-label="${esc(t('rv.no', {name: pn(i)}))}">✗</button>`;
    return `<li class="${cls}"><span class="who">${esc(pn(i))}</span><span class="ans"><mark>${esc(r.t || '—')}</mark>${tag ? `<em>${esc(tag)}</em>` : ''}</span><b class="pp">${r.pts ? '+' + r.pts : '0'}</b><span class="vb">${btns}</span></li>`;
  }).join('');
}

// fin de manche en ligne : le tableau de toutes les réponses
function renderDone() {
  const g = S.g, {res, tot} = BAC.judge(g, liveList(), S.settings.alone);
  const order = [...g.ps].sort((a, b) => tot[b] - tot[a]);
  $('doneTable').innerHTML = `<thead><tr><th scope="col"></th>${g.cats.map(c => `<th scope="col">${esc(catName(c))}</th>`).join('')}<th scope="col">${esc(t('total'))}</th></tr></thead><tbody>`
    + order.map(i => `<tr><th scope="row">${esc(pn(i))}</th>${g.cats.map(c => {
      const r = res[i][c];
      return `<td class="st-${r.st}${r.dup >= 0 ? ' dup' + (r.dup % 5) : ''}"><mark>${esc(r.t || '—')}</mark><b>${r.pts}</b></td>`;
    }).join('')}<td class="tot">+${tot[i]}</td></tr>`).join('') + '</tbody>';
}

// sur papier : on saisit les points de chacun (boutons ou valeur libre)
let paperKey = '';
function renderPaper() {
  const g = S.g, key = S.gid + '|' + S.round + '|' + I18N.lang;
  if (key !== paperKey) {
    paperKey = key;
    $('paperList').innerHTML = g.ps.map(i => `<li><b>${esc(pn(i))}</b><span class="pb">${[5, 10, 15].map(x => `<button class="btn" data-add="${x}" data-p="${i}">+${x}</button>`).join('')}<button class="btn ghost" data-add="0" data-p="${i}">${esc(t('reset'))}</button></span><input type="number" id="pp${i}" data-p="${i}" min="0" max="999" inputmode="numeric" aria-label="${esc(t('paper.aria', {name: pn(i)}))}"></li>`).join('');
  }
  for (const i of g.ps) { const inp = $('pp' + i); if (inp && document.activeElement !== inp) inp.value = g.pts[i] || 0; }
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
}

/* ---------- chrono, roue et sons (10 fois par seconde) ---------- */
let lastBeep = '', spinAt = 0;
const clockText = ms => { const s = Math.ceil(ms / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
function tick() {
  if (S.screen !== 'play' || !S.g) return;
  const g = S.g, ph = g.phase, now = Date.now();
  if (ph === 'spin' && now - spinAt > 80) {
    spinAt = now;
    const pool = [...BAC.ALL].filter(c => S.settings.hard || !BAC.HARD.includes(c));
    $('letter').textContent = pool[Math.floor(Math.random() * pool.length)];
    sound('tick', .15);
  }
  if ((ph === 'write' || ph === 'stop') && timed()) {
    const left = Math.max(0, deadline() - now), sec = Math.ceil(left / 1000);
    $('timerBar').style.width = (g.dur ? Math.min(100, left / g.dur * 100) : 0) + '%';
    $('timerTxt').textContent = clockText(left);
    $('timer').classList.toggle('late', sec <= 10);
    // « 5, 4, 3, 2, 1 » : après un Stop, et à la fin du chrono
    const cd = ph === 'stop' || sec <= 5;
    const txt = cd && left > 0 ? String(sec) : '';
    if ($('count').textContent !== txt) {
      $('count').textContent = txt;
      $('count').classList.remove('pop'); void $('count').offsetWidth; $('count').classList.add('pop');
    }
    const bk = S.gid + '|' + S.round + '|' + ph + '|' + sec;
    if (bk !== lastBeep) { lastBeep = bk; if (cd && sec > 0 && sec <= 5) sound('beep'); else if (!left) sound('end'); }
  }
  // fin du temps chez soi : les cases se ferment et ce qui reste part tout de suite
  const open = sheetOpen();
  if (open !== wasOpen) {
    wasOpen = open;
    inputs().forEach(i => { i.disabled = !open; });
    if (!open) flushFills();
    // l'écriture commence : le curseur va dans la première case vide (sauf si on écrit ailleurs)
    else if (S.g.phase === 'write' && (!document.activeElement || document.activeElement === document.body)) { const f = inputs().find(i => !i.value); if (f) f.focus(); }
    markBad();
    if (S.g.phase === 'write' || S.g.phase === 'stop') renderStop();
  }
}

let soundOn = true, AC = null;
try { soundOn = localStorage.getItem('bac.sound') !== '0'; } catch (e) {}
// le son ne peut démarrer qu'après un geste (clic, touche) : la page le prépare au premier
function audio() {
  if (!AC) { const A = window.AudioContext || window.webkitAudioContext; if (A) try { AC = new A(); } catch (e) {} }
  if (AC && AC.state === 'suspended') AC.resume().catch(() => {});
  return AC;
}
const TUNES = {beep: [[880, .1]], end: [[300, .55, 'square']], go: [[660, .09], [990, .16]], stop: [[990, .1], [740, .1], [520, .22]], tick: [[1500, .02, 'triangle']]};
function sound(kind, vol = 1) {
  if (!soundOn || !AC || AC.state !== 'running') return;
  try {
    let at = AC.currentTime;
    for (const [f, d, type] of TUNES[kind]) {
      const o = AC.createOscillator(), gn = AC.createGain();
      o.type = type || 'sine'; o.frequency.value = f;
      gn.gain.setValueAtTime(.18 * vol, at);
      gn.gain.exponentialRampToValueAtTime(.001, at + d);
      o.connect(gn).connect(AC.destination);
      o.start(at); o.stop(at + d + .02);
      at += d * .9;
    }
  } catch (e) {}
}

/* ---------- règles du jeu (exécutées par l'hôte, ou sur le même écran) ---------- */

/* ---------- journal de la partie ----------
   k : round (début de manche), stop, time, ans, pts, sys ; m : texte à traduire (j.m) ; v : ses valeurs.
   Jamais une réponse avant la correction. */
function jr(k, m, v = {}) {
  if (!Array.isArray(S.journal)) S.journal = [];
  S.journal.push({r: S.round + 1, k, m, v, at: Date.now()});
  if (S.journal.length > 800) S.journal.shift();
}
const deltaList = d => Object.entries(d).sort((a, b) => b[1] - a[1]).map(([i, v]) => [+i, v]);

function startGame() {
  S.players.forEach(p => p.score = 0);
  S.round = 0; S.used = []; S.g = null; S.screen = 'play';
  S.wl = I18N.lang; // les catégories seront dans la langue de celui qui lance la partie (l'hôte en ligne)
  S.gid = BAC.rint(1e9) + 1;
  S.journal = [];
  jr('sys', 'start', {ps: S.players.map((_, i) => i).filter(i => !S.players[i].off), n: S.settings.rounds, c: catCount(), time: S.settings.time, paper: online() ? 0 : 1});
  if (!online()) try { localStorage.setItem('bac.names', JSON.stringify(S.players.map(p => p.name))); } catch (e) {}
  beginRound();
}

// une manche : la lettre est tirée tout de suite (cachée aux invités pendant la roue), les joueurs connectés y participent
function beginRound() {
  const L = BAC.pick(S.used, S.settings.hard);
  S.used.push(L);
  S.g = {letter: L, cats: roundCats(), ps: S.players.map((p, i) => p.off ? -1 : i).filter(i => i >= 0), phase: 'spin',
    end: Date.now() + SPIN, dur: SPIN, stopBy: -1, answers: {}, votes: {}, forced: {}, reviewCat: 0, live: null, delta: {}, pts: {}};
}

// fin d'une phase minutée (roue, chrono, délai après Stop)
function timeUp() {
  const g = S.g, now = Date.now();
  if (g.phase === 'spin') {
    const d = S.settings.time * 1000;
    g.phase = 'write'; g.dur = d; g.end = d ? now + d : 0;
    jr('round', 'round', {r: S.round + 1, l: g.letter});
  } else if (g.phase === 'write') { jr('time', 'time'); endWriting(); }
  else if (g.phase === 'stop') endWriting();
  commit();
}
function endWriting() {
  const g = S.g;
  g.end = 0; g.dur = 0;
  if (online()) { g.phase = 'review'; g.reviewCat = 0; }
  else { g.phase = 'score'; g.pts = Object.fromEntries(g.ps.map(i => [i, 0])); }
}

// l'hôte (ou l'écran) garde l'échéance et change lui-même de phase
function armTimer() {
  clearTimeout(hostT);
  if (isClient() || S.screen !== 'play' || !S.g || !S.g.end) return;
  const g = S.g, ph = g.phase, end = g.end;
  if (!['spin', 'write', 'stop'].includes(ph)) return;
  const at = end + (ph === 'spin' || !online() ? 0 : GRACE);
  hostT = setTimeout(() => { if (S.g === g && g.phase === ph && g.end === end) timeUp(); }, Math.max(0, at - Date.now()));
}

function stopRound(by) {
  const g = S.g, now = Date.now();
  g.phase = 'stop'; g.stopBy = by;
  g.end = Math.min(g.end || Infinity, now + STOPT);
  g.dur = STOPT;
  if (by >= 0) jr('stop', 'stop', {p: by});
  else jr('stop', online() ? 'halt' : 'stopp');
}

// fin de la correction : les points sont comptés avec les joueurs connectés à cet instant
function finishRound() {
  const g = S.g;
  g.live = g.ps.filter(i => !S.players[i].off);
  const {res, tot} = BAC.judge(g, g.live, S.settings.alone);
  g.phase = 'done'; g.delta = tot;
  for (const i of g.ps) {
    S.players[i].score += tot[i];
    jr('ans', 'ans', {p: i, a: g.cats.map(c => res[i][c].t ? `${res[i][c].t} (${res[i][c].pts})` : '—').join(' · ').slice(0, 400), n: tot[i]});
  }
  jr('pts', 'pts', {d: deltaList(tot)});
}
function finishPaper() {
  const g = S.g;
  g.delta = {};
  for (const i of g.ps) { const x = Math.min(999, Math.max(0, Math.trunc(+g.pts[i]) || 0)); g.delta[i] = x; S.players[i].score += x; }
  g.phase = 'done';
  jr('pts', 'pts', {d: deltaList(g.delta)});
}

function nextRound() {
  S.round++;
  if (S.round >= S.settings.rounds) {
    S.round--; // l'entrée appartient à la dernière manche jouée
    jr('sys', 'end', {rank: S.players.map((x, i) => [i, x.score]).sort((a, b) => b[1] - a[1])});
    S.round++;
    S.g = null; S.screen = 'end';
  } else beginRound();
}

// Toute action de jeu passe par ici. actor = index du joueur qui agit (null sur le même écran).
function apply(a, actor) {
  const free = actor == null, g = S.g, now = Date.now();
  if (S.screen !== 'play' || !g || !a) return;
  const host = free || actor === 0, ph = g.phase;
  const player = !free && inRound(actor) && !S.players[actor].off;
  switch (a.k) {
    case 'fill': { // en ligne : réponse tapée, envoyée au fil de la frappe
      if (free || !player || (ph !== 'write' && ph !== 'stop') || (g.end && now > g.end + GRACE)) return;
      const c = String(a.cat), text = cleanText(a.text);
      if (!g.cats.includes(c)) return;
      const mine = g.answers[actor] || (g.answers[actor] = {});
      if ((mine[c] || '') === text) return;
      if (text) mine[c] = text; else delete mine[c];
      return commitSoon(); // les saisies de tout le monde partent ensemble, quelques fois par seconde
    }
    case 'stop': // en ligne : seulement quand toutes ses cases sont remplies ; sur papier : n'importe qui
      if (ph !== 'write' || (g.end && now >= g.end)) return;
      if (!free && !(player && BAC.filled(g.answers[actor], g.cats))) return;
      stopRound(free ? -1 : actor);
      break;
    case 'halt': // l'hôte arrête la manche (sans chrono, ou si personne n'arrive à tout remplir)
      if (free || actor !== 0 || ph !== 'write') return;
      stopRound(-1);
      break;
    case 'vote': { // contester (no: true) ou retirer sa contestation, sur la catégorie en cours
      const p = num(a.p, -1), c = g.cats[g.reviewCat];
      if (free || !player || ph !== 'review' || p === actor || !inRound(p) || String(a.cat) !== c) return;
      const text = (g.answers[p] || {})[c];
      if (!text || !BAC.fits(text, g.letter)) return;
      const pv = g.votes[p] || (g.votes[p] = {}), list = (pv[c] || []).filter(v => v !== actor);
      if (a.no) list.push(actor);
      pv[c] = list;
      // les votes des invités partent groupés (comme les saisies) : un invité qui en envoie en rafale ne sature ni l'hôte ni le réseau
      return actor === 0 ? commit() : commitSoon();
    }
    case 'force': { // l'hôte valide (ok: true), refuse (false) ou rend la décision au vote (null)
      const p = num(a.p, -1), c = g.cats[g.reviewCat];
      if (free || actor !== 0 || ph !== 'review' || !inRound(p) || String(a.cat) !== c || !(g.answers[p] || {})[c]) return;
      const pf = g.forced[p] || (g.forced[p] = {});
      if (a.ok === true || a.ok === false) { pf[c] = a.ok; jr('force', 'force', {q: p, a: g.answers[p][c], cat: c, ok: a.ok ? 1 : 0}); }
      else delete pf[c];
      break;
    }
    case 'nextCat':
      if (!host || ph !== 'review') return;
      if (g.reviewCat + 1 < g.cats.length) g.reviewCat++; else finishRound();
      break;
    case 'prevCat':
      if (!host || ph !== 'review' || g.reviewCat === 0) return;
      g.reviewCat--;
      break;
    case 'ppt': { // sur papier : points de la manche d'un joueur
      const p = num(a.p, -1);
      if (!free || online() || ph !== 'score' || !inRound(p)) return;
      g.pts[p] = Math.min(999, Math.max(0, num(a.v)));
      break;
    }
    case 'pok':
      if (!free || online() || ph !== 'score') return;
      finishPaper();
      break;
    case 'next':
      if (!host || ph !== 'done') return;
      nextRound();
      break;
    default: return;
  }
  commit();
}

// Une action venant de l'interface : sur le même écran ou chez l'hôte elle s'applique, chez un invité elle part à l'hôte.
function act(a) {
  if (isClient()) { try { NET.conn.send({t: 'act', a}); } catch (e) {} }
  else apply(a, online() ? me() : null);
}

// Enregistre, envoie l'état à tous les invités, redessine, relance le minuteur de la phase.
function commit() {
  clearTimeout(soonT); soonT = 0;
  save();
  if (NET.role === 'host') for (const [c, i] of NET.conns) if (c.open) c.send({t: 'state', s: viewFor(i)});
  render();
  armTimer();
}
function commitSoon() { if (!soonT) soonT = setTimeout(commit, 250); }

// Copie de l'état pour un invité. Pendant l'écriture : seulement ses propres réponses, et le nombre de cases remplies des autres.
// Pendant la roue, la lettre (et sa place dans les lettres sorties) reste cachée. Tout est révélé à la correction.
function viewFor(i) {
  const s = JSON.parse(JSON.stringify(S));
  const g = s.g;
  if (g) {
    g.left = S.g.end ? Math.max(0, S.g.end - Date.now()) : -1;
    delete g.end; delete g.pts;
    if (['spin', 'write', 'stop'].includes(g.phase)) {
      g.filled = {};
      for (const j of g.ps) g.filled[j] = filledOf(j);
      g.answers = S.g.answers[i] ? {[i]: JSON.parse(JSON.stringify(S.g.answers[i]))} : {};
      g.votes = {}; g.forced = {};
      if (g.phase === 'spin') { g.letter = ''; s.used = s.used.slice(0, -1); }
    }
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

// salle en cours de création ou de connexion (1 : module en chargement) : un double clic n'en ouvre pas une deuxième
let tryPeer = null;
const trying = () => !!tryPeer && (tryPeer === 1 || !tryPeer.destroyed) && !online();

async function createRoom() {
  const name = cleanName($('oname').value);
  if (!name) { status('st.name'); $('oname').focus(); return; }
  if (trying()) return;
  tryPeer = 1;
  remember(name);
  status('st.creating', {}, true);
  try { await loadPeer(); } catch (e) { tryPeer = null; status('st.lib'); return; }
  const code = genCode();
  const peer = tryPeer = new Peer(PREFIX + code);
  peer.on('open', () => {
    NET = {role: 'host', peer, code, me: 0, conns: new Map()};
    CHAT = []; unread = 0;
    const keep = S.settings;
    clearTimeout(hostT);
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
      if (NET.conns.has(conn)) return; // un seul « hello » par connexion : sinon, des joueurs fantômes sans connexion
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
        } else if (S.screen === 'play' && inRound(i) && !same) return refuse('seat'); // pendant sa manche, sa place (et ses réponses) ne se reprend que depuis son appareil
        S.players[i].off = false; // retour d'un joueur déconnecté : il retrouve son score, et ses réponses s'il revient pendant sa manche
        conn.back = true;
      } else {
        if (S.players.length >= 10) return refuse('full');
        S.players.push({name, score: 0}); // en cours de manche, il regarde et joue à partir de la suivante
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
      // en partie : ses réponses déjà envoyées comptent, il ne vote plus (les seuils se calculent sans lui)
      S.players[i].off = true;
      jr('sys', 'off', {p: i});
    }
    commit();
    if (gone) sysChat('left', gone);
  };
  conn.on('close', drop);
  conn.on('error', drop);
}

/* ---------- un invité ne fait pas confiance à ce que l'hôte envoie ----------
   Tout est revérifié (types, bornes, lettres A-Z, numéros de joueurs, catégories) avant affichage :
   un hôte au jeu modifié ne peut ni injecter de code ni faire planter la page des invités. */
const num = (v, d = 0) => Number.isFinite(+v) ? Math.trunc(+v) : d;
const str = (v, n) => String(v ?? '').slice(0, n);
const code = (v, n = 12) => str(v, n).replace(/[^a-z]/g, '');
const clamp = (v, a, b, d = a) => { const x = num(v, d); return Math.min(b, Math.max(a, x)); };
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
// valeurs d'une entrée de journal : nombres, textes courts (affichés échappés ; « a » : les réponses d'un joueur), listes de nombres ou de paires
function cleanVars(v) {
  const o = {};
  if (!v || typeof v !== 'object') return o;
  for (const [k, x] of Object.entries(v).slice(0, 12)) {
    if (!/^[a-z]{1,6}$/.test(k)) continue;
    if (typeof x === 'number') o[k] = num(x);
    else if (typeof x === 'string') o[k] = str(x, k === 'a' ? 400 : 60);
    else if (Array.isArray(x)) o[k] = x.slice(0, 10).map(y => Array.isArray(y) ? [num(y[0], -1), num(y[1])] : num(y, -1));
  }
  return o;
}
function cleanState(s) {
  if (!s || typeof s !== 'object' || !Array.isArray(s.players)) return null;
  const players = s.players.slice(0, 10).map(p => ({name: cleanName(p && p.name) || '?', score: num(p && p.score), off: !!(p && p.off)}));
  if (!players.length) return null;
  const pi = v => { const i = num(v, -1); return i >= 0 && i < players.length ? i : -1; };
  const pis = a => Array.isArray(a) ? [...new Set(a.slice(0, 10).map(pi).filter(i => i >= 0))] : [];
  const obj = o => o && typeof o === 'object' && !Array.isArray(o) ? o : {};
  const set = obj(s.settings);
  const settings = {
    cats: [...new Set((Array.isArray(set.cats) ? set.cats : []).slice(0, 10).map(String))].filter(id => !id.startsWith('c:') && isCat(id)),
    custom: [...new Set((Array.isArray(set.custom) ? set.custom : []).slice(0, 3).map(cleanCat).filter(Boolean))],
    time: TIMES.includes(+set.time) ? +set.time : 120, rounds: clamp(set.rounds, 3, 10, 5), hard: !!set.hard, alone: !!set.alone};
  const screen = ['setup', 'play', 'end'].includes(s.screen) ? s.screen : 'setup';
  const used = Array.isArray(s.used) ? [...new Set(s.used.slice(0, 26).map(String).filter(x => /^[A-Z]$/.test(x)))] : [];
  let g = null;
  if (s.g && typeof s.g === 'object') {
    const G = s.g, phase = PHASES.includes(G.phase) ? G.phase : null;
    const cats = [...new Set((Array.isArray(G.cats) ? G.cats : []).slice(0, 10).map(String))].filter(isCat);
    const ps = pis(G.ps), letter = /^[A-Z]$/.test(G.letter) ? G.letter : '';
    if (phase && phase !== 'score' && cats.length && ps.length && (letter || phase === 'spin')) {
      // par joueur de la manche, puis par catégorie de la manche
      const perP = (o, f) => { const r = {}; for (const [k, v] of Object.entries(obj(o))) { const i = pi(k); if (i >= 0 && ps.includes(i)) r[i] = f(v); } return r; };
      const perC = (o, f) => { const r = {}; o = obj(o); for (const c of cats) if (Object.prototype.hasOwnProperty.call(o, c)) { const x = f(o[c]); if (x !== undefined) r[c] = x; } return r; };
      const nums = o => { const r = {}; for (const [k, v] of Object.entries(obj(o))) { const i = pi(k); if (i >= 0) r[i] = num(v); } return r; };
      const filled = nums(G.filled);
      for (const k in filled) filled[k] = Math.min(Math.max(0, filled[k]), cats.length);
      g = {letter, cats, ps, phase, left: Math.min(num(G.left, -1), 3600000), dur: clamp(G.dur, 0, 600000), stopBy: pi(G.stopBy),
        answers: perP(G.answers, o => perC(o, v => typeof v === 'string' && cleanText(v) ? cleanText(v) : undefined)),
        votes: perP(G.votes, o => perC(o, v => Array.isArray(v) ? pis(v) : undefined)),
        forced: perP(G.forced, o => perC(o, v => v === true || v === false ? v : undefined)),
        filled, reviewCat: clamp(G.reviewCat, 0, cats.length - 1), live: Array.isArray(G.live) ? pis(G.live) : null,
        delta: nums(G.delta), pts: {}};
      if (g.left < -1) g.left = -1;
    }
  }
  if (screen === 'play' && !g) return null;
  const journal = (Array.isArray(s.journal) ? s.journal : []).slice(-800)
    .map(e => e && typeof e === 'object' ? {r: num(e.r), k: code(e.k, 10), m: code(e.m), v: cleanVars(e.v), at: num(e.at)} : null).filter(e => e && e.m);
  return {screen, online: true, wl: s.wl === 'en' ? 'en' : 'fr', gid: num(s.gid), players, settings,
    round: clamp(s.round, 0, 1000), used, g, journal};
}

async function joinRoom(codeArg) {
  const name = cleanName($('oname').value);
  const rc = String(codeArg || $('ocode').value).trim().toUpperCase();
  if (!name) { status('st.name'); $('oname').focus(); return; }
  if (!/^[A-Z0-9]{5}$/.test(rc)) { status('st.code5'); $('ocode').focus(); return; }
  if (trying()) return;
  tryPeer = 1;
  remember(name);
  status('st.connecting', {code: rc}, true);
  try { await loadPeer(); } catch (e) { tryPeer = null; status('st.lib'); return; }
  const peer = tryPeer = new Peer();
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
        if (!welcomed) { welcomed = true; clearTimeout(timer); clearTimeout(hostT); NET = {role: 'client', peer, conn, code: rc, me}; status(''); }
        NET.me = me;
      } else if (m.t === 'state' && welcomed) {
        const s = cleanState(m.s);
        if (s) {
          S = s;
          // le chrono repart de ce que l'hôte annonce : on ne dépend pas de l'heure des appareils
          CL.end = s.g && s.g.left >= 0 ? Date.now() + s.g.left : 0;
          render();
        }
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
let CHAT = [], unread = 0, chatOpen = false, peekT = 0, wasWriting = false;
const myName = () => (S.players[me()] || {}).name;
// un message est en cours d'écriture
const typing = () => document.activeElement === $('chatInput') || !!$('chatInput').value.trim();

// Pendant l'écriture, un message qui contient une de ses propres réponses est masqué pour tout le monde.
function hasSecret(i, text) {
  const g = S.g;
  if (S.screen !== 'play' || !g || !['spin', 'write', 'stop'].includes(g.phase)) return false;
  const m = BAC.base(text).replace(/[^\p{L}\p{N}]/gu, '');
  return Object.values(g.answers[i] || {}).some(a => { const k = BAC.key(a); return k.length >= 3 && m.includes(k); });
}
function broadcastChat(m) {
  for (const [c] of NET.conns) if (c.open) c.send({t: 'chat', m});
  pushChat(m);
}
function hostChat(i, text) {
  const tx = String(text || '').replace(/\s+/g, ' ').trim().slice(0, 200);
  if (!tx || !S.players[i]) return;
  broadcastChat(hasSecret(i, tx) ? {from: S.players[i].name, masked: true, text: '', at: Date.now()} : {from: S.players[i].name, text: tx, at: Date.now()});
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
  clearTimeout(hostT); clearTimeout(soonT); soonT = 0; CL.end = 0;
  pend.forEach(clearTimeout); pend.clear();
  S = freshWithNames();
  tab = 'online';
  render();
}

// clé aléatoire de cet appareil (gardée dans le navigateur) : elle seule permet de reprendre sa place pendant une manche
function devKey() {
  let k = '';
  try { k = localStorage.getItem('bac.key') || ''; } catch (e) {}
  if (!/^[a-z0-9]{16,64}$/.test(k)) {
    k = Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, '0')).join('');
    try { localStorage.setItem('bac.key', k); } catch (e) {}
  }
  return k;
}
function remember(name) { try { localStorage.setItem('bac.me', name); } catch (e) {} }
function freshWithNames() {
  const s = fresh();
  try { (JSON.parse(localStorage.getItem('bac.names')) || []).slice(0, 10).forEach(name => { name = cleanName(name); if (name) s.players.push({name, score: 0}); }); } catch (e) {}
  return s;
}

/* ---------- saisie des réponses : envoyée une demi-seconde après la dernière touche, et en quittant la case ---------- */
function sendFill(k) {
  const g = S.g, inp = $('a' + k);
  if (!g || !inp || !g.cats[k]) return;
  const c = g.cats[k], v = inp.value;
  if (sent[c] === v) return;
  sent[c] = v;
  act({k: 'fill', cat: c, text: v});
}
function queueFill(k, now) {
  clearTimeout(pend.get(k));
  pend.delete(k);
  if (now) sendFill(k);
  else pend.set(k, setTimeout(() => { pend.delete(k); sendFill(k); }, 500));
}
function flushFills() {
  const ks = [...pend.keys()];
  pend.forEach(clearTimeout); pend.clear();
  for (const k of ks) sendFill(k);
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

function addCustom() {
  const x = cleanCat($('cname').value), set = S.settings;
  $('cerr').textContent = '';
  if (!x || isClient()) return;
  const low = x.toLowerCase();
  if (set.custom.length >= 3) { $('cerr').textContent = t('e.custom3'); return; }
  if (catCount() >= 10) { $('cerr').textContent = t('e.cats10'); return; }
  if (set.custom.some(c => c.toLowerCase() === low) || CATS.some(c => set.cats.includes(c.id) && [c.fr, c.en].some(n => n.toLowerCase() === low))) { $('cerr').textContent = t('e.catTaken'); return; }
  set.custom.push(x);
  $('cname').value = '';
  commit();
  if (!$('cname').closest('[hidden]')) $('cname').focus();
}

function switchLang() {
  I18N.set(I18N.other);
  if (lastStatus) status(...lastStatus);
  $('perr').textContent = ''; $('cerr').textContent = '';
  catsKey = ''; paperKey = '';
  if (!online()) sheetKey = ''; // sur papier, les catégories suivent la langue de l'affichage
  // l'hôte, dans le salon : les catégories de la partie suivront sa nouvelle langue
  if (NET.role === 'host' && S.screen === 'setup') { S.wl = I18N.lang; commit(); }
  else render();
  renderChat();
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
$('catList').addEventListener('change', e => {
  const b = e.target.closest('input[data-id]'); if (!b || isClient()) return;
  const set = S.settings, id = b.dataset.id;
  set.cats = set.cats.filter(x => x !== id);
  if (b.checked && catCount() < 10) set.cats.push(id);
  commit();
});
$('catList').addEventListener('click', e => {
  const b = e.target.closest('[data-rmc]'); if (!b || isClient()) return;
  S.settings.custom.splice(+b.dataset.rmc, 1); commit();
});
$('cadd').addEventListener('click', addCustom);
$('cname').addEventListener('keydown', e => { if (e.key === 'Enter') addCustom(); });
$('time').addEventListener('change', e => { S.settings.time = +e.target.value; commit(); });
$('rounds').addEventListener('change', e => { S.settings.rounds = +e.target.value; commit(); });
$('hard').addEventListener('change', e => { S.settings.hard = e.target.checked; commit(); });
$('alone').addEventListener('change', e => { S.settings.alone = e.target.checked; commit(); });
$('start').addEventListener('click', () => {
  if (isClient() || S.players.length < 2 || catCount() < 5 || catCount() > 10) return;
  audio(); startGame(); commit();
});

// la feuille : saisie, Entrée = case suivante
$('lines').addEventListener('input', e => {
  const i = e.target.closest('input[data-k]'); if (!i) return;
  queueFill(+i.dataset.k);
  markBad(); renderStop();
});
$('lines').addEventListener('focusout', e => { const i = e.target.closest('input[data-k]'); if (i) queueFill(+i.dataset.k, true); });
$('lines').addEventListener('keydown', e => {
  const i = e.target.closest('input[data-k]'); if (!i || e.key !== 'Enter' || e.isComposing) return;
  e.preventDefault();
  const next = $('a' + (+i.dataset.k + 1));
  if (next) next.focus(); else i.blur();
});
$('stopBtn').addEventListener('click', () => { flushFills(); act({k: 'stop'}); });
$('haltBtn').addEventListener('click', () => act({k: 'halt'}));
$('prevBtn').addEventListener('click', () => act({k: 'prevCat'}));
$('nextBtn').addEventListener('click', () => {
  const ph = S.g && S.g.phase;
  act({k: ph === 'review' ? 'nextCat' : ph === 'score' ? 'pok' : 'next'});
});
$('rvList').addEventListener('click', e => {
  const g = S.g; if (!g || g.phase !== 'review') return;
  const c = g.cats[g.reviewCat];
  const v = e.target.closest('[data-v]');
  if (v) return act({k: 'vote', p: +v.dataset.v, cat: c, no: v.getAttribute('aria-pressed') !== 'true'});
  const f = e.target.closest('[data-f]');
  if (f) act({k: 'force', p: +f.dataset.p, cat: c, ok: f.getAttribute('aria-pressed') === 'true' ? null : f.dataset.f === '1'});
});
$('paperList').addEventListener('click', e => {
  const b = e.target.closest('[data-add]'); if (!b) return;
  const p = +b.dataset.p, x = +b.dataset.add;
  act({k: 'ppt', p, v: x ? (S.g.pts[p] || 0) + x : 0});
});
$('paperList').addEventListener('input', e => {
  const i = e.target.closest('input[data-p]'); if (i) act({k: 'ppt', p: +i.dataset.p, v: +i.value || 0});
});
// en quittant la case, elle affiche la valeur retenue (« -7 » ou « 1234 » deviennent 0 ou 999)
$('paperList').addEventListener('focusout', e => {
  const i = e.target.closest('input[data-p]'); if (i && S.g && S.g.pts) i.value = S.g.pts[+i.dataset.p] || 0;
});
$('soundBtn').addEventListener('click', () => {
  soundOn = !soundOn;
  try { localStorage.setItem('bac.sound', soundOn ? '1' : '0'); } catch (e) {}
  if (soundOn) { audio(); sound('beep'); }
  render();
});
// le son se prépare au premier geste
document.addEventListener('pointerdown', audio, {passive: true});
document.addEventListener('keydown', audio);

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
  if (e.key === 'Escape') { $('confirm').hidden = true; $('notice').hidden = true; $('journal').hidden = true; if (chatOpen) toggleChat(false); }
});

/* ---------- démarrage ---------- */
I18N.apply();
if (innerWidth >= 820) $('rulesBox').open = true;

let saved = null;
try { saved = JSON.parse(localStorage.getItem('bac.state')); } catch (e) {}
// partie sur papier reprise telle quelle (le chrono a continué de tourner pendant que la page était fermée)
S = saved && saved.screen && Array.isArray(saved.players) && saved.settings && Array.isArray(saved.settings.cats) && !saved.online ? saved : freshWithNames();
if (S.screen === 'play' && !(S.g && PHASES.includes(S.g.phase))) { S.screen = 'setup'; S.g = null; }
if (S.screen === 'play' && S.g.phase === 'spin') S.g.end = Date.now() + SPIN;
if (!Array.isArray(S.journal)) S.journal = [];
if (!Array.isArray(S.used)) S.used = [];
S.settings = {...defSettings(), ...S.settings};
S.settings.cats = (Array.isArray(S.settings.cats) ? S.settings.cats : []).filter(id => CATS.some(c => c.id === id));
S.settings.custom = (Array.isArray(S.settings.custom) ? S.settings.custom : []).map(cleanCat).filter(Boolean).slice(0, 3);
try { $('oname').value = localStorage.getItem('bac.me') || ''; } catch (e) {}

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
// une sauvegarde abîmée (autre version, modifiée à la main) ne bloque pas la page : on repart de zéro
try { render(); armTimer(); } catch (e) {
  try { localStorage.removeItem('bac.state'); } catch (e2) {}
  S = freshWithNames(); lastScreen = null; render();
}
setInterval(tick, 100);
if (invite && !$('oname').value) $('oname').focus();
}
