# Prompt Amélioré — BOSS BATTLE LIVE (Architecture Multi-Agents)

> Version structurée et optimisée pour obtenir un jeu TikTok LIVE complet, jouable en temps réel et prêt pour OBS.

## Rôle et objectif
Agis comme une équipe d'ingénieurs seniors en jeux vidéo 2D temps réel, Node.js/WebSocket et UX broadcast. Développe **BOSS BATTLE LIVE**, un jeu coopératif automatisé en **16:9** où les spectateurs d'un live TikTok affrontent ensemble un boss géant avant la fin d'un chronomètre de **120 secondes**.

## Organisation multi-agents
1. **Agent Combat (`server/agents/combatAgent.ts`)** : machine à états autoritaire (`IDLE`, `PLAYING`, `PAUSED`, `VICTORY`, `DEFEAT`), boucle 10 Hz, contre-attaques télégraphiées, phase Enragé (<35% PV), Fureur collective (jauge à 100%) et transition automatique après 10 secondes.
2. **Agent Modération (`server/agents/moderationAgent.ts`)** : assainissement des entrées, détection des doublons par identifiant/empreinte (TTL 5 s), anti-spam par joueur (cooldown configurable) et parsing tolérant des commandes (`ATTAQUE`, `FEU`, `BOUCLIER`, `HEAL`, `GO`).
3. **Agent Engagement (`server/agents/engagementAgent.ts`)** : agrégation des likes par fenêtre de 650 ms (protection anti-surcharge), file d'accueil des nouveaux abonnés, bonus de partage (×1.25 pendant 10 s) et résolution des cadeaux par mot-clé ou palier de pièces.
4. **Agent Classement (`server/agents/rankingAgent.ts`)** : calcul en direct du Top 3 attaquants, du joueur le plus actif, du meilleur défenseur et du total des participants, sauvegardés dans une base JSON atomique sur disque.
5. **Agent TikTok (`server/agents/tiktokAgent.ts`)** : adaptateur sans mot de passe (pseudo public uniquement) compatible `tiktok-live-connector` avec reconnexion exponentielle + passerelle Webhook HTTP (`POST /api/tiktok/event`) compatible TikFinity/relais externes.
6. **Agent Simulation (`server/agents/simulationAgent.ts`)** : essaim automatisé (Calme / Normal / Intense) et déclencheurs manuels permettant de tester 100 % des fonctionnalités sans TikTok.

## Exigences visuelles & techniques
- **Arène 16:9 prête pour OBS** (`/?view=obs`) sans aucune barre d'administration.
- **Rendu Canvas 2D haute densité** : 5 boss illustrés avec détourage automatique du fond noir, respiration, recul, éclairs, boucliers, boules de feu, météores et textes de dégâts flottants.
- **Audio synthétisé (Web Audio API)** : effets sonores désactivables en un clic.
- **Sécurité** : validation Zod sur chaque route API, aucun mot de passe TikTok demandé, secret webhook optionnel via variable d'environnement `TIKTOK_WEBHOOK_SECRET`, aucun `innerHTML`.
- **Panneau administrateur complet** : contrôle de partie, sélection du boss, difficulté, durée, configuration des points et des cadeaux, connexion TikTok, mode simulation et suivi temps réel des 6 agents.
