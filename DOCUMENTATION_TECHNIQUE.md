# Documentation Technique - Mestra Serveur

## Architecture

### Vue d'ensemble

Le service Mestra Serveur est construit sur une architecture Node.js utilisant Express.js comme framework web et whatsapp-web.js pour l'intégration WhatsApp. Il suit un pattern de gestion multi-clients permettant de gérer plusieurs sessions WhatsApp simultanément.

```
┌─────────────────┐    ┌─────────────────┐    ┌─────────────────┐
│   Client Web    │    │   API Express   │    │  WhatsApp Web   │
│                 │◄──►│                 │◄──►│                 │
│  (Frontend)     │    │   (server.js)   │    │  (Puppeteer)    │
└─────────────────┘    └─────────────────┘    └─────────────────┘
                              │
                              ▼
                       ┌─────────────────┐
                       │   Sessions      │
                       │   (Fichiers)    │
                       └─────────────────┘
```

### Composants principaux

#### 1. Serveur Express (server.js)
- **Port** : 3001 (configurable via `process.env.PORT`)
- **Middleware** : CORS, logging des requêtes, parsing JSON
- **Gestion d'état** : Map JavaScript pour stocker les clients actifs

#### 2. Gestionnaire de clients WhatsApp
- **Stockage** : `Map<string, Client>` pour associer userId → Client WhatsApp
- **Authentification** : LocalAuth avec stockage dans `./sessions`
- **Puppeteer** : Configuration Chrome avec arguments optimisés

#### 3. Système de sessions
- **Répertoire** : `./sessions/session-{userId}`
- **Persistance** : Données d'authentification WhatsApp
- **Isolation** : Une session par utilisateur

## Structure du code

### Imports et dépendances

```javascript
import express from "express";
import WhatsAppWebJS from "whatsapp-web.js";
import qrcode from "qrcode";
import { execSync } from "child_process"; // Non utilisé - à supprimer
```

### Configuration Puppeteer

```javascript
puppeteer: { 
  executablePath: 'C:\\Users\\marli\\.cache\\puppeteer\\chrome\\win64-140.0.7339.82\\chrome-win64\\chrome.exe',
  args: [
    '--no-sandbox',
    '--disable-setuid-sandbox',
    '--disable-dev-shm-usage',
    '--disable-web-security',
    '--disable-features=VizDisplayCompositor',
    '--disable-blink-features=AutomationControlled',
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-extensions'
  ]
}
```

**Note** : Le chemin Chrome est codé en dur - à rendre configurable.

### Gestion des événements WhatsApp

Le service écoute plusieurs événements critiques :

| Événement | Description | Action |
|-----------|-------------|---------|
| `auth_failure` | Échec d'authentification | Log d'erreur |
| `authenticated` | Authentification réussie | Log de succès |
| `ready` | Client prêt | Log + notification |
| `disconnected` | Déconnexion | Suppression du client de la Map |
| `qr` | QR code généré | Log + transmission au client |
| `loading_screen` | Écran de chargement | Log du pourcentage |
| `change_state` | Changement d'état | Log de l'état |
| `change_battery` | Info batterie | Log (événement déprécié) |

## API Endpoints

### GET /health
**Fonction** : Health check
**Réponse** :
```json
{
  "status": "ok",
  "message": "WhatsApp service is running"
}
```

### GET /qr/:userId
**Fonction** : Génération et récupération du QR code d'authentification

**Logique** :
1. Récupération ou création du client pour `userId`
2. Vérification si déjà connecté
3. Configuration des event listeners temporaires
4. Timeout de 30 secondes
5. Retour du QR code en base64 ou statut de connexion

**Gestion des événements** :
- `qr` → Conversion en DataURL et envoi
- `ready` → Statut "connected"
- `authenticated` → Statut "connected"

### GET /status/:userId
**Fonction** : Vérification du statut de connexion

**Logique** :
```javascript
const client = clients.get(userId);
if (!client) return { status: "disconnected" };
return { status: client.info ? "connected" : "disconnected" };
```

### POST /message
**Fonction** : Envoi de message WhatsApp

**Validation** :
- `userId` requis
- `to` requis (numéro de téléphone)
- `message` requis

**Logique** :
1. Récupération du client
2. Formation du `chatId` : `${to}@c.us`
3. Envoi via `client.sendMessage()`
4. Gestion des erreurs

## Gestion des clients

### Fonction getClient(userId)

```javascript
function getClient(userId) {
  if (clients.has(userId)) return clients.get(userId);
  
  // Création nouveau client
  const client = new Client({
    authStrategy: new LocalAuth({
      clientId: userId,
      dataPath: "./sessions",
    }),
    puppeteer: { /* config */ }
  });
  
  // Configuration événements
  // ...
  
  client.initialize();
  clients.set(userId, client);
  return client;
}
```

**Cycle de vie** :
1. Vérification existence dans Map
2. Si absent : création + configuration + initialisation
3. Stockage dans Map
4. Retour de l'instance

### Nettoyage automatique

Les clients sont automatiquement supprimés de la Map lors de l'événement `disconnected` :

```javascript
client.on('disconnected', (reason) => {
  console.log(`🔌 Client ${userId} disconnected:`, reason);
  clients.delete(userId);
});
```

## Configuration et déploiement

### Variables d'environnement

| Variable | Défaut | Description |
|----------|--------|-------------|
| `PORT` | 3001 | Port d'écoute du serveur |

### Dépendances de production

```json
{
  "express": "^5.1.0",
  "puppeteer": "^24.22.0",
  "qrcode": "^1.5.4",
  "whatsapp-web.js": "^1.34.1"
}
```

### Structure des fichiers

```
mestra-serveur/
├── server.js              # Serveur principal
├── package.json           # Configuration npm
├── pnpm-lock.yaml        # Lock file pnpm
├── pnpm-workspace.yaml   # Configuration workspace
├── sessions/             # Sessions WhatsApp
│   └── session-{userId}/ # Données par utilisateur
├── .wwebjs_cache/        # Cache WhatsApp Web
└── node_modules/         # Dépendances
```

## Problèmes identifiés et améliorations

### Issues actuelles

1. **Import inutilisé** : `execSync` importé mais non utilisé
2. **Variables non utilisées** : Plusieurs paramètres de fonctions
3. **Événement déprécié** : `change_battery` est déprécié
4. **Chemin Chrome codé en dur** : Non portable entre environnements

### Améliorations recommandées

#### 1. Configuration externalisée
```javascript
// config.js
export const config = {
  port: process.env.PORT || 3001,
  chromePath: process.env.CHROME_PATH || 'chrome',
  sessionsPath: process.env.SESSIONS_PATH || './sessions'
};
```

#### 2. Gestion d'erreurs améliorée
```javascript
app.use((error, req, res, next) => {
  console.error('Unhandled error:', error);
  res.status(500).json({ 
    error: 'Internal server error',
    message: process.env.NODE_ENV === 'development' ? error.message : undefined
  });
});
```

#### 3. Validation des entrées
```javascript
import Joi from 'joi';

const messageSchema = Joi.object({
  userId: Joi.string().required(),
  to: Joi.string().pattern(/^\d+$/).required(),
  message: Joi.string().min(1).required()
});
```

#### 4. Rate limiting
```javascript
import rateLimit from 'express-rate-limit';

const limiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 100 // limite par IP
});

app.use('/message', limiter);
```

#### 5. Logging structuré
```javascript
import winston from 'winston';

const logger = winston.createLogger({
  level: 'info',
  format: winston.format.json(),
  transports: [
    new winston.transports.File({ filename: 'error.log', level: 'error' }),
    new winston.transports.File({ filename: 'combined.log' })
  ]
});
```

## Monitoring et observabilité

### Métriques recommandées

- Nombre de clients actifs
- Taux de succès des messages
- Temps de réponse des endpoints
- Erreurs d'authentification
- Utilisation mémoire

### Health checks avancés

```javascript
app.get('/health/detailed', (req, res) => {
  const activeClients = clients.size;
  const connectedClients = Array.from(clients.values())
    .filter(client => client.info).length;
  
  res.json({
    status: 'ok',
    timestamp: new Date().toISOString(),
    activeClients,
    connectedClients,
    uptime: process.uptime(),
    memory: process.memoryUsage()
  });
});
```

## Sécurité

### Considérations actuelles

- CORS ouvert à toutes les origines (à restreindre en production)
- Pas d'authentification sur les endpoints
- Pas de validation des numéros de téléphone
- Sessions stockées en local (non chiffrées)

### Recommandations sécurité

1. **Authentification API** : JWT ou API keys
2. **CORS restrictif** : Limiter aux domaines autorisés
3. **Validation stricte** : Numéros de téléphone, longueur des messages
4. **Chiffrement sessions** : Chiffrer les données sensibles
5. **Rate limiting** : Prévenir les abus
6. **HTTPS obligatoire** : En production

## Performance

### Optimisations possibles

1. **Pool de connexions** : Limiter le nombre de clients simultanés
2. **Cache Redis** : Pour les statuts de connexion
3. **Queue système** : Pour les messages en attente
4. **Compression** : Gzip pour les réponses
5. **CDN** : Pour les assets statiques

### Monitoring des ressources

- Utilisation CPU par Puppeteer
- Consommation mémoire par client
- Espace disque pour les sessions
- Bande passante réseau