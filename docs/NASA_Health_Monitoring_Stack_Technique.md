# NASA Space Apps Challenge 2026 — Health Monitoring Software

## Recommandations techniques et architecture

**Projet :** Dashboard intelligent de suivi de santé des astronautes  
**Approche :** Offline-first, données simulées, synchronisation différée, interface personnalisable  
**Stack principale :** Next.js + ElysiaJS + TypeScript

---

## 1. Concept du produit

L'application accompagne les astronautes dans la collecte, la visualisation et la compréhension de leurs indicateurs de santé, y compris lorsqu'une connexion avec le serveur ou la Terre est indisponible.

### Dashboard intelligent

- **Rappels automatiques** pour les données qui nécessitent une saisie manuelle (humeur, fatigue, symptômes, questionnaire de sommeil, etc.).
- **Intégration avec des appareils simulés** : montre, gilet connecté et autres capteurs, sans prétendre recevoir de vraies données médicales.
- **Prévisions expérimentales** de certaines séries temporelles à partir de leur historique, avec indication de l'incertitude et sans diagnostic médical automatique.
- Graphiques et historique des mesures, source et qualité de chaque donnée.

### Fonctionnement hors connexion

- Lecture et saisie des données sans Internet grâce au stockage local.
- File d'attente persistante des changements et synchronisation automatique lorsque le serveur de mission devient accessible.
- Possibilité de démontrer un **réseau local Wi-Fi** accueillant les appareils simulés.
- Continuité du fonctionnement même si la connexion avec la Terre est interrompue.

### Dashboard personnalisable

- Widgets affichés selon l'utilisateur.
- Déplacement et redimensionnement des widgets.
- Sélection de la période d'affichage (24 h, 7 jours, 30 jours, etc.).
- Rappels et points d'attention personnalisés.
- Historique et statut des demandes de mesures.
- Synchronisation des préférences entre appareils lorsque possible.

---

## 2. Stack technique recommandée

| Couche                            | Technologies                          | Rôle                                                | Priorité |
| --------------------------------- | ------------------------------------- | --------------------------------------------------- | -------- |
| Frontend                          | **Next.js**, React, TypeScript        | Interface utilisateur et PWA                        | P0       |
| UI                                | Tailwind CSS, shadcn/ui, lucide-react | Composants et design                                | P0       |
| Dashboard                         | **react-grid-layout**                 | Widgets déplaçables et redimensionnables            | P0       |
| Graphiques                        | **recharts**                          | Visualisation des mesures                           | P0       |
| État UI                           | zustand                               | Préférences et état d'interface                     | P0       |
| Cache de requêtes                 | @tanstack/react-query                 | Requêtes et gestion du cache API                    | P1       |
| Stockage navigateur               | **dexie**, dexie-react-hooks          | IndexedDB et données locales durables               | P0       |
| PWA                               | **@serwist/next**, serwist            | Service worker et cache de ressources               | P0       |
| Backend                           | **ElysiaJS**, Bun                     | API et logique métier                               | P0       |
| Client API typé                   | **@elysia/eden**                      | Contrat typé entre frontend et backend              | P1       |
| Validation                        | Schémas Elysia (`t`) ou Zod           | Validation des données entrantes                    | P0       |
| ORM                               | **drizzle-orm**, drizzle-kit          | Modèle de données et migrations                     | P0       |
| Base serveur                      | **SQLite** (`bun:sqlite`)             | Stockage sur le serveur local de mission            | P0       |
| Dates                             | **date-fns**                          | Rappels et fenêtres temporelles                     | P0       |
| Prévisions MVP                    | **simple-statistics**                 | Tendances, moyennes mobiles, régression             | P1       |
| ML avancé                         | onnxruntime-web                       | Exécution locale d'un modèle préalablement entraîné | P2       |
| IoT simulé                        | **MQTT.js**, Eclipse Mosquitto        | Messages de capteurs sur réseau local               | P2       |
| Communication temps réel          | WebSocket (ElysiaJS)                  | Diffusion des nouvelles mesures au dashboard        | P1       |
| Tests                             | Vitest, Playwright                    | Tests unitaires et de bout en bout                  | P1       |
| Notifications natives (optionnel) | Capacitor + local notifications       | Rappels plus fiables quand l'app est fermée         | P2       |

**Recommandation :** privilégier une pile entièrement TypeScript et limiter les services externes indispensables au fonctionnement.

---

## 3. Architecture offline-first

```text
┌──────────────────────────────────────────────┐
│ Appareil de l'astronaute                     │
│ Next.js PWA                                  │
│ ├── Dashboard personnalisé                   │
│ ├── Mesures / rappels / tendances            │
│ ├── Dexie + IndexedDB                        │
│ ├── Outbox de synchronisation                │
│ └── Prévisions locales                       │
└─────────────────────┬────────────────────────┘
                      │ Wi-Fi local, intermittent
                      ▼
┌──────────────────────────────────────────────┐
│ Serveur local de mission                     │
│ ElysiaJS + Bun                               │
│ ├── API REST / WebSocket                     │
│ ├── Drizzle ORM + SQLite                     │
│ ├── Service de synchronisation               │
│ └── Collecteur MQTT (optionnel)              │
└─────────────────────┬────────────────────────┘
                      │ Synchronisation différée
                      ▼
┌──────────────────────────────────────────────┐
│ Serveur distant / Terre (optionnel)          │
│ Non requis pour l'utilisation locale         │
└──────────────────────────────────────────────┘
```

### Règles d'architecture

1. **Enregistrer d'abord localement** les saisies et mesures dans IndexedDB.
2. Ne jamais dépendre d'un appel API pour afficher les données déjà disponibles localement.
3. Ajouter les opérations à une **outbox persistante** avant l'envoi au serveur.
4. Associer un identifiant unique à chaque événement pour permettre les requêtes **idempotentes** (sans doublons après un nouvel essai).
5. Synchroniser à l'ouverture, au retour au premier plan, lorsqu'une connexion est détectée et périodiquement pendant que l'application est active.
6. Conserver la provenance, l'horodatage et le statut de synchronisation des observations.
7. Prévoir une stratégie explicite de résolution des conflits : les mesures sont idéalement immuables ; les préférences de dashboard nécessitent une politique de versionnement ou de dernier changement accepté.

### API de synchronisation proposée

```http
POST /sync/push
GET  /sync/pull?cursor=...
```

Le serveur confirme les événements persistés ; le client retire alors les entrées correspondantes de l'outbox. Le curseur de récupération permet de reprendre à partir du dernier événement connu.

> **Attention :** le cache de TanStack Query ne remplace pas une base métier offline. Dexie reste la source locale de vérité. Les tâches en arrière-plan du navigateur ne sont pas garanties sur toutes les plateformes ; la synchronisation doit aussi fonctionner quand l'application revient au premier plan.

---

## 4. Dashboard personnalisable

**Bibliothèques principales :** `react-grid-layout`, `recharts`, `zustand`, `dexie`.

Exemple de représentation sérialisable :

```ts
type DashboardWidget = {
  id: string;
  type: "heart-rate" | "sleep" | "mood" | "forecast";
  x: number;
  y: number;
  w: number;
  h: number;
  visible: boolean;
  period: "24h" | "7d" | "30d";
};
```

Chaque utilisateur possède ses widgets, leurs positions, la période choisie et les réglages associés. Les préférences sont sauvegardées immédiatement dans Dexie, puis synchronisées avec le serveur.

### Widgets recommandés pour le MVP

- Fréquence cardiaque et tendances.
- Sommeil sur plusieurs jours.
- Humeur / fatigue saisies manuellement.
- Mesures attendues et rappels en attente.
- Alertes avec explication et qualité des données.
- Prévision expérimentale (séparée des alertes médicales).

---

## 5. IA et prévisions de séries temporelles

### MVP : statistiques explicables

Avec `simple-statistics` :

- Moyennes mobiles.
- Régression linéaire simple.
- Évolution par rapport à une référence individuelle.
- Détection de tendances et valeurs atypiques avec des règles transparentes.

Le module doit afficher l'horizon de prédiction, la quantité de données utilisée et les limites de la méthode. **Une tendance mathématique ne doit pas être présentée comme un diagnostic ou un pronostic médical validé.**

### Option avancée

`onnxruntime-web` permet de faire fonctionner localement dans le navigateur un modèle de séries temporelles entraîné ailleurs puis exporté en ONNX. À envisager seulement après validation du pipeline et disponibilité de données adaptées.

**À éviter :** entraîner un modèle sur des données purement synthétiques puis revendiquer des performances médicales réelles.

---

## 6. Objets connectés simulés

**Proposition :** des scripts Bun/TypeScript simulent plusieurs dispositifs qui publient des mesures via MQTT.

```text
Simulateur montre ─┐
Simulateur gilet ──┼──> Broker Mosquitto ──> ElysiaJS ──> SQLite
Simulateur air ───┘                                └──> WebSocket UI
```

Exemple de message :

```json
{
  "deviceId": "watch-01",
  "metric": "heart_rate",
  "value": 74,
  "unit": "bpm",
  "timestamp": "2026-11-14T10:00:00Z",
  "source": "simulator",
  "synthetic": true
}
```

### Point d'accès Wi-Fi

Le hotspot est créé par **le système d'exploitation**, pas par Next.js ni ElysiaJS. Sur Linux, NetworkManager peut le gérer si l'interface Wi-Fi est compatible :

```bash
nmcli device wifi hotspot \
  ifname wlan0 \
  ssid MISSION-HEALTH \
  password "DemoMission2026"
```

`wlan0` doit être remplacé par le nom réel de l'interface. Un hotspot local permet de relier plusieurs appareils sans Internet. Cela n'implique pas automatiquement qu'ils aient accès à une PWA sécurisée : les service workers nécessitent normalement HTTPS, à l'exception notamment de `localhost`.

**Priorité :** d'abord valider les simulateurs logiciels, ensuite seulement tenter une démonstration sur un réseau physique.

---

## 7. Rappels automatiques et suivi des demandes

Modèle métier recommandé :

| Entité           | Objet                                                             |
| ---------------- | ----------------------------------------------------------------- |
| `reminder_rules` | Définition de la fréquence, du type de mesure et de l'utilisateur |
| `data_requests`  | Instances créées, dates d'échéance, historique et statut          |
| `measurements`   | Valeurs réellement enregistrées                                   |

États possibles : `pending`, `completed`, `skipped`, `overdue`.

Un rappel non complété signifie **donnée manquante**, et non mesure normale. Les relances et échéances doivent être conservées localement. Les notifications lorsque la PWA est entièrement fermée peuvent être limitées par le navigateur ; pour une garantie plus forte, étudier Capacitor et les notifications locales natives.

---

## 8. Modèle de données de base

Entités suggérées :

- `users` : profil de l'astronaute et informations minimales nécessaires.
- `devices` : montres, gilets et dispositifs simulés.
- `measurements` : observations physiologiques et environnementales.
- `dashboard_layouts` : widgets et préférences personnalisées.
- `reminder_rules` : règles de saisie programmées.
- `data_requests` : historique des demandes et réponses.
- `alerts` : alertes contextualisées et justifications.
- `sync_events` : journal et métadonnées de synchronisation.

Champs minimaux d'une mesure :

```ts
type Measurement = {
  id: string;
  userId: string;
  metric: string;
  value: number;
  unit: string;
  measuredAt: string;
  receivedAt: string;
  source: "manual" | "simulator" | "dataset" | "device";
  synthetic: boolean;
  quality: "ok" | "suspect" | "missing_context";
  deviceId?: string;
};
```

Il est essentiel de **ne pas mélanger sans distinction** données NASA historiques, mesures manuelles, données environnementales et simulations.

---

## 9. Structure du monorepo

```text
health-monitoring/
├── apps/
│   ├── web/                   # Next.js PWA
│   │   ├── app/
│   │   ├── components/
│   │   │   ├── dashboard/
│   │   │   ├── charts/
│   │   │   └── reminders/
│   │   ├── lib/
│   │   │   ├── db/           # Dexie
│   │   │   ├── sync/         # Outbox / pull / push
│   │   │   └── forecast/     # Prévisions locales
│   │   └── stores/           # Zustand
│   ├── api/                   # ElysiaJS
│   │   ├── src/
│   │   │   ├── routes/
│   │   │   ├── services/
│   │   │   ├── db/           # Drizzle + SQLite
│   │   │   └── integrations/
│   │   └── drizzle/
│   └── simulator/             # Capteurs simulés
├── packages/
│   └── shared/                # Types et schémas communs
├── package.json
└── bun.lock
```

Monorepo avec **Bun Workspaces** pour partager les schémas TypeScript et les contrats API.

---

## 10. Installation des dépendances

Après initialisation de chaque application et configuration du monorepo :

### Frontend (`apps/web`)

```bash
bun add recharts react-grid-layout lucide-react
bun add zustand @tanstack/react-query
bun add dexie dexie-react-hooks date-fns
bun add @elysia/eden simple-statistics
bun add -d @serwist/next @serwist/cli serwist esbuild concurrently
```

Initialisation facultative de shadcn/ui :

```bash
bunx shadcn@latest init
```

Suivre les instructions spécifiques à la version utilisée de Next.js et de Serwist pour configurer la génération du service worker. Tailwind et TypeScript peuvent être inclus à la création du projet.

### Backend (`apps/api`)

```bash
bun add elysia @elysia/openapi
bun add drizzle-orm
bun add -d drizzle-kit
```

`bun:sqlite` est intégré à Bun. Le driver et les migrations Drizzle doivent être configurés explicitement.

### IoT facultatif (`apps/simulator` ou backend)

```bash
bun add mqtt
```

Installer ou exécuter **Eclipse Mosquitto** séparément, par exemple dans un conteneur Docker.

### Tests

```bash
bun add -d vitest @playwright/test
```

---

## 11. Priorisation hackathon

### P0 — Démonstrateur essentiel

- Dashboard personnalisé et responsive.
- Mesures simulées et saisies manuelles.
- Graphiques temporels.
- Rappels et historique des demandes.
- Données sauvegardées dans Dexie et utilisables sans réseau.

### P1 — Différenciation technique

- API ElysiaJS et stockage SQLite.
- Synchronisation bidirectionnelle robuste avec outbox.
- Prévisions locales explicables.
- Alertes contextualisées.
- Démonstration complète d'une panne de connexion puis resynchronisation.

### P2 — Bonus si temps disponible

- MQTT et appareils simulés indépendants.
- Hotspot Wi-Fi réel.
- Modèle ONNX local.
- Notifications natives.
- Synchronisation vers un serveur terrestre.

### Scénario de démo idéal

1. Un appareil simulé transmet des mesures d'un astronaute.
2. Le dashboard les affiche avec leur provenance.
3. Une dégradation progressive du sommeil est visualisée.
4. Le système demande une auto-évaluation de fatigue.
5. La connexion est coupée : les saisies et les données restent accessibles.
6. La connexion revient : les changements sont synchronisés sans doublons.
7. L'astronaute personnalise le dashboard et retrouve ses préférences.

---

## 12. Points de vigilance

- **Sécurité des données :** données de santé sensibles, même en simulation ; minimiser la collecte et sécuriser stockage, accès et transport si des données réelles sont un jour utilisées.
- **Validité scientifique :** ne pas appliquer sans justification des seuils terrestres aux astronautes en microgravité ; ne pas inventer de diagnostics.
- **Traçabilité :** identifier clairement chaque donnée comme réelle, historique, manuelle ou synthétique.
- **Fiabilité offline :** tester rafraîchissement, redémarrage, coupure réseau et synchronisations répétées.
- **Limites du navigateur :** une PWA ne peut pas créer directement un hotspot ; le fonctionnement des notifications en arrière-plan varie selon la plateforme.
- **Résolution des conflits :** concevoir les règles dès le début, surtout si plusieurs appareils modifient les mêmes préférences.

---

## 13. Ressources de documentation

- [Challenge officiel NASA Space Apps](https://www.spaceappschallenge.org/2026/challenges/health-monitoring-software/)
- [Next.js](https://nextjs.org/docs)
- [ElysiaJS](https://elysiajs.com/)
- [Eden Treaty](https://elysiajs.com/eden/treaty/overview)
- [Dexie.js](https://dexie.org/)
- [Serwist](https://serwist.pages.dev/)
- [React Grid Layout](https://github.com/react-grid-layout/react-grid-layout)
- [Recharts](https://recharts.org/)
- [Drizzle ORM](https://orm.drizzle.team/)
- [Bun SQLite](https://bun.sh/docs/api/sqlite)
- [TanStack Query](https://tanstack.com/query/latest)
- [MQTT.js](https://github.com/mqttjs/MQTT.js)
- [Eclipse Mosquitto](https://mosquitto.org/)
- [ONNX Runtime Web](https://onnxruntime.ai/docs/tutorials/web/)
- [NASA OSDR](https://osdr.nasa.gov/)

---

## Conclusion

**Stack finale recommandée pour le MVP :**

> **Next.js + ElysiaJS + Bun + Dexie/IndexedDB + Drizzle/SQLite + React Grid Layout + Recharts + Serwist + TypeScript**

Ajouter **simple-statistics** pour une prévision locale explicable, puis envisager **MQTT/Mosquitto** et **ONNX Runtime Web** uniquement si le cœur du produit est déjà stable.

La priorité technique est de faire fonctionner sans faille la chaîne **mesure → sauvegarde locale → dashboard → synchronisation**, avant d'augmenter la complexité de l'IA et des intégrations matérielles.
