# Installation, Connexion TikTok LIVE & Déploiement — BOSS BATTLE LIVE

## 1. Prérequis
- Node.js **20+**
- npm

## 2. Installation locale
```bash
npm install
cp .env.example .env
npm run dev
```
Le serveur démarre sur **http://localhost:3000** (HTTP + WebSocket `/ws`).

## 3. Afficher le jeu dans OBS (16:9)
1. Dans OBS Studio, ajoutez une source **Navigateur**.
2. URL : `http://localhost:3000/?view=obs` (ou l'URL publique déployée + `/?view=obs`).
3. Largeur : `1920` · Hauteur : `1080`.
4. Cochez **Contrôler l'audio via OBS** si vous souhaitez régler le volume des effets sonores depuis le mélangeur.

## 4. Connecter TikTok LIVE (sans jamais fournir de mot de passe)

### Option A — Connecteur direct (`tiktok-live-connector`)
1. Installez le connecteur communautaire compatible côté serveur :
   ```bash
   npm install tiktok-live-connector
   ```
2. Redémarrez l'application.
3. Dans l'onglet **TikTok LIVE** du panneau administrateur, saisissez uniquement votre `@pseudo` public et cliquez sur **Connecter TikTok**.

### Option B — Passerelle Webhook universelle (TikFinity, relais Python/Node, etc.)
Le serveur expose directement `POST /api/tiktok/event`.
- Variable d'environnement optionnelle : `TIKTOK_WEBHOOK_SECRET` (à envoyer dans l'en-tête HTTP `x-webhook-secret`).
- Exemples de payloads JSON :
```json
{ "kind": "comment", "username": "Lucas", "text": "FEU" }
{ "kind": "like", "username": "Mina", "likeCount": 15 }
{ "kind": "gift", "username": "Sora", "giftKeyword": "lion", "coinValue": 500, "repeatCount": 1 }
{ "kind": "follow", "username": "Yanis" }
{ "kind": "share", "username": "Chloe" }
```

## 5. Compilation & Déploiement en production
```bash
npm run build
npm run start
```
Variables d'environnement recommandées :
- `PORT=3000`
- `NODE_ENV=production`
- `TIKTOK_WEBHOOK_SECRET` (secret aléatoire pour sécuriser `/api/tiktok/event`)
- `TIKTOK_DEFAULT_USERNAME` (optionnel)

## 6. Données persistantes
Les scores, classements, paramètres de cadeaux et historiques de parties sont sauvegardés automatiquement de façon atomique dans `data/boss-battle-db.json`.
