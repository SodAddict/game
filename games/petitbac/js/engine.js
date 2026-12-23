/* Règles du Petit Bac : lettre tirée, comparaison des réponses, contestations et points.
   Sans page ni réseau (testable dans node). Une manche g : {letter, cats, ps (joueurs de la manche),
   answers[i][cat] (texte), votes[i][cat] (numéros des joueurs qui contestent), forced[i][cat] (true / false : décision de l'hôte)}. */
(function (root) {
  const ALL = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ', HARD = 'KQWXYZ';
  // articles retirés au début d'une réponse (français et anglais)
  const ART = /^(?:(?:le|la|les|un|une|des|the|an|a) +|l')/;

  // minuscules, sans accents ni ponctuation : des mots séparés par une espace (l'apostrophe est gardée pour « l' »).
  // Les lettres d'autres alphabets restent (« Москва » ne commence par aucune lettre A-Z, au lieu de disparaître).
  function base(s) {
    return String(s ?? '').replace(/œ/gi, 'oe').replace(/æ/gi, 'ae').replace(/ß/g, 'ss').replace(/[’‘`´ʼ]/g, "'")
      .normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase()
      .replace(/[łŀ]/g, 'l').replace(/ø/g, 'o').replace(/[đð]/g, 'd').replace(/þ/g, 'th').replace(/ı/g, 'i').replace(/ħ/g, 'h')
      .replace(/[^\p{L}\p{N}']+/gu, ' ').replace(/ *' */g, "'").replace(/^'+|'+$/g, '').trim();
  }
  // sans l'article du début (« La » toute seule reste « la »), apostrophes changées en espaces
  function strip(s) {
    let b = base(s);
    const c = b.replace(ART, '');
    if (/[\p{L}\p{N}]/u.test(c)) b = c;
    return b.replace(/'/g, ' ').replace(/ +/g, ' ').trim();
  }
  // lettre de départ d'une réponse (après l'article), '' si elle ne commence pas par une lettre
  const initial = s => { const c = strip(s)[0] || ''; return /[a-z]/.test(c) ? c.toUpperCase() : ''; };
  const fits = (s, L) => !!L && initial(s) === L;
  // forme comparée pour les doublons : sans espaces ni tirets, sans s ou x final (« L'Éléphant » = « elephants »)
  const key = s => strip(s).split(' ').map(w => w.length > 3 ? w.replace(/[sx]$/, '') : w).join('');

  // hasard sûr (crypto) : entier de 0 à n - 1, sans biais
  function rint(n) {
    const c = root.crypto || globalThis.crypto, a = new Uint32Array(1), lim = Math.floor(2 ** 32 / n) * n;
    do c.getRandomValues(a); while (a[0] >= lim);
    return a[0] % n;
  }
  // une lettre jamais tirée dans la partie (K, Q, W, X, Y, Z seulement si hard) ; tout est permis à nouveau si tout est sorti
  function pick(used, hard, rnd = rint) {
    const pool = [...ALL].filter(c => hard || !HARD.includes(c));
    const free = pool.filter(c => !used.includes(c));
    const list = free.length ? free : pool;
    return list[rnd(list.length)];
  }

  // refusée si plus de la moitié des autres joueurs connectés la contestent
  const refused = (n, others) => others > 0 && n * 2 > others;
  const filled = (ans, cats) => cats.every(c => String((ans || {})[c] || '').trim());

  /* Correction d'une manche. live : joueurs connectés de la manche (seuls leurs votes comptent) ; alone : réglage « seul à répondre ».
     res[i][cat] = {t, st, f, n, pts, dup} : st = ok | empty | letter (mauvaise lettre) | vote (contestée) | no (refusée par l'hôte),
     f = décision de l'hôte (true, false ou null), n = contestations, dup = groupe de doublons (-1 si aucun) ; tot[i] = points. */
  function judge(g, live, alone) {
    const res = {}, tot = {}, get = (o, i, c) => ((o || {})[i] || {})[c];
    for (const i of g.ps) { res[i] = {}; tot[i] = 0; }
    for (const c of g.cats) {
      const ok = [];
      for (const i of g.ps) {
        const t = String(get(g.answers, i, c) || '').trim(), f = get(g.forced, i, c);
        const n = (get(g.votes, i, c) || []).filter(v => v !== i && live.includes(v)).length;
        let st = !t ? 'empty' : !fits(t, g.letter) ? 'letter' : refused(n, live.filter(v => v !== i).length) ? 'vote' : 'ok';
        if (t && f === true) st = 'ok';
        else if (t && f === false) st = 'no';
        res[i][c] = {t, st, f: f === true || f === false ? f : null, n, pts: 0, dup: -1};
        if (st === 'ok') ok.push(i);
      }
      const groups = new Map();
      for (const i of ok) { const k = key(res[i][c].t); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(i); }
      let d = 0;
      for (const list of groups.values()) {
        const dup = list.length > 1 ? d++ : -1;
        for (const i of list) {
          const r = res[i][c];
          r.dup = dup;
          r.pts = dup >= 0 ? 5 : alone && ok.length === 1 ? 15 : 10;
          tot[i] += r.pts;
        }
      }
    }
    return {res, tot};
  }

  root.BAC = {ALL, HARD, base, strip, initial, fits, key, rint, pick, refused, filled, judge};
})(typeof window !== 'undefined' ? window : globalThis);
