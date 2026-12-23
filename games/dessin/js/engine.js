/* Dessine et devine : les règles sans la page (comparaison des propositions, points, indices, vérification des traits).
   Aucun accès au DOM : le fichier se charge aussi dans node pour les tests. */
(function (root) {
const X = 1000, Y = 750;                 // zone logique du dessin (4:3), la même sur tous les appareils
const SIZES = [4, 10, 24];               // les trois tailles du crayon
// palette : la feuille est toujours claire (le dessin est le même pour tous, quel que soit le thème de chacun)
const COLORS = {ink: '#1c2e6e', black: '#1b1b1b', red: '#d62839', blue: '#2f6fd6', green: '#2e8b3e', brown: '#8a5a2b', hl: '#ffd426', eraser: '#000'};
const MAX_STROKES = 500, MAX_PTS = 40000; // plafonds par manche (cumulés : annuler ne rend rien)
const MAX_BATCH = 200;                   // points par paquet envoyé
const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

/* ---------- les propositions ---------- */
// minuscules, sans accents, ligatures dépliées, apostrophes droites
const base = s => String(s ?? '').toLowerCase().replace(/œ/g, 'oe').replace(/æ/g, 'ae').replace(/[’‘`´]/g, "'")
  .normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const ARTICLES = /^(?:(?:le|la|les|un|une|des|du|the|a|an)\s+|l'\s*|d'\s*)/;
// forme comparée : sans article au début, sans espaces ni tirets, sans s ou x final (comme au Petit Bac)
function norm(s) {
  let v = base(s).replace(/\s+/g, ' ').trim().replace(ARTICLES, '').replace(/[^a-z0-9]/g, '');
  if (v.length > 3) v = v.replace(/[sx]$/, '');
  return v;
}
// lettres seules (pour repérer le mot caché dans un message)
const letters = s => base(s).replace(/[^a-z0-9]/g, '');
// à une lettre près : une en plus, une en moins, une changée, ou deux voisines inversées
function near(a, b) {
  if (a === b || Math.abs(a.length - b.length) > 1) return false;
  if (a.length === b.length) {
    const d = [];
    for (let i = 0; i < a.length && d.length < 3; i++) if (a[i] !== b[i]) d.push(i);
    return d.length === 1 || (d.length === 2 && d[1] === d[0] + 1 && a[d[0]] === b[d[1]] && a[d[1]] === b[d[0]]);
  }
  const [s, l] = a.length < b.length ? [a, b] : [b, a];
  let i = 0;
  while (i < s.length && s[i] === l[i]) i++;
  return s.slice(i) === l.slice(i + 1);
}
// 'ok' : trouvé ; 'close' : presque ; 'no' : raté
function judge(guess, word) {
  const g = norm(guess), w = norm(word);
  if (!g || !w) return 'no';
  if (g === w) return 'ok';
  return w.length >= 3 && near(g, w) ? 'close' : 'no';
}

/* ---------- les points ---------- */
const round5 = v => Math.round(v / 5) * 5;
// celui qui trouve : de 100 à 30 selon le temps restant, +20 pour le premier
function findPts(left, dur, first) {
  const f = dur > 0 ? Math.min(1, Math.max(0, left / dur)) : 0;
  return round5(30 + 70 * f) + (first ? 20 : 0);
}
// le dessinateur : +20 par joueur qui a trouvé, +30 si tout le monde a trouvé
const drawerPts = (n, all) => 20 * n + (all && n > 0 ? 30 : 0);

/* ---------- le mot en tirets et les indices ---------- */
const isLetter = c => /[\p{L}\p{N}]/u.test(c);
// une lettre en capitale (ß, ligatures : gardées telles quelles, pour que le masque garde la longueur du mot)
const up = c => { const u = c.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase(); return [...u].length === 1 ? u : c; };
const letterCount = w => [...String(w)].filter(isLetter).length;
// '*' : lettre cachée ; les espaces, tirets et apostrophes restent visibles
const maskOf = (w, shown) => [...String(w)].map((c, i) => isLetter(c) ? (shown.includes(i) ? up(c) : '*') : c).join('');
// au plus 2 indices, et il reste toujours au moins 2 lettres à trouver
const maxHints = w => Math.max(0, Math.min(2, letterCount(w) - 2));
// nombre de lettres à montrer : une à la moitié du temps, une autre aux trois quarts
function hintTarget(left, dur, w) {
  let k = 0;
  if (left <= dur / 2) k++;
  if (left <= dur / 4) k++;
  return Math.min(k, maxHints(w));
}
// une lettre encore cachée au hasard (rnd : nombre dans [0, 1[), -1 s'il n'y en a plus
function pickHint(w, shown, rnd) {
  const ch = [...String(w)], free = [];
  ch.forEach((c, i) => { if (isLetter(c) && !shown.includes(i)) free.push(i); });
  return free.length ? free[Math.min(free.length - 1, Math.floor(rnd() * free.length))] : -1;
}

/* ---------- les traits ----------
   Un trait : {id, col, w, p: [x, y, x, y, ...]} en coordonnées logiques entières.
   ink : l'encre d'une manche chez l'hôte ({strokes, s : traits commencés, n : points reçus, open : trait en cours}). */
const isInt = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;
function cleanPts(p) {
  if (!Array.isArray(p) || !p.length || p.length % 2 || p.length > 2 * MAX_BATCH) return null;
  for (let i = 0; i < p.length; i += 2) if (!isInt(p[i], 0, X) || !isInt(p[i + 1], 0, Y)) return null;
  return p.slice();
}
const newInk = () => ({strokes: [], s: 0, n: 0, open: null});
// Vérifie un message du dessinateur et l'applique à l'encre. Renvoie le message propre à relayer, ou null (refusé).
// L'hôte vérifie avant que l'envoyeur est bien le dessinateur et que la manche est en phase de dessin.
function inkStep(ink, m) {
  if (!m || typeof m !== 'object') return null;
  const last = ink.strokes[ink.strokes.length - 1];
  switch (m.op) {
    case 'begin':
      if (!isInt(m.id, 0, 1e9) || typeof m.col !== 'string' || !has(COLORS, m.col) || !SIZES.includes(m.w)) return null;
      if (ink.s >= MAX_STROKES || ink.strokes.some(s => s.id === m.id)) return null;
      ink.s++;
      ink.strokes.push({id: m.id, col: m.col, w: m.w, p: []});
      ink.open = m.id;
      return {op: 'begin', id: m.id, col: m.col, w: m.w};
    case 'pts': {
      if (ink.open == null || m.id !== ink.open || !last || last.id !== m.id) return null;
      const p = cleanPts(m.p);
      if (!p || ink.n + p.length / 2 > MAX_PTS) return null;
      ink.n += p.length / 2;
      for (const v of p) last.p.push(v);
      return {op: 'pts', id: m.id, p};
    }
    case 'end':
      if (ink.open == null || m.id !== ink.open) return null;
      ink.open = null;
      return {op: 'end', id: m.id};
    case 'undo':
      if (!ink.strokes.length) return null;
      ink.strokes.pop(); ink.open = null;
      return {op: 'undo'};
    case 'clear':
      if (!ink.strokes.length) return null;
      ink.strokes = []; ink.open = null;
      return {op: 'clear'};
  }
  return null;
}
// Un message reçu de l'hôte, vérifié sans état (types et bornes) : un invité ne fait pas confiance à l'hôte.
function cleanInk(m) {
  if (!m || typeof m !== 'object') return null;
  if (m.op === 'begin') return isInt(m.id, 0, 1e9) && typeof m.col === 'string' && has(COLORS, m.col) && SIZES.includes(m.w) ? {op: 'begin', id: m.id, col: m.col, w: m.w} : null;
  if (m.op === 'pts') { const p = isInt(m.id, 0, 1e9) && cleanPts(m.p); return p ? {op: 'pts', id: m.id, p} : null; }
  if (m.op === 'end') return isInt(m.id, 0, 1e9) ? {op: 'end', id: m.id} : null;
  if (m.op === 'undo' || m.op === 'clear') return {op: m.op};
  return null;
}
// Un dessin complet (op: 'all'), revérifié trait par trait avec les mêmes plafonds.
function cleanAll(list) {
  const ink = newInk();
  for (const s of Array.isArray(list) ? list.slice(0, MAX_STROKES) : []) {
    if (!s || !inkStep(ink, {op: 'begin', id: s.id, col: s.col, w: s.w})) continue;
    const p = Array.isArray(s.p) ? s.p : [];
    for (let i = 0; i < p.length; i += 2 * MAX_BATCH) inkStep(ink, {op: 'pts', id: s.id, p: p.slice(i, i + 2 * MAX_BATCH)});
    ink.open = null;
  }
  return ink;
}

root.DG = {X, Y, SIZES, COLORS, MAX_STROKES, MAX_PTS, MAX_BATCH, norm, letters, near, judge, round5, findPts, drawerPts,
  isLetter, letterCount, maskOf, maxHints, hintTarget, pickHint, newInk, inkStep, cleanInk, cleanAll};
})(typeof window !== 'undefined' ? window : globalThis);
