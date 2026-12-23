/* Les jeux du hub, dans l'ordre d'affichage.
   Ajouter un jeu : une nouvelle entrée ci-dessous (voir README.md).
   - url     : dossier du jeu dans ce dépôt, ex. 'games/pendu/' (le hub y ajoute ?lang=fr ou ?lang=en)
   - name    : nom affiché, en français et en anglais
   - desc    : une ou deux phrases, en français et en anglais
   - players : [min, max]
   - modes   : 'local' (même écran), 'online' (en ligne), 'bot' (contre l'ordinateur), 'solo'
   - isNew   : true pour afficher « Nouveau »
   - soon    : true pour un jeu annoncé, pas encore jouable (pas de lien)
   - art     : dessin SVG (viewBox 0 0 120 80), ou L => dessin si le dessin contient des mots (L : 'fr' ou 'en'). Classes (css/style.css) : ink, red, line, txt, frame, frame dash, holed, redd, blued, yeld, win */
window.GAMES = [
  {
    id: 'pendu',
    url: 'games/pendu/',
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
    url: 'games/4enligne/',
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
    id: 'dessin',
    url: 'games/dessin/',
    name: {fr: 'Dessine et devine', en: 'Draw & Guess'},
    desc: {
      fr: 'Chacun son tour, un joueur dessine un mot et les autres le devinent avant la fin du chrono. En ligne de 2 à 10, ou en soirée sur le même écran.',
      en: 'Take turns: one player draws a word and the others guess it before the timer runs out. Online for 2 to 10, or as a party game on one screen.'
    },
    players: [2, 10],
    modes: ['online', 'local'],
    isNew: true,
    art: L => `<svg viewBox="0 0 120 80" aria-hidden="true">
      <rect class="frame" x="8" y="8" width="62" height="48" rx="6"/>
      <path class="ink" d="M27 48C21 40 23 30 29 27L28 17L35 23C38 22 41 22 44 23L51 17L50 27C56 30 58 40 52 48Z"/>
      <path class="ink" d="M34 35h.5M44 35h.5"/>
      <path class="line" d="M37 41q2 2 4 0M30 41h-9M30 44l-8 3M48 41h9M48 44l8 3"/>
      ${L === 'en' ? '<path class="line" d="M24 72h10M40 72h10M56 72h10"/><text class="txt" x="41" y="68">A</text>'
        : '<path class="line" d="M16 72h10M32 72h10M48 72h10M64 72h10"/><text class="txt" x="50" y="68">A</text>'}
      <path class="red" d="M80 12h32a4 4 0 0 1 4 4v14a4 4 0 0 1-4 4h-20l-7 6 1-6h-6a4 4 0 0 1-4-4v-14a4 4 0 0 1 4-4z"/>
      <text class="txt" transform="translate(96 28) scale(.8)" text-anchor="middle">${L === 'en' ? 'Cat?' : 'Chat ?'}</text>
    </svg>`
  },
  {
    id: 'petitbac',
    url: 'games/petitbac/',
    name: {fr: 'Petit Bac', en: 'Categories'},
    desc: {
      fr: 'Une lettre, des catégories : un pays, un animal, un prénom… Le premier qui a tout rempli crie Stop ! Correction par votes, en ligne ou sur papier.',
      en: 'One letter, a list of categories: a country, an animal, a name… The first to fill them all shouts Stop! Answers judged by vote, online or on paper.'
    },
    players: [2, 10],
    modes: ['online', 'local'],
    isNew: true,
    art: L => `<svg viewBox="0 0 120 80" aria-hidden="true">
      <rect class="frame" x="6" y="5" width="108" height="70" rx="7"/>
      <path class="holed" d="M12 29h66M12 47h76M12 65h76"/>
      <rect class="yeld" x="83" y="9" width="25" height="28" rx="4" transform="rotate(-6 95 23)"/>
      <text class="txt redd" transform="translate(95.5 33) scale(1.45)" text-anchor="middle">B</text>
      ${(L === 'en' ? ['Country: Brazil', 'Animal: Bear', 'Name: …'] : ['Pays : Brésil', 'Animal : Baleine', 'Prénom : …'])
        .map((x, i) => `<text class="txt" transform="translate(14 ${26 + i * 18}) scale(.62)">${x}</text>`).join('')}
      <circle class="red" cx="101" cy="60" r="8"/>
      <path class="red" d="M101 55v5l3 2"/>
    </svg>`
  },
  {
    id: 'yams',
    url: 'games/yams/',
    name: {fr: 'Yams', en: 'Five Dice'},
    desc: {
      fr: 'Cinq dés, trois lancers, une feuille à remplir : brelan, full, suites et Yams. Seul pour battre ton record, contre l\'ordinateur, ou jusqu\'à 10 chacun son tour.',
      en: 'Five dice, three rolls, one sheet to fill: three of a kind, full house, straights and five of a kind. On your own to beat your best, against the computer, or up to 10 taking turns.'
    },
    players: [1, 10],
    modes: ['local', 'online', 'bot', 'solo'],
    isNew: true,
    art: `<svg viewBox="0 0 120 80" aria-hidden="true">
      <g transform="rotate(3 82 40)"><rect class="frame" x="50" y="4" width="64" height="72" rx="5"/>
        <path class="line" d="M50 26h64M50 49h64M50 64h64"/>
        <path class="win" d="M55 43h54"/>
        <text class="txt" x="55" y="21">Full</text><text class="txt" x="109" y="21" text-anchor="end">25</text>
        <text class="txt" x="55" y="41">Yams</text><text class="txt" x="109" y="41" text-anchor="end">50</text></g>
      <g transform="rotate(-10 18 52)"><rect class="frame" x="6" y="40" width="24" height="24" rx="5"/><path class="ink" d="M12 46h0M24 58h0M18 52h0"/></g>
      <g transform="rotate(8 46 62)"><rect class="frame" x="34" y="50" width="24" height="24" rx="5"/><path class="ink" d="M40 56h0M52 56h0M40 68h0M52 68h0"/></g>
      <g transform="rotate(-6 30 22)"><rect class="frame" x="17" y="9" width="26" height="26" rx="5"/><rect class="red" x="17" y="9" width="26" height="26" rx="5"/>
        ${[15, 22, 29].flatMap(y => [23.5, 36.5].map(x => `<circle class="redd" cx="${x}" cy="${y}" r="2.1"/>`)).join('')}</g>
    </svg>`
  },
  {
    id: 'bataille',
    url: 'games/bataille/',
    name: {fr: 'Bataille navale', en: 'Sea Battle'},
    desc: {
      fr: 'Cache ta flotte, puis tire chacun son tour : « B7 ! Touché ! » Le premier qui coule toute la flotte de l\'autre gagne. Contre l\'ordinateur, sur le même écran ou en ligne.',
      en: 'Hide your fleet, then take turns firing: “B7! Hit!” The first to sink the whole enemy fleet wins. Against the computer, on the same screen or online.'
    },
    players: [1, 10],
    modes: ['local', 'online', 'bot'],
    isNew: true,
    art: `<svg viewBox="0 0 120 80" aria-hidden="true">
      ${[0, 1, 2, 3, 4].flatMap(r => [0, 1, 2, 3, 4, 5, 6].map(c => `<rect class="holed" x="${30 + c * 12}" y="${18 + r * 12}" width="12" height="12"/>`)).join('')}
      ${'ABCDEFG'.split('').map((l, c) => `<text class="txt" transform="translate(${36 + c * 12} 14) scale(.62)" text-anchor="middle">${l}</text>`).join('')}
      ${[1, 2, 3, 4, 5].map((n, r) => `<text class="txt" transform="translate(23 ${28 + r * 12}) scale(.62)" text-anchor="middle">${n}</text>`).join('')}
      <rect class="frame" x="43.5" y="43.5" width="33" height="9" rx="4.5"/>
      <path class="red" d="M44.5 44.5l7 7M51.5 44.5l-7 7M56.5 44.5l7 7M63.5 44.5l-7 7"/>
      ${[[84, 24], [108, 36], [84, 48], [96, 60], [48, 72]].map(([x, y]) => `<circle class="blued" cx="${x}" cy="${y}" r="2.6"/>`).join('')}
    </svg>`
  },
  {
    id: 'morpion',
    url: 'games/morpion/',
    name: {fr: 'Morpion 5', en: 'Five in a Row'},
    desc: {
      fr: 'Le morpion de fond de classe : aligne cinq symboles sur la feuille à carreaux avant les autres. Contre l\'ordinateur, entre amis, ou jusqu\'à 4 sur la même feuille !',
      en: 'The back-of-the-class classic: line up five marks on the squared paper before the others. Against the computer, with friends, or up to 4 on the same sheet!'
    },
    players: [1, 10],
    modes: ['local', 'online', 'bot'],
    isNew: true,
    art: `<svg viewBox="0 0 120 80" aria-hidden="true">
      <rect class="frame" x="14" y="6" width="92" height="68" rx="6"/>
      <path class="holed" d="M25 8v64M36 8v64M47 8v64M58 8v64M69 8v64M80 8v64M91 8v64M16 17h88M16 28h88M16 39h88M16 50h88M16 61h88"/>
      <path class="yeld" d="M29.8 72.8 80.8 21.8 75.2 16.2 24.2 67.2Z"/>
      <path class="red" d="M27.5 63.5l6 6M33.5 63.5l-6 6M38.5 52.5l6 6M44.5 52.5l-6 6M49.5 41.5l6 6M55.5 41.5l-6 6M60.5 30.5l6 6M66.5 30.5l-6 6M71.5 19.5l6 6M77.5 19.5l-6 6M82.5 52.5l6 6M88.5 52.5l-6 6M27.5 41.5l6 6M33.5 41.5l-6 6"/>
      <path class="blued" fill-rule="evenodd" d="M37.5 44.5a4 4 0 1 0 8 0a4 4 0 1 0-8 0ZM38.9 44.5a2.6 2.6 0 1 0 5.2 0a2.6 2.6 0 1 0-5.2 0ZM59.5 44.5a4 4 0 1 0 8 0a4 4 0 1 0-8 0ZM60.9 44.5a2.6 2.6 0 1 0 5.2 0a2.6 2.6 0 1 0-5.2 0ZM48.5 55.5a4 4 0 1 0 8 0a4 4 0 1 0-8 0ZM49.9 55.5a2.6 2.6 0 1 0 5.2 0a2.6 2.6 0 1 0-5.2 0ZM81.5 33.5a4 4 0 1 0 8 0a4 4 0 1 0-8 0ZM82.9 33.5a2.6 2.6 0 1 0 5.2 0a2.6 2.6 0 1 0-5.2 0ZM37.5 22.5a4 4 0 1 0 8 0a4 4 0 1 0-8 0ZM38.9 22.5a2.6 2.6 0 1 0 5.2 0a2.6 2.6 0 1 0-5.2 0ZM70.5 55.5a4 4 0 1 0 8 0a4 4 0 1 0-8 0ZM71.9 55.5a2.6 2.6 0 1 0 5.2 0a2.6 2.6 0 1 0-5.2 0Z"/>
    </svg>`
  },
  {
    id: 'allumettes',
    url: 'games/allumettes/',
    name: {fr: 'Les allumettes', en: 'Matchsticks'},
    desc: {
      fr: 'Le jeu de Nim : retire des allumettes à tour de rôle, et ne prends pas la dernière ! Pyramide 1-3-5-7 ou tas de 21, contre un ordinateur imbattable… ou presque.',
      en: 'The game of Nim: take turns removing matches, and don\'t take the last one! A 1-3-5-7 pyramid or a heap of 21, against an unbeatable computer… almost.'
    },
    players: [1, 10],
    modes: ['local', 'online', 'bot'],
    isNew: true,
    art: `<svg viewBox="0 0 120 80" aria-hidden="true">
      ${[0, 1, 2, 3].flatMap(r => Array.from({length: 2 * r + 1}, (_, k) => {
        const x = 60 + (k - r) * 11, y = 4 + r * 19;
        return `<path class="line" d="M${x} ${y + 7}v10"/><circle class="redd" cx="${x}" cy="${y + 4.5}" r="2.8"/>`;
      })).join('')}
      <path class="ink" d="M75 77 98 61"/>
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
