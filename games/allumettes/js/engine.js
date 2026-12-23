/* Règles du jeu de Nim (les allumettes) et adversaire ordinateur.
   Position : tableau de rangées, chacune = nombre d'allumettes restantes.
   Mode 'rows' (pyramide 1-3-5-7) : on prend autant d'allumettes qu'on veut, dans une seule rangée.
   Mode 'heap' (tas de 21) : on prend 1, 2 ou 3 allumettes.
   misere = true : celui qui prend la dernière allumette perd (règle par défaut). */
(function (root) {
  const START = {rows: [1, 3, 5, 7], heap: [21]};
  const MAXTAKE = {rows: Infinity, heap: 3};
  const start = mode => [...(START[mode] || START.rows)];
  const maxTake = (rows, mode, row) => Math.min(rows[row] || 0, MAXTAKE[mode] || Infinity);
  const left = rows => rows.reduce((a, b) => a + b, 0);
  const done = rows => left(rows) === 0;
  const xor = rows => rows.reduce((a, b) => a ^ b, 0);
  // un coup : rangée existante, au moins 1 allumette, pas plus qu'il n'en reste (ni plus de 3 au tas)
  const legal = (rows, mode, row, n) => Number.isInteger(row) && Number.isInteger(n) && row >= 0 && row < rows.length
    && n >= 1 && n <= maxTake(rows, mode, row);
  function moves(rows, mode) {
    const out = [];
    rows.forEach((v, row) => { for (let n = 1; n <= maxTake(rows, mode, row); n++) out.push({row, n}); });
    return out;
  }

  /* ---------- jeu parfait ----------
     winning : le joueur qui doit jouer gagne-t-il s'il ne se trompe pas ?
     (position finie : en Nim normal, il a perdu ; en misère, c'est l'autre qui a pris la dernière, il a gagné) */
  function winning(rows, mode, misere) {
    if (mode === 'heap') { const n = rows[0]; return misere ? n % 4 !== 1 : n % 4 !== 0; }
    // misère : tant qu'une rangée a 2 allumettes ou plus, c'est le Nim normal (somme de Nim non nulle) ;
    // avec seulement des rangées de 0 ou 1, on gagne s'il en reste un nombre pair à 1
    if (misere && rows.every(v => v <= 1)) return rows.filter(v => v === 1).length % 2 === 0;
    return xor(rows) !== 0;
  }

  // un coup gagnant (qui laisse à l'autre une position perdante), ou null si la position est perdante
  function perfect(rows, mode, misere, rnd = Math.random) {
    if (done(rows)) return null;
    if (mode === 'heap') {
      // laisser un multiple de 4 plus 1 (la dernière perd) ou un multiple de 4 (la dernière gagne)
      const n = rows[0], k = misere ? (n - 1) % 4 : n % 4;
      return k >= 1 && k <= 3 ? {row: 0, n: k} : null;
    }
    const big = rows.filter(v => v > 1).length;
    if (misere && big <= 1) {
      const ones = rows.filter(v => v === 1).length;
      if (big === 1) {
        // la dernière grande rangée : on la réduit à 0 ou 1 pour laisser un nombre impair de rangées à 1
        const row = rows.findIndex(v => v > 1);
        return {row, n: rows[row] - (ones % 2 === 0 ? 1 : 0)};
      }
      if (ones % 2) return null;
      const r1 = rows.map((v, i) => v === 1 ? i : -1).filter(i => i >= 0);
      return {row: r1[Math.floor(rnd() * r1.length)], n: 1};
    }
    // Nim normal : ramener la somme de Nim à 0 (s'il y a plusieurs rangées possibles, l'une au hasard)
    const x = xor(rows);
    if (!x) return null;
    const ok = rows.map((v, i) => (v ^ x) < v ? i : -1).filter(i => i >= 0);
    const row = ok[Math.floor(rnd() * ok.length)];
    return {row, n: rows[row] - (rows[row] ^ x)};
  }

  /* ---------- l'ordinateur ----------
     level : 1 facile (au hasard), 2 moyen (parfait 6 fois sur 10), 3 imbattable (toujours parfait).
     En position perdante, il prend une seule allumette dans la plus grande rangée : la partie dure,
     et l'adversaire a le temps de se tromper. */
  function bestMove(rows, mode, misere, level, rnd = Math.random) {
    const all = moves(rows, mode);
    if (!all.length) return null;
    if (level >= 3 || (level === 2 && rnd() < .6)) {
      const p = perfect(rows, mode, misere, rnd);
      if (p) return p;
      const top = Math.max(...rows);
      const r = rows.map((v, i) => v === top ? i : -1).filter(i => i >= 0);
      return {row: r[Math.floor(rnd() * r.length)], n: 1};
    }
    // au hasard : une rangée non vide, puis un nombre ; sans prendre la dernière allumette « pour perdre »
    // quand un autre coup existe (même au niveau facile, ce serait trop bête)
    const tot = left(rows);
    const list = misere && tot > 1 ? all.filter(m => m.n < tot) : all;
    const rs = [...new Set(list.map(m => m.row))];
    const row = rs[Math.floor(rnd() * rs.length)];
    const ns = list.filter(m => m.row === row);
    return ns[Math.floor(rnd() * ns.length)];
  }

  root.NIM = {START, MAXTAKE, start, maxTake, left, done, legal, moves, winning, perfect, bestMove};
})(typeof window !== 'undefined' ? window : globalThis);
