# 4 en ligne

Jeu d'alignement dans le navigateur : on lâche des pions dans une grille, le premier qui en aligne quatre gagne. À deux ou plus **sur le même écran**, **contre l'ordinateur** ou **en ligne**, chacun sur son appareil (ordinateur, tablette, téléphone).

En ligne : https://game.novabyte-lab.com/games/4enligne/ (l'un des mini-jeux du hub, voir le [README du hub](../../README.md))

**En français et en anglais** (« 4 in a Row ») : bouton FR/EN, ou `?lang=en` dans l'adresse. En ligne, chacun garde sa langue, journal et messages compris.

## Modes de jeu

- **Sur ce même écran** : on ajoute les joueurs et on se passe l'appareil. Avec un seul joueur, on affronte l'ordinateur (facile, moyen ou difficile).
- **En ligne, à distance** : l'hôte crée une salle et partage le code à 5 caractères (ou le lien d'invitation). Les autres rejoignent depuis n'importe où. Les joueurs qui ne sont pas dans la manche la regardent en direct. Si un joueur de la manche se déconnecte, la manche se met en pause : il la reprend en revenant avec le même prénom, ou l'hôte donne la victoire à l'autre. Si l'hôte ferme la page, la partie s'arrête.
- **Journal de la partie** : bouton « Journal » pendant la partie et sur l'écran de fin. Il garde tout l'historique (manches, coups joués, alignements, points, arrivées et départs, classement final) et peut être copié. En ligne, tout le monde voit le même.
- **Discussion** (en ligne) : un chat écrit avec compteur de non-lus, historique pour les joueurs qui arrivent et émojis (bouton 😊, smileys texte convertis : `:)` → 🙂, `<3` → ❤️…).

La connexion en ligne est en pair-à-pair (WebRTC, via [PeerJS](https://peerjs.com) et son serveur public gratuit) : pas de serveur à héberger, le site reste 100 % statique.

## Règles

- Chacun son tour, on lâche un pion dans une colonne : il tombe tout en bas.
- Le premier qui aligne 4 pions (horizontale, verticale ou diagonale) gagne la manche. Grille pleine : match nul.
- Rouge commence ; d'une manche à l'autre, on alterne qui commence.
- À plus de deux joueurs : **le gagnant reste**, le perdant passe en fin de file et le suivant entre en jeu (c'est lui qui commence). Sur un match nul, les deux passent en fin de file.
- On peut abandonner une manche : l'autre la gagne.

| Résultat | Points |
| --- | --- |
| Victoire | +3 |
| Match nul | +1 chacun |

Réglages : grille 7 × 6 (classique) ou 9 × 7 (grande) ; durée de 1 à 7 manches à deux, ou de 1 à 4 tours à plus (un tour = assez de manches pour que chacun entre en jeu) ; niveau de l'ordinateur.

Au clavier : chiffres 1 à 9 pour jouer dans une colonne, flèches gauche et droite pour choisir, Entrée pour lâcher le pion.

## Fichiers

- `index.html` : la page
- `css/style.css` : le style (responsive, thème clair et sombre)
- `js/strings.js` : les textes du jeu, en français et en anglais
- `js/engine.js` : la grille, la détection des alignements et l'ordinateur (minimax avec élagage alpha-bêta)
- `js/game.js` : les règles de la partie, l'affichage et le mode en ligne
- partagés avec le hub et les autres jeux : `../../js/i18n.js` (traductions), `../../css/base.css` (style commun), `../../fonts/` (polices), `../../js/vendor/peerjs.min.js` (mode en ligne)

Pour jouer en local sans Internet : ouvrir `index.html` (le mode en ligne demande une connexion).
