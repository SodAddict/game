/* Traductions, partagées par le hub et tous les jeux (chaque jeu charge ../js/i18n.js).
   Langue : ?lang=fr|en dans l'adresse, sinon le dernier choix, sinon celle du navigateur.
   Dans la page : data-t (texte), data-th (HTML de confiance), data-tp (placeholder), data-ta (aria-label). */
(function (root) {
  const LANGS = ['fr', 'en'], KEY = 'nb.lang';
  const dict = {};
  function detect() {
    const q = new URLSearchParams(location.search).get('lang');
    if (LANGS.includes(q)) { try { localStorage.setItem(KEY, q); } catch (e) {} return q; }
    try { const s = localStorage.getItem(KEY); if (LANGS.includes(s)) return s; } catch (e) {}
    return /^fr\b/i.test(navigator.language || '') ? 'fr' : 'en';
  }
  let lang = detect();
  const esc = s => String(s).replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
  function t(key, v = {}) {
    const d = dict[lang] || {};
    const s = key in d ? d[key] : (dict.fr || {})[key];
    if (s == null) return key;
    if (typeof s === 'function') return s(v);
    return String(s).replace(/\{(\w+)\}/g, (_, k) => v[k] ?? '');
  }
  // comme t, pour innerHTML : les valeurs sont échappées, sauf celles dont le nom commence par _
  function th(key, v = {}) {
    const safe = {};
    for (const [k, x] of Object.entries(v)) safe[k] = k[0] === '_' || typeof x !== 'string' ? x : esc(x);
    return t(key, safe);
  }
  function apply(el = document) {
    document.documentElement.lang = lang;
    el.querySelectorAll('[data-t]').forEach(e => { e.textContent = t(e.dataset.t); });
    el.querySelectorAll('[data-th]').forEach(e => { e.innerHTML = t(e.dataset.th); });
    el.querySelectorAll('[data-tp]').forEach(e => { e.placeholder = t(e.dataset.tp); });
    el.querySelectorAll('[data-ta]').forEach(e => { e.setAttribute('aria-label', t(e.dataset.ta)); });
    const d = dict[lang] || {};
    if (d['doc.title']) document.title = t('doc.title');
    const md = document.querySelector('meta[name=description]');
    if (md && d['doc.desc']) md.content = t('doc.desc');
  }
  function set(l) {
    if (!LANGS.includes(l)) return;
    lang = l;
    try { localStorage.setItem(KEY, l); } catch (e) {}
    apply();
  }
  const add = (l, d) => { dict[l] = Object.assign(dict[l] || {}, d); };
  root.I18N = {t, th, apply, set, add, esc, LANGS, get lang() { return lang; }, get other() { return lang === 'fr' ? 'en' : 'fr'; }};
})(window);
