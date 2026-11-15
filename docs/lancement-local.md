# Lancer OrVitals en local

Guide pour démarrer toute la stack sur un poste de dev : l’infrastructure Docker, le backend,
le front et la simulation. Il couvre aussi la synchro hors ligne.

Prérequis : [Bun](https://bun.sh) ≥ 1.2, Docker avec le plugin Compose, et le démon Docker
lancé. La simulation utilise le réseau `host` (Linux).

## Comment le backend se connecte à Docker

Le backend ne tourne pas forcément dans Docker. Il lit le fichier **`.env` à la racine du
repo**, dont les URL pointent vers les ports que les conteneurs exposent sur `localhost` :

| Service | Variable(s) dans `.env` | Port par défaut |
| --- | --- | --- |
| TimescaleDB (PostgreSQL) | `POSTGRES_PORT`, `DATABASE_URL` | 5432 |
| Redis | `REDIS_PORT`, `REDIS_URL` | 6379 |
| NATS JetStream | `NATS_PORT`, `NATS_URL` | 4222 |
| LocalStack S3 | `S3_PORT`, `S3_ENDPOINT` | 4566 |
| Mosquitto (MQTT) | `MQTT_PORT`, `MQTT_URL` | 1883 |
| Clé d’ingestion de la simulation | `TELEMETRY_API_KEY` | écrite par `simulation:setup` |

Si un port est déjà pris par un autre projet, change **les deux** variables du service. Par
exemple, pour NATS sur 4223 : `NATS_PORT=4223` et `NATS_URL=nats://localhost:4223`. Compose
publie le nouveau port et le backend s’y connecte.

Créer le fichier la première fois (sans écraser un `.env` existant) :

```bash
[ -f .env ] || cp .env.example .env
```

## Option 1 — Tout en une commande (recommandé)

À la racine du repo :

```bash
bun run simulation:start
```

Ce que fait `scripts/start-simulation.ts`, dans l’ordre :

1. démarre `timescaledb`, `redis`, `nats`, `object-storage` et `mqtt`, puis attend qu’ils
   soient prêts ;
2. installe les dépendances du backend ;
3. applique les migrations et crée la clé d’ingestion (`simulation:setup`, qui l’écrit dans
   `.env`) ;
4. charge le scénario de démo ARTEMIS-5 (`db:seed`) : équipage AX-01 à AX-06, PIN `123456` ;
5. lance le **backend en conteneur** sur http://localhost:3001, le pont MQTT et les capteurs
   simulés (`station-devices`).

```bash
docker compose logs -f backend mqtt-bridge   # suivre le backend et l’ingestion
bun run simulation:stop                       # tout arrêter (les données sont gardées)
```

Le port **3001 doit être libre** avant de lancer : voir [Dépannage](#dépannage).

## Option 2 — Backend en local, infra dans Docker

Pratique pour voir les logs du backend dans le terminal ou le relancer à chaque modification.

```bash
# Racine du repo : l’infrastructure seule
docker compose up -d timescaledb redis nats object-storage mqtt
docker compose ps        # attendre « healthy »

# Backend
cd backend
bun install --frozen-lockfile
bun run simulation:setup   # 1re fois : migrations + clé d’ingestion dans ../.env
bun run db:seed            # données de démo (à relancer avant une démo)
bun run simulation:backend # API sur http://localhost:3001
```

- Pour le rechargement automatique : `bun --env-file=../.env run --watch src/index.ts`.
- `simulation:backend`, `simulation:setup` et `db:seed` chargent **`../.env`**. `bun run dev`
  et `bun run start` ne le chargent pas : sans variables d’environnement, ils ne joignent pas
  les conteneurs.
- Sur un `.env` tout neuf, `TELEMETRY_API_KEY` est vide. Si Compose refuse alors de démarrer,
  préfixe la première commande : `TELEMETRY_API_KEY=setup-pending docker compose up -d …`.
- `db:seed` est idempotent : il recale l’historique sur l’heure actuelle et garde les saisies
  faites par l’API. `SEED_RESET=1 bun run db:seed` repart de zéro ; `SEED_PIN=xxxxxx` change
  le PIN de l’équipage.

Pour ajouter la simulation des capteurs à ce backend local :

```bash
docker compose --profile simulation up -d --no-deps mqtt-bridge station-devices
```

## Le front

```bash
cd frontend
bun install --frozen-lockfile
bun run dev            # http://localhost:3000
```

Le front ne parle jamais directement au backend : le navigateur passe par le BFF Next
(`/api/astra/*`). Réglages dans **`frontend/.env.local`**, modèle commenté dans
`frontend/.env.example` :

| Variable | Rôle | Défaut |
| --- | --- | --- |
| `ASTRA_API_URL` | URL du backend | `http://localhost:3001` |
| `ASTRA_SESSION_SECRET` | Clé de chiffrement des cookies de synchro et des PIN hors ligne | aléatoire à chaque démarrage |
| `ASTRA_OFFLINE_LOGIN` | `false` = aucune connexion quand le backend ne répond pas | activé |
| `NEXT_PUBLIC_ASTRA_WS_URL` | WebSocket des mises à jour en direct | `ws://localhost:3001/events` |

Définis `ASTRA_SESSION_SECRET` une fois pour toutes. Sans elle, chaque redémarrage du front
rend illisibles les identifiants gardés sur le poste. Les saisies d’un astronaute déconnecté
n’attendent alors plus que sa prochaine connexion, au lieu de partir toutes seules.

```bash
echo "ASTRA_SESSION_SECRET=$(openssl rand -base64 32)" >> frontend/.env.local
```

Connexion : choisis un astronaute sur l’écran équipage, PIN `123456`.

## Mode hors ligne et synchro

Les saisies faites dans le navigateur passent par une file d’attente locale (IndexedDB).
Elles partent dès que le backend répond, que quelqu’un soit connecté ou non sur le poste.

- **Connexion sans backend** : l’écran équipage et le PIN restent accessibles.
  - Si l’astronaute s’est déjà connecté **en ligne sur ce poste**, son PIN est vérifié hors
    ligne. Après 5 erreurs, son code est verrouillé 5 minutes.
  - Sinon (équipage de démo seulement), il entre sans vérification et le serveur contrôle le
    PIN à son retour.
  - Hors ligne, les écrans affichent les données de démo.
- **Retour du backend** : le front le détecte en 10 s au plus. La session hors ligne devient
  une vraie session, sans retaper le PIN, puis tout ce qui attend est envoyé. Si le serveur
  refuse le PIN, l’astronaute revient à l’écran de connexion.
- **Déconnexion avec des saisies en attente** : elles partent quand même au retour du backend,
  avec l’identifiant gardé chiffré sur le poste.
- **Carte de synchro (barre latérale)** :
  - « Réessayer la synchro » renvoie tout, y compris les saisies refusées ;
  - « Écarter » supprime les saisies refusées.

Pour tester : connecte-toi, arrête le backend (`Ctrl+C`, ou `docker compose stop backend` en
option 1), fais une saisie, puis relance le backend et attends ≈ 10 s.

Implémentation : `frontend/lib/outbox.ts`, `frontend/app/api/astra/bff.ts`,
`frontend/lib/server/{sync-jar,crew-pins,auth-actions}.ts`.

## Adresses utiles

| Adresse | Rôle |
| --- | --- |
| http://localhost:3000 | Front OrVitals |
| http://localhost:3001/docs | Documentation interactive de l’API |
| `ws://localhost:3001/events` | Événements en direct |
| http://127.0.0.1:3002 | Moniteur MQTT de la simulation (`cd simulation && bun run monitor`) |

## Arrêter

```bash
bun run simulation:stop                       # arrête tous les conteneurs, données gardées
docker compose --profile simulation down      # supprime les conteneurs, garde les volumes
```

Un backend ou un front lancé à la main s’arrête avec `Ctrl+C`.

## Dépannage

**Port 3001 déjà pris.** Un autre backend tourne déjà, par exemple lancé dans un autre
terminal. Trouve-le, puis arrête-le avec `kill <pid>` :

```bash
ss -ltnp | grep ':3001 '
```

En option 1, c’est piégeux : le contrôle de santé du conteneur interroge `localhost:3001` et
croirait démarré l’**ancien** backend.

**« Another next dev server is already running ».** Un `next dev` tourne déjà dans
`frontend/`. Arrête-le (`ss -ltnp | grep next`) ou utilise celui qui tourne.

**Le front affiche des données de démo alors que le backend tourne.** Le front ne joint pas
le backend :

1. Vérifie que `curl localhost:3001/health` répond.
2. Vérifie l’`ASTRA_API_URL` réellement vue par le serveur Next. Une variable exportée dans
   le shell passe avant `.env.local` :
   `cat /proc/<pid de next-server>/environ | tr '\0' '\n' | grep ASTRA`

**Le backend ne joint pas NATS, Redis ou Postgres.**

1. Vérifie que `docker compose ps` montre les services `healthy`.
2. Vérifie que les ports de `.env` correspondent à ceux publiés (`docker compose port nats 4222`).
3. Vérifie que le backend a bien été lancé avec `--env-file=../.env`.

**« 1 saisie refusée par le serveur » qui ne part pas.** Cherche le 4xx dans le log de
`next dev` :

```bash
grep -E 'api/astra.* 4[0-9][0-9] '
```

Typiquement, c’est une action sur une donnée de démo inconnue du vrai serveur : « Réessayer
la synchro » la supprime si elle n’a pas de contenu, sinon utilise « Écarter ».
