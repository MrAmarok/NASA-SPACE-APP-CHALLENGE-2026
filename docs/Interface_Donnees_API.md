# Besoins de données et routes API de l'interface ASTRA

> **Objet :** recenser, écran par écran, les données affichées dans les maquettes Figma, puis en déduire les routes API et les modèles nécessaires.
> **Maquettes :** fichier Figma « Hackaton NASA ».
> - Page `🛰 Dashboard UI — Dark` : V1 sobre, écrans 01 à 10.
> - Page `🌱 Dashboard UI — V2 simple` : mêmes écrans simplifiés, plus le mode personnalisation `03b` et la fiche « Spécification gridstack ».
>
> La V2 affiche **un sous-ensemble** des données de la V1, rédigé autrement (« Tout va bien », « Il vous reste 19 min »). Les routes ci-dessous couvrent les deux.
> **Références :** `docs/Dashboard_Mesures.md` (catalogue des mesures, règles), `docs/Stack_Technique.md` (offline-first, outbox), `docs/api.md` (routes existantes).

Légende du statut des routes :

| Statut | Signification |
|---|---|
| ✅ | existe déjà dans `backend/src/routes` |
| 🔧 | existe mais doit être adapté |
| 🆕 | à créer |
| 💻 | donnée calculée ou stockée côté front uniquement (Dexie, état UI), sans route |

---

## 1. Conventions communes

| Sujet | Règle |
|---|---|
| Authentification | `Authorization: Bearer <token>` (sessions existantes `user_session`). Les routes `/me/*` portent sur l'astronaute connecté. |
| Lien user → astronaute | Un `user` correspond à un `astronaut` (code `AX-01`, rôle, mission). `GET /me` doit le renvoyer. |
| Horodatage | Toujours en ISO 8601 UTC. On distingue `measuredAt` (instant de la mesure) de `receivedAt` (réception serveur, utile en cas de synchro différée). |
| Provenance | Chaque valeur porte `origin` et `source`. `origin` vaut `manual`, `simulated_device`, `real_device`, `historical_dataset`, `derived` ou `predicted`, et s'affiche en tag MESURÉE / DÉCLARÉE / SIMULÉE / CALCULÉE / PRÉDITE. `source` est l'appareil ou la saisie (« Montre (simulée) »). |
| Qualité | `quality` vaut `valid`, `suspect` (avec `qualityReason`, ex. « artefact de mouvement ») ou `missing`. |
| Absence de donnée | Une demande sans réponse ou un capteur muet est renvoyé **explicitement** (`quality: "missing"`, `value: null`), jamais interpolé ni remplacé. |
| Période | Paramètre `period` : `24h`, `7d`, `30d` ou `custom` (avec `from` et `to`). Le sélecteur de période est présent sur tous les écrans de catégorie. |
| Seuils | **Aucun seuil médical inventé.** Les « références » sont les **plages personnelles** calculées (ex. 30 j). Les seuils officiels sont absents tant qu'ils ne sont pas validés (voir §5.9). |
| Prévisions | Toujours séparées des observations (`origin: "predicted"`, `experimental: true`), avec `method`, `horizon` et l'incertitude (`lower` / `upper`). |
| Idempotence | Toute écriture issue du front porte un `clientId` (UUID v7 généré localement) : un nouvel envoi depuis l'outbox ne crée pas de doublon. |
| Pagination | `?limit=&cursor=` sur les listes (historique, mesures, questionnaires). |

---

## 2. Données affichées par écran → routes

### 01 — Sélection de l'équipage (avant connexion)

| Donnée affichée | Exemple maquette | Route |
|---|---|---|
| Nom de la mission, jour de mission, horloge de mission | « MISSION ARTEMIS-5 », « T+042j 13:22:07 », « Jour 42 » | 🆕 `GET /missions/:missionId`. L'horloge est calculée côté front 💻 à partir de `startedAt`. |
| État de connexion au serveur de mission | « Serveur mission hors ligne · réseau local actif » | 💻 détecté côté front (échec de `GET /health`). |
| Données en attente de synchro | « 12 données en file d'attente » | 💻 nombre d'entrées dans l'outbox Dexie |
| Dernière synchro | « Dernière synchro 13:41 UTC » | 💻 enregistrée par le front après un `POST /sync/push` réussi |
| Cartes équipage | nom, rôle, code AX-0x, initiales, statut (nominal / attn / alarme), FC, SpO₂, sommeil de la nuit, alerte principale, nb de mesures à saisir | 🆕 `GET /missions/:missionId/crew` |
| Répartition des statuts | « 1 alarme · 2 attn · 3 nominal » | dérivée de `/crew` 💻 |
| Bandeau d'alarmes (V1) / Alertes importantes (V2) | sévérité, message, membre, heure, acquittée ou non | 🆕 `GET /missions/:missionId/alerts?status=active` |
| Bouton « Acquitter » | — | 🆕 `POST /alerts/:alertId/acknowledge` |
| Tableau « État de l'équipage » (V1) | membre, statut, FC, SpO₂, sommeil, à saisir, dernière synchro du membre | même réponse que `/crew` |
| Habitacle (résumé) | CO₂ 2.9 mmHg, dose cumulée 18.4 mGy, temp. 22.1 °C, humidité 45 % | 🆕 `GET /missions/:missionId/environment/latest` |
| Capteurs simulés | « 7 / 8 actifs », Montre ✓, Gilet ✓, Oxymètre ✓, Dosimètre ⚠ | 🆕 `GET /missions/:missionId/devices` |

> ⚠️ **Confidentialité :** cet écran est affiché **avant** l'identification, sur un poste partagé. Voir le point ouvert §8.1.

### 02 — Identification

| Donnée / action | Route |
|---|---|
| Profil choisi (nom, rôle, code, mission, nb d'alertes et de mesures à saisir) | réutilise la carte `/crew` |
| Code PIN à 6 chiffres | 🆕 `POST /auth/crew-login` |
| « Scanner mon badge » | 🆕 `POST /auth/badge` |
| « Session chiffrée localement · disponible hors connexion » | 💻 voir §8.2 (connexion hors ligne) |

### 03 — Dashboard personnel (V1) / V2 · 03 en lecture et 03b en personnalisation

| Donnée affichée | Route |
|---|---|
| « Bonjour, Elena », date, MET, « 3 éléments demandent votre attention » | 🔧 `GET /me`, plus 🆕 `GET /me/overview` (agrégateur) |
| **À traiter en priorité**, alerte de tendance : titre, explication, moyenne 5 nuits, référence, écart, provenance, 7 dernières nuits | 🆕 `GET /me/alerts?status=active` (avec `evidence`) et 🆕 `GET /me/sleep?nights=7` |
| Actions de l'alerte : « Voir la tendance », « Questionnaire sommeil », « Prévenir l'équipe médicale » | navigation, plus 🆕 `POST /alerts/:alertId/escalate` |
| **Mesures à saisir** : questionnaire en retard, PA prévue 15:00, hydratation 1,2/2,5 L | 🆕 `GET /me/requests?date=today&status=pending,overdue` |
| Widgets FC / SpO₂ / FR : valeur, unité, mini-courbe, référence perso, source, ancienneté | 🆕 `GET /me/metrics/latest` et 🆕 `GET /me/metrics/:metric/series` |
| Widget pression artérielle : 118/76, « mesure attendue à 15:00 », « dernière : hier 15:02 » | `latest` (valeur composée) et `requests` |
| Widget sommeil : dernière nuit, écart à la référence, qualité ressentie 2/5, coucher et lever, 14 nuits | 🆕 `GET /me/sleep?nights=14` |
| Widget exercice : 41/60 min, 68 %, prochaine séance | 🆕 `GET /me/exercise/daily?days=1` et 🆕 `GET /me/goals` |
| Widget hydratation : 1,2/2,5 L | 🆕 `GET /me/hydration?date=today` |
| Widget fatigue & humeur : fatigue, humeur, stress (1–5), date de déclaration | 🆕 `GET /me/questionnaires?limit=1` |
| Widget environnement & radiation | 🆕 `GET /missions/:missionId/environment/latest` et 🆕 `GET /me/radiation` |
| Widget tendances & prévisions (expérimental) | 🆕 `GET /me/forecasts/:metric?horizon=3` |
| Disposition des widgets (gridstack) : positions, tailles, visibilité, période | 🔧 `GET/PUT /dashboards` (voir §6) |
| Barre de statut : hors ligne, outbox, capteurs, dernière synchro | 💻 et `GET /me/devices` |
| Mode personnalisation 03b : catalogue « Ajouter un widget » | 💻 constante front (catalogue §6.2) |

### 04 — Vitals

| Donnée affichée | Route |
|---|---|
| « 4 mesures suivies · 1 mesure attendue à 15:00 » | dérivé de `latest` et `requests` |
| Tuiles FC, SpO₂, PA, FR : valeur, référence perso, provenance, ancienneté, état « attendue » | `GET /me/metrics/latest?category=vitals` |
| Historique FC sur 7 j : points agrégés par 3 h, bande de référence 62–78, moy. / min / max / nb de points, annotation « pic pendant l'exercice » | `GET /me/metrics/heart_rate/series?period=7d&bucket=3h` |
| « Dernières mesures » : heure, mesure, valeur, source, nature, qualité (valide / suspecte / manquante, avec raison) | 🆕 `GET /me/measurements?category=vitals&limit=7` |
| « Ajouter une mesure » / « Saisir maintenant » (PA) | 🆕 `POST /me/measurements` |

### 05 — Sommeil & Mental

| Donnée affichée | Route |
|---|---|
| Alerte de tendance sommeil (mêmes champs qu'en 03) | `GET /me/alerts?category=sleep_mind` |
| Tuiles : sommeil de la dernière nuit (et heure), qualité ressentie, fatigue, humeur, stress (1–5, avec les libellés d'échelle) | `GET /me/sleep?nights=1`, `GET /me/questionnaires?limit=1` |
| Graphique sur 14 nuits : durée, nuits sous la référence, moy. 14 nuits, moy. des 5 dernières, réf. 30 j, plus 3 nuits prévues ± 35 min | `GET /me/sleep?nights=14` et `GET /me/forecasts/sleep_duration?horizon=3` |
| Tableau « Questionnaires » : date, fatigue, humeur, stress, qualité, statut (en retard / complété / ignoré / en attente de synchro), heure de synchro | 🆕 `GET /me/questionnaires?limit=6` (« en attente de synchro » est 💻) |
| Mention de confidentialité | 🔧 `GET /preferences` (`settings.privacy`) |

### 06 — Activité & Récupération

| Donnée affichée | Route |
|---|---|
| Exercice 41/60 min (68 %), effort ressenti 6/10, FC de récupération −24 bpm à 1 min (142 → 118) | `GET /me/exercise/daily?days=1`, `GET /me/metrics/latest?metrics=perceived_exertion,recovery_hr_1min` |
| Minutes d'exercice sur 14 j avec l'objectif de 60 min, jours de repos, jour en cours, moy. 14 j, « objectif atteint 6/13 », répartition par type, prochaine séance planifiée | 🆕 `GET /me/exercise/daily?days=14` |
| Journal d'hydratation du jour : heure, boisson, volume, total, objectif, prochaine saisie demandée | 🆕 `GET /me/hydration?date=today` |
| Boutons « +250 mL », « +500 mL », « Autre » | 🆕 `POST /me/hydration` |
| Masse corporelle 68,4 kg, dernière mesure, écart, prochaine mesure | `GET /me/metrics/body_mass/series?period=30d` et `requests` |
| Tableau « Séances » : date, type, durée, FC moy., effort ressenti (ou « non renseigné »), source | 🆕 `GET /me/exercise/sessions?limit=6` |
| Saisie de l'effort après une séance | 🆕 `POST /me/exercise/sessions/:sessionId/exertion` |

### 07 — Environnement

| Donnée affichée | Route |
|---|---|
| CO₂, O₂ partiel, pression cabine, température, humidité : valeur, moyenne sur 24 h, module, heure | `GET /missions/:missionId/environment/latest` |
| « Seuils d'alerte non configurés » | 🆕 `GET /missions/:missionId/thresholds` (renvoie `[]` tant que rien n'est validé) |
| **Dose personnelle** : cumul 18.4 mGy depuis J1, débit 9.1 µGy/h (moy. 24 h), moy. par jour, dernier paquet du dosimètre, état « signal faible » | 🆕 `GET /me/radiation` |
| **Radiation ambiante** (habitacle) : 14.6 µGy/h, à séparer de la dose personnelle | inclus dans `environment/latest` (`ambient_radiation_rate`) |
| CO₂ sur 24 h (min, max, moyenne, module) | 🆕 `GET /missions/:missionId/environment/series?metric=co2&period=24h` |
| Dose cumulée de J1 à J42 | 🆕 `GET /me/radiation/series?period=mission` |
| Relevés par module : CO₂, température, humidité, capteur, statut (nominal / partiel), « non reçus depuis 11:20 » | 🆕 `GET /missions/:missionId/modules` |
| « Exporter les relevés » | 🆕 `GET /missions/:missionId/environment/export?format=csv&period=` |

### 08 — Historique médical

| Donnée affichée | Route |
|---|---|
| Filtres avec compteurs (Tous 5, Analyses 1, Imagerie 2…), recherche | 🆕 `GET /me/medical-records?type=&q=` (renvoie `counts`) |
| Liste : date, type, titre, source (import / saisie), auteur, statut (Nouveau / Consulté), pièces jointes (PDF, IMG) | idem |
| Détail : prélèvement, analyseur, document (pages, taille), importé par, synchro, référence | 🆕 `GET /me/medical-records/:recordId` |
| Résultats : paramètre, valeur, unité, **intervalle du labo**, repère du labo (« sous l'intervalle »), sans interprétation | idem (`results[]`) |
| Notes, « Ajouter une note » | 🆕 `POST /me/medical-records/:recordId/notes` |
| « Ouvrir le PDF » | 🆕 `GET /me/medical-records/:recordId/document` (URL pré-signée S3) |
| « Importer un document » | 🆕 `POST /me/medical-records` (multipart) |
| Passage de « Nouveau » à « Consulté » | 🆕 `POST /me/medical-records/:recordId/read` |

### 09 — Paramètres

| Onglet / donnée | Route |
|---|---|
| **Widgets** : ordre, visible, taille S/M/L, période par défaut | 🔧 `GET/PUT /dashboards/:dashboardId` (même objet que gridstack) |
| **Rappels** (`reminder_rules`) : mesure, cadence, heure, conditions, actif | 🆕 `GET/POST /me/reminder-rules`, `PATCH/DELETE /me/reminder-rules/:ruleId` |
| **Sources** : appareil, simulé ou non, dernière activité, état (connecté / signal faible / manuel), « Associer » | 🆕 `GET /me/devices`, `POST /me/devices/pair` |
| **Confidentialité** : qui voit les questionnaires, partage avec le commandement, conservation hors ligne, verrouillage de session, effacement local | ✅ `GET/PATCH /preferences` (`settings.privacy`) ; l'effacement local est 💻 |
| « Enregistrer » / « Réinitialiser » / « 3 modifications non enregistrées » | 💻 état du formulaire, puis `PATCH /preferences`, `PUT /dashboards` et `PATCH /me/reminder-rules/:ruleId` |

### 10 — Questionnaire fatigue & humeur

| Donnée / action | Route |
|---|---|
| Définition du questionnaire : 4 questions, aide, échelle 1–5 et libellés des extrémités | 🆕 `GET /questionnaires/daily-wellbeing` (ou constante front) |
| Demande liée : prévue à 12:00, en retard de 2 h, raison (« rappel quotidien… ») | `GET /me/requests/:requestId` |
| Durée de sommeil mesurée rappelée dans la question 4 | `GET /me/sleep?nights=1` |
| « Vos dernières réponses » | `GET /me/questionnaires?limit=4` |
| « Envoyer » (fonctionne hors ligne) | 🆕 `POST /me/questionnaires` (via l'outbox) |
| « Passer cette demande » | 🆕 `POST /me/requests/:requestId/skip` |

---

## 3. Catalogue des routes

### 3.1 Auth & profil

| Méthode | Route | Statut | Rôle |
|---|---|---|---|
| POST | `/auth/register` | ✅ | création de compte (dev / seed) |
| POST | `/auth/login` | ✅ | email + mot de passe |
| POST | `/auth/crew-login` | 🆕 | `{ astronautId, pin }` → `{ token, expiresAt, astronaut }` |
| POST | `/auth/badge` | 🆕 | `{ badgeUid }` → même réponse |
| POST | `/auth/logout` | 🆕 | invalide la session (« Se déconnecter ») |
| GET | `/me` | 🔧 | ajouter `astronaut` : `{ id, code, firstname, lastname, initials, role, missionId }` |

### 3.2 Mission, équipage, alertes

| Méthode | Route | Statut | Rôle |
|---|---|---|---|
| GET | `/health` | 🆕 | ping léger pour détecter le mode en ligne / hors ligne |
| GET | `/missions/:missionId` | 🆕 | nom, `startedAt` (→ MET / jour de mission), taille de l'équipage |
| GET | `/missions/:missionId/crew` | 🆕 | `CrewMemberSummary[]` (écran 01) |
| GET | `/missions/:missionId/alerts` | 🆕 | `?status=active\|acknowledged&sort=severity` → `Alert[]` triées par sévérité puis par heure |
| GET | `/me/alerts` | 🆕 | alertes de l'astronaute connecté, `?category=` |
| POST | `/alerts/:alertId/acknowledge` | 🆕 | acquittement (renvoie `acknowledgedBy`, `acknowledgedAt`) |
| POST | `/alerts/:alertId/escalate` | 🆕 | « Prévenir l'équipe médicale » `{ message? }` |
| GET | `/me/overview` | 🆕 | agrégateur du dashboard : compteur d'attention, alertes, demandes du jour |

### 3.3 Mesures, séries, références

| Méthode | Route | Statut | Rôle |
|---|---|---|---|
| POST | `/telemetry` | 🔧 | ingestion machine (`X-API-Key`). Il faut rattacher `source` (appareil) → `astronautId` pour alimenter `measurement` (§7). |
| GET | `/me/metrics/latest` | 🆕 | `?metrics=heart_rate,spo2,…` ou `?category=vitals` → `LatestValue[]` |
| GET | `/me/metrics/:metric/series` | 🆕 | `?period=7d&bucket=3h` → points, référence perso, résumé (moy / min / max / count) |
| GET | `/me/references` | 🆕 | plages personnelles par métrique (fenêtre de 30 j, méthode) |
| GET | `/me/measurements` | 🆕 | liste brute avec qualité et absences, `?category=&limit=&cursor=` |
| POST | `/me/measurements` | 🆕 | saisie manuelle (PA, température, masse…) avec `clientId`, `measuredAt`, `requestId?` |

### 3.4 Demandes, rappels, questionnaires

| Méthode | Route | Statut | Rôle |
|---|---|---|---|
| GET | `/me/requests` | 🆕 | `data_requests` : `?status=pending,overdue&date=today` |
| GET | `/me/requests/:requestId` | 🆕 | détail et raison |
| POST | `/me/requests/:requestId/skip` | 🆕 | passe la demande à `skipped` |
| GET | `/me/reminder-rules` | 🆕 | règles de rappel |
| POST | `/me/reminder-rules` | 🆕 | ajout d'un rappel |
| PATCH | `/me/reminder-rules/:ruleId` | 🆕 | activer ou désactiver, changer l'heure ou la cadence |
| DELETE | `/me/reminder-rules/:ruleId` | 🆕 | suppression |
| GET | `/questionnaires/daily-wellbeing` | 🆕 | définition (questions, échelles, libellés) |
| GET | `/me/questionnaires` | 🆕 | réponses et statuts (complété / en retard / ignoré) |
| POST | `/me/questionnaires` | 🆕 | réponse `{ clientId, requestId, answeredAt, answers, note? }` |

Une demande est complétée par l'envoi qui la référence (`requestId` dans `POST /me/measurements`, `/me/questionnaires` ou `/me/hydration`). Elle passe en `overdue` côté serveur (tâche planifiée) et l'événement WS `request.updated` est émis.

### 3.5 Sommeil, activité, prévisions

| Méthode | Route | Statut | Rôle |
|---|---|---|---|
| GET | `/me/sleep` | 🆕 | `?nights=14` → nuits, référence, stats (moy. 14 nuits, moy. des 5 dernières) |
| GET | `/me/forecasts/:metric` | 🆕 | `?horizon=3` → prévision expérimentale avec incertitude |
| GET | `/me/goals` | 🆕 | objectifs individuels (exercice 60 min, hydratation 2,5 L) |
| GET | `/me/exercise/daily` | 🆕 | `?days=14` → minutes/jour, objectif, repos, en cours, répartition, prochaine séance |
| GET | `/me/exercise/sessions` | 🆕 | séances (type, durée, FC moy., effort, source) |
| POST | `/me/exercise/sessions/:sessionId/exertion` | 🆕 | effort ressenti 1–10 |
| GET | `/me/hydration` | 🆕 | `?date=today` → saisies, total, objectif, prochaine demande |
| POST | `/me/hydration` | 🆕 | `{ clientId, volumeMl, drink, at, requestId? }` |

### 3.6 Environnement, radiation, appareils

| Méthode | Route | Statut | Rôle |
|---|---|---|---|
| GET | `/missions/:missionId/environment/latest` | 🆕 | dernières valeurs et moy. 24 h par métrique (dont `ambient_radiation_rate`) |
| GET | `/missions/:missionId/environment/series` | 🆕 | `?metric=co2&period=24h&module=habitat` |
| GET | `/missions/:missionId/modules` | 🆕 | statut par module (nominal / partiel / hors ligne, dernier relevé) |
| GET | `/missions/:missionId/environment/export` | 🆕 | CSV (stockage S3 / LocalStack, URL pré-signée) |
| GET | `/missions/:missionId/thresholds` | 🆕 | seuils validés (vide par défaut) |
| GET | `/me/radiation` | 🆕 | dose personnelle cumulée, débit, état du dosimètre |
| GET | `/me/radiation/series` | 🆕 | `?period=mission` |
| GET | `/missions/:missionId/devices` | 🆕 | résumé des capteurs (actifs / total, état) |
| GET | `/me/devices` | 🆕 | appareils de l'astronaute, plus la pseudo-source « saisie manuelle » |
| POST | `/me/devices/pair` | 🆕 | association d'un appareil |

### 3.7 Historique médical

| Méthode | Route | Statut | Rôle |
|---|---|---|---|
| GET | `/me/medical-records` | 🆕 | `?type=&q=&cursor=` → liste et `counts` par type |
| GET | `/me/medical-records/:recordId` | 🆕 | métadonnées, `results[]`, `notes[]` |
| GET | `/me/medical-records/:recordId/document` | 🆕 | URL pré-signée du PDF ou des images |
| POST | `/me/medical-records` | 🆕 | import multipart (PDF, images, résultats structurés optionnels) |
| POST | `/me/medical-records/:recordId/notes` | 🆕 | ajout d'une note |
| POST | `/me/medical-records/:recordId/read` | 🆕 | marque comme consulté |

### 3.8 Préférences, dashboards, synchro, temps réel

| Méthode | Route | Statut | Rôle |
|---|---|---|---|
| GET / PATCH | `/preferences` | ✅ | `theme`, `timezone`, `defaultDashboardId`, `settings` (dont `privacy`, §5.10) |
| GET | `/dashboards` | ✅ | dashboards de l'utilisateur |
| POST | `/dashboards` | ✅ | création |
| PUT | `/dashboards/:dashboardId` | 🔧 | disposition gridstack (§6) ; utiliser `version` pour détecter les conflits |
| GET | `/dashboards/:dashboardId` | 🆕 | lecture unitaire (optionnel, sinon `defaultDashboardId` + liste) |
| POST | `/sync/push` | 🆕 | envoi d'un lot de l'outbox → `{ accepted: clientId[], rejected: [...] }` |
| GET | `/sync/pull` | 🆕 | `?cursor=` → changements depuis le curseur, plus `serverTime` |
| WS | `/events` | 🔧 | ajouter des types d'événements et un abonnement par mission ou astronaute (§4) |
| POST | `/telemetry/events` | ✅ | analytics d'interaction (inchangé) |

---

## 4. Événements temps réel (`ws://…/events`)

L'existant n'envoie que `ready` et `telemetry`. À ajouter :

```jsonc
// client → serveur, après connexion
{ "type": "subscribe", "missionId": "artemis-5", "astronautId": "AX-01" }

// serveur → client
{ "type": "measurement.created", "measurement": Measurement }
{ "type": "alert.created",       "alert": Alert }
{ "type": "alert.updated",       "alert": Alert }        // acquittée, résolue
{ "type": "request.updated",     "request": DataRequest } // pending → overdue / completed / skipped
{ "type": "device.status",       "device": Device }       // ex. dosimètre « weak_signal »
{ "type": "environment.reading", "reading": EnvironmentReading }
```

---

## 5. Types de réponse

### 5.1 Équipage et alertes

```ts
type Severity = "nominal" | "caution" | "critical";      // ■ NOMINAL · ◆ ATTN · ▲ ALARME

type CrewMemberSummary = {
  astronautId: string;          // "AX-01"
  firstname: string; lastname: string; initials: string;
  role: string;                 // "Commandante"
  status: Severity;
  headline: string | null;      // "Sommeil en baisse sur 5 nuits"
  latest: {
    heartRate: LatestValue | null;
    spo2: LatestValue | null;
    sleepLastNight: LatestValue | null;
  };
  pendingRequests: number;      // "2 mesures à saisir"
  lastSyncAt: string | null;    // "il y a 4 min"
};

type Alert = {
  id: string;
  astronautId: string;
  category: "vitals" | "sleep_mind" | "activity" | "environment" | "device";
  severity: Exclude<Severity, "nominal">;
  kind: "validated_rule" | "experimental_trend";  // à séparer (règle docs §9.6)
  title: string;                // "SpO₂ BAS 91 %"
  message: string;              // texte explicatif, sans diagnostic
  evidence?: {                  // contenu de « À traiter en priorité »
    metric: string; window: string;     // "5 nights"
    observed: number; reference: number; delta: number; unit: string;
  };
  origin: DataOrigin; source: string;
  raisedAt: string;
  acknowledgedAt: string | null; acknowledgedBy: string | null;
  escalatedAt: string | null;
};
```

### 5.2 Mesures

```ts
type DataOrigin = "manual" | "simulated_device" | "real_device" | "historical_dataset" | "derived" | "predicted";
type Quality = "valid" | "suspect" | "missing";

type Measurement = {
  id: string; clientId?: string;
  astronautId: string;
  metric: MetricKey;
  value: number | null;                 // null si quality = "missing"
  components?: Record<string, number>;  // PA : { systolic: 118, diastolic: 76 }
  unit: string;
  measuredAt: string; receivedAt: string;
  origin: DataOrigin;
  source: { kind: "device" | "manual" | "import"; deviceId?: string; label: string };
  quality: Quality; qualityReason?: string;   // "artefact de mouvement", "demande sans réponse"
  requestId?: string;
  context?: Record<string, string | number | boolean>;
};

type LatestValue = Measurement & {
  reference?: PersonalReference;        // « Réf. perso 62–78 bpm »
  position?: "below" | "within" | "above";  // V2 : « dans votre plage habituelle »
  nextExpectedAt?: string;              // PA : « mesure attendue à 15:00 »
};

type PersonalReference = { metric: MetricKey; low: number; high: number; unit: string; window: "30d"; method: string };

type MetricSeries = {
  metric: MetricKey; unit: string; period: Period; bucket?: string;
  points: { at: string; value: number | null; min?: number; max?: number; count: number }[];
  reference?: PersonalReference;
  summary: { avg: number; min: number; max: number; points: number };
  annotations?: { at: string; label: string }[];   // « pic pendant l'exercice »
};
```

### 5.3 Demandes et rappels

```ts
type DataRequest = {
  id: string; ruleId: string | null;
  metric: MetricKey | "questionnaire.daily_wellbeing";
  dueAt: string;
  status: "pending" | "completed" | "skipped" | "overdue";
  completedAt: string | null; skippedAt: string | null;
  reason: string;               // « Rappel quotidien défini dans vos paramètres »
  progress?: { current: number; target: number; unit: string };  // hydratation 1,2 / 2,5 L
};

type ReminderRule = {
  id: string; metric: DataRequest["metric"];
  cadence: "daily" | "every_n_hours" | "on_wake" | "weekly";
  everyHours?: number; time?: string; window?: { from: string; to: string }; weekday?: number;
  condition?: string;           // « Relance après 2 h sans réponse »
  isMedicalProtocol: boolean;   // préférence perso ≠ protocole validé
  active: boolean;
};
```

### 5.4 Questionnaire

```ts
type QuestionnaireDefinition = {
  id: "daily_wellbeing"; version: number;
  questions: { key: "fatigue" | "mood" | "stress" | "sleep_quality"; label: string; help: string;
               scale: { min: 1; max: 5; minLabel: string; maxLabel: string } }[];
};

type QuestionnaireResponse = {
  id: string; clientId: string; requestId: string | null;
  answeredAt: string; syncedAt: string | null;
  answers: Partial<Record<"fatigue" | "mood" | "stress" | "sleep_quality", 1 | 2 | 3 | 4 | 5>>;
  note?: string;                // ≤ 500 caractères
  status: "completed" | "skipped" | "overdue";
};
```

### 5.5 Sommeil et prévisions

```ts
type SleepNight = {
  date: string;                 // nuit du … au …
  durationMin: number | null; bedAt: string | null; wakeAt: string | null;
  perceivedQuality: number | null;   // issue du questionnaire
  origin: DataOrigin; source: string;
};
type SleepResponse = {
  nights: SleepNight[];
  reference: PersonalReference;       // 6h50
  stats: { avgAll: number; avgLast5: number; nightsBelowReference: number };
};

type Forecast = {
  metric: MetricKey; experimental: true;
  method: "linear_regression"; trainingWindow: string;  // "14 nights"
  horizon: number; generatedAt: string;
  points: { at: string; value: number; lower: number; upper: number }[];  // ± 35 min
};
```

### 5.6 Activité et hydratation

```ts
type ExerciseDay = { date: string; minutes: number | null; goal: number; restDay: boolean; inProgress: boolean };
type ExerciseDailyResponse = {
  days: ExerciseDay[];
  stats: { avgMinutes: number; goalReachedDays: number; countedDays: number };
  breakdown: { type: string; minutes: number; share: number }[];   // tapis / ARED / vélo
  nextSession: { type: string; at: string; durationMin: number } | null;
};
type ExerciseSession = {
  id: string; startedAt: string; type: "treadmill" | "ared" | "cycle" | string;
  durationMin: number; avgHeartRate: number | null;
  perceivedExertion: number | null;    // null = « non renseigné »
  origin: DataOrigin; source: string;
};
type HydrationDay = {
  date: string; totalMl: number; goalMl: number;
  entries: { id: string; at: string; drink: string; volumeMl: number; origin: "manual" }[];
  nextRequestAt: string | null;
};
```

### 5.7 Environnement et radiation

```ts
type EnvironmentLatest = {
  readings: { metric: EnvMetricKey; value: number | null; unit: string; at: string;
              avg24h: number | null; module: string; origin: DataOrigin; quality: Quality }[];
};
type ModuleStatus = {
  module: "laboratory" | "habitat" | "node_2" | "airlock" | string;
  sensorId: string; simulated: boolean;
  status: "nominal" | "partial" | "offline";
  lastReadingAt: string | null;
  values: Partial<Record<"co2" | "cabin_temperature" | "humidity", number | null>>;
};
type RadiationStatus = {
  cumulativeDoseMGy: number; since: string; missionDay: number;
  doseRateUGyH: { value: number; window: "24h" };
  dailyAvgMGy: number;
  dosimeter: { id: string; status: "ok" | "weak_signal" | "offline"; lastPacketAt: string };
};
```

### 5.8 Appareils

```ts
type Device = {
  id: string; kind: "watch" | "vest" | "oximeter" | "dosimeter" | "env_sensor" | "manual";
  label: string; simulated: boolean;
  status: "connected" | "weak_signal" | "offline" | "manual";
  lastSeenAt: string | null; assignedAstronautId?: string; module?: string;
};
```

### 5.9 Historique médical

```ts
type MedicalRecord = {
  id: string; type: "lab" | "imaging" | "cognitive" | "observation" | "reference_exam";
  title: string; performedAt: string; preflight: boolean;
  source: "import" | "entry"; author: string;
  status: "new" | "read";
  attachments: { kind: "pdf" | "image"; count: number; sizeBytes?: number; pages?: number }[];
  syncStatus: "synced" | "pending";
  reference?: string;           // "LAB-2026-1108-01"
  results?: { parameter: string; value: number | string; unit: string;
              labRange: { low?: number; high?: number; text: string };
              labFlag: "within" | "below" | "above" | null }[];  // repère du labo, sans interprétation
  notes?: { id: string; author: string; at: string; text: string }[];
};
```

### 5.10 Préférences (`settings` de `/preferences`)

```ts
type UserSettings = {
  defaultPeriod: "24h" | "7d" | "30d";
  privacy: {
    questionnaireVisibility: "me_and_medical_team";
    shareReadinessWithCommand: boolean;   // disponibilité opérationnelle, sans détail
    offlineRetentionDays: number;
    sessionLockMinutes: number;
  };
};
```

---

## 6. Dashboard personnalisable (gridstack.js)

### 6.1 Format attendu

Le backend existant stocke `layout: { id, x, y, width, height }[]` et `widgets: { id, type, query, display }[]`. Gridstack et la maquette utilisent `w` / `h`, plus `visible` et `period` par widget (docs `DashboardWidget`).

Deux options :
- **Option recommandée :** garder le schéma existant. Le front convertit `w` ↔ `width` et `h` ↔ `height`, et on ajoute deux champs optionnels à `DashboardLayoutItem`, `visible: boolean` et `period: "24h" | "7d" | "30d" | "custom"`.
- **Option alternative :** stocker directement le résultat de `grid.save(false)` dans `layout`.

Exemple de `PUT /dashboards/:dashboardId` pour la disposition d'Elena (fiche « Spécification gridstack ») :

```json
{
  "name": "Elena — personnel",
  "layout": [
    { "id": "heart-rate",     "x": 0, "y": 0, "width": 3, "height": 2, "visible": true, "period": "7d" },
    { "id": "spo2",           "x": 3, "y": 0, "width": 3, "height": 2, "visible": true, "period": "7d" },
    { "id": "sleep",          "x": 6, "y": 0, "width": 6, "height": 4, "visible": true, "period": "7d" },
    { "id": "blood-pressure", "x": 0, "y": 2, "width": 3, "height": 2, "visible": true, "period": "7d" },
    { "id": "activity",       "x": 3, "y": 2, "width": 3, "height": 2, "visible": true, "period": "7d" },
    { "id": "mood",           "x": 0, "y": 4, "width": 3, "height": 2, "visible": true, "period": "7d" },
    { "id": "habitat",        "x": 3, "y": 4, "width": 3, "height": 2, "visible": true, "period": "7d" },
    { "id": "forecast-sleep", "x": 6, "y": 4, "width": 6, "height": 2, "visible": true, "period": "7d" }
  ],
  "widgets": [
    { "id": "heart-rate", "type": "metric", "query": { "metric": "heart_rate" } },
    { "id": "sleep",      "type": "sleep",  "query": { "nights": 14 } }
  ]
}
```

Conflits : le `version` existant est incrémenté à chaque `PUT`. Envoyer la version connue et répondre `409` si elle est dépassée ; le front applique alors « le plus récent l'emporte » (`updatedAt`), comme dans la fiche.

### 6.2 Catalogue des widgets (constante front) → données utilisées

| id | Libellé | Catégorie | Route(s) de données |
|---|---|---|---|
| `heart-rate` | Fréquence cardiaque | Vitals | `metrics/latest`, `metrics/heart_rate/series` |
| `spo2` | Oxygène dans le sang | Vitals | `metrics/latest`, `metrics/spo2/series` |
| `blood-pressure` | Tension artérielle | Vitals | `metrics/latest`, `requests` |
| `respiration` | Respiration | Vitals | `metrics/latest`, `metrics/respiratory_rate/series` |
| `hr-trend-7d` | Tendance cardiaque 7 j | Vitals | `metrics/heart_rate/series?period=7d` |
| `sleep` | Sommeil | Sommeil & Mental | `sleep?nights=14` |
| `mood` | Fatigue et humeur | Sommeil & Mental | `questionnaires?limit=1` |
| `forecast-sleep` | Prévision du sommeil (exp.) | Sommeil & Mental | `forecasts/sleep_duration` |
| `activity` | Exercice | Activité & Récup. | `exercise/daily`, `goals` |
| `hydration` | Hydratation | Activité & Récup. | `hydration?date=today` |
| `habitat` | Habitacle | Environnement | `environment/latest` |
| `radiation` | Radiation | Environnement | `me/radiation` |
| `pending-requests` | Mesures à saisir | Suivi | `requests` |

Les tailles par défaut et les bornes (`minW`, `minH`, `maxW`, `maxH`) sont dans la fiche Figma. Le bloc « À faire aujourd'hui » de la V2 est **hors grille** : il utilise `GET /me/overview`.

---

## 7. Catalogue des métriques (`MetricKey`)

| Clé | Unité | Catégorie | Origine (démo) | Notes |
|---|---|---|---|---|
| `heart_rate` | bpm | vitals | montre simulée | P0 |
| `respiratory_rate` | /min | vitals | gilet simulé | P0 |
| `spo2` | % | vitals | oxymètre simulé | P0 |
| `blood_pressure` | mmHg | vitals | saisie | valeur composée `systolic` / `diastolic` |
| `body_temperature` | °C | vitals | saisie | P1, widget masquable |
| `sleep_duration` | min | sleep_mind | montre simulée / saisie | P0 |
| `sleep_quality` | 1–5 | sleep_mind | questionnaire | P0 |
| `fatigue` / `mood` / `stress` | 1–5 | sleep_mind | questionnaire | données sensibles |
| `exercise_duration` | min | activity | montre simulée / saisie | P0 |
| `perceived_exertion` | 1–10 | activity | saisie après séance | P1 |
| `recovery_hr_1min` | bpm (Δ) | activity | montre simulée | P1 |
| `hydration` | mL | activity | saisie | P0 |
| `body_mass` | kg | activity | instrument | périodique |
| `co2` | mmHg | environment | capteur habitacle simulé | P0 |
| `o2_partial_pressure` | kPa | environment | capteur habitacle | P1 |
| `cabin_pressure` | kPa | environment | capteur habitacle | P1 |
| `cabin_temperature` | °C | environment | capteur habitacle | ⚠️ le simulateur envoie l'unité `"C"`, à normaliser en `"°C"` |
| `humidity` | % | environment | capteur habitacle | P1 |
| `radiation_dose_cumulative` | mGy | environment (perso) | dosimètre personnel | P0, **dose reçue** |
| `radiation_dose_rate` | µGy/h | environment (perso) | dosimètre personnel | P1 |
| `ambient_radiation_rate` | µGy/h | environment (habitacle) | capteur habitat | **≠ dose reçue**, jamais additionnée |

Le simulateur MQTT actuel produit `oxygen_pressure` (kPa), `cabin_temperature` et `battery_charge`. Il faudra :
- correspondre `oxygen_pressure` → `o2_partial_pressure` ou `cabin_pressure`, selon ce qu'il représente ;
- ajouter les profils physiologiques (FC, SpO₂, FR, sommeil) et ceux du dosimètre.

---

## 8. Points ouverts / décisions à prendre

1. **Données de santé avant connexion (écran 01).** La V1 affiche FC, SpO₂ et sommeil de chaque membre sur un écran partagé, avant identification. Trois options :
   - protéger `GET /missions/:missionId/crew` par une clé « poste de station » ;
   - ne renvoyer avant connexion que le statut et le nombre de demandes, comme le fait déjà la V2 ;
   - ou les deux.
2. **Connexion hors ligne.** Le PIN doit pouvoir être vérifié sans serveur (« disponible hors connexion »). Il faut une dérivation de clé locale (PBKDF2 / WebCrypto) stockée après une première connexion en ligne. Il reste à définir l'expiration et le verrouillage de session (`sessionLockMinutes`).
3. **Qui peut acquitter une alerte ?** L'astronaute concerné seulement, ou aussi l'équipe médicale ? Faut-il un rôle `medical` sur `user` ?
4. **Table `measurement` vs `telemetry_event`.** L'existant stocke des événements génériques sans `astronautId`. Proposition :
   - garder `telemetry_event` comme flux brut d'ingestion ;
   - ajouter une table `measurement` normalisée par astronaute, alimentée à l'ingestion via un registre `device` (appareil → astronaute) et par les saisies manuelles.
5. **Tables à créer** (cohérentes avec `Stack_Technique.md` §8) : `mission`, `astronaut`, `device`, `measurement`, `personal_reference`, `reminder_rule`, `data_request`, `questionnaire_response`, `alert` (avec acquittement et escalade), `exercise_session`, `medical_record`, `medical_result`, `medical_note`, `sync_event`.
6. **Calcul des prévisions et des références.** Le serveur (`/me/forecasts`, `/me/references`) ou le front (« prévisions locales » dans la doc) ? Pour le mode hors ligne, le front doit savoir recalculer ; le serveur peut servir de référence.
7. **Seuils officiels.** `GET /missions/:missionId/thresholds` reste vide tant qu'aucune source validée n'est fournie. Les alertes `validated_rule` en dépendent ; sans elles, seules les tendances `experimental_trend` sont produites.
8. **Fichiers.** L'import et la lecture des PDF passent par S3 / LocalStack (déjà dans `docker-compose`). Pour une démo hors ligne, une copie locale (Cache API) peut être nécessaire.
