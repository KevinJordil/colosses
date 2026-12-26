# Colosses

Un jeu de forteresses mobiles à jouer à plusieurs dans le navigateur, de 2 à 6. On part d'une petite machine de ferraille, on gratte le désert, on grossit, et on dévore les autres.

Ni compte ni installation pour les joueurs : on ouvre un salon et on envoie le lien.

## Mettre en ligne

Sur un serveur avec Docker, et un domaine qui pointe dessus :

```
git clone https://github.com/KevinJordil/colosses.git
cd colosses
cp .env.example .env        # puis mets ton domaine dans .env
docker compose --profile https up -d --build
```

Le https se règle tout seul. Tu as déjà un proxy, ou tu ne veux pas de Docker : tout est dans [HEBERGEMENT.md](HEBERGEMENT.md).

## Développer

Il faut Node 26.

```
npm install
npm run dev      # la page, qui se recharge toute seule
npm run serve    # le serveur des salons, sur le port 8080 (à lancer aussi pour jouer à plusieurs)
```

`npm run build` construit la version finale dans `dist/`.

| Dossier | Contenu |
|---|---|
| `src/` | Le jeu : TypeScript et three.js |
| `server/` | Le serveur : il donne la page et relie les joueurs, sans aucune dépendance |
| `tests/` | Les essais : `node tests/bits.mjs`, `node tests/pose.mjs`, `node tests/protocol.mjs` |
| `tools/photos/` | Le studio photo : les mêmes scènes, avant et après un changement |
| `tools/simulations/` | Des parties jouées par des robots, pour l'équilibre, et la partie en ligne à deux |
| `tools/sons/` | Écouter et mesurer les sons du jeu |

[CONCEPT.md](CONCEPT.md) décrit le jeu, [DECISIONS.md](DECISIONS.md) garde chaque choix et sa raison.
