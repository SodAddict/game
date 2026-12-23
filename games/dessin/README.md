# Dessine et devine

Jeu de dessin dans le navigateur : un joueur dessine un mot, les autres le devinent avant la fin du chrono. **En ligne**, chacun sur son appareil (ordinateur, tablette, téléphone), de 2 à 10 joueurs (3 ou plus, c'est mieux), ou **en soirée sur le même écran**.

En ligne : https://game.novabyte-lab.com/games/dessin/ (l'un des mini-jeux du hub, voir le [README du hub](../../README.md))

**En français et en anglais** (« Draw & Guess ») : bouton FR/EN, ou `?lang=en` dans l'adresse. En ligne, chacun garde sa langue pour l'affichage (journal et messages compris) ; les mots, eux, sont dans la langue de l'hôte, et les invités en sont prévenus.

## Modes de jeu

- **En ligne, à distance** (le vrai jeu) : l'hôte crée une salle et partage le code à 5 caractères (ou le lien d'invitation). Les autres rejoignent depuis n'importe où. Le dessin part en direct chez tous les joueurs. Un joueur qui arrive en cours de partie reçoit le dessin en cours et dessinera une fois, à la fin. Si le dessinateur se déconnecte, le chrono continue ; s'il ne revient pas dans les 15 secondes, son tour passe et personne ne marque. Un joueur qui revient avec le même prénom retrouve son score (et son dessin s'il dessinait). Pendant une manche, celui qui connaît le mot (le dessinateur, ou un joueur qui l'a déjà trouvé) ne peut reprendre sa place que **depuis le même appareil** (une clé gardée dans le navigateur, que l'hôte ne renvoie à personne) : sinon, il attend la fin de la manche. Depuis le même appareil, la nouvelle connexion remplace l'ancienne même si celle-ci n'est pas encore tombée. Si l'hôte ferme la page, la partie s'arrête.
- **En soirée, sur le même écran** : écran de passage « Seul Léa regarde ! », le dessinateur choisit son mot puis dessine ; les autres devinent à voix haute et il touche le prénom de celui qui a trouvé (ou « Personne »). Un bouton « Revoir mon mot » le montre tant qu'on appuie.
- **Journal de la partie** : bouton « Journal » pendant la partie et sur l'écran de fin. Il garde tout l'historique (qui dessine, longueur et thème du mot, indices, qui trouve et en combien de temps, mot révélé, points, arrivées et départs, classement final) et peut être copié. Il ne montre jamais le mot avant la fin de la manche.
- **Discussion** (en ligne) : ouverte d'office sur grand écran, repliée sur téléphone (un champ « Ta proposition » sous le dessin suffit, et l'aperçu montre les propositions des autres). Émojis : bouton 😊, smileys texte convertis (`:)` → 🙂, `<3` → ❤️…).
- **Garder le dessin** : à la révélation, et pour tous les dessins de la partie sur l'écran de fin, export en PNG avec le mot et le prénom du dessinateur.

La connexion en ligne est en pair-à-pair (WebRTC, via [PeerJS](https://peerjs.com) et son serveur public gratuit) : pas de serveur à héberger, le site reste 100 % statique.

## Règles

- Chacun dessine à son tour (1, 2 ou 3 tours de table). Le dessinateur choisit un mot parmi 3 tirés au hasard (en ligne : 15 secondes, sinon le premier est pris), puis le dessine en 60, 80 ou 120 secondes.
- Ni lettres ni chiffres sur le dessin : c'est la règle, l'appli ne le vérifie pas.
- Le mot s'affiche en tirets avec le nombre de lettres. À la moitié du temps, puis aux trois quarts, une lettre est révélée (il en reste toujours au moins deux à trouver).
- En ligne, les propositions s'écrivent dans la discussion. Une bonne réponse n'est **jamais montrée** : on voit seulement « Léa a trouvé ! ». À une lettre près (une en trop, en moins, changée, ou deux inversées), « Presque ! » s'affiche chez celui qui propose, et lui seul voit sa proposition. Une mauvaise proposition est visible par tous.
- La comparaison ignore les majuscules, les accents, les articles du début (le, la, les, l', un, une, des, du, the, a, an), les espaces, les tirets et le s ou x final.
- Ceux qui ont trouvé ne proposent plus : leurs messages ne vont qu'aux autres joueurs qui ont trouvé et au dessinateur. Un message qui contient le mot est masqué, pour tout le monde.
- La manche s'arrête quand tout le monde a trouvé, ou à la fin du chrono. Le mot est alors révélé, et la manche suivante commence au bout de 6 secondes (ou quand l'hôte la lance).

| Qui | Points |
| --- | --- |
| Celui qui trouve | de 100 à 30 selon le temps restant (arrondi à 5), +20 pour le premier |
| Le dessinateur | +20 par joueur qui a trouvé, +30 si tout le monde a trouvé |

Les points sont comptés à la révélation : un tour passé (dessinateur parti, ou passé par l'hôte) ne rapporte rien à personne.

## Le dessin

- Feuille au format 4:3, en coordonnées logiques (0-1000 × 0-750), la même sur tous les appareils et mise à la taille de chaque écran (et à sa densité de pixels). La feuille reste claire même en thème sombre : le dessin est le même pour tous.
- Doigt, stylet ou souris (pointer events, points groupés, traits lissés). Un stylet l'emporte sur un trait commencé du doigt (paume posée sur l'écran).
- Encre, noir, rouge, bleu, vert, marron, surligneur jaune, gomme ; trois tailles ; annuler (aussi Ctrl+Z) ; tout effacer (avec confirmation).
- En ligne, les traits ont leurs propres messages (`{t: 'ink', op: 'begin' | 'pts' | 'end' | 'undo' | 'clear' | 'all'}`), envoyés par paquets toutes les 40 ms. L'hôte vérifie que l'envoyeur est bien le dessinateur, que les points sont des entiers dans la feuille, la couleur dans la palette et la taille parmi les trois, et applique des plafonds par manche (500 traits, 40 000 points), puis relaie aux autres. Le dessin complet (`op: 'all'`) part chez un joueur qui arrive ou revient.
- L'hôte détient tout (le mot, les choix du dessinateur, ses mots ajoutés) ; chaque invité ne reçoit que ce qu'il doit voir. C'est acceptable entre amis : un hôte qui ouvrirait la console verrait le mot.

## Les mots

Les listes du Pendu ([../pendu/js/words.js](../pendu/js/words.js) et [../pendu/js/words-en.js](../pendu/js/words-en.js)), chargées telles quelles (elles restent en cache d'un jeu à l'autre) : seulement les 9 thèmes qu'on peut dessiner (animaux, cuisine, métiers, sports, maison, nature, corps humain, transports, musique), sans « Pays et villes » ni « Torride ». Réglage : tous ces thèmes, un seul, ou seulement les mots de l'hôte. L'hôte peut ajouter ses propres mots (un par ligne, 200 au plus) ; ils ne sont jamais envoyés aux invités, qui n'en voient que le nombre.

Si ces listes servent un jour à d'autres jeux, il faudra les déplacer dans `js/words/` (et mettre à jour les deux jeux).

## Fichiers

- `index.html` : la page
- `css/style.css` : le style (responsive, thème clair et sombre)
- `js/strings.js` : les textes du jeu, en français et en anglais
- `js/engine.js` : les règles sans la page (comparaison des propositions, « presque », points, indices, vérification des traits) ; se charge aussi dans node pour les tests
- `js/canvas.js` : le cahier de dessin (crayon, outils, annuler, mise à l'échelle, export PNG)
- `js/game.js` : le déroulé de la partie, l'affichage, le mode en ligne et la discussion
- empruntés au Pendu : `../pendu/js/words.js`, `../pendu/js/words-en.js` (les mots)
- partagés avec le hub et les autres jeux : `../../js/i18n.js` (traductions), `../../css/base.css` (style commun), `../../fonts/` (polices), `../../js/vendor/peerjs.min.js` (mode en ligne)

Pour jouer en soirée sans Internet : ouvrir `index.html` (le mode en ligne demande une connexion).
