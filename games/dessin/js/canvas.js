/* Le cahier de dessin : un <canvas> en coordonnées logiques (0-1000 × 0-750), mis à la taille de chaque écran.
   Crayon aux pointer events (doigt, stylet, souris), points groupés (getCoalescedEvents), traits lissés en courbes,
   7 couleurs dont un surligneur, 3 tailles, gomme, annuler, tout effacer, export PNG.
   Chaque changement fait ici est annoncé par onInk(message) ; ceux des autres arrivent par pad.apply(message). */
(function (root) {
const {X, Y, COLORS, SIZES, MAX_STROKES, MAX_PTS, MAX_BATCH} = root.DG;
const HL_ALPHA = .45;
const PAPER = '#fbfaf4', RULE = '#d3e1f2', MARGIN = '#d62839';
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const width = st => st.w * (st.col === 'eraser' ? 2.2 : st.col === 'hl' ? 1.8 : 1);

// trace un trait (k : pixels par unité logique) ; la gomme efface (destination-out), le surligneur est transparent
function line(ctx, st, k) {
  const p = st.p, n = p.length / 2;
  if (!n) return;
  ctx.save();
  ctx.globalCompositeOperation = st.col === 'eraser' ? 'destination-out' : 'source-over';
  ctx.globalAlpha = st.col === 'hl' ? HL_ALPHA : 1;
  ctx.strokeStyle = ctx.fillStyle = COLORS[st.col] || '#000';
  ctx.lineWidth = width(st) * k;
  ctx.lineCap = ctx.lineJoin = 'round';
  ctx.beginPath();
  if (n === 1) {
    ctx.arc(p[0] * k, p[1] * k, width(st) * k / 2, 0, Math.PI * 2);
    ctx.fill();
  } else {
    // lissage : courbe quadratique d'un milieu de segment au suivant, en passant par chaque point
    ctx.moveTo(p[0] * k, p[1] * k);
    for (let i = 1; i < n - 1; i++) {
      const x = p[2 * i], y = p[2 * i + 1];
      ctx.quadraticCurveTo(x * k, y * k, (x + p[2 * i + 2]) / 2 * k, (y + p[2 * i + 3]) / 2 * k);
    }
    ctx.lineTo(p[2 * n - 2] * k, p[2 * n - 1] * k);
    ctx.stroke();
  }
  ctx.restore();
}
const paint = (ctx, strokes, k) => { for (const st of strokes) line(ctx, st, k); };
const copy = strokes => strokes.map(s => ({id: s.id, col: s.col, w: s.w, p: s.p.slice()}));

function Pad(canvas, opts = {}) {
  const ctx = canvas.getContext('2d');
  const base = document.createElement('canvas'), bctx = base.getContext('2d'); // les traits terminés
  let strokes = [], live = null, k = 1, queued = false;
  let cs = 0, cn = 0, nextId = 1;   // compteurs de la manche (mêmes plafonds que l'hôte)
  let me = null, pend = [], flushT = 0, enabled = false;
  const pad = {col: 'ink', w: SIZES[1], onInk: opts.onInk || (() => {}), onFull: opts.onFull || (() => {})};

  const show = () => { if (!queued) { queued = true; requestAnimationFrame(frame); } };
  function frame() {
    queued = false;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(base, 0, 0);
    if (live) line(ctx, live, k);
  }
  function rebuild() {
    bctx.clearRect(0, 0, base.width, base.height);
    paint(bctx, live ? strokes.filter(s => s !== live) : strokes, k);
    show();
  }
  // le trait en cours rejoint les traits terminés
  function settle() { if (live) { line(bctx, live, k); live = null; show(); } }

  // taille réelle : celle de l'élément × densité de l'écran (plafonnée pour la mémoire)
  function resize() {
    const r = canvas.getBoundingClientRect();
    if (!r.width) return;
    const dpr = Math.min(root.devicePixelRatio || 1, 3);
    const w = Math.round(Math.min(r.width * dpr, 2400)), h = Math.round(w * Y / X);
    if (w === canvas.width && h === canvas.height) return;
    canvas.width = base.width = w; canvas.height = base.height = h;
    k = w / X;
    rebuild();
  }
  if (root.ResizeObserver) new ResizeObserver(resize).observe(canvas);
  else root.addEventListener('resize', resize);

  /* ---------- dessiner ici ---------- */
  function flush() {
    clearTimeout(flushT); flushT = 0;
    if (pend.length && live) pad.onInk({op: 'pts', id: live.id, p: pend});
    pend = [];
  }
  function add(x, y) {
    const p = live.p, n = p.length;
    if (n && (x - p[n - 2]) ** 2 + (y - p[n - 1]) ** 2 < 4) return; // moins de 2 unités : inutile
    if (cn >= MAX_PTS) { pad.onFull(); return; }
    cn++;
    p.push(x, y); pend.push(x, y);
    if (pend.length >= 2 * MAX_BATCH) flush();
    else if (!flushT) flushT = setTimeout(flush, 40); // un paquet toutes les 40 ms
    show();
  }
  const pos = e => [clamp(Math.round((e.clientX - me.r.left) / me.r.width * X), 0, X), clamp(Math.round((e.clientY - me.r.top) / me.r.height * Y), 0, Y)];
  // fin du trait dessiné ici (un trait reçu en cours n'est pas concerné)
  function finish() {
    if (!me) return;
    me = null;
    if (!live) return;
    flush();
    const id = live.id;
    settle();
    pad.onInk({op: 'end', id});
  }
  canvas.addEventListener('pointerdown', e => {
    if (!enabled || (e.pointerType === 'mouse' && e.button !== 0)) return;
    // un stylet l'emporte sur un trait commencé du doigt (paume posée sur l'écran)
    if (me && me.type === 'touch' && e.pointerType === 'pen') { finish(); pad.undo(); }
    if (me) return;
    e.preventDefault();
    if (cs >= MAX_STROKES) { pad.onFull(); return; }
    try { canvas.setPointerCapture(e.pointerId); } catch (x) {}
    settle();
    me = {id: e.pointerId, type: e.pointerType, r: canvas.getBoundingClientRect()};
    cs++;
    live = {id: nextId++, col: pad.col, w: pad.w, p: []};
    strokes.push(live);
    pad.onInk({op: 'begin', id: live.id, col: live.col, w: live.w});
    add(...pos(e));
  });
  canvas.addEventListener('pointermove', e => {
    if (!me || e.pointerId !== me.id || !live) return;
    const list = e.getCoalescedEvents ? e.getCoalescedEvents() : [];
    for (const ev of list.length ? list : [e]) add(...pos(ev));
  });
  const up = e => {
    if (!me || e.pointerId !== me.id) return;
    if (e.type === 'pointerup' && live) add(...pos(e));
    finish();
  };
  for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) canvas.addEventListener(ev, up);
  canvas.addEventListener('contextmenu', e => e.preventDefault());

  pad.undo = () => {
    finish();
    if (!strokes.length) return;
    strokes.pop(); rebuild();
    pad.onInk({op: 'undo'});
  };
  pad.clear = () => {
    finish();
    if (!strokes.length) return;
    strokes = []; live = null; rebuild();
    pad.onInk({op: 'clear'});
  };

  /* ---------- traits reçus (déjà vérifiés par DG.cleanInk ou DG.cleanAll) ---------- */
  pad.apply = m => {
    if (me) return; // celui qui dessine n'en reçoit pas
    switch (m.op) {
      case 'begin':
        if (cs >= MAX_STROKES) return;
        settle(); cs++;
        live = {id: m.id, col: m.col, w: m.w, p: []};
        strokes.push(live);
        break;
      case 'pts':
        if (!live || live.id !== m.id || cn + m.p.length / 2 > MAX_PTS) return;
        cn += m.p.length / 2;
        for (const v of m.p) live.p.push(v);
        show();
        break;
      case 'end': if (live && live.id === m.id) settle(); break;
      case 'undo': if (strokes.length) { strokes.pop(); live = null; rebuild(); } break;
      case 'clear': strokes = []; live = null; rebuild(); break;
    }
  };
  // dessin complet (arrivée ou retour d'un joueur) ; s, n : compteurs de l'hôte
  pad.load = (ink, s, n) => {
    finish();
    strokes = ink.strokes; live = null;
    cs = Math.max(ink.s, Math.min(s | 0, MAX_STROKES)); cn = Math.max(ink.n, Math.min(n | 0, MAX_PTS));
    nextId = strokes.reduce((a, st) => Math.max(a, st.id), 0) + 1;
    rebuild();
  };
  // nouvelle manche : feuille blanche
  pad.reset = () => {
    me = null; clearTimeout(flushT); flushT = 0; pend = [];
    strokes = []; live = null; cs = cn = 0; nextId = 1;
    rebuild();
  };
  pad.strokes = () => copy(strokes);
  pad.count = () => strokes.length;
  Object.defineProperty(pad, 'enabled', {
    get: () => enabled,
    set: v => { v = !!v; if (enabled && !v) finish(); enabled = v; canvas.classList.toggle('on', v); }
  });
  resize();
  return pad;
}

// miniature d'un dessin dans un autre canvas (révélation, album)
Pad.thumb = (cv, strokes) => {
  const w = Math.max(1, Math.round((cv.getBoundingClientRect().width || 240) * Math.min(root.devicePixelRatio || 1, 2)));
  cv.width = w; cv.height = Math.round(w * Y / X);
  const c = cv.getContext('2d');
  c.clearRect(0, 0, cv.width, cv.height);
  paint(c, strokes, w / X);
};

// image PNG : la feuille lignée, le dessin, le mot et le prénom du dessinateur
Pad.png = async (strokes, title, sub) => {
  const top = 130, W = X, H = Y + top;
  try { await Promise.all([document.fonts.load('64px "Patrick Hand"'), document.fonts.load('600 26px Nunito')]); } catch (e) {}
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const c = cv.getContext('2d');
  c.fillStyle = PAPER; c.fillRect(0, 0, W, H);
  c.fillStyle = RULE;
  for (let y = 31; y < H; y += 32) c.fillRect(0, y, W, 1.5);
  c.fillStyle = MARGIN; c.globalAlpha = .55; c.fillRect(52, 0, 2, H); c.globalAlpha = 1;
  // les traits sur un calque à part, pour que la gomme n'efface pas la feuille
  const layer = document.createElement('canvas'); layer.width = X; layer.height = Y;
  paint(layer.getContext('2d'), strokes, 1);
  c.drawImage(layer, 0, top);
  c.fillStyle = COLORS.ink; c.textBaseline = 'alphabetic';
  c.font = '64px "Patrick Hand", "Comic Sans MS", cursive';
  c.fillText(String(title).slice(0, 30), 76, 72, W - 110);
  c.fillStyle = '#56628c'; c.font = '600 26px Nunito, system-ui, sans-serif';
  c.fillText(String(sub).slice(0, 80), 78, 112, W - 110);
  return new Promise(res => cv.toBlob(res, 'image/png'));
};

root.Pad = Pad;
})(window);
