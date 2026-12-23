# Yams

Le jeu de dés de famille dans le navigateur : cinq dés, trois lancers par tour et une feuille de score à remplir. De 1 à 10 joueurs, chacun son tour : **seul** pour battre son record, **sur le même écran**, **contre l'ordinateur** (un ou plusieurs) ou **en ligne**, chacun sur son appareil (ordinateur, tablette, téléphone).

En ligne : https://game.novabyte-lab.com/games/yams/ (l'un des mini-jeux du hub, voir le [README du hub](../../README.md))

**En français et en anglais** (« Five Dice ») : bouton FR/EN, ou `?lang=en` dans l'adresse. Les noms des cases sont traduits. En ligne, chacun garde sa langue, journal et messages compris.

## Modes de jeu

- **Solo** : un seul joueur, sans ordinateur. Le jeu garde ton record et tes 5 meilleures parties sur cet appareil, séparément pour la feuille complète et pour l'express.
- **Sur ce même écran** : on ajoute les joueurs et on se passe l'appareil. On peut ajouter jusqu'à 9 ordinateurs (10 joueurs au total), de niveau facile, moyen ou difficile. Ils jouent lentement (une action toutes les 600 ms) et les dés qu'ils gardent restent bien visibles.
- **En ligne, à distance** : l'hôte crée une salle et partage le code à 5 caractères (ou le lien d'invitation). Les autres rejoignent depuis n'importe où. Les dés sont tirés chez l'hôte. Un joueur qui arrive en cours de partie la regarde et joue à la suivante.
  - Si un joueur est déconnecté quand vient son tour, ce tour est **sauté**. En revenant avec le même prénom, il retrouve sa feuille, marquée « en retard », et rattrape ses tours manqués à la fin.
  - Quand tous les joueurs connectés ont fini, la partie attend les absents. L'hôte peut la terminer sans eux : leurs cases vides valent alors 0.
  - Chacun peut abandonner la partie : ses cases vides valent 0 et il reste dans la salle pour regarder.
  - Si l'hôte ferme la page, la partie s'arrête.
- **Journal de la partie** : bouton « Journal » pendant la partie et sur l'écran de fin. Il garde tout l'historique (chaque inscription, avec le nombre de lancers, les Yams en évidence, les tours sautés, arrivées et départs, classement final) et peut être copié. En ligne, tout le monde voit le même.
- **Discussion** (en ligne) : un chat écrit avec compteur de non-lus, historique pour les joueurs qui arrivent et émojis (bouton 😊, smileys texte convertis : `:)` → 🙂, `<3` → ❤️…). Pour qu'elle reste lisible, le jeu n'y annonce que les Yams.

La connexion en ligne est en pair-à-pair (WebRTC, via [PeerJS](https://peerjs.com) et son serveur public gratuit) : pas de serveur à héberger, le site reste 100 % statique. Il n'y a rien de secret au Yams, tout le monde reçoit la même copie de la partie. L'hôte vérifie chaque action (bon joueur, bon moment, case vide) et calcule lui-même les scores : un invité ne peut ni jouer hors de son tour ni choisir ses dés.

## Règles

- À son tour, on lance les 5 dés jusqu'à 3 fois. Entre deux lancers, on garde les dés qu'on veut (on les touche, ils remontent et s'entourent de rouge).
- On inscrit ensuite son résultat dans une case vide de sa colonne. Si rien ne va, on barre une case, qui vaut 0 (le jeu demande confirmation).
- La partie se termine quand toutes les feuilles sont remplies. Le plus gros total gagne.

| Case | Score |
| --- | --- |
| As, Deux, Trois, Quatre, Cinq, Six | la somme des dés de cette valeur |
| Prime | +35 si les six cases du haut font 63 ou plus |
| Brelan (3 dés identiques) | la somme des 5 dés |
| Carré (4 dés identiques) | la somme des 5 dés |
| Full (3 + 2) | 25 |
| Petite suite (4 qui se suivent) | 30 |
| Grande suite (5 qui se suivent) | 40 |
| Yams (5 identiques) | 50 |
| Chance | la somme des 5 dés |

Un Yams compte aussi comme full, brelan ou carré, mais pas comme suite.

Réglages : feuille complète (13 cases) ou express (les 7 cases du bas, proposée d'office à partir de 6 joueurs) ; **Yams en plus** (activé par défaut : chaque Yams suivant rapporte +50 quand la case Yams vaut déjà 50) ; nombre d'ordinateurs et leur niveau.

Sur la feuille, la colonne du joueur courant est surlignée et les scores possibles s'affichent au crayon dans ses cases vides. Le sous-total indique ce qui manque pour la prime. Sur téléphone, la colonne des cases reste fixe et le tableau défile, centré sur le joueur dont c'est le tour. Le bouton « Ma feuille seule » n'affiche que sa colonne.

Au clavier : touches 1 à 5 pour garder un dé, Espace pour lancer, Tab et Entrée pour inscrire.

## L'ordinateur

- **Facile** : il garde la valeur la plus fréquente, se contente parfois de deux lancers, puis inscrit le meilleur score immédiat (environ 165 points de moyenne en feuille complète).
- **Moyen** : il choisit les dés à garder parmi 6 objectifs (Yams ou carré, full, suites, chiffres hauts, chance) en estimant le score du lancer suivant. Pour inscrire, il compare chaque case à sa valeur moyenne, pour ne pas gaspiller la case Yams (environ 205 points).
- **Difficile** : il essaie toutes les façons de garder ses dés, avec un calcul exact sur les deux lancers restants (les 252 tirages possibles, quelques millisecondes), et tient compte de la prime (environ 240 points).

## Fichiers

- `index.html` : la page
- `css/style.css` : le style (responsive, thème clair et sombre)
- `js/strings.js` : les textes du jeu, en français et en anglais
- `js/engine.js` : les scores, la feuille, le tirage des dés et l'ordinateur
- `js/game.js` : les règles de la partie, l'affichage et le mode en ligne
- partagés avec le hub et les autres jeux : `../../js/i18n.js` (traductions), `../../css/base.css` (style commun), `../../fonts/` (polices), `../../js/vendor/peerjs.min.js` (mode en ligne)

Pour jouer en local sans Internet : ouvrir `index.html` (le mode en ligne demande une connexion).
