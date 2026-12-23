# Mini-jeux

Le hub des mini-jeux à jouer entre amis, sur le même écran ou en ligne : on arrive sur la page, on choisit son jeu. En français et en anglais (bouton FR/EN).

En ligne : https://game.novabyte-lab.com

| Jeu | Adresse | Dépôt |
| --- | --- | --- |
| Le Pendu / Hangman | https://pendu.novabyte-lab.com | SodAddict/pendugame |
| 4 en ligne / 4 in a Row | https://puissance4.novabyte-lab.com | SodAddict/puissance4 |

## Ajouter un jeu

1. **Le jeu lui-même** : un dossier, un dépôt GitHub et un sous-domaine, comme les autres (fichier `CNAME` dans le dépôt, GitHub Pages activé sur `main`, enregistrement DNS `CNAME <sous-domaine> → sodaddict.github.io`). Partir du Pendu ou de 4 en ligne donne tout de suite le mode en ligne, le journal, la discussion et les deux langues.
2. **Les deux langues** : copier `js/i18n.js` (le même fichier partout), écrire les textes dans `js/strings.js` (une liste en français, une en anglais, mêmes clés) et marquer la page avec `data-t` (texte), `data-th` (HTML), `data-tp` (placeholder) et `data-ta` (aria-label). La langue arrive par `?lang=fr` ou `?lang=en` depuis le hub, puis le choix est retenu.
3. **Le lien retour** : dans l'en-tête du jeu, `<a class="hub-link" id="hubLink" href="https://game.novabyte-lab.com/" data-t="hub">← Tous les jeux</a>`.
4. **La carte dans le hub** : ajouter une entrée dans [js/games.js](js/games.js), dans l'ordre d'affichage :

```js
{
  id: 'morpion',
  url: 'https://morpion.novabyte-lab.com/',
  name: {fr: 'Morpion', en: 'Tic-tac-toe'},
  desc: {fr: 'Une phrase en français.', en: 'One sentence in English.'},
  players: [1, 2],
  modes: ['local', 'online', 'bot'],   // local, online, bot, solo
  isNew: true,                          // badge « Nouveau » (facultatif)
  art: `<svg viewBox="0 0 120 80" aria-hidden="true">…</svg>`
}
```

Pour le dessin, les classes `ink`, `red`, `line`, `txt`, `frame`, `holed`, `redd`, `blued`, `yeld` et `win` suivent automatiquement le thème clair ou sombre (voir `css/style.css`). Une entrée avec `soon: true` affiche une carte « Bientôt », sans lien.

5. Changer le numéro `?v=` des fichiers dans `index.html` pour que les navigateurs prennent la nouvelle version.

## Fichiers

- `index.html` : la page
- `css/style.css` : le style (responsive, thème clair et sombre)
- `js/i18n.js` : les traductions (commun à tous les jeux)
- `js/games.js` : la liste des jeux
- `js/hub.js` : les textes du hub et l'affichage des cartes
- `CNAME` : le domaine utilisé par GitHub Pages
