# Le Pendu

Jeu du pendu dans le navigateur, à plusieurs sur le même écran (ordinateur, tablette ou téléphone).

## Jouer

Ouvrir `index.html` dans un navigateur : aucune installation, aucun serveur nécessaire.

## Règles

- Chaque manche, un **meneur** (à tour de rôle) choisit :
  - **un mot secret** (avec un indice facultatif) : il ne joue pas cette manche ;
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

Les thèmes et leurs mots se trouvent dans la constante `THEMES` de `index.html`.
