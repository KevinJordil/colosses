# Simulations

Des robots jouent des parties entières, sans image, dans plusieurs fenêtres Edge cachées. Sert à régler l'équilibre et à trouver les plantages. Windows, Edge, Node et Python.

Depuis la racine du projet (bash) :

```bash
# 1. Une copie du jeu. Le mode development est obligatoire : il donne accès à window.jeu.
NODE_ENV=development npx vite build --mode development --base=./ --outDir tools/simulations/jeu-1
cd tools/simulations
# 2. Les parties : fichier, graine, duels par paire, puis joueurs x nombre x minutes x v (voie imposée) ou l (libre).
python jobs.py lot1.json 1 0 2x20x15xv 3x20x15xv 4x20x15xv
cp tables.json jeu-1/
# 3. On joue : copie, parties, résultats, port, nombre de fenêtres (8 à 10 sur 16 fils).
bash run.sh jeu-1 lot1.json lot1.jsonl 5470 8
# 4. On lit.
python lire.py lot1.jsonl
```

- Compter une quarantaine de parties à cinq de 15 minutes en un quart d'heure, avec dix fenêtres.
- **Comparer le nombre de parties lues au nombre demandé.** Un onglet qui plante ne rend rien : la partie manque, sans message d'erreur.
- Ne pas lancer pendant que quelqu'un joue sur le même PC.
- Les robots disent si c'est équilibré, pas si c'est amusant.
