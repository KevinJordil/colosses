# Héberger le jeu

Un seul programme donne la page et relie les joueurs. Le plus simple est **Docker** ; sinon il lui faut seulement **Node** 26, la seule version avec laquelle il a été essayé.
Remplace `example.com` par ton domaine partout.

## Avec Docker

Il faut Docker et son module Compose sur le serveur (`docker compose version`). Rien d'autre : le jeu se construit dans l'image.

```
git clone https://github.com/KevinJordil/colosses.git
cd colosses
cp .env.example .env
```

### Tout compris, avec le https

Le domaine doit déjà pointer vers le serveur, et les ports 80 et 443 être ouverts et libres. Mets ton domaine dans `.env` (`DOMAINE=jeu.example.com`), puis :

```
docker compose --profile https up -d --build
```

Caddy demande le certificat et le renouvelle tout seul.

### Derrière un proxy que tu as déjà

```
docker compose up -d --build
```

Le jeu écoute sur `127.0.0.1:8080`. Fais-y pointer ton proxy : les réglages de Caddy et de nginx sont plus bas. Si ton proxy est lui-même dans un conteneur, mets-le sur le même réseau et vise `jeu:8080`.

### Les réglages, dans `.env`

| Réglage | D'origine | Rôle |
|---|---|---|
| `DOMAINE` | `localhost` | Le domaine du https tout compris |
| `ADRESSE` | `127.0.0.1` | Où le jeu écoute. `0.0.0.0` pour l'ouvrir sans proxy |
| `PORT` | `8080` | Le port sur le serveur |
| `PROXY` | `1` | `1` derrière un proxy, `0` si les joueurs arrivent directement |

`PROXY` compte : le jeu limite les connexions par adresse. À `0` derrière un proxy, tous les joueurs passent pour une seule personne. À `1` sans proxy, n'importe qui peut inventer son adresse.

### Au quotidien

```
docker compose ps                      # « healthy » : tout va bien
docker compose logs -f jeu             # ce que dit le serveur
git pull && docker compose up -d --build     # mettre à jour
docker compose --profile https down    # tout arrêter
```

Avec le https tout compris, garde `--profile https` dans la commande de mise à jour aussi. Mettre à jour coupe les parties en cours.

## Essayer chez toi, sur le même wifi

```
npm run build
npm run serve
```

Il affiche deux adresses : `http://localhost:8080` pour toi, et `http://192.168.x.x:8080` pour les autres appareils du wifi.
Ouvre toi-même la deuxième, comme ça le lien que tu copies marche chez eux. Si Windows demande, autorise Node sur les réseaux privés.

En développement, lance `npm run dev` **et** `npm run serve` : la page de Vite parle au serveur du port 8080.

## Mettre en ligne sans Docker

1. **Sur ton PC**, construis le jeu : `npm run build`.
2. **Copie deux dossiers** sur le serveur, côte à côte : `dist/` et `server/`. Pas besoin de `node_modules` ni de `src`.

   ```
   ssh toi@example.com "sudo mkdir -p /opt/colosses && sudo chown toi /opt/colosses"
   scp -r dist server toi@example.com:/opt/colosses/
   ```
3. **Essaie** sur le serveur : `node /opt/colosses/server/index.mjs`. Il doit afficher son adresse. `Ctrl+C` pour l'arrêter.

Réglages, tous facultatifs : `PORT` (8080), `HOST` (`0.0.0.0` ; mets `127.0.0.1` derrière un proxy), `DIST` (le dossier du jeu), `PROXY` (mets `1` si le proxy est sur une autre machine).

### Le garder allumé (systemd)

Crée `/etc/systemd/system/colosses.service` :

```ini
[Unit]
Description=Colosses
After=network.target

[Service]
ExecStart=/usr/bin/node /opt/colosses/server/index.mjs
Environment=PORT=8080 HOST=127.0.0.1
DynamicUser=yes
ProtectSystem=strict
ProtectHome=yes
NoNewPrivileges=yes
MemoryMax=600M
Restart=always
RestartSec=2

[Install]
WantedBy=multi-user.target
```

`which node` donne le bon chemin si ce n'est pas `/usr/bin/node`. Puis :

```
sudo systemctl daemon-reload
sudo systemctl enable --now colosses
systemctl status colosses
```

### Le domaine et le https

Le proxy reçoit le https et passe tout au jeu. Le WebSocket doit passer aussi : c'est lui qui relie les joueurs.

**Caddy** (le plus simple : certificat et WebSocket automatiques), dans `/etc/caddy/Caddyfile` :

```
example.com {
	reverse_proxy 127.0.0.1:8080
}
```

Dans un sous-dossier plutôt qu'à la racine :

```
example.com {
	redir /jeu /jeu/
	handle_path /jeu/* {
		reverse_proxy 127.0.0.1:8080
	}
}
```

Puis `sudo systemctl reload caddy`.

**nginx**, avec un certificat déjà en place (certbot par exemple) :

```nginx
map $http_upgrade $connection_upgrade {
    default upgrade;
    ''      close;
}

server {
    listen 443 ssl;
    server_name example.com;
    ssl_certificate     /etc/letsencrypt/live/example.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/example.com/privkey.pem;

    location / {
        proxy_pass http://127.0.0.1:8080;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection $connection_upgrade;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    }
}
```

Dans un sous-dossier : `location = /jeu { return 301 /jeu/; }`, puis `location /jeu/ { proxy_pass http://127.0.0.1:8080/; … }` avec les mêmes lignes. La barre à la fin de `proxy_pass` est importante.

Puis `sudo nginx -t && sudo systemctl reload nginx`.

## Vérifier que ça marche

1. `https://example.com/etat` répond `{"ok":true,"salons":0,"joueurs":0}`.
2. Ouvre `https://example.com`, clique « Jouer avec des amis » : un code de salon apparaît.
3. Copie le lien, ouvre-le sur ton téléphone **en 4G, pas en wifi** : les deux noms s'affichent dans le salon.

| Problème | Cause probable |
|---|---|
| La page s'ouvre, mais « Impossible de joindre le serveur » | Le proxy ne laisse pas passer le WebSocket : relis les lignes `Upgrade` |
| « Le jeu n'est pas construit » | `dist/` manque, ou n'est pas à côté de `server/` |
| Erreur 502 | Le programme est arrêté : `docker compose logs jeu`, ou `journalctl -u colosses -n 50` sans Docker |
| Page blanche dans un sous-dossier | Il manque la barre à la fin de `/jeu/` |

## Mettre à jour sans Docker

```
npm run build
ssh toi@example.com "rm -r /opt/colosses/dist"
scp -r dist server toi@example.com:/opt/colosses/
ssh toi@example.com "sudo systemctl restart colosses"
```

Redémarrer coupe les parties en cours : les joueurs voient un message et reviennent à l'accueil. Fais-le quand personne ne joue (`/etat` te le dit).

## Bon à savoir

- 200 salons au plus, 20 par adresse internet, 6 joueurs par salon. Un salon vide se ferme après 2 minutes.
- Rien n'est écrit sur le disque : ni compte, ni pseudo, ni adresse. Tout disparaît à l'arrêt.
- Le lien contient le code du salon : qui a le lien peut entrer. Ne le publie pas.
- Le serveur fait passer les messages mais ne calcule pas la partie : entre amis ça suffit, mais un tricheur doué pourrait tricher avec sa propre machine.
