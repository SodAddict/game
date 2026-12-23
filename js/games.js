/* Les jeux du hub, dans l'ordre d'affichage.
   Ajouter un jeu : une nouvelle entrée ci-dessous (voir README.md).
   - url     : adresse du jeu (le hub y ajoute ?lang=fr ou ?lang=en)
   - name    : nom affiché, en français et en anglais
   - desc    : une ou deux phrases, en français et en anglais
   - players : [min, max]
   - modes   : 'local' (même écran), 'online' (en ligne), 'bot' (contre l'ordinateur), 'solo'
   - isNew   : true pour afficher « Nouveau »
   - soon    : true pour un jeu annoncé, pas encore jouable (pas de lien)
   - art     : dessin SVG (viewBox 0 0 120 80). Classes de couleur : ink, red, blue, yel, hole, line */
window.GAMES = [
  {
    id: 'pendu',
    url: 'https://pendu.novabyte-lab.com/',
    name: {fr: 'Le Pendu', en: 'Hangman'},
    desc: {
      fr: 'Devine le mot lettre par lettre avant d\'être pendu. Mot secret choisi par un meneur, ou tiré au hasard parmi 11 thèmes.',
      en: 'Guess the word letter by letter before you get hanged. A secret word picked by a setter, or a random one from 11 themes.'
    },
    players: [1, 10],
    modes: ['local', 'online', 'solo'],
    art: `<svg viewBox="0 0 120 80" aria-hidden="true">
      <path class="ink" d="M14 72h44M24 72V10h34v8M24 26l14-16"/>
      <circle class="red" cx="58" cy="26" r="7"/>
      <path class="red" d="M58 33v18M58 38l-8 8M58 38l8 8M58 51l-7 11M58 51l7 11"/>
      <path class="line" d="M74 60h8M86 60h8M98 60h8"/>
      <text class="txt" x="74" y="56">A</text><text class="txt" x="98" y="56">E</text>
    </svg>`
  },
  {
    id: '4enligne',
    url: 'https://puissance4.novabyte-lab.com/',
    name: {fr: '4 en ligne', en: '4 in a Row'},
    desc: {
      fr: 'Lâche tes pions dans la grille et aligne-en quatre avant l\'autre. Contre l\'ordinateur, entre amis, ou à plusieurs : le gagnant reste !',
      en: 'Drop your discs into the grid and line up four before the other player. Against the computer, with a friend, or in a group: winner stays on!'
    },
    players: [1, 10],
    modes: ['local', 'online', 'bot'],
    isNew: true,
    art: `<svg viewBox="0 0 120 80" aria-hidden="true">
      <rect class="frame" x="22" y="6" width="76" height="68" rx="8"/>
      ${[0, 1, 2, 3, 4].flatMap(r => [0, 1, 2, 3, 4, 5].map(c => {
        const v = ({'4,0': 'red', '3,1': 'red', '2,2': 'red', '1,3': 'red', '4,1': 'blue', '4,2': 'blue', '3,2': 'blue', '4,3': 'red', '3,3': 'blue', '2,3': 'blue', '4,4': 'blue'})[r + ',' + c] || 'hole';
        return `<circle class="${v}d" cx="${30 + c * 12}" cy="${15 + r * 13}" r="5"/>`;
      })).join('')}
      <path class="win" d="M30 67 66 28"/>
    </svg>`
  },
  {
    id: 'soon',
    soon: true,
    name: {fr: 'D\'autres jeux arrivent…', en: 'More games on the way…'},
    desc: {
      fr: 'De nouveaux mini-jeux à jouer entre amis, sur le même écran ou en ligne.',
      en: 'New mini games to play with friends, on the same screen or online.'
    },
    players: [1, 10],
    modes: [],
    art: `<svg viewBox="0 0 120 80" aria-hidden="true">
      <rect class="frame dash" x="34" y="14" width="52" height="52" rx="10"/>
      <circle class="yeld" cx="48" cy="28" r="4"/><circle class="yeld" cx="72" cy="52" r="4"/><circle class="yeld" cx="60" cy="40" r="4"/>
      <circle class="yeld" cx="72" cy="28" r="4"/><circle class="yeld" cx="48" cy="52" r="4"/>
    </svg>`
  }
];
