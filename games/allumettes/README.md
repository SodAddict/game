# Les allumettes

Le jeu de Nim dans le navigateur, celui qu'on joue avec des allumettes sur une table de café : chacun son tour, on retire des allumettes, et celui qui prend la dernière perd. À deux ou plus **sur le même écran**, **contre l'ordinateur** ou **en ligne**, chacun sur son appareil (ordinateur, tablette, téléphone).

En ligne : https://game.novabyte-lab.com/games/allumettes/ (l'un des mini-jeux du hub, voir le [README du hub](../../README.md))

**En français et en anglais** (« Matchsticks ») : bouton FR/EN, ou `?lang=en` dans l'adresse. En ligne, chacun garde sa langue, journal et messages compris.

## Modes de jeu

- **Sur ce même écran** : on ajoute les joueurs et on se passe l'appareil. Avec un seul joueur, on affronte l'ordinateur (facile, moyen ou imbattable).
- **En ligne, à distance** : l'hôte crée une salle et partage le code à 5 caractères (ou le lien d'invitation). Les autres rejoignent depuis n'importe où. Les joueurs qui ne sont pas dans la manche la regardent en direct. Si un joueur de la manche se déconnecte, la manche se met en pause : il la reprend en revenant avec le même prénom, ou l'hôte donne la victoire à l'autre. Si l'hôte ferme la page, la partie s'arrête.
- **Journal de la partie** : bouton « Journal » pendant la partie et sur l'écran de fin. Il garde tout l'historique (manches, allumettes prises, gagnants, points, arrivées et départs, classement final) et peut être copié. En ligne, tout le monde voit le même.
- **Discussion** (en ligne) : un chat écrit avec compteur de non-lus, historique pour les joueurs qui arrivent et émojis (bouton 😊, smileys texte convertis : `:)` → 🙂, `<3` → ❤️…).

La connexion en ligne est en pair-à-pair (WebRTC, via [PeerJS](https://peerjs.com) et son serveur public gratuit) : pas de serveur à héberger, le site reste 100 % statique. C'est l'hôte qui applique les règles : un invité n'envoie que ses coups, et l'hôte vérifie chacun d'eux (son tour, une seule rangée, pas plus qu'il n'en reste). Il n'y a rien de secret dans ce jeu : tout le monde reçoit le même état.

## Règles

Deux dispositions, au choix :

| Disposition | Départ | Un coup |
| --- | --- | --- |
| Pyramide (par défaut) | 4 rangées : 1, 3, 5, 7 allumettes | autant d'allumettes qu'on veut, toutes dans une seule rangée |
| Tas | un tas de 21 allumettes | 1, 2 ou 3 allumettes |

- Par défaut, celui qui prend la dernière allumette **perd**. Le réglage « La dernière allumette : gagne » inverse la règle. La règle reste écrite sous le plateau pendant la partie.
- Celui qui n'a pas commencé la manche précédente commence la suivante.
- À plus de deux joueurs : **le gagnant reste**, le perdant passe en fin de file et le suivant entre en jeu (c'est lui qui commence).
- On peut abandonner une manche : l'autre la gagne.

| Résultat | Points |
| --- | --- |
| Victoire | +3 |

Il n'y a jamais de match nul.

Réglages : disposition ; règle de la dernière allumette ; durée de 1 à 7 manches à deux, ou de 1 à 4 tours à plus (un tour = assez de manches pour que chacun entre en jeu) ; niveau de l'ordinateur.

On choisit les allumettes en les touchant : toucher une allumette la choisit avec toutes celles à sa droite dans la même rangée (au tas, 3 au plus), puis « Prendre ». Au clavier : flèches haut et bas pour la rangée, gauche et droite pour le nombre (ou un chiffre), Entrée pour prendre, Échap pour annuler.

## L'ordinateur

- **Facile** : il joue au hasard (sans prendre exprès la dernière allumette quand elle fait perdre).
- **Moyen** : il joue le coup parfait 6 fois sur 10.
- **Imbattable** : toujours le coup parfait. À la pyramide, il ramène la somme de Nim (le « ou exclusif » des rangées) à zéro, et quand la dernière perd, il laisse un nombre impair de rangées à 1 dès qu'il ne reste plus que des rangées de 0 ou 1. Au tas, il laisse un multiple de 4 plus 1 (la dernière perd) ou un multiple de 4 (la dernière gagne).

La pyramide 1-3-5-7 est perdante pour celui qui commence si l'autre ne se trompe jamais (avec les deux règles), comme le tas de 21 quand la dernière perd. Comme on alterne qui commence, on peut battre l'imbattable une manche sur deux… à condition de connaître son secret. Après une défaite contre lui, un bouton « Le secret de l'ordinateur » l'explique, et l'explication reste ensuite dans les règles de l'accueil.

## Fichiers

- `index.html` : la page
- `css/style.css` : le style (responsive, thème clair et sombre)
- `js/strings.js` : les textes du jeu, en français et en anglais
- `js/engine.js` : les coups légaux, la fin de partie, le jeu parfait et les niveaux de l'ordinateur (se charge aussi dans Node pour les tests)
- `js/game.js` : les règles de la partie, l'affichage et le mode en ligne
- partagés avec le hub et les autres jeux : `../../js/i18n.js` (traductions), `../../css/base.css` (style commun), `../../fonts/` (polices), `../../js/vendor/peerjs.min.js` (mode en ligne)

Sauvegarde locale sous le préfixe `nim.` (partie en cours sur le même écran, prénoms, secret dévoilé).

Pour jouer en local sans Internet : ouvrir `index.html` (le mode en ligne demande une connexion).
