---
theme: default
title: OrVitals | Présentation et démo en direct
info: Présentation de cinq minutes et démo en direct d'OrVitals pour le NASA Space Apps Challenge 2026, défi « Create Health Monitoring Software for Astronauts on Space Missions ».
lang: fr
colorSchema: dark
canvasWidth: 1280
aspectRatio: 16/9
transition: fade
defaults:
  layout: station
fonts:
  provider: none
  sans: Geist Variable
  mono: Geist Mono Variable
drawings:
  enabled: false
duration: 5min
download: false
missionFooter: false
---

<div class="ov-cover">
<Reveal><p class="ov-kicker">NASA Space Apps Challenge 2026 · Suivi de santé pour astronautes</p></Reveal>
<Reveal :delay="0.12"><img class="ov-cover-logo" src="/branding/orvitals-logo-dark.png" alt="OrVitals"></Reveal>
<Reveal :delay="0.28"><p class="ov-cover-line"><strong>La santé de l'équipage.</strong> Toute la mission en contexte.</p></Reveal>
<Reveal :delay="0.42"><p class="ov-lead">Une console de santé personnelle pour les longues missions : capteurs portés, relevés quotidiens et capteurs de l'habitat, comparés à la référence de chacun.</p></Reveal>
</div>
<OvPulse :top="452" />

<!--
[0:00 – 0:15 · 15 s]

Bonjour, nous sommes l'équipe OrVitals. Nous avons relevé le défi NASA Space Apps « Create Health Monitoring Software for Astronauts on Space Missions » : concevoir un logiciel de suivi de santé pour les astronautes. En cinq minutes : le problème, notre réponse, et une démo en direct du logiciel.
-->

---
chapter: 01 · Le défi
---

<Reveal><h1>Plus la mission s'éloigne,<br><span class="ov-dim">plus l'équipage doit se surveiller seul.</span></h1></Reveal>
<Reveal :delay="0.15"><p class="ov-lead">Artemis a fait le tour de la Lune avec un équipage, Mars est la prochaine étape. Loin de la Terre, c'est surtout aux astronautes de repérer eux-mêmes les changements de leur santé.</p></Reveal>
<Reveal :delay="0.3">
<div class="ov-track">
<div class="ov-stop earth"><i></i><strong>Terre</strong><span>Médecins de vol joignables</span></div>
<div class="ov-stop"><i></i><strong>Station spatiale</strong><span>400 km</span><dl><dt>Signal</dt><dd>&lt; 1 s</dd><dt>Retour</dt><dd>quelques heures</dd></dl></div>
<div class="ov-stop moon"><i></i><strong>Lune · Artemis</strong><span>384 400 km</span><dl><dt>Signal</dt><dd>1,3 s</dd><dt>Retour</dt><dd>~3 jours</dd></dl></div>
<div class="ov-stop mars"><i></i><strong>Mars</strong><span>jusqu'à 400 millions de km</span><dl><dt>Signal</dt><dd>3 – 22 min</dd><dt>Retour</dt><dd>des mois</dd></dl></div>
</div>
</Reveal>
<Reveal :delay="0.55"><blockquote class="ov-quote">« Concevoir un logiciel de suivi de santé qui recueille des indicateurs et permet aux astronautes d'évaluer leur état de santé et d'agir en conséquence. »<cite>NASA Space Apps Challenge 2026 · Health Monitoring Software (traduit)</cite></blockquote></Reveal>

<!--
[0:15 – 0:45 · 30 s]

Les missions s'allongent. Sur la station spatiale, un médecin est à un appel et le retour sur Terre prend quelques heures. Autour de la Lune, c'est déjà plusieurs jours. En route vers Mars, un message met jusqu'à 22 minutes dans chaque sens, et rentrer prend des mois.

L'équipage doit donc repérer seul les changements de sa santé. C'est exactement le défi : recueillir des indicateurs de santé, et aider les astronautes à évaluer leur état et à agir.
-->

---
chapter: 01 · Le défi
---

<Reveal><h1>Cinq dangers.<br><span class="ov-dim">Des risques qui s'installent en silence.</span></h1></Reveal>
<Reveal :delay="0.1"><p class="ov-lead">Le Human Research Program de la NASA classe les dangers du vol habité en cinq catégories.</p></Reveal>
<div class="ov-hazards">
<Reveal :delay="0.2"><div class="ov-hazard"><span class="ov-letter">R</span><strong>Rayonnements spatiaux</strong><p>Risque de cancer, atteintes des tissus et du système nerveux.</p></div></Reveal>
<Reveal :delay="0.28"><div class="ov-hazard"><span class="ov-letter">I</span><strong>Isolement et confinement</strong><p>Manque de sommeil, fatigue, moral et tensions dans l'équipe.</p></div></Reveal>
<Reveal :delay="0.36"><div class="ov-hazard"><span class="ov-letter">D</span><strong>Éloignement de la Terre</strong><p>Aide différée, soins et ressources limités.</p></div></Reveal>
<Reveal :delay="0.44"><div class="ov-hazard"><span class="ov-letter">G</span><strong>Champs de gravité</strong><p>Perte osseuse et musculaire, fluides déplacés, effets sur le cœur.</p></div></Reveal>
<Reveal :delay="0.52"><div class="ov-hazard"><span class="ov-letter">E</span><strong>Environnement clos et hostile</strong><p>CO₂, bruit, microbes et immunité affaiblie.</p></div></Reveal>
</div>
<Reveal :delay="0.7">
<div class="ov-outcomes"><span class="ov-label">Ce qu'ils provoquent</span><span class="ov-chip">Troubles immunitaires</span><span class="ov-chip">Perte osseuse</span><span class="ov-chip">Accidents cardiovasculaires</span><span class="ov-chip">Nutrition insuffisante</span><span class="ov-chip">Santé mentale</span></div>
</Reveal>

<!--
[0:45 – 1:10 · 25 s]

Le Human Research Program de la NASA résume les dangers en cinq catégories : les rayonnements, l'isolement, l'éloignement, la gravité et l'environnement clos du vaisseau.

Aucun n'est visible au jour le jour. Ils se manifestent lentement : sommeil, fréquence cardiaque, moral, os, immunité. Notre logiciel est construit autour de ces cinq dangers.
-->

---
chapter: 02 · Notre réponse
---

<Reveal><h1>OrVitals : une console pour<br><span class="accent">le corps, la journée et l'habitat.</span></h1></Reveal>
<div class="ov-sources">
<Reveal :delay="0.15"><div class="ov-source"><div class="ov-source-head"><ph-heartbeat /><div><strong>Le corps</strong><span>Capteurs portés, chaque minute</span></div></div><div class="ov-chips"><span class="ov-chip">Fréquence cardiaque</span><span class="ov-chip">SpO₂</span><span class="ov-chip">Respiration</span><span class="ov-chip">Dose de rayonnement</span></div></div></Reveal>
<Reveal :delay="0.25"><div class="ov-source"><div class="ov-source-head"><ph-clipboard-text /><div><strong>La journée</strong><span>Relevés et rappels</span></div></div><div class="ov-chips"><span class="ov-chip">Tension artérielle</span><span class="ov-chip">Température</span><span class="ov-chip">Sommeil</span><span class="ov-chip">Fatigue et moral</span><span class="ov-chip">Hydratation</span><span class="ov-chip">Exercice</span></div></div></Reveal>
<Reveal :delay="0.35"><div class="ov-source"><div class="ov-source-head"><ph-wind /><div><strong>L'habitat</strong><span>Capteurs de cabine, par module</span></div></div><div class="ov-chips"><span class="ov-chip">CO₂</span><span class="ov-chip">O₂</span><span class="ov-chip">Pression</span><span class="ov-chip">Température</span><span class="ov-chip">Humidité</span></div></div></Reveal>
</div>
<Reveal :delay="0.5">
<div class="ov-loop"><span class="ov-step"><b>01</b>Mesurer</span><i class="ov-arrow"></i><span class="ov-step"><b>02</b>Comparer à sa plage habituelle</span><i class="ov-arrow"></i><span class="ov-step"><b>03</b>Signaler en clair</span><i class="ov-arrow"></i><span class="ov-step"><b>04</b>Agir, ou alerter l'équipe médicale</span></div>
</Reveal>
<Reveal :delay="0.6"><p class="ov-principle">Chaque valeur comparée à la référence de la personne. Des explications et des pistes d'action, jamais de diagnostic.</p></Reveal>

<!--
[1:10 – 1:40 · 30 s]

OrVitals est une console de santé personnelle. Elle réunit trois sources : le corps, avec des capteurs portés qui envoient une mesure chaque minute ; la journée, avec des relevés rapides et des rappels ; et l'habitat, avec les capteurs de cabine de chaque module.

Chaque valeur suit la même boucle : on mesure, on compare à la plage habituelle de l'astronaute, on signale en mots simples, puis on agit, ou on fait appel à l'équipe médicale. Voyons-le en direct.
-->

---
chapter: 03 · Démo en direct
---

<div class="ov-demo-grid">
<div>
<Reveal><h1>Jour 120 de mission<br><span class="ov-dim">à bord d'Artemis-5.</span></h1></Reveal>
<Reveal :delay="0.12"><p class="ov-lead">Elena Vasquez, commandante. Ses nuits raccourcissent depuis cinq jours.</p></Reveal>
<Reveal :delay="0.22"><p class="ov-small">Cinq membres d'équipage, quatre mois d'historique synthétique, capteurs portés et capteurs d'habitat simulés en direct.</p></Reveal>
<OvDemo />
</div>
<Reveal :delay="0.2" :x="40" :y="0">
<ol class="ov-route">
<li><b>01</b><div><strong>Connexion</strong><span>code PIN, même hors ligne</span></div></li>
<li><b>02</b><div><strong>À faire aujourd'hui</strong><span>ce qui demande son attention</span></div></li>
<li><b>03</b><div><strong>Constantes</strong><span>en direct, face à sa plage habituelle</span></div></li>
<li><b>04</b><div><strong>Sommeil et moral</strong><span>la tendance et sa prévision</span></div></li>
<li><b>05</b><div><strong>Environnement</strong><span>air de la cabine, un dosimètre muet</span></div></li>
<li><b>06</b><div><strong>Risques de mission</strong><span>les dangers NASA, liés à ses données</span></div></li>
<li><b>07</b><div><strong>Dossier médical</strong><span>notes du médecin, rapport PDF</span></div></li>
</ol>
</Reveal>
</div>

<!--
[1:40 – 3:50 · 2 min 10]  Passer au navigateur (Alt+Tab). L'app est ouverte sur l'écran équipage. L'interface de l'app est en anglais : les noms des boutons sont entre guillemets.

- Écran équipage [~10 s] : cinq profils, chacun avec son état, et les alertes de mission en bas. Cliquer « That's me » sur Elena, PIN 123456, « Continue ». « Le PIN fonctionne aussi hors ligne. »
- Tableau de bord [~20 s] : « To do today » en premier : son sommeil baisse, le questionnaire de fatigue est en retard, la tension est à prendre à 15:00. « La disposition lui appartient : “Customize” permet de déplacer, redimensionner et ajouter des widgets. » (optionnel : ouvrir puis « Cancel »)
- Constantes, « Vitals » [~20 s] : fréquence cardiaque, SpO₂, tension, respiration. Vert = dans sa propre plage habituelle. Cliquer une mini-courbe pour l'agrandir, montrer les onglets 24 h / 7 jours / 30 jours.
- Sommeil, « Sleep & Mind » [~25 s] : le bandeau, cinq nuits plus courtes, « ce n'est pas un diagnostic, si ça continue, parlez-en à l'équipe médicale ». La courbe : un point par nuit, moyennes par semaine, la prévision expérimentale en violet.
- Environnement [~20 s] : air de la cabine normal, CO₂ sur 24 h, sa dose de rayonnement à côté du niveau ambiant. Le dosimètre capte mal : une mesure manquante est affichée comme manquante, jamais comme une valeur fraîche.
- Risques de mission, « Mission risks » [~15 s] : les cinq dangers NASA, chacun relié à ce qu'elle mesure aujourd'hui.
- Dossier médical, « Medical history » [~15 s] : la note de suivi du sommeil du médecin de bord, « Export as PDF » pour les médecins de vol.

Revenir aux slides (Alt+Tab). En cas de problème : bouton « Vidéo de secours » sur cette slide, ou touche G puis 9.
Avant la présentation : `bun run demo:up` puis `bun run demo:reseed` à la racine du dépôt, app ouverte sur localhost:8080, écran équipage.
-->

---
chapter: 04 · Réponse au défi
---

<Reveal><h1>Ce que demande le défi.<br><span class="ov-dim">Ce que fait OrVitals.</span></h1></Reveal>
<Reveal :delay="0.15">
<table class="ov-fit">
<thead><tr><th>Le défi demande</th><th>OrVitals</th></tr></thead>
<tbody>
<tr><td>Recueillir des indicateurs de santé</td><td>Capteurs portés chaque minute, saisies, questionnaires, documents d'analyses importés</td></tr>
<tr><td>Évaluer sa santé d'un coup d'œil</td><td>Couleurs et mots simples face à une plage personnelle, courbes de 24 h à 30 jours</td></tr>
<tr><td>Intégrer les mesures à la routine</td><td>« À faire aujourd'hui », rappels, questionnaires en retard</td></tr>
<tr><td>Expliquer, sans supposer d'expertise</td><td>Une courte explication sur chaque alerte, page des risques fondée sur les 5 dangers NASA</td></tr>
<tr><td>Savoir quand le sol doit intervenir</td><td>Seuils validés par le médecin de bord, suivis médicaux, exports PDF et CSV</td></tr>
<tr><td>Fonctionner loin de la Terre</td><td>Hors ligne d'abord : tout continue sans liaison et se synchronise à son retour</td></tr>
</tbody>
</table>
</Reveal>

<!--
[3:50 – 4:20 · 30 s]

Retour au défi. Il demandait de recueillir des indicateurs : nous prenons les capteurs portés, les saisies, les questionnaires et les documents. D'évaluer d'un coup d'œil : couleurs et mots simples, comparés à la plage de chacun, avec des courbes dans le temps. D'intégrer les mesures à la routine : la liste « À faire aujourd'hui » et les rappels. D'expliquer : chaque alerte dit ce qu'elle signifie et quoi faire. De savoir quand le sol doit intervenir : le médecin de bord valide les seuils et les données partent en PDF ou CSV. Et comme l'aide est loin, tout fonctionne hors ligne.
-->

---
chapter: 05 · Sous le capot
---

<Reveal><h1>Conçu pour tourner à bord,<br><span class="ov-dim">pas dans le cloud.</span></h1></Reveal>
<div class="ov-pipe">
<Reveal :delay="0.15"><div class="ov-node"><b>01</b><strong>Capteurs</strong><p>Montre, gilet, oxymètre, dosimètre et capteurs de cabine, simulés en MQTT</p></div></Reveal>
<Reveal :delay="0.22"><span class="ov-arrow"><ph-arrow-right /></span></Reveal>
<Reveal :delay="0.29"><div class="ov-node"><b>02</b><strong>Passerelle</strong><p>Valide chaque paquet, sépare données de santé et de cabine</p></div></Reveal>
<Reveal :delay="0.36"><span class="ov-arrow"><ph-arrow-right /></span></Reveal>
<Reveal :delay="0.43"><div class="ov-node"><b>03</b><strong>API de mission</strong><p>Bun et Elysia, NATS JetStream, TimescaleDB, Redis</p></div></Reveal>
<Reveal :delay="0.5"><span class="ov-arrow"><ph-arrow-right /></span></Reveal>
<Reveal :delay="0.57"><div class="ov-node"><b>04</b><strong>App équipage</strong><p>Next.js, en direct par WebSocket, file d'attente hors ligne</p></div></Reveal>
</div>
<div class="ov-callouts">
<Reveal :delay="0.7"><div class="ov-callout"><ph-wifi-slash /><div><strong>Hors ligne d'abord</strong><p>Les saisies attendent dans une file locale et se synchronisent au retour de la liaison, connecté ou non.</p></div></div></Reveal>
<Reveal :delay="0.8"><div class="ov-callout"><ph-cpu /><div><strong>Prévisions locales</strong><p>Prévisions de sommeil ajustées sur l'historique de chacun. Modèles ONNX de télémétrie sur CPU, encore autonomes.</p></div></div></Reveal>
</div>

<!--
[4:20 – 4:40 · 20 s]  Sauter cette slide en cas de retard.

Sous le capot : les capteurs simulés publient en MQTT, une passerelle valide et aiguille les paquets, l'API de mission les stocke dans une base de séries temporelles et les pousse en direct vers l'app. Rien ne dépend du cloud : tout tourne sur le réseau de la station, fonctionne hors ligne, et les prévisions sont calculées localement.
-->

---
chapter: 06 · La suite
---

<Reveal><h1>Du prototype de hackathon<br><span class="ov-dim">à l'outil de mission.</span></h1></Reveal>
<div class="ov-close-grid">
<Reveal :delay="0.15"><div><p class="ov-label">Réalisé pour ce défi</p><ul class="ov-list"><li>Un tableau de bord personnalisable et sept écrans de santé</li><li>Une flotte en direct : 5 astronautes, 4 capteurs chacun, 3 modules</li><li>Synchronisation hors ligne, exports PDF et CSV</li><li>Seuils et suivis gérés par le médecin de bord</li></ul></div></Reveal>
<Reveal :delay="0.3"><div><p class="ov-label">Prochaines étapes</p><ul class="ov-list next"><li>Brancher prévisions et détection d'anomalies sur les alertes</li><li>Valider indicateurs et seuils avec des médecins de vol</li><li>De vrais appareils : capteurs certifiés, connexion par badge</li><li>Un corps humain cliquable et des routines ludiques</li></ul></div></Reveal>
</div>
<Reveal :delay="0.45" class="ov-push">
<div class="ov-lockup"><img src="/branding/orvitals-logo-dark.png" alt="OrVitals"><strong>Merci. Des questions ?</strong><span>Données synthétiques · Pas un dispositif médical<br>Pas de diagnostic, de la vigilance</span></div>
</Reveal>

<!--
[4:40 – 5:00 · 20 s]

Ce que nous avons construit pendant ce hackathon : le tableau de bord et sept écrans de santé, un équipage simulé en direct, la synchronisation hors ligne et les exports, et un rôle de médecin de bord. La suite : brancher les prévisions sur les alertes en direct, valider les seuils avec des médecins de vol, et connecter de vrais appareils.

OrVitals : la santé de l'équipage, toute la mission en contexte. Merci.
-->

---
chapter: Secours · Vidéo de démo
---

<div class="ov-video"><video src="/demo/orvitals-demo.mp4" poster="/demo/poster.webp" controls muted playsinline></video></div>

<!--
Uniquement si la démo en direct échoue. Lancer la lecture : 29 secondes, légendes à l'écran (en anglais), pas besoin de son. Commenter par-dessus en suivant le parcours de la slide 5.
-->
