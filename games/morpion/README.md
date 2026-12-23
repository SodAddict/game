# Morpion 5

Le morpion de fond de classe, dans le navigateur : sur une feuille à carreaux, chacun son tour dessine son symbole dans une case, et le premier qui en aligne cinq gagne. À deux ou plus **sur le même écran**, **contre l'ordinateur** ou **en ligne**, chacun sur son appareil (ordinateur, tablette, téléphone).

En ligne : https://game.novabyte-lab.com/games/morpion/ (l'un des mini-jeux du hub, voir le [README du hub](../../README.md))

**En français et en anglais** (« Five in a Row ») : bouton FR/EN, ou `?lang=en` dans l'adresse. En ligne, chacun garde sa langue, journal et messages compris.

## Modes de jeu

- **Sur ce même écran** : on ajoute les joueurs et on se passe l'appareil. Avec un seul joueur, on affronte l'ordinateur (facile, moyen ou difficile).
- **En ligne, à distance** : l'hôte crée une salle et partage le code à 5 caractères (ou le lien d'invitation). Les autres rejoignent depuis n'importe où. Les joueurs qui ne sont pas dans la manche la regardent en direct. Si un joueur de la manche se déconnecte, la manche se met en pause : il la reprend en revenant avec le même prénom, ou l'hôte donne la victoire à l'autre (à plusieurs sur la feuille : l'hôte continue sans lui). Si l'hôte ferme la page, la partie s'arrête.
- **Tous ensemble** (de 3 à 4 joueurs) : au lieu de la file « le gagnant reste », tout le monde joue sur la même feuille.
- **Journal de la partie** : bouton « Journal » pendant la partie et sur l'écran de fin. Il garde tout l'historique (manches, coups joués, blocages, alignements, points, arrivées et départs, classement final) et peut être copié. En ligne, tout le monde voit le même.
- **Discussion** (en ligne) : un chat écrit avec compteur de non-lus, historique pour les joueurs qui arrivent et émojis (bouton 😊, smileys texte convertis : `:)` → 🙂, `<3` → ❤️…).

La connexion en ligne est en pair-à-pair (WebRTC, via [PeerJS](https://peerjs.com) et son serveur public gratuit) : pas de serveur à héberger, le site reste 100 % statique. L'hôte décide de tout : un invité n'envoie que ses coups, que l'hôte vérifie (son tour, une case vide sur la feuille). Il n'y a rien de secret dans ce jeu : tout le monde reçoit le même état.

## Règles

- La feuille fait 15 × 15 cases (classique) ou 19 × 19 (grande).
- Chacun son tour, on dessine son symbole dans une case vide, n'importe où : ✕ rouge, ◯ bleu, △ encre, ▢ jaune.
- Le premier qui aligne **5 symboles ou plus** (horizontale, verticale ou diagonale) gagne la manche. Feuille pleine : match nul.
- D'une manche à l'autre, on alterne qui commence (✕ commence toujours).
- À plus de deux joueurs : **le gagnant reste**, le perdant passe en fin de file et le suivant entre en jeu (c'est lui qui commence). Sur un match nul, les deux passent en fin de file.
- **Tous ensemble** (3 ou 4 joueurs) : il suffit d'aligner **4 symboles**, et l'ordre de jeu tourne à chaque manche. Poser son symbole là où un autre aurait aligné ses 4, c'est le **bloquer** (le journal le note) : quand quelqu'un gagne, chaque autre joueur qui a bloqué au moins une fois marque +1.
- On peut abandonner une manche : à deux, l'autre la gagne ; tous ensemble, on sort de la manche (ses symboles restent sur la feuille) et les autres continuent, jusqu'au dernier.

| Résultat | Points |
| --- | --- |
| Victoire | +3 |
| Match nul | +1 chacun |
| Tous ensemble : avoir bloqué un alignement pendant la manche | +1 |

Réglages : feuille 15 × 15 ou 19 × 19 ; « à deux, le gagnant reste » ou « tous ensemble » (proposé de 3 à 4 joueurs) ; durée de 1 à 7 manches à deux, ou de 1 à 4 tours à plus (un tour = assez de manches pour que chacun entre en jeu, ou, tous ensemble, pour que chacun commence une fois) ; niveau de l'ordinateur.

Sur téléphone, les cases d'une grande feuille sont petites : **Valider en deux touches** (activé par défaut sur les écrans tactiles) fait viser la case au premier toucher (le symbole apparaît en transparence) et la valide au second. Le bouton **Loupe** agrandit la feuille, qu'on fait alors défiler.

Au clavier : flèches pour déplacer le curseur sur la feuille, Entrée pour jouer.

## L'ordinateur

Il ne regarde que les cases proches des symboles déjà posés, et note chacune selon les motifs qu'elle crée dans les 4 directions, pour lui (attaque) et pour l'adversaire (défense) : cinq, quatre ouvert, quatre, trois ouvert, trois, deux… Les motifs sont rangés d'avance dans une table, ce qui rend le calcul très rapide.

- **Facile** : une des 6 meilleures cases, au hasard, et la défense compte moins.
- **Moyen** : la meilleure case.
- **Difficile** : cherche une victoire par quatres successifs, puis une recherche alpha-bêta sur 3 coups parmi les 8 meilleures cases (4 coups s'il reste du temps), qui s'arrête dès qu'une victoire ou un quatre ouvert est assuré.

## Fichiers

- `index.html` : la page
- `css/style.css` : le style (responsive, thème clair et sombre)
- `js/strings.js` : les textes du jeu, en français et en anglais
- `js/engine.js` : la feuille, la détection des alignements et l'ordinateur (motifs, alpha-bêta)
- `js/game.js` : les règles de la partie, l'affichage et le mode en ligne
- partagés avec le hub et les autres jeux : `../../js/i18n.js` (traductions), `../../css/base.css` (style commun), `../../fonts/` (polices), `../../js/vendor/peerjs.min.js` (mode en ligne)

Pour jouer en local sans Internet : ouvrir `index.html` (le mode en ligne demande une connexion).
