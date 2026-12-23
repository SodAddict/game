{
const {t} = I18N;
const esc = I18N.esc;
const $ = id => document.getElementById(id);

I18N.add('fr', {
  'doc.title': 'Mini-jeux entre amis',
  'doc.desc': 'Des mini-jeux à jouer entre amis, sur le même écran ou en ligne : le pendu, 4 en ligne, dessine et devine, petit bac, yams, bataille navale, morpion et allumettes.',
  'title': 'Mini-jeux', 'lang.other': 'EN', 'lang.switch': 'Switch to English',
  'hero': 'Choisis un jeu et <span class="hl">joue entre amis</span>.',
  'sub': 'Sur le même écran ou en ligne, chacun sur son appareil. Gratuit et sans inscription.',
  'play': 'Jouer', 'soon': 'Bientôt', 'new': 'Nouveau',
  'players': ({min, max}) => min === max ? `${min} joueurs` : `${min} à ${max} joueurs`,
  'mode.local': 'Même écran', 'mode.online': 'En ligne', 'mode.bot': 'Contre l\'ordinateur', 'mode.solo': 'Solo',
  'playAria': 'Jouer : {name}',
  'foot': 'En ligne, les parties se jouent en direct entre vos appareils (pair à pair) : rien n\'est enregistré sur un serveur.'
});
I18N.add('en', {
  'doc.title': 'Mini games to play with friends',
  'doc.desc': 'Mini games to play with friends, on the same screen or online: hangman, 4 in a row, draw & guess, categories, five dice, sea battle, five in a row and matchsticks.',
  'title': 'Mini games', 'lang.other': 'FR', 'lang.switch': 'Passer en français',
  'hero': 'Pick a game and <span class="hl">play with friends</span>.',
  'sub': 'On the same screen or online, each on their own device. Free, no sign-up.',
  'play': 'Play', 'soon': 'Coming soon', 'new': 'New',
  'players': ({min, max}) => min === max ? `${min} players` : `${min} to ${max} players`,
  'mode.local': 'Same screen', 'mode.online': 'Online', 'mode.bot': 'Vs computer', 'mode.solo': 'Solo',
  'playAria': 'Play {name}',
  'foot': 'Online games run directly between your devices (peer-to-peer): nothing is stored on a server.'
});

const pick = o => (o && (o[I18N.lang] || o.fr)) || '';
function render() {
  const L = I18N.lang;
  $('games').innerHTML = (window.GAMES || []).map(g => {
    const name = pick(g.name), [min, max] = g.players || [1, 1];
    const tags = (g.modes || []).map(m => `<li>${esc(t('mode.' + m))}</li>`).join('');
    const badge = g.soon ? `<span class="badge soon">${esc(t('soon'))}</span>` : g.isNew ? `<span class="badge">${esc(t('new'))}</span>` : '';
    // art : texte SVG, ou fonction de la langue quand le dessin contient des mots
    const art = typeof g.art === 'function' ? g.art(L) : g.art || '';
    const body = `<div class="art">${art}</div>
      <div class="body">
        <h2>${esc(name)}${badge}</h2>
        <p>${esc(pick(g.desc))}</p>
        ${g.soon ? '' : `<p class="players">${esc(t('players', {min, max}))}</p>`}
        ${tags ? `<ul class="modes">${tags}</ul>` : ''}
        ${g.soon ? '' : `<span class="btn main">${esc(t('play'))} →</span>`}
      </div>`;
    if (g.soon || !g.url) return `<li class="game soon">${body}</li>`;
    const url = g.url + (g.url.includes('?') ? '&' : '?') + 'lang=' + L;
    return `<li class="game"><a href="${esc(url)}" aria-label="${esc(t('playAria', {name}))}">${body}</a></li>`;
  }).join('');
}

$('langBtn').addEventListener('click', () => { I18N.set(I18N.other); render(); });
I18N.apply();
if (new URLSearchParams(location.search).has('lang')) history.replaceState(null, '', location.pathname);
render();
}
