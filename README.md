# Mini-jeux

Les mini-jeux à jouer entre amis, sur le même écran ou en ligne, réunis sur un seul site : on arrive sur le hub, on choisit son jeu. En français et en anglais (bouton FR/EN, choix retenu pour tout le site).

En ligne : https://game.novabyte-lab.com

| Jeu | Adresse | Dossier |
| --- | --- | --- |
| Le Pendu / Hangman | https://game.novabyte-lab.com/games/pendu/ | [games/pendu/](games/pendu/) |
| 4 en ligne / 4 in a Row | https://game.novabyte-lab.com/games/4enligne/ | [games/4enligne/](games/4enligne/) |

Les anciennes adresses (pendu.novabyte-lab.com, puissance4.novabyte-lab.com, et game.novabyte-lab.com/pendu/ ou /4enligne/) redirigent ici, liens d'invitation compris.

## Organisation

```
index.html, css/style.css, js/hub.js   le hub
js/games.js                            la liste des jeux affichés
js/i18n.js                             les traductions, partagées par le hub et tous les jeux
css/base.css                           le style commun aux jeux (couleurs, boutons, salon, journal, discussion…)
fonts/                                 les polices Nunito et Patrick Hand (licence SIL OFL)
js/vendor/peerjs.min.js                PeerJS 1.5.4 pour le mode en ligne (licence MIT)
games/pendu/, games/4enligne/          un dossier par jeu (sa page, son style propre, ses textes)
404.html                               page « introuvable », qui redirige aussi les anciennes adresses des jeux
CNAME                                  le domaine utilisé par GitHub Pages
```

Tout est servi par le site lui-même : aucune police ni bibliothèque n'est chargée ailleurs (seule la mise en relation des parties en ligne passe par le serveur public de PeerJS). Les fichiers communs restent en cache d'un jeu à l'autre, et le hub prépare un jeu dès que le pointeur s'approche de sa carte (comme chaque jeu pour le lien retour), si bien que le clic l'ouvre presque instantanément dans les navigateurs compatibles.

Tout est sur la même adresse : la langue choisie et les prénoms retenus valent pour tout le site (chaque jeu range ses sauvegardes sous son propre préfixe : `pendu.`, `q4.`).

## Ajouter un jeu

1. **Un dossier** dans `games/`, par exemple `games/morpion/`, avec son `index.html`, son `css/` et son `js/`. Partir du Pendu ou de 4 en ligne donne tout de suite le mode en ligne (PeerJS, avec un préfixe de salle propre au jeu), le journal, la discussion et les deux langues.
2. **Le style et les langues** : charger `../../css/base.css` avant le style du jeu, puis `../../js/i18n.js` (polices : `../../fonts/`, PeerJS : `../../js/vendor/peerjs.min.js`), écrire les textes dans le `js/strings.js` du jeu (une liste en français, une en anglais, mêmes clés) et marquer la page avec `data-t` (texte), `data-th` (HTML), `data-tp` (placeholder) et `data-ta` (aria-label).
3. **Le lien retour** dans l'en-tête : `<a class="hub-link" id="hubLink" href="../../" data-t="hub">← Tous les jeux</a>`.
4. **La carte dans le hub** : une entrée dans [js/games.js](js/games.js), dans l'ordre d'affichage :

```js
{
  id: 'morpion',
  url: 'games/morpion/',
  name: {fr: 'Morpion', en: 'Tic-tac-toe'},
  desc: {fr: 'Une phrase en français.', en: 'One sentence in English.'},
  players: [1, 2],
  modes: ['local', 'online', 'bot'],   // local, online, bot, solo
  isNew: true,                          // badge « Nouveau » (facultatif)
  art: `<svg viewBox="0 0 120 80" aria-hidden="true">…</svg>`
}
```

Pour le dessin, les classes `ink`, `red`, `line`, `txt`, `frame`, `holed`, `redd`, `blued`, `yeld` et `win` suivent automatiquement le thème clair ou sombre (voir `css/style.css`). Une entrée avec `soon: true` affiche une carte « Bientôt », sans lien.

5. Si un jeu change un jour de dossier, ajouter son ancien chemin dans `404.html` pour que les anciens liens suivent.
6. Changer le numéro `?v=` des fichiers modifiés dans les `index.html`, pour que les navigateurs prennent la nouvelle version. Un `git push` sur `main` suffit ensuite : pas de nouveau dépôt ni de DNS à créer.
