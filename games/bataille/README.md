# Bataille navale

Le jeu de la bataille navale dans le navigateur : chacun cache sa flotte sur une grille de 10 × 10, puis on tire chacun son tour (« B7 ! Touché ! »). Le premier qui coule toute la flotte de l'autre gagne. À deux ou plus **sur le même écran**, **contre l'ordinateur** ou **en ligne**, chacun sur son appareil (ordinateur, tablette, téléphone).

En ligne : https://game.novabyte-lab.com/games/bataille/ (l'un des mini-jeux du hub, voir le [README du hub](../../README.md))

**En français et en anglais** (« Sea Battle ») : bouton FR/EN, ou `?lang=en` dans l'adresse. En ligne, chacun garde sa langue, journal et messages compris.

## Modes de jeu

- **Sur ce même écran** : on ajoute les joueurs et on se passe l'appareil. Un écran de passage (« Passe l'appareil à Léa, sans regarder ») cache tout entre deux placements et après chaque tir ; on peut le désactiver si on se fait confiance. Avec un seul joueur, on affronte l'ordinateur (facile, moyen ou difficile).
- **En ligne, à distance** : l'hôte crée une salle et partage le code à 5 caractères (ou le lien d'invitation). Les autres rejoignent depuis n'importe où. Les deux joueurs placent leur flotte en même temps. Ceux qui ne sont pas dans la manche la regardent en direct : ils voient les tirs et les bateaux coulés, jamais les flottes. Si un joueur de la manche se déconnecte (même pendant le placement), la manche se met en pause : il la reprend en revenant avec le même prénom **depuis le même appareil** et retrouve sa flotte, ou l'hôte donne la victoire à l'autre. (Le même prénom depuis un autre appareil est refusé jusqu'à la fin de la manche : sinon l'adversaire ou un spectateur pourrait prendre la place de l'absent et voir sa flotte.) Si l'hôte ferme la page, la partie s'arrête.
- **Journal de la partie** : bouton « Journal » pendant la partie et sur l'écran de fin. Il garde tout l'historique (manches, flottes prêtes, chaque tir et son résultat, bateaux coulés, précision de chacun, points, arrivées et départs, classement final) et peut être copié. En ligne, tout le monde voit le même.
- **Discussion** (en ligne) : un chat écrit avec compteur de non-lus, historique pour les joueurs qui arrivent et émojis (bouton 😊, smileys texte convertis : `:)` → 🙂, `<3` → ❤️…).

La connexion en ligne est en pair-à-pair (WebRTC, via [PeerJS](https://peerjs.com) et son serveur public gratuit) : pas de serveur à héberger, le site reste 100 % statique.

### Les flottes et l'hôte

Chaque invité ne reçoit de l'hôte que ce qu'il a le droit de voir : sa propre flotte, et chez l'adversaire seulement les bateaux déjà coulés ; un spectateur ne reçoit aucune flotte avant la fin de la manche. Mais **l'hôte, lui, a les deux flottes en mémoire** (c'est son navigateur qui arbitre la partie) : un hôte qui joue et qui fouille dans la console de son navigateur pourrait tricher. C'est un jeu entre amis, pas un jeu de compétition : si personne ne veut jouer contre l'hôte, il peut laisser les autres jouer et regarder.

## Règles

- La flotte : un porte-avions (5 cases), un croiseur (4), deux contre-torpilleurs (3) et un torpilleur (2), soit 17 cases. Les bateaux sont droits, à l'horizontale ou à la verticale.
- Placement : on choisit un bateau, on touche une case ; on touche un bateau posé pour le prendre, encore une fois pour le tourner (ou bouton « Tourner », touche R), et on peut le faire glisser. « Au hasard » place toute la flotte. On valide avec « Prêt ». En ligne, on peut revenir modifier sa flotte tant que l'autre n'est pas prêt.
- Chacun son tour, on tire sur une case de la grille adverse : à l'eau, touché ou touché-coulé. Le premier joueur de la manche tire en premier, et on alterne d'une manche à l'autre.
- Le premier qui coule toute la flotte de l'autre gagne la manche. Il n'y a pas de match nul.
- À plus de deux joueurs : **le gagnant reste**, le perdant passe en fin de file et le suivant entre en jeu (c'est lui qui commence).
- On peut abandonner une manche : l'autre la gagne.

| Résultat | Points |
| --- | --- |
| Victoire | +3 |

Réglages : « Les bateaux ne se touchent pas, même par un coin » (activé par défaut) ; « Qui touche rejoue » (désactivé par défaut) ; écran de passage sur le même écran (activé par défaut) ; durée de 1 à 7 manches à deux, ou de 1 à 4 tours à plus (un tour = assez de manches pour que chacun entre en jeu) ; niveau de l'ordinateur.

L'ordinateur : facile tire au hasard et suit parfois un touché (environ 90 tirs pour couler une flotte) ; moyen chasse en damier puis suit le bateau touché dans les deux sens, en écartant les cases autour des bateaux coulés (environ 45 à 50 tirs) ; difficile tient une carte de probabilité de toutes les positions encore possibles (environ 40 à 45 tirs).

Au clavier : flèches pour viser et Entrée pour tirer, ou taper une case (B, puis 7, puis Entrée ; Échap efface). Pendant le placement : flèches, Entrée pour poser ou prendre un bateau, R pour le tourner, 1 à 5 pour choisir un bateau.

## Fichiers

- `index.html` : la page
- `css/style.css` : le style (responsive, thème clair et sombre)
- `js/strings.js` : les textes du jeu, en français et en anglais
- `js/engine.js` : la flotte (vérification, placement au hasard) et l'ordinateur (3 niveaux)
- `js/game.js` : les règles de la partie, l'affichage, le placement, et le mode en ligne (avec la copie filtrée envoyée à chaque invité)
- partagés avec le hub et les autres jeux : `../../js/i18n.js` (traductions), `../../css/base.css` (style commun), `../../fonts/` (polices), `../../js/vendor/peerjs.min.js` (mode en ligne)

Pour jouer en local sans Internet : ouvrir `index.html` (le mode en ligne demande une connexion).
