/* Règles de la grille et adversaire ordinateur.
   Grille : tableau de lignes, b[r][c], r = 0 en haut ; 0 = vide, 1 = rouge, 2 = bleu. */
(function (root) {
  const DIRS = [[0, 1], [1, 0], [1, 1], [1, -1]];

  const emptyBoard = (R, C) => Array.from({length: R}, () => Array(C).fill(0));
  // ligne où tombe un pion dans la colonne c, ou -1 si elle est pleine
  function landRow(b, c) {
    for (let r = b.length - 1; r >= 0; r--) if (!b[r][c]) return r;
    return -1;
  }
  const full = b => b[0].every(v => v);

  // les cases alignées (4 ou plus) passant par (r, c), ou null
  function lineAt(b, r, c) {
    const v = b[r][c], R = b.length, C = b[0].length;
    if (!v) return null;
    let best = null;
    for (const [dr, dc] of DIRS) {
      const cells = [[r, c]];
      for (const s of [1, -1]) {
        let y = r + dr * s, x = c + dc * s;
        while (y >= 0 && y < R && x >= 0 && x < C && b[y][x] === v) { cells.push([y, x]); y += dr * s; x += dc * s; }
      }
      if (cells.length >= 4 && (!best || cells.length > best.length)) best = cells;
    }
    if (!best) return null;
    return best.sort((p, q) => p[0] - q[0] || p[1] - q[1]);
  }
  // sens de l'alignement, pour le journal
  function lineKind(cells) {
    const [a, z] = [cells[0], cells[cells.length - 1]];
    if (a[0] === z[0]) return 'à l\'horizontale';
    if (a[1] === z[1]) return 'à la verticale';
    return 'en diagonale';
  }

  /* ---------- ordinateur : negamax avec élagage alpha-bêta ----------
     Grille à plat (case r * C + c), hauteurs des colonnes, fenêtres de 4 précalculées :
     assez rapide pour chercher plusieurs coups à l'avance sans bloquer la page. */
  const WIN = 1e6;
  const WINDOWS = {};
  function windows(R, C) {
    const key = R + 'x' + C;
    if (WINDOWS[key]) return WINDOWS[key];
    const list = [];
    for (let r = 0; r < R; r++) for (let c = 0; c < C; c++) for (const [dr, dc] of DIRS) {
      const er = r + dr * 3, ec = c + dc * 3;
      if (er >= 0 && er < R && ec >= 0 && ec < C) list.push([0, 1, 2, 3].map(k => (r + dr * k) * C + c + dc * k));
    }
    return (WINDOWS[key] = list);
  }
  function makeAI(board) {
    const R = board.length, C = board[0].length, N = R * C;
    const cell = new Int8Array(N), h = new Int8Array(C); // h[c] : nombre de pions dans la colonne c
    for (let r = 0; r < R; r++) for (let c = 0; c < C; c++) { cell[r * C + c] = board[r][c]; if (board[r][c]) h[c]++; }
    const win4 = windows(R, C), mid = (C - 1) / 2;
    const colBonus = Array.from({length: C}, (_, c) => 3 - Math.min(3, Math.abs(c - mid)));
    const idx = c => (R - 1 - h[c]) * C + c;
    function wins(i, v) {
      const r = Math.floor(i / C), c = i % C;
      for (const [dr, dc] of DIRS) {
        let n = 1;
        for (const s of [1, -1]) {
          let y = r + dr * s, x = c + dc * s;
          while (y >= 0 && y < R && x >= 0 && x < C && cell[y * C + x] === v) { n++; y += dr * s; x += dc * s; }
        }
        if (n >= 4) return true;
      }
      return false;
    }
    function evaluate(me) {
      const op = 3 - me;
      let s = 0;
      for (let i = 0; i < N; i++) if (cell[i]) s += cell[i] === me ? colBonus[i % C] : -colBonus[i % C];
      for (const w of win4) {
        let n = 0, m = 0;
        for (const i of w) { const v = cell[i]; if (v === me) n++; else if (v === op) m++; }
        if (n && m) continue;
        if (n === 3) s += 6; else if (n === 2) s += 2;
        else if (m === 3) s -= 8; else if (m === 2) s -= 2;
      }
      return s;
    }
    const order = Array.from({length: C}, (_, i) => i).sort((a, b) => Math.abs(a - mid) - Math.abs(b - mid));
    let deadline = Infinity, nodes = 0;
    function negamax(who, depth, alpha, beta, played) {
      if ((++nodes & 1023) === 0 && Date.now() > deadline) throw 'temps';
      if (played === N) return 0;
      if (depth === 0) return evaluate(who);
      let best = -Infinity;
      for (const c of order) {
        if (h[c] >= R) continue;
        const i = idx(c);
        cell[i] = who; h[c]++;
        const v = wins(i, who) ? WIN + depth : -negamax(3 - who, depth - 1, -beta, -alpha, played + 1);
        cell[i] = 0; h[c]--;
        if (v > best) best = v;
        if (best > alpha) alpha = best;
        if (alpha >= beta) break;
      }
      return best;
    }
    return {C, R, h, cell, idx, wins, order, negamax, setDeadline: t => { deadline = t; }, played: () => h.reduce((a, b) => a + b, 0)};
  }

  // level : 1 facile, 2 moyen, 3 difficile
  function bestMove(board, me, level) {
    const A = makeAI(board), {R, h, cell, idx} = A;
    const free = A.order.filter(c => h[c] < R);
    if (!free.length) return -1;
    const winsIn = who => free.filter(c => { const i = idx(c); cell[i] = who; const w = A.wins(i, who); cell[i] = 0; return w; });
    const mine = winsIn(me);
    if (mine.length) return mine[0];
    const theirs = winsIn(3 - me);
    if (level <= 1) {
      // facile : bloque souvent, mais pas toujours, et joue parfois n'importe où
      if (theirs.length && Math.random() < 0.7) return theirs[0];
      if (Math.random() < 0.4) return free[Math.floor(Math.random() * free.length)];
    } else if (theirs.length) return theirs[0];

    // recherche de plus en plus profonde tant qu'il reste du temps (difficile), profondeur fixe sinon
    const maxDepth = level >= 3 ? 12 : level === 2 ? 4 : 2;
    A.setDeadline(level >= 3 ? Date.now() + 650 : Infinity);
    const played = A.played();
    let picks = free;
    for (let d = 1; d <= maxDepth; d++) {
      try {
        let top = -Infinity, got = [];
        for (const c of free) {
          const i = idx(c);
          cell[i] = me; h[c]++;
          const v = -A.negamax(3 - me, d - 1, -Infinity, -top + 1, played + 1);
          cell[i] = 0; h[c]--;
          if (v > top) { top = v; got = [c]; } else if (v === top) got.push(c);
        }
        picks = got;
        if (Math.abs(top) >= WIN) break; // victoire ou défaite certaine : inutile de chercher plus loin
      } catch (e) {
        if (e !== 'temps') throw e;
        // la recherche interrompue laisse la grille à moitié modifiée : on s'en tient au dernier résultat complet
        break;
      }
    }
    // à égalité, un peu de hasard pour ne pas jouer toujours la même partie
    return picks[Math.floor(Math.random() * picks.length)];
  }

  root.C4 = {emptyBoard, landRow, full, lineAt, lineKind, bestMove};
})(typeof window !== 'undefined' ? window : globalThis);
