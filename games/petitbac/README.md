# Petit Bac

Le jeu du Petit Bac dans le navigateur : une lettre est tirée, tout le monde cherche **en même temps** un mot de chaque catégorie qui commence par cette lettre, et le premier qui a tout rempli crie « Stop ! ». **En ligne**, chacun sur son appareil (ordinateur, tablette, téléphone), de 2 à 10 joueurs, ou **sur papier** avec un seul écran.

En ligne : https://game.novabyte-lab.com/games/petitbac/ (l'un des mini-jeux du hub, voir le [README du hub](../../README.md))

**En français et en anglais** (« Categories ») : bouton FR/EN, ou `?lang=en` dans l'adresse. En ligne, chacun garde sa langue pour l'affichage (journal et messages compris) ; les catégories, elles, sont dans la langue de l'hôte, et les invités d'une autre langue en sont prévenus (on répond dans cette langue).

## Modes de jeu

- **En ligne, à distance** : l'hôte crée une salle et partage le code à 5 caractères (ou le lien d'invitation). Chacun écrit ses réponses sur son appareil ; elles partent chez l'hôte au fil de la frappe, pour que rien ne soit perdu en cas de coupure ou à la fin du chrono. Pendant l'écriture, on ne voit que le nombre de cases remplies par les autres (« Léa 6/8 »). Un joueur qui arrive en cours de manche la regarde et joue à partir de la suivante. Un joueur qui se déconnecte garde ses réponses déjà envoyées et son score, et les retrouve en revenant avec le même prénom ; tant qu'il est absent, il ne vote pas. Pendant une manche où il joue, le retour se fait **depuis le même appareil** (le même navigateur, qui garde une clé aléatoire) : personne d'autre ne peut prendre sa place, voir ses réponses ou voter pour lui. En dehors d'une manche où il joue (fin de partie, manche commencée sans lui), son prénom peut être repris depuis n'importe quel appareil. Si l'hôte ferme la page, la partie s'arrête.
- **Sur papier, même écran** : chacun écrit sur sa feuille. L'écran tire la lettre, affiche les catégories en grand, tient le chrono et le compte à rebours (avec du son), puis on saisit les points de chacun (+5, +10, +15 ou une valeur libre). L'écran tient le classement et le journal. La partie est gardée dans l'appareil : on la retrouve en rouvrant la page.
- **Journal de la partie** : bouton « Journal » pendant la partie et sur l'écran de fin. Il garde tout l'historique (lettres, Stop, fin du chrono, décisions de l'hôte, réponses et points de chacun, arrivées et départs, classement final) et peut être copié. En ligne, tout le monde voit le même, et il ne contient aucune réponse avant la correction.
- **Discussion** (en ligne) : un chat écrit, ouvert depuis le bouton « Discussion », avec compteur de non-lus et historique pour les joueurs qui arrivent. Pendant l'écriture, un message qui contient une de ses propres réponses est masqué. Émojis : bouton 😊 avec une grille, smileys texte convertis automatiquement (`:)` → 🙂, `<3` → ❤️…).

La connexion en ligne est en pair-à-pair (WebRTC, via [PeerJS](https://peerjs.com) et son serveur public gratuit) : pas de serveur à héberger, le site reste 100 % statique. L'hôte a toutes les réponses en mémoire : chaque invité ne reçoit que les siennes pendant l'écriture, ce qui suffit entre amis.

## Règles

1. **La lettre** est tirée au hasard par l'hôte (une petite roue tourne). Une lettre déjà sortie ne revient pas dans la partie. Les lettres difficiles (K, Q, W, X, Y, Z) sont exclues, sauf si on coche le réglage.
2. **L'écriture** : une réponse par catégorie. La manche s'arrête à la fin du chrono, ou quand un joueur qui a **tout rempli** appuie sur **Stop !** : les autres ont encore 5 secondes (« 5, 4, 3, 2, 1 »). L'hôte peut aussi arrêter la manche (utile sans chrono).
3. **La correction** (en ligne) : catégorie par catégorie, on voit les réponses de tout le monde. Chacun peut contester (👎) les réponses des autres. Une réponse est **refusée si plus de la moitié des autres joueurs connectés** la contestent. Une réponse qui ne commence pas par la lettre est refusée d'office. L'hôte peut toujours trancher : valider (✓) ou refuser (✗) une réponse, ou rendre la décision au vote en recliquant.
4. **Les points** :

| Réponse | Points |
| --- | --- |
| Valide, et personne d'autre n'a la même | 10 |
| Valide, mais quelqu'un d'autre a la même | 5 |
| Vide, refusée, ou qui ne commence pas par la lettre | 0 |
| Réglage « Seul à répondre » : seule réponse valide de la catégorie | 15 |

Deux réponses sont « les mêmes » si elles s'écrivent pareil sans les majuscules, les accents, les tirets, les espaces, l'article du début (le, la, les, l', un, une, des, the, a, an) et le s ou x final : « L'Éléphant » = « éléphants ». La lettre se vérifie aussi après l'article : « Le Brésil » commence par B. Ce n'est pas un dictionnaire : pour le reste, ce sont les votes qui jugent. Les doublons sont surlignés de la même couleur.

**À deux joueurs**, chacun juge seul les réponses de l'autre : un seul 👎 suffit à refuser. L'hôte peut toujours réintégrer une réponse.

Réglages : les catégories (de 5 à 10, dont 3 inventées au plus, de 24 caractères), le chrono (1 min, 1 min 30, 2 ou 3 min, ou sans chrono), le nombre de manches (de 3 à 10), les lettres difficiles, « Seul à répondre » (en ligne).

## Catégories

26 catégories prêtes, en français et en anglais dans [js/categories.js](js/categories.js) (mêmes identifiants) : prénom, pays, ville, animal, fruit ou légume, métier, objet, sport, couleur, plat, boisson, film ou série, chanteur ou groupe, célébrité, personnage de fiction, marque, instrument, partie du corps, vêtement, fleur ou plante, jeu ou jouet, dans la maison, outil, verbe, adjectif, mot de plus de 8 lettres. Les 8 premières sont cochées par défaut.

## Fichiers

- `index.html` : la page
- `css/style.css` : le style (responsive, thème clair et sombre)
- `js/strings.js` : les textes du jeu, en français et en anglais
- `js/categories.js` : les catégories prêtes, en français et en anglais
- `js/engine.js` : les règles sans page ni réseau (tirage de la lettre, réponses comparées, contestations, points)
- `js/game.js` : l'affichage, le chrono, le mode papier et le mode en ligne
- partagés avec le hub et les autres jeux : `../../js/i18n.js` (traductions), `../../css/base.css` (style commun), `../../fonts/` (polices), `../../js/vendor/peerjs.min.js` (mode en ligne)

Pour jouer sur papier sans Internet : ouvrir `index.html` (le mode en ligne demande une connexion).
