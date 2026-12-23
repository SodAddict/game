# Le Pendu

Jeu du pendu dans le navigateur, à plusieurs : **sur le même écran** ou **en ligne**, chacun sur son appareil (ordinateur, tablette, téléphone).

En ligne : https://game.novabyte-lab.com/games/pendu/ (l'un des mini-jeux du hub, voir le [README du hub](../../README.md))

**En français et en anglais** (« Hangman ») : bouton FR/EN, ou `?lang=en` dans l'adresse. Le clavier passe en AZERTY ou QWERTY, et les mots au hasard sont tirés dans la langue de la partie. En ligne, chacun garde sa langue pour l'affichage (journal et messages compris) ; les mots, eux, sont dans la langue de l'hôte, et les invités en sont prévenus.

## Modes de jeu

- **Sur ce même écran** : on ajoute les joueurs et on se passe l'appareil.
- **En ligne, à distance** : l'hôte crée une salle et partage le code à 5 caractères (ou le lien d'invitation). Les autres rejoignent depuis n'importe où dans le monde. Si un joueur se déconnecte, son tour est sauté ; il retrouve son score en revenant avec le même prénom. Pendant une manche où il a choisi le mot secret, le meneur ne peut revenir que **depuis le même appareil** (le même navigateur, qui garde une clé aléatoire) : personne d'autre ne peut prendre sa place pour voir le mot. Si l'hôte ferme la page, la partie s'arrête.
- **Journal de la partie** : bouton « Journal » pendant la partie et sur l'écran de fin. Il garde tout l'historique (mots ou thèmes de chaque manche, lettres et mots proposés, résultats, points, arrivées et départs, classement final) et peut être copié. En ligne, tout le monde voit le même, et il ne révèle jamais le mot secret avant la fin de la manche.
- **Discussion** (en ligne) : un chat écrit, ouvert depuis le bouton « Discussion », avec compteur de non-lus et historique pour les joueurs qui arrivent. Pendant une manche, un message contenant le mot secret est masqué. Émojis : bouton 😊 avec une grille, smileys texte convertis automatiquement (`:)` → 🙂, `<3` → ❤️…), messages d'émojis seuls affichés en grand.

La connexion en ligne est en pair-à-pair (WebRTC, via [PeerJS](https://peerjs.com) et son serveur public gratuit) : pas de serveur à héberger, le site reste 100 % statique.

## Règles

- Chaque manche, un **meneur** (à tour de rôle) choisit :
  - **un mot secret de son choix** (avec un indice facultatif) : il ne joue pas cette manche ;
  - ou **un mot au hasard** dans un thème : tout le monde devine, lui compris.
- Les joueurs proposent des lettres **chacun leur tour** (option : une bonne lettre = on rejoue).
- On peut tenter le mot entier : s'il est faux, ça compte comme une erreur.
- Avec 1 joueur : mode solo, mots tirés au hasard.

| Action | Points |
| --- | --- |
| Bonne lettre | +10 par occurrence |
| Mot trouvé | +50 (+10 par lettre encore cachée si mot entier proposé) |
| Meneur, par erreur des joueurs | +5 |
| Meneur, si personne ne trouve | +30 |

Réglages : 6, 8 ou 10 erreurs permises, durée de la partie (1 à 3 tours de meneur).

## Thèmes

11 thèmes de 100 mots chacun, en français dans [js/words.js](js/words.js) et en anglais dans [js/words-en.js](js/words-en.js) (mêmes identifiants de thèmes). Le thème « Torride » / « Spicy » (18+) est exclu du tirage « Tous les thèmes ».

## Fichiers

- `index.html` : la page
- `css/style.css` : le style (responsive, thème clair et sombre)
- `js/strings.js` : les textes du jeu, en français et en anglais
- `js/words.js`, `js/words-en.js` : les thèmes et les mots, en français et en anglais
- `js/game.js` : les règles, l'affichage et le mode en ligne
- partagés avec le hub et les autres jeux : `../../js/i18n.js` (traductions), `../../css/base.css` (style commun), `../../fonts/` (polices), `../../js/vendor/peerjs.min.js` (mode en ligne)

Pour jouer en local sans Internet : ouvrir `index.html` (le mode en ligne demande une connexion).
