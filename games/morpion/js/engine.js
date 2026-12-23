/* Règles de la feuille et adversaire ordinateur du Morpion 5.
   Feuille : tableau de lignes, b[r][c] ; 0 = vide, sinon numéro de place + 1 (1 = ✕, 2 = ◯, 3 = △, 4 = ▢). */
(function (root) {
  const DIRS = [[0, 1], [1, 0], [1, 1], [1, -1]];

  const emptyBoard = N => Array.from({length: N}, () => Array(N).fill(0));
  const full = b => b.every(row => row.every(v => v));

  // les cases alignées (need ou plus) passant par (r, c), ou null (repris de 4 en ligne, avec need)
  function lineAt(b, r, c, need = 5) {
    const v = b[r][c], R = b.length, C = b[0].length;
    if (!v) return null;
    let best = null;
    for (const [dr, dc] of DIRS) {
      const cells = [[r, c]];
      for (const s of [1, -1]) {
        let y = r + dr * s, x = c + dc * s;
        while (y >= 0 && y < R && x >= 0 && x < C && b[y][x] === v) { cells.push([y, x]); y += dr * s; x += dc * s; }
      }
      if (cells.length >= need && (!best || cells.length > best.length)) best = cells;
    }
    if (!best) return null;
    return best.sort((p, q) => p[0] - q[0] || p[1] - q[1]);
  }
  // poser v en (r, c), case vide, ferait-il un alignement ?
  function winsAt(b, r, c, v, need = 5) {
    if (b[r][c]) return false;
    b[r][c] = v;
    const ok = !!lineAt(b, r, c, need);
    b[r][c] = 0;
    return ok;
  }

  /* ---------- motifs ----------
     Pour une case candidate et une direction, on lit les need - 1 cases de chaque côté :
     0 = vide, 1 = à moi, 2 = bloqué (autre symbole ou bord). Le code en base 3 de ces cases
     donne le motif créé en posant la case, rangé d'avance dans une table :
     9 cinq, 8 quatre ouvert (deux cases gagnantes), 7 quatre, 6 trois ouvert (peut devenir un quatre ouvert),
     5 trois, 4 deux ouvert, 3 deux, 2 un ouvert, 1 un, 0 rien (aucune ligne possible). */
  const P3 = [1, 3, 9, 27, 81, 243, 729, 2187, 6561];
  const TABLES = {};
  function table(need) {
    if (TABLES[need]) return TABLES[need];
    const L = 2 * need - 1, mid = need - 1, K = L - 1;
    const tab = new Int8Array(P3[K]).fill(-1);
    const pos = k => k < mid ? k : k + 1; // chiffre k -> place sur la ligne (le centre n'a pas de chiffre)
    function rank(code) {
      if (tab[code] >= 0) return tab[code];
      const a = new Array(L);
      a[mid] = 1;
      for (let k = 0, x = code; k < K; k++, x = Math.floor(x / 3)) a[pos(k)] = x % 3;
      const comp = new Set();
      let r = -1;
      for (let s = 0; s + need <= L; s++) {
        let e = 0, hole = -1, bad = false;
        for (let j = s; j < s + need; j++) { if (a[j] === 2) { bad = true; break; } if (!a[j]) { e++; hole = j; } }
        if (bad) continue;
        if (!e) { r = 9; break; }
        if (e === 1) comp.add(hole);
      }
      if (r < 0) {
        if (comp.size >= 2) r = 8;
        else if (comp.size === 1) r = 7;
        else {
          let m = 0;
          for (let k = 0; k < K; k++) if (a[pos(k)] === 0) m = Math.max(m, rank(code + P3[k]));
          r = Math.max(0, m - 2);
        }
      }
      return (tab[code] = r);
    }
    for (let c = 0; c < P3[K]; c++) rank(c);
    return (TABLES[need] = tab);
  }
  // voisins de chaque case dans chaque direction, dans l'ordre des chiffres (-1 hors de la feuille)
  const NEIGH = {};
  function neighbors(N, need) {
    const key = N + ':' + need;
    if (NEIGH[key]) return NEIGH[key];
    const K = 2 * (need - 1), nb = new Int16Array(N * N * 4 * K);
    for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) DIRS.forEach(([dr, dc], d) => {
      const base = ((r * N + c) * 4 + d) * K;
      let k = 0;
      for (let s = -(need - 1); s <= need - 1; s++) {
        if (!s) continue;
        const y = r + dr * s, x = c + dc * s;
        nb[base + k++] = y >= 0 && y < N && x >= 0 && x < N ? y * N + x : -1;
      }
    });
    return (NEIGH[key] = nb);
  }

  // valeur d'une case pour un joueur, d'après les motifs de ses 4 directions
  const FIVE = 1e7, WIN2 = 1e5;                  // cinq ; quatre ouvert ou double quatre (gagné au coup suivant)
  const W = [0, 1, 3, 10, 30, 50, 700, 900];      // rien … quatre
  function combine(r0, r1, r2, r3) {
    const rs = [r0, r1, r2, r3];
    let n4 = 0, o3 = 0, s = 0;
    for (const r of rs) {
      if (r === 9) return FIVE;
      if (r === 8) return WIN2;
      if (r === 7) n4++; else if (r === 6) o3++;
      s += W[r];
    }
    if (n4 >= 2) return WIN2;
    if (n4 && o3) return 2e4 + s;  // quatre-trois
    if (o3 >= 2) return 8e3 + s;   // double trois
    return s;
  }

  function makeAI(board, need) {
    const N = board.length, NN = N * N, K = 2 * (need - 1);
    const tab = table(need), nb = neighbors(N, need);
    const cell = new Int8Array(NN), near = new Int16Array(NN);
    let stones = 0;
    function put(i, v) {
      cell[i] = v; stones++;
      const r = Math.floor(i / N), c = i % N;
      for (let y = Math.max(0, r - 2); y <= Math.min(N - 1, r + 2); y++) for (let x = Math.max(0, c - 2); x <= Math.min(N - 1, c + 2); x++) near[y * N + x]++;
    }
    function take(i) {
      cell[i] = 0; stones--;
      const r = Math.floor(i / N), c = i % N;
      for (let y = Math.max(0, r - 2); y <= Math.min(N - 1, r + 2); y++) for (let x = Math.max(0, c - 2); x <= Math.min(N - 1, c + 2); x++) near[y * N + x]--;
    }
    for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) if (board[r][c]) put(r * N + c, board[r][c]);
    // cases vides à 2 cases au plus d'un symbole déjà posé
    function cands() {
      const out = [];
      for (let i = 0; i < NN; i++) if (!cell[i] && near[i]) out.push(i);
      return out;
    }
    // valeur de la case i pour le joueur v
    function value(i, v) {
      const rr = [0, 0, 0, 0];
      for (let d = 0; d < 4; d++) {
        const base = (i * 4 + d) * K;
        let code = 0;
        for (let k = 0; k < K; k++) {
          const j = nb[base + k];
          const x = j < 0 ? -1 : cell[j];
          if (x) code += (x === v ? 1 : 2) * P3[k];
        }
        rr[d] = tab[code];
      }
      return combine(rr[0], rr[1], rr[2], rr[3]);
    }
    // meilleur motif (0 à 9) que créerait v en i, toutes directions confondues
    function rankMax(i, v) {
      let m = 0;
      for (let d = 0; d < 4; d++) {
        const base = (i * 4 + d) * K;
        let code = 0;
        for (let k = 0; k < K; k++) { const j = nb[base + k], x = j < 0 ? -1 : cell[j]; if (x) code += (x === v ? 1 : 2) * P3[k]; }
        if (tab[code] > m) m = tab[code];
      }
      return m;
    }
    // poser v en i (vide) alignerait-il need symboles ?
    function fiveAt(i, v) {
      const r = Math.floor(i / N), c = i % N;
      for (const [dr, dc] of DIRS) {
        let n = 1;
        for (const s of [1, -1]) {
          let y = r + dr * s, x = c + dc * s;
          while (y >= 0 && y < N && x >= 0 && x < N && cell[y * N + x] === v) { n++; y += dr * s; x += dc * s; }
        }
        if (n >= need) return true;
      }
      return false;
    }
    // cases vides qui donneraient un alignement à v, sur les lignes passant par i
    function fivesAround(i, v) {
      const out = [];
      for (let d = 0; d < 4; d++) {
        const base = (i * 4 + d) * K;
        for (let k = 0; k < K; k++) { const j = nb[base + k]; if (j >= 0 && !cell[j] && !out.includes(j) && fiveAt(j, v)) out.push(j); }
      }
      return out;
    }
    // cases vides sur les 4 lignes passant par i (à need - 1 cases au plus)
    function lineCells(i) {
      const out = [], base = i * 4 * K;
      for (let k = 0; k < 4 * K; k++) { const j = nb[base + k]; if (j >= 0 && !cell[j]) out.push(j); }
      return out;
    }
    return {N, NN, cell, put, take, cands, value, rankMax, fiveAt, fivesAround, lineCells, stones: () => stones};
  }

  /* ---------- victoire par quatres successifs ----------
     s pose un quatre, o doit boucher, et ainsi de suite jusqu'à un quatre impossible à boucher.
     Suppose que o n'a pas de case gagnante au départ. Renvoie la première case, ou -1. */
  // first : cases à essayer au premier coup (celles qui valent au moins un quatre), sinon toutes
  function vcf(A, s, o, depth, deadline, budget = {n: 300}, first = null) {
    if (depth <= 0 || --budget.n < 0) return -1;
    if ((budget.n & 15) === 0 && Date.now() > deadline) throw 'temps';
    for (const i of first || A.cands()) {
      if (A.rankMax(i, s) < 7) continue;
      A.put(i, s);
      const f = A.fivesAround(i, s);
      let ok = false;
      if (f.length >= 2) ok = true;
      else if (f.length === 1) {
        const j = f[0];
        A.put(j, o);
        // si la parade donne à o une case gagnante, la suite n'est plus forcée : on abandonne cette piste
        // le quatre suivant est cherché sur les lignes du symbole qu'on vient de poser (beaucoup plus rapide)
        if (!A.fivesAround(j, o).length) ok = vcf(A, s, o, depth - 1, deadline, budget, A.lineCells(i)) >= 0;
        A.take(j);
      }
      A.take(i);
      if (ok) return i;
    }
    return -1;
  }

  /* ---------- recherche à deux joueurs : alpha-bêta, 8 cases par niveau ---------- */
  const WIN = 1e9, WIDTH = 8;
  function searcher(A, deadline) {
    let nodes = 0;
    // s : joueur qui a le trait, o : l'autre
    function node(s, o, depth, alpha, beta) {
      if ((++nodes & 7) === 0 && Date.now() > deadline) throw 'temps';
      const cs = A.cands();
      if (!cs.length) return 0;
      const list = [];
      let maxS = 0, maxO = 0, fiveO = -1, nFiveO = 0;
      const fours = [];
      for (const i of cs) {
        const a = A.value(i, s);
        if (a >= FIVE) return WIN + depth;           // je gagne tout de suite
        if (a >= W[7]) fours.push(i);
        const b = A.value(i, o);
        if (b >= FIVE) { nFiveO++; fiveO = i; }
        if (a > maxS) maxS = a;
        if (b > maxO) maxO = b;
        list.push([i, a + b]);
      }
      if (nFiveO >= 2) return -(WIN + depth - 1);     // deux cases gagnantes à boucher : perdu
      if (!nFiveO && maxS >= WIN2) return WIN + depth - 2; // quatre ouvert sans réponse : gagné
      if (!nFiveO && fours.length && vcf(A, s, o, 8, deadline, {n: 200}, fours) >= 0) return WIN + depth - 3; // gagné par quatres successifs
      if (depth <= 0) return maxS - 0.6 * maxO;
      let moves;
      if (nFiveO) moves = [fiveO];                  // coup forcé
      else { list.sort((p, q) => q[1] - p[1]); moves = list.slice(0, WIDTH).map(p => p[0]); }
      let best = -Infinity;
      for (const i of moves) {
        A.put(i, s);
        const v = -node(o, s, depth - 1, -beta, -alpha);
        A.take(i);
        if (v > best) best = v;
        if (best > alpha) alpha = best;
        if (alpha >= beta) break;
      }
      return best;
    }
    return node;
  }

  /* ---------- coup de l'ordinateur ----------
     me : son symbole (1 à 4) ; others : symboles des adversaires encore en jeu, le suivant d'abord ;
     level : 1 facile, 2 moyen, 3 difficile. Renvoie [r, c]. */
  function bestMove(board, me, others, need = 5, level = 2, opts = {}) {
    const A = makeAI(board, need), N = A.N, rnd = opts.random || Math.random;
    const at = i => [Math.floor(i / N), i % N];
    const pick = a => a[Math.floor(rnd() * a.length)];
    if (!A.stones()) {
      const m = (N - 1) >> 1, j = level >= 3 ? 0 : Math.floor(rnd() * 3) - 1;
      return [m + j, m + (level >= 3 ? 0 : Math.floor(rnd() * 3) - 1)];
    }
    const cs = A.cands();
    if (!cs.length) { for (let i = 0; i < A.NN; i++) if (!A.cell[i]) return at(i); return null; }
    const mine = cs.map(i => A.value(i, me));
    const theirs = others.map(o => cs.map(i => A.value(i, o)));
    // gagner tout de suite
    const win = cs.filter((_, k) => mine[k] >= FIVE);
    if (win.length) return at(pick(win));
    // boucher une case gagnante, celle du joueur suivant d'abord
    for (const t of theirs) {
      const k = t.findIndex(v => v >= FIVE);
      if (k >= 0 && (level > 1 || rnd() < 0.7)) return at(cs[k]);
    }
    // défense : à deux, la menace de l'adversaire ; à plusieurs, le joueur suivant compte le plus
    const wd = level <= 1 ? [0.5, 0.4, 0.3] : level === 2 ? [0.9, 0.9, 0.9] : [1, 0.7, 0.5];
    const total = cs.map((_, k) => mine[k] + theirs.reduce((s, t, j) => s + wd[Math.min(j, 2)] * t[k], 0));
    const order = cs.map((i, k) => [i, total[k]]).sort((p, q) => q[1] - p[1]);
    // facile : une des 6 meilleures cases, au hasard, les premières un peu plus souvent
    if (level <= 1) return at(order[Math.floor(rnd() * rnd() * Math.min(6, order.length))][0]);
    const top = order.filter(p => p[1] === order[0][1]).map(p => p[0]);
    if (level === 2 || others.length !== 1) return at(pick(top));

    // difficile à deux : alpha-bêta sur 3 coups parmi les 8 meilleures cases, puis sur 4 coups
    // s'il reste du temps (ordinateur rapide). Le tout tient en 140 ms : au-delà, on garde le meilleur coup trouvé.
    const o = others[0], t0 = Date.now(), budget = opts.budget || 140;
    if (mine.some(v => v >= WIN2)) return at(pick(cs.filter((_, k) => mine[k] >= WIN2)));
    let got = [];
    const search = (depth, deadline) => {
      const node = searcher(A, deadline);
      let best = -Infinity, found = [];
      try {
        for (const [i] of order.slice(0, WIDTH)) {
          A.put(i, me);
          const v = -node(o, me, depth - 1, -Infinity, -best + 1);
          A.take(i);
          if (v > best) { best = v; found = [i]; } else if (v === best) found.push(i);
        }
      } catch (e) {
        if (e !== 'temps') throw e;
        // recherche interrompue : la feuille reste à moitié modifiée, elle ne sert plus ensuite
        if (!got.length) got = found;
        return false;
      }
      got = found;
      return true;
    };
    try { const i = vcf(A, me, o, 10, t0 + budget); if (i >= 0) return at(i); } catch (e) { if (e !== 'temps') throw e; return at(pick(top)); }
    if (search(3, t0 + budget) && opts.deep !== false && Date.now() - t0 < budget / 7) search(4, t0 + budget * 0.7);
    return at(pick(got.length ? got : top));
  }

  root.M5 = {emptyBoard, full, lineAt, winsAt, bestMove};
})(typeof window !== 'undefined' ? window : globalThis);
