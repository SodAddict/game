/* Règles de la bataille navale et adversaire ordinateur.
   Grille de 10 × 10, case (r, c) : r = ligne 0 à 9 (1 à 10), c = colonne 0 à 9 (A à J).
   Bateau : {len, r, c, dir: 'h' | 'v', hits} ; (r, c) est sa première case (à gauche ou en haut).
   Flotte : tableau de 5 bateaux dans l'ordre de FLEET (une case peut valoir null pendant le placement). */
(function (root) {
  const N = 10, FLEET = [5, 4, 3, 3, 2];
  const TOTAL = FLEET.reduce((a, b) => a + b, 0); // 17 cases

  // hasard : crypto si possible (tirage de l'hôte), sinon Math.random
  const cr = root.crypto && root.crypto.getRandomValues ? root.crypto : null;
  const buf = new Uint32Array(1);
  const rand = () => cr ? (cr.getRandomValues(buf), buf[0] / 4294967296) : Math.random();
  const pick = (a, rnd = rand) => a[Math.floor(rnd() * a.length)];

  const cellsOf = s => Array.from({length: s.len}, (_, k) => s.dir === 'h' ? [s.r, s.c + k] : [s.r + k, s.c]);
  const inGrid = s => s.r >= 0 && s.c >= 0 && (s.dir === 'h' ? s.r < N && s.c + s.len <= N : s.c < N && s.r + s.len <= N);
  // ramène un bateau dans la grille (après un déplacement ou une rotation près du bord)
  function clamp(s) {
    const o = {...s};
    o.r = Math.max(0, Math.min(o.r, o.dir === 'v' ? N - o.len : N - 1));
    o.c = Math.max(0, Math.min(o.c, o.dir === 'h' ? N - o.len : N - 1));
    return o;
  }
  // carte des cases occupées : numéro du bateau + 1, 0 = eau
  function occupancy(ships) {
    const m = new Int8Array(N * N);
    ships.forEach((s, k) => { if (s) for (const [r, c] of cellsOf(s)) m[r * N + c] = k + 1; });
    return m;
  }
  function shipAt(ships, r, c) {
    for (let k = 0; k < ships.length; k++) {
      const s = ships[k];
      if (s && cellsOf(s).some(([y, x]) => y === r && x === c)) return k;
    }
    return -1;
  }
  // le bateau s (numéro k) peut-il se poser là, vu les autres bateaux déjà posés ?
  // noTouch : les bateaux ne se touchent pas, même par un coin
  function fits(ships, k, s, noTouch) {
    if (!s || !inGrid(s)) return false;
    const m = occupancy(ships.map((x, j) => j === k ? null : x));
    for (const [r, c] of cellsOf(s)) {
      if (m[r * N + c]) return false;
      if (noTouch) for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
        const y = r + dr, x = c + dc;
        if (y >= 0 && y < N && x >= 0 && x < N && m[y * N + x]) return false;
      }
    }
    return true;
  }
  // une flotte complète et régulière (c'est ce que l'hôte vérifie avant de l'accepter)
  function validFleet(ships, noTouch) {
    if (!Array.isArray(ships) || ships.length !== FLEET.length) return false;
    for (let k = 0; k < FLEET.length; k++) {
      const s = ships[k];
      if (!s || s.len !== FLEET[k] || (s.dir !== 'h' && s.dir !== 'v') || !Number.isInteger(s.r) || !Number.isInteger(s.c)) return false;
      if (!fits(ships.slice(0, k), k, s, noTouch)) return false;
    }
    return true;
  }
  // flotte au hasard : chaque bateau est tiré jusqu'à trouver une place libre ; si l'un ne rentre plus, on recommence
  function randomFleet(noTouch, rnd = rand) {
    for (;;) {
      const ships = [];
      let ok = true;
      for (let k = 0; k < FLEET.length && ok; k++) {
        ok = false;
        for (let t = 0; t < 200; t++) {
          const dir = rnd() < 0.5 ? 'h' : 'v', len = FLEET[k];
          const s = {len, dir, hits: 0, r: Math.floor(rnd() * (dir === 'v' ? N - len + 1 : N)), c: Math.floor(rnd() * (dir === 'h' ? N - len + 1 : N))};
          if (fits(ships, k, s, noTouch)) { ships.push(s); ok = true; break; }
        }
      }
      if (ok) return ships;
    }
  }
  // cases autour d'un bateau (contact par un côté ou un coin), sans ses propres cases
  function halo(s) {
    const own = new Set(cellsOf(s).map(([r, c]) => r * N + c)), out = new Set();
    for (const [r, c] of cellsOf(s)) for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
      const y = r + dr, x = c + dc, i = y * N + x;
      if (y >= 0 && y < N && x >= 0 && x < N && !own.has(i)) out.add(i);
    }
    return [...out];
  }

  /* ---------- ordinateur ----------
     Il ne connaît que ce qu'un joueur voit : ses tirs [[r, c, res]] (res 0 eau, 1 touché, 2 coulé)
     et les bateaux qu'il a coulés (révélés à tous). Sans mémoire : il recalcule tout à chaque tir. */
  const UNK = 0, MISS = 1, HIT = 2, SUNK = 3, NOPE = 4; // NOPE : de l'eau certaine (autour d'un bateau coulé)
  function knowledge(shots, sunk, noTouch, useHalo) {
    const K = new Int8Array(N * N);
    for (const [r, c, res] of shots) K[r * N + c] = res ? HIT : MISS;
    for (const s of sunk) {
      for (const [r, c] of cellsOf(s)) K[r * N + c] = SUNK;
      if (noTouch && useHalo) for (const i of halo(s)) if (K[i] === UNK) K[i] = NOPE;
    }
    // les bateaux encore à flot (on retire les longueurs des coulés)
    const left = [...FLEET];
    for (const s of sunk) { const j = left.indexOf(s.len); if (j >= 0) left.splice(j, 1); }
    return {K, left};
  }
  const nb4 = i => { const r = Math.floor(i / N), c = i % N, o = []; if (r) o.push(i - N); if (r < N - 1) o.push(i + N); if (c) o.push(i - 1); if (c < N - 1) o.push(i + 1); return o; };

  // facile : au hasard ; après un touché, il essaie souvent (pas toujours) une case voisine
  function easyShot(K, rnd) {
    const free = [], near = [];
    for (let i = 0; i < N * N; i++) if (K[i] === UNK) free.push(i);
    for (let i = 0; i < N * N; i++) if (K[i] === HIT) for (const j of nb4(i)) if (K[j] === UNK) near.push(j);
    return near.length && rnd() < EASY_FOLLOW ? pick(near, rnd) : pick(free, rnd);
  }
  const EASY_FOLLOW = 0.1; // réglé pour environ 90 tirs par partie

  // moyen : chasse en damier, puis cible : il suit l'orientation des touchés alignés
  function mediumShot(K, rnd) {
    const ok = i => i >= 0 && K[i] === UNK;
    const hits = [];
    for (let i = 0; i < N * N; i++) if (K[i] === HIT) hits.push(i);
    if (hits.length) {
      const ends = new Set();
      for (const i of hits) {
        const r = Math.floor(i / N), c = i % N;
        // horizontal : un touché voisin à gauche ou à droite, on prolonge la ligne des deux côtés
        if ((c && K[i - 1] === HIT) || (c < N - 1 && K[i + 1] === HIT)) {
          let x = c; while (x > 0 && K[r * N + x - 1] === HIT) x--;
          let y = c; while (y < N - 1 && K[r * N + y + 1] === HIT) y++;
          if (x > 0 && ok(r * N + x - 1)) ends.add(r * N + x - 1);
          if (y < N - 1 && ok(r * N + y + 1)) ends.add(r * N + y + 1);
        }
        if ((r && K[i - N] === HIT) || (r < N - 1 && K[i + N] === HIT)) {
          let x = r; while (x > 0 && K[(x - 1) * N + c] === HIT) x--;
          let y = r; while (y < N - 1 && K[(y + 1) * N + c] === HIT) y++;
          if (x > 0 && ok((x - 1) * N + c)) ends.add((x - 1) * N + c);
          if (y < N - 1 && ok((y + 1) * N + c)) ends.add((y + 1) * N + c);
        }
      }
      if (ends.size) return pick([...ends], rnd);
      const near = [];
      for (const i of hits) for (const j of nb4(i)) if (ok(j)) near.push(j);
      if (near.length) return pick(near, rnd);
    }
    const free = [], even = [];
    for (let i = 0; i < N * N; i++) if (K[i] === UNK) { free.push(i); if ((Math.floor(i / N) + i % N) % 2 === 0) even.push(i); }
    return pick(even.length ? even : free, rnd);
  }

  // difficile : carte de probabilité. Pour chaque bateau à flot, toutes ses positions encore possibles ;
  // une position qui couvre des touchés non coulés pèse beaucoup plus lourd.
  function hardShot(K, left, noTouch, rnd) {
    const W = new Float64Array(N * N);
    let anyHit = false;
    for (let i = 0; i < N * N; i++) if (K[i] === HIT) { anyHit = true; break; }
    for (const len of left) for (const dir of ['h', 'v']) {
      const maxR = dir === 'v' ? N - len : N - 1, maxC = dir === 'h' ? N - len : N - 1;
      for (let r = 0; r <= maxR; r++) for (let c = 0; c <= maxC; c++) {
        const s = {len, r, c, dir};
        let h = 0, bad = false;
        for (const [y, x] of cellsOf(s)) {
          const v = K[y * N + x];
          if (v === MISS || v === SUNK || v === NOPE) { bad = true; break; }
          if (v === HIT) h++;
        }
        if (bad) continue;
        // bateaux qui ne se touchent pas : un touché collé à cette position appartiendrait à un autre bateau
        if (noTouch && halo(s).some(i => K[i] === HIT || K[i] === SUNK)) continue;
        const w = h ? Math.pow(30, h) : anyHit ? 0.02 : 1;
        for (const [y, x] of cellsOf(s)) if (K[y * N + x] === UNK) W[y * N + x] += w;
      }
    }
    let top = -1, best = [];
    for (let i = 0; i < N * N; i++) {
      if (K[i] !== UNK) continue;
      // léger avantage au damier, pour départager les égalités
      const v = W[i] * ((Math.floor(i / N) + i % N) % 2 ? 1 : 1.0001);
      if (v > top + 1e-9) { top = v; best = [i]; } else if (Math.abs(v - top) <= 1e-9) best.push(i);
    }
    return best.length ? pick(best, rnd) : -1;
  }

  // level : 1 facile, 2 moyen, 3 difficile ; renvoie [r, c]
  function aiShot(level, shots, sunk, noTouch, rnd = rand) {
    const {K, left} = knowledge(shots || [], sunk || [], noTouch, level >= 2);
    let i = level >= 3 ? hardShot(K, left, noTouch, rnd) : level === 2 ? mediumShot(K, rnd) : easyShot(K, rnd);
    if (i < 0 || K[i] !== UNK) {
      // filet de sécurité : une case jamais visée
      const free = [];
      for (let j = 0; j < N * N; j++) if (K[j] === UNK || K[j] === NOPE) free.push(j);
      i = free.length ? pick(free, rnd) : 0;
    }
    return [Math.floor(i / N), i % N];
  }

  root.NAVAL = {N, FLEET, TOTAL, cellsOf, inGrid, clamp, occupancy, shipAt, fits, validFleet, randomFleet, halo, aiShot, rand};
})(typeof window !== 'undefined' ? window : globalThis);
