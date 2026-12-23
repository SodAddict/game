/* Règles du Yams et adversaire ordinateur.
   Dés : tableau de 5 valeurs de 1 à 6 (0 = pas encore lancé).
   Feuille : {ones: null|n, ..., chance: null|n, extra: n} ; seules les cases de la partie y figurent
   (les 13 en feuille complète, les 7 du bas en express). extra : les Yams en plus (+50 chacun). */
(function (root) {
  const CATS = ['ones', 'twos', 'threes', 'fours', 'fives', 'sixes', 'three', 'four', 'full', 'small', 'large', 'yams', 'chance'];
  const UPPER = CATS.slice(0, 6), LOWER = CATS.slice(6);
  const FACE = {ones: 1, twos: 2, threes: 3, fours: 4, fives: 5, sixes: 6};
  const BONUS = 35, BONUS_AT = 63, EXTRA = 50;

  const okDice = d => Array.isArray(d) && d.length === 5 && d.every(v => v >= 1 && v <= 6);
  function counts(d) { const c = [0, 0, 0, 0, 0, 0, 0]; for (const v of d) c[v]++; return c; }
  // plus longue suite de valeurs présentes (un Yams n'en fait qu'une de 1)
  function run(c) { let best = 0, n = 0; for (let v = 1; v <= 6; v++) { n = c[v] ? n + 1 : 0; if (n > best) best = n; } return best; }

  function scoreOf(cat, d) {
    if (!okDice(d)) return 0;
    const c = counts(d), sum = d.reduce((a, b) => a + b, 0), max = Math.max(...c);
    if (FACE[cat]) return c[FACE[cat]] * FACE[cat];
    switch (cat) {
      case 'three': return max >= 3 ? sum : 0;
      case 'four': return max >= 4 ? sum : 0;
      case 'full': return max === 5 || (c.includes(3) && c.includes(2)) ? 25 : 0; // un Yams compte comme full
      case 'small': return run(c) >= 4 ? 30 : 0;
      case 'large': return run(c) >= 5 ? 40 : 0;
      case 'yams': return max === 5 ? 50 : 0;
      case 'chance': return sum;
    }
    return 0;
  }
  const isYams = d => okDice(d) && d.every(v => v === d[0]);

  const newSheet = len => { const s = {}; for (const k of len === 'express' ? LOWER : CATS) s[k] = null; s.extra = 0; return s; };
  const catsOf = sheet => CATS.filter(k => k in sheet);
  const empties = sheet => catsOf(sheet).filter(k => sheet[k] == null);
  const upperSum = sheet => UPPER.reduce((a, k) => a + (sheet[k] || 0), 0);
  const hasUpper = sheet => 'ones' in sheet;
  const bonusOf = sheet => hasUpper(sheet) && upperSum(sheet) >= BONUS_AT ? BONUS : 0;
  const total = sheet => catsOf(sheet).reduce((a, k) => a + (sheet[k] || 0), 0) + bonusOf(sheet) + (sheet.extra || 0);
  // scores possibles pour chaque case vide
  function possible(sheet, d) { const o = {}; for (const k of empties(sheet)) o[k] = scoreOf(k, d); return o; }
  // inscrit les dés dans une case ; extraOn : réglage « Yams en plus »
  function write(sheet, cat, d, extraOn) {
    const n = scoreOf(cat, d);
    const x = extraOn && sheet.yams === 50 && isYams(d) ? EXTRA : 0;
    sheet[cat] = n; sheet.extra = (sheet.extra || 0) + x;
    return {n, x};
  }

  // un dé tiré au hasard (crypto, sans biais : on rejette 252 à 255)
  const buf = new Uint8Array(1);
  function die() {
    const c = root.crypto;
    if (!c || !c.getRandomValues) return 1 + Math.floor(Math.random() * 6);
    do c.getRandomValues(buf); while (buf[0] >= 252);
    return 1 + buf[0] % 6;
  }

  /* ---------- l'ordinateur ----------
     Les 252 tirages possibles de 5 dés (sans ordre), les 462 façons de garder 0 à 5 dés,
     et pour chacune la loi des tirages obtenus après avoir relancé le reste. */
  let T = null;
  const keyOf = c => c.slice(1).join('');
  function tables() {
    if (T) return T;
    const hands = [], index = {}, kept = {};
    const fact = [1, 1, 2, 6, 24, 120];
    // multisets de taille n (vecteurs de comptes 1..6), avec leur probabilité au tirage
    function multis(n) {
      const out = [];
      (function rec(v, left, c) {
        if (v === 7) { if (!left) { let p = fact[n]; for (let k = 1; k <= 6; k++) p /= fact[c[k]]; out.push([c.slice(), p / 6 ** n]); } return; }
        for (let k = 0; k <= left; k++) { c[v] = k; rec(v + 1, left - k, c); }
        c[v] = 0;
      })(1, n, [0, 0, 0, 0, 0, 0, 0]);
      return out;
    }
    for (const [c] of multis(5)) {
      const d = []; for (let v = 1; v <= 6; v++) for (let k = 0; k < c[v]; k++) d.push(v);
      index[keyOf(c)] = hands.length;
      hands.push({d, c, sc: CATS.map(k => scoreOf(k, d)), y: isYams(d)});
    }
    const rolls = [0, 1, 2, 3, 4, 5].map(multis);
    for (let n = 0; n <= 5; n++) for (const [k] of multis(n)) {
      kept[keyOf(k)] = rolls[5 - n].map(([r, p]) => [index[keyOf(k.map((x, v) => x + r[v]))], p]);
    }
    // pour chaque tirage, ses façons de garder (32 masques, regroupés quand ils gardent les mêmes valeurs)
    for (const h of hands) {
      const seen = {};
      h.keeps = [];
      for (let m = 0; m < 32; m++) {
        const c = [0, 0, 0, 0, 0, 0, 0];
        for (let i = 0; i < 5; i++) if (m >> i & 1) c[h.d[i]]++;
        const k = keyOf(c);
        if (!seen[k]) { seen[k] = 1; h.keeps.push({k, c}); }
      }
    }
    return (T = {hands, index, kept});
  }
  const handOf = d => tables().index[keyOf(counts(d))];

  // valeur moyenne d'une case qu'on laisse vide pour plus tard (ce qu'on perd en l'utilisant maintenant)
  const COST = {ones: 2.1, twos: 5.3, threes: 8.6, fours: 12.2, fives: 15.7, sixes: 19.2,
    three: 21.7, four: 13.1, full: 22.6, small: 29.5, large: 32.7, yams: 16.9, chance: 22};
  // chance d'avoir la prime, à la grosse : on compare ce qu'il manque à ce que rapporteraient 3 dés par case restante
  function pBonus(up, rest) {
    if (up >= BONUS_AT) return 1;
    if (!rest) return 0;
    return 1 / (1 + Math.exp(-(rest - (BONUS_AT - up)) / 4));
  }
  // barème d'une inscription : le score, moins ce que la case vaudrait plus tard, plus la chance d'avoir la prime
  // level 1 : le score brut ; level 2 : la valeur moyenne des cases à l'inscription, le score brut pour prévoir ; level 3 : tout, avec la prime
  function ctx(sheet, extraOn, level, final) {
    const plain = level <= 1 || (level === 2 && !final), prime = level >= 3;
    const open = empties(sheet), left = open.length, upper = hasUpper(sheet);
    const up = upperSum(sheet), restPar = UPPER.filter(k => sheet[k] === null).reduce((a, k) => a + 3 * FACE[k], 0);
    const pb0 = upper ? pBonus(up, restPar) : 0;
    const yc = Math.min(COST.yams, 50 * (1 - Math.pow(0.954, left - 1))); // un Yams devient improbable en fin de partie
    const val = (k, s) => {
      if (plain) return s;
      let u = s - (left <= 1 ? 0 : k === 'yams' ? yc : COST[k]);
      if (upper && prime) u += BONUS * (FACE[k] ? pBonus(up + s, restPar - 3 * FACE[k]) : pb0);
      return u;
    };
    return {open, ci: open.map(k => CATS.indexOf(k)), val, xOn: !!extraOn && sheet.yams === 50};
  }
  // valeur d'un tirage (index) en fin de tour : la meilleure inscription
  function valuer(C) {
    const H = tables().hands, memo = new Float64Array(H.length).fill(NaN);
    return h => {
      if (!Number.isNaN(memo[h])) return memo[h];
      let best = -Infinity;
      for (let j = 0; j < C.open.length; j++) { const u = C.val(C.open[j], H[h].sc[C.ci[j]]); if (u > best) best = u; }
      if (C.xOn && H[h].y) best += EXTRA;
      return (memo[h] = best);
    };
  }
  function bestCat(sheet, d, extraOn, level) {
    const C = ctx(sheet, extraOn, level, true);
    let best = -Infinity, cat = C.open[0];
    for (const k of C.open) { const u = C.val(k, scoreOf(k, d)); if (u > best) { best = u; cat = k; } }
    return cat;
  }

  // keep : masque de 5 booléens sur les dés d, qui garde les valeurs du multiset c
  function maskFor(d, c, keepNow) {
    const need = c.slice(), m = [false, false, false, false, false];
    // on garde de préférence les dés déjà gardés, pour bouger le moins possible
    for (const pass of [true, false]) for (let i = 0; i < 5; i++) {
      if (m[i] || !!keepNow[i] !== pass) continue;
      if (need[d[i]] > 0) { need[d[i]]--; m[i] = true; }
    }
    return m;
  }

  /* Décision de l'ordinateur. rolls : lancers déjà faits (1 à 3).
     Renvoie {k: 'roll', keep: [5 booléens]} ou {k: 'score', cat}.
     level 1 : garde la valeur la plus fréquente, inscrit le meilleur score immédiat ;
     level 2 : choisit parmi 6 objectifs (Yams ou carré, full, suites, chiffres hauts, chance) en estimant
       le score moyen du lancer suivant, puis compare chaque case à sa valeur moyenne pour inscrire ;
     level 3 : essaie toutes les façons de garder, avec un calcul exact sur les 2 lancers restants
       (252 tirages possibles, quelques millisecondes), et tient compte de la prime. */
  function decide(sheet, d, keepNow, rolls, level, extraOn) {
    const {hands: H, kept: K} = tables();
    const h = handOf(d), left = 3 - rolls;
    if (left <= 0) return {k: 'score', cat: bestCat(sheet, d, extraOn, level)};
    if (level <= 1) {
      const c = counts(d);
      let v = 6; for (let x = 6; x >= 1; x--) if (c[x] > c[v]) v = x;
      const now = possible(sheet, d);
      // il s'arrête dès qu'une case rapporte 20 points, et se contente une fois sur deux de deux lancers
      if (Math.max(...Object.values(now)) >= 20 || c[v] === 5 || (rolls >= 2 && Math.random() < .5)) return {k: 'score', cat: bestCat(sheet, d, extraOn, 1)};
      return {k: 'roll', keep: d.map(x => x === v)};
    }
    const V0 = valuer(ctx(sheet, extraOn, level, false));
    const E1 = {};
    const e1 = k => E1[k] ?? (E1[k] = K[k].reduce((a, [t, p]) => a + p * V0(t), 0));
    let cands;
    if (level === 2) cands = goals(d).map(c => ({k: keyOf(c), c}));
    else cands = H[h].keeps;
    let best = -Infinity, pick = null;
    if (left === 1 || level === 2) {
      // le niveau moyen estime à la louche (± 5 points)
      for (const c of cands) { const v = e1(c.k) + (level === 2 ? (Math.random() - .5) * 10 : 0); if (v > best + 1e-9) { best = v; pick = c; } }
    } else {
      // deux lancers restants : valeur de chaque tirage intermédiaire = meilleur choix pour le dernier lancer
      const V1 = new Float64Array(H.length).fill(NaN);
      const v1 = t => {
        if (!Number.isNaN(V1[t])) return V1[t];
        let m = -Infinity; for (const c of H[t].keeps) { const v = e1(c.k); if (v > m) m = v; }
        return (V1[t] = m);
      };
      for (const c of cands) { const v = K[c.k].reduce((a, [t, p]) => a + p * v1(t), 0); if (v > best + 1e-9) { best = v; pick = c; } }
    }
    const stop = V0(h);
    if (!pick || stop >= best - 1e-9 || pick.k === keyOf(counts(d))) return {k: 'score', cat: bestCat(sheet, d, extraOn, level)};
    return {k: 'roll', keep: maskFor(d, pick.c, keepNow || [])};
  }
  // les objectifs du niveau moyen : Yams ou carré, full, petite et grande suite, chiffres hauts, chance
  function goals(d) {
    const c = counts(d), out = [];
    const add = f => { const k = [0, 0, 0, 0, 0, 0, 0]; for (let v = 1; v <= 6; v++) k[v] = f(v); out.push(k); };
    let v = 6; for (let x = 6; x >= 1; x--) if (c[x] > c[v]) v = x;
    add(x => x === v ? c[x] : 0);                                       // plusieurs dés identiques
    const pairs = [6, 5, 4, 3, 2, 1].filter(x => c[x] >= 2);
    if (pairs.length >= 2) add(x => pairs.slice(0, 2).includes(x) ? Math.min(c[x], 3) : 0); // full
    for (const [a, b] of [[1, 4], [2, 5], [3, 6], [1, 5], [2, 6]]) add(x => x >= a && x <= b && c[x] ? 1 : 0); // suites
    add(x => x >= 5 ? c[x] : 0);                                        // chiffres hauts
    add(x => x >= 4 ? c[x] : 0);                                        // chance
    add(x => c[x]);                                                     // tout garder
    return out;
  }

  root.YAMS = {CATS, UPPER, LOWER, FACE, BONUS, BONUS_AT, EXTRA, scoreOf, isYams, okDice, newSheet, catsOf, empties,
    upperSum, hasUpper, bonusOf, total, possible, write, die, decide};
})(typeof window !== 'undefined' ? window : globalThis);
