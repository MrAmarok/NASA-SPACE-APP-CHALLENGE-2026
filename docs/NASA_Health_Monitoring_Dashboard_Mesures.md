# NASA Space Apps Challenge 2026 — Données et mesures du dashboard

> **Projet :** Health Monitoring Software for Astronauts on Space Missions  
> **Périmètre :** dashboard de santé personnalisable, fonctionnement hors connexion, intégration de capteurs simulés, rappels et prévisions expérimentales.  
> **Référence :** [Challenge NASA Space Apps 2026](https://www.spaceappschallenge.org/2026/challenges/health-monitoring-software/)

## 1. Objectif du dashboard

Le dashboard doit permettre à un astronaute de :

1. **Voir son état actuel** sans être submergé par les informations.
2. **Comprendre les tendances** de ses mesures par rapport à ses valeurs de référence personnelles.
3. **Identifier les informations manquantes** et répondre aux rappels de collecte.
4. **Repérer les changements qui méritent une vérification**, sans faire de diagnostic médical automatisé.
5. **Continuer à fonctionner hors connexion**, puis synchroniser les nouvelles données dès qu'un serveur de mission est accessible.

Le système distingue explicitement les **données mesurées**, **déclarées**, **simulées**, **calculées** et **prédites**.

## 2. Catégories principales

| Catégorie | But | Exemples |
|---|---|---|
| **Cardiovasculaire et respiratoire** | Surveiller les signes physiologiques essentiels | Fréquence cardiaque, fréquence respiratoire, SpO₂, pression artérielle |
| **Sommeil et santé psychologique** | Observer la fatigue et le bien-être dans le temps | Durée et qualité du sommeil, humeur, fatigue, stress |
| **Activité et récupération** | Suivre l'entraînement et certaines habitudes | Durée d'exercice, hydratation, récupération, masse corporelle |
| **Environnement spatial** | Contextualiser les risques de l'habitacle | CO₂, oxygène ambiant, pression, température, radiations |
| **Suivi opérationnel** | Aider à agir sur les données | Rappels, demandes non répondues, tendances, alertes, synchronisation |

## 3. Catalogue des mesures

### 3.1. Santé cardiovasculaire et respiratoire

| Mesure | Unité | Source envisagée | Fréquence cible pour la démo | Priorité |
|---|---|---|---|---|
| Fréquence cardiaque | bpm | Montre / gilet simulé | Toutes les 5–60 s dans la démo | **P0** |
| Fréquence respiratoire | respirations/min | Gilet simulé | Toutes les 30–60 s | **P0** |
| Saturation en oxygène (SpO₂) | % | Oxymètre simulé | Périodique | **P0** |
| Pression artérielle | mmHg (systolique/diastolique) | Saisie manuelle ou tensiomètre simulé | Selon rappel | **P0** |
| Température corporelle | °C | Thermomètre / saisie | Selon besoin ou protocole | P1 |
| Variabilité de fréquence cardiaque (HRV) | ms (avec méthode précisée) | Capteur compatible | Selon disponibilité | P2 |
| Électrocardiogramme (ECG) | Signal et horodatage | Capteur spécialisé | Examen ponctuel | P2 |

**Attention :** la température cutanée d'un wearable n'est pas équivalente à la température corporelle centrale. Une SpO₂ ou une fréquence cardiaque simulée ne doit pas être présentée comme une mesure réelle.

### 3.2. Sommeil et santé psychologique

| Mesure | Unité / échelle | Source envisagée | Fréquence de collecte | Priorité |
|---|---|---|---|---|
| Durée du sommeil | h et min | Montre simulée / saisie | À chaque réveil | **P0** |
| Qualité subjective du sommeil | 1 à 5 | Questionnaire | À chaque réveil | **P0** |
| Fatigue ressentie | 1 à 5 | Questionnaire | Quotidienne ou 2×/jour | **P0** |
| Humeur | 1 à 5 | Questionnaire | Quotidienne | **P0** |
| Stress ressenti | 1 à 5 | Questionnaire | Quotidienne | P1 |
| Heures d'endormissement et de réveil | Horodatages | Montre / saisie | Quotidienne | P1 |
| Test de vigilance / cognition | Score et temps de réaction | Mini-test | Selon protocole | P2 |

**Attention :** les échelles de 1 à 5 doivent être expliquées à l'utilisateur et rester cohérentes. Ces mesures subjectives ne permettent pas, seules, de poser un diagnostic psychiatrique.

### 3.3. Activité physique, nutrition et récupération

| Mesure | Unité | Source envisagée | Fréquence | Priorité |
|---|---|---|---|---|
| Durée d'exercice | min/jour | Montre simulée / saisie | Quotidienne | **P0** |
| Objectif d'exercice atteint | % du programme individuel | Calcul | Quotidienne | P1 |
| Hydratation | L/jour | Saisie manuelle | Plusieurs fois/jour | **P0** |
| Intensité d'effort ressentie | Échelle 1 à 10 | Questionnaire | Après l'exercice | P1 |
| Fréquence cardiaque de récupération | bpm ou évolution sur une durée définie | Montre simulée | Après exercice | P1 |
| Apport énergétique | kcal/jour | Saisie | Quotidienne | P2 |
| Masse corporelle | kg | Instrument adapté | Périodique | P2 |
| Force musculaire | N, kgf ou score de test, selon protocole | Test spécialisé | Périodique | P2 |

**Attention :** la densité osseuse n'est pas une donnée mesurable en continu à partir d'une montre. Elle relève d'examens spécialisés et doit figurer dans l'historique médical, pas comme télémétrie en direct.

### 3.4. Environnement spatial

| Mesure | Unité | Source envisagée | Fréquence de la démo | Priorité |
|---|---|---|---|---|
| CO₂ ambiant | pression partielle en mmHg ou concentration en ppm | Capteur d'habitacle simulé | Toutes les 30–60 s | **P0** |
| Dose de radiation cumulée | mGy ou unité dosimétrique appropriée | Dosimètre simulé | À chaque relevé | **P0** |
| Débit de dose de radiation | µGy/h, par exemple | Dosimètre simulé | Périodique | P1 |
| Oxygène atmosphérique | pression partielle en kPa | Capteur d'habitacle | Périodique | P1 |
| Pression atmosphérique | kPa | Capteur d'habitacle | Périodique | P1 |
| Température de l'habitacle | °C | Capteur d'habitacle | Périodique | P1 |
| Humidité relative | % | Capteur d'habitacle | Périodique | P1 |

**Attention :** ne pas confondre la **radiation ambiante** avec la **dose reçue par une personne**. De même, les unités Gy/Sv et leurs sous-multiples ne sont pas interchangeables sans hypothèses physiques appropriées. Les seuils d'alerte nécessitent des sources et une validation, pas des chiffres arbitraires.

### 3.5. Mesures médicales complémentaires, à la demande

| Mesure | Unité / format | Mode de collecte | Affichage recommandé |
|---|---|---|---|
| Glycémie | mg/dL ou mmol/L | Mesure ponctuelle / saisie | Historique médical |
| Symptômes (douleur, nausée, vertige, etc.) | Questionnaire structuré | Saisie | Check-up / alertes à vérifier |
| Température lors de symptômes | °C | Thermomètre / saisie | Check-up |
| Tests cognitifs | Score, temps de réaction | Mini-test | Historique et tendances |
| Analyses biologiques | Résultats et unités propres au test | Import / saisie | Historique médical |
| Échographie | Image et compte rendu | Import | Dossier médical |
| Santé osseuse | Résultats d'examens | Import | Historique longitudinal |

Ces mesures ne doivent pas être traitées comme une télémétrie continue.

## 4. Sélection recommandée : 12 mesures pour le MVP

Les **12 mesures prioritaires** pour obtenir une démonstration cohérente sont :

| # | Mesure | Type de source | Module |
|---|---|---|---|
| 1 | Fréquence cardiaque | Montre simulée | Vitals |
| 2 | Fréquence respiratoire | Gilet simulé | Vitals |
| 3 | SpO₂ | Oxymètre simulé | Vitals |
| 4 | Pression artérielle | Saisie manuelle | Vitals |
| 5 | Durée du sommeil | Montre simulée / saisie | Sleep |
| 6 | Qualité du sommeil | Questionnaire | Sleep |
| 7 | Fatigue ressentie | Questionnaire | Mind |
| 8 | Humeur | Questionnaire | Mind |
| 9 | Durée d'activité physique | Montre simulée / saisie | Fitness |
| 10 | Hydratation | Saisie manuelle | Fitness |
| 11 | CO₂ ambiant | Capteur simulé | Environment |
| 12 | Dose de radiation cumulée | Dosimètre simulé | Environment |

> Les fréquences indiquées pour la démonstration sont des **choix d'ingénierie pour le prototype**, pas des protocoles médicaux NASA.

## 5. Composition de la page principale

Ne pas afficher les 12 mesures en grands blocs simultanément. Le dashboard doit être **personnalisable par utilisateur**.

### 5.1. Huit widgets recommandés

1. **Heart Rate** — valeur récente, mini-graphique et évolution sur la période choisie.
2. **Sleep** — durée de la dernière nuit, tendance et qualité subjective.
3. **SpO₂** — dernière mesure, source et fraîcheur.
4. **Exercise Compliance** — temps d'exercice et progression vers l'objectif individuel.
5. **Fatigue / Mood** — dernier questionnaire et évolution récente.
6. **Radiation & Environment** — dose cumulée, CO₂ et accès aux détails environnementaux.
7. **Pending Measurements** — demandes de saisie en attente, avec possibilité de répondre.
8. **Trends & Forecasts** — tendances observées et prévisions expérimentales, clairement étiquetées.

Ajouter une **barre de statut** visible : mode hors ligne/en ligne, dernière synchronisation réussie, nombre de données en attente et état des capteurs simulés.

### 5.2. Onglets spécialisés

- `Overview` : synthèse personnalisée.
- `Vitals` : mesures cardiovasculaires et respiratoires.
- `Sleep & Mind` : sommeil, fatigue, humeur, stress.
- `Fitness` : activité physique, hydratation, récupération.
- `Environment` : CO₂, radiation, température, pression, humidité.
- `Medical History` : examens ponctuels, résultats, observations.
- `Settings` : widgets, périodes, rappels, sources, confidentialité.

### 5.3. Personnalisation

Chaque astronaute peut :

- Afficher, masquer, déplacer et redimensionner les widgets.
- Choisir des périodes (`24 h`, `7 j`, `30 j`, période personnalisée).
- Définir les rappels de saisie et leurs horaires.
- Définir des points d'attention personnels, en distinguant **préférences** et **seuils médicalement validés**.
- Consulter l'historique des demandes et savoir lesquelles restent sans réponse.
- Sauvegarder sa disposition en local, puis la synchroniser.

## 6. Informations obligatoires dans chaque widget

Un widget de mesure doit afficher, selon les données disponibles :

| Élément | Pourquoi |
|---|---|
| **Valeur + unité** | Éviter toute ambiguïté |
| **Horodatage** | Distinguer une mesure actuelle d'une mesure ancienne |
| **Source** | Montrer s'il s'agit d'un capteur, d'une saisie ou d'une simulation |
| **Nature de la donnée** | Mesurée, déclarée, simulée, calculée ou prédite |
| **Tendance** | Visualiser l'évolution, pas seulement un instantané |
| **Référence individuelle** | Mettre le changement en contexte, lorsqu'une référence est disponible |
| **Qualité / validité** | Repérer les données manquantes, incohérentes ou obsolètes |
| **Action possible** | Refaire une mesure, remplir un questionnaire ou consulter une procédure |

Les **prévisions** ne doivent jamais remplacer les observations dans un même affichage sans distinction visuelle. Ajouter l'horizon, la méthode et, lorsque possible, une estimation d'incertitude.

## 7. Rappels et requêtes de données

Prévoir trois entités principales :

- `reminder_rules` : type de mesure demandé, utilisateur, cadence, heure et conditions.
- `data_requests` : instances des demandes, date prévue, statut et date de réponse.
- `measurements` : valeurs effectivement collectées et leur provenance.

États possibles d'une demande : `pending`, `completed`, `skipped`, `overdue`.

**Important :** une demande non remplie ne doit jamais être interprétée comme une mesure normale. L'absence d'information doit être représentée explicitement.

## 8. Proposition de modèle de données

```ts
type DataOrigin =
  | "manual"
  | "simulated_device"
  | "real_device"
  | "historical_dataset"
  | "derived"
  | "predicted";

type Measurement = {
  id: string;
  astronautId: string;
  metric: string;
  value: number;
  unit: string;
  measuredAt: string; // UTC ISO 8601
  receivedAt: string; // UTC ISO 8601
  origin: DataOrigin;
  deviceId?: string;
  isSynthetic: boolean;
  quality: "valid" | "suspect" | "missing";
  context?: Record<string, string | number | boolean>;
};

type DashboardWidget = {
  id: string;
  type: string;
  x: number;
  y: number;
  w: number;
  h: number;
  visible: boolean;
  period: "24h" | "7d" | "30d" | "custom";
};
```

Pour certaines mesures, un seul `value` n'est pas suffisant (ex. pression artérielle systolique/diastolique, ECG ou imagerie). Prévoir alors des observations composées ou une table de détails structurés.

## 9. Règles de conception et sécurité

1. **Ne pas inventer de seuils médicaux** et les présenter comme des normes NASA.
2. **Ne pas créer de score global de santé arbitraire** de 0 à 100.
3. **Séparer les faits des prévisions** et afficher leur origine.
4. **Conserver l'historique et les horodatages**, surtout en cas de synchronisation différée.
5. **Ne pas déduire la densité osseuse ou un diagnostic** à partir d'indicateurs indirects.
6. **Séparer les alertes de sécurité validées des tendances expérimentales** générées par un modèle.
7. **Respecter la confidentialité** des données sensibles, notamment les questionnaires sur l'humeur et la fatigue.
8. **Tester le mode offline** : fermer et rouvrir l'app, saisir des informations, puis synchroniser sans doublon.

## 10. Scénario de démonstration conseillé

Un scénario unique peut montrer l'intérêt de toute l'application :

1. La montre simulée transmet une série de nuits de sommeil de plus en plus courtes.
2. Le dashboard affiche la tendance et sa provenance.
3. Un rappel demande à l'astronaute d'évaluer sa fatigue et son humeur.
4. L'astronaute complète le questionnaire alors que le serveur de mission est inaccessible.
5. Les réponses sont sauvegardées localement et restent visibles.
6. Le moteur de prévision montre une tendance future **expérimentale**, avec incertitude.
7. À la reconnexion, les mesures et réponses sont synchronisées sans perte.
8. Le système suggère de vérifier les informations et, lorsque requis par un protocole validé, de solliciter l'équipe médicale ; il n'émet pas de diagnostic.

Cela couvre **dashboard, rappels, données simulées, tendances, IA, offline-first et synchronisation** dans une démonstration cohérente.

## 11. Références utiles

- [NASA Space Apps 2026 — Health Monitoring Software](https://www.spaceappschallenge.org/2026/challenges/health-monitoring-software/)
- [NASA — Human Research Program: Hazards](https://www.nasa.gov/hrp/hazards/)
- [NASA — Human Research Program: Risks](https://www.nasa.gov/hrp/risks/)
- [NASA — Ongoing HRP Research in Space](https://www.nasa.gov/hrp/ongoing-hrp-research/)
- [NASA — Human Research Roadmap Evidence Reports](https://humanresearchroadmap.nasa.gov/evidence/)
- [Canadian Space Agency — Bio-Monitor](https://www.asc-csa.gc.ca/eng/sciences/bio-monitor.asp)
- [Canadian Space Agency — CARDIOBREATH](https://www.asc-csa.gc.ca/eng/sciences/cardiobreath.asp)
- [NASA — Open Science Data Repository](https://osdr.nasa.gov/)

---

**Décision proposée pour le MVP :** commencer avec les 12 mesures prioritaires, les 8 widgets principaux, les questionnaires manuels, la simulation des capteurs et l'affichage explicite de l'état de synchronisation. Ajouter les examens spécialisés ensuite.
