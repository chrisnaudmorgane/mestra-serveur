# Documentation Complète - server.js

## 📋 Table des Matières

1. [Vue d'ensemble](#vue-densemble)
2. [Architecture du système](#architecture-du-système)
3. [Configuration et dépendances](#configuration-et-dépendances)
4. [Structures de données](#structures-de-données)
5. [Gestion des WebSockets](#gestion-des-websockets)
6. [Gestion des clients WhatsApp](#gestion-des-clients-whatsapp)
7. [API REST Endpoints](#api-rest-endpoints)
8. [Gestion des événements](#gestion-des-événements)
9. [Intégration base de données](#intégration-base-de-données)
10. [Sécurité et validation](#sécurité-et-validation)
11. [Gestion des erreurs](#gestion-des-erreurs)
12. [Performance et optimisation](#performance-et-optimisation)

---

## 🎯 Vue d'ensemble

Le fichier `server.js` constitue le cœur d'un service WhatsApp multi-utilisateurs sophistiqué. Il combine une API REST robuste avec des WebSockets en temps réel pour offrir une expérience de messagerie complète et fluide.

### Fonctionnalités principales

- **🔐 Authentification multi-utilisateurs** : Gestion simultanée de plusieurs sessions WhatsApp
- **⚡ Communication temps réel** : WebSockets pour les notifications instantanées
- **💬 Messagerie complète** : Texte, médias, statuts de lecture
- **📊 Gestion des conversations** : Cache intelligent et synchronisation
- **🔄 Intégration base de données** : Sauvegarde automatique via API Convex
- **🛡️ Filtrage intelligent** : Exclusion automatique des messages de groupe

---

## 🏗️ Architecture du système

```mermaid
graph TB
    A[Client Frontend] -->|HTTP/WebSocket| B[Express Server]
    B --> C[WhatsApp Web Client]
    B --> D[WebSocket Manager]
    B --> E[Cache Manager]
    B --> F[Database API]
    
    C --> G[Puppeteer/Chrome]
    D --> H[Real-time Events]
    E --> I[Conversations Cache]
    F --> J[Convex Database]
    
    subgraph "Gestion Multi-utilisateurs"
        K[Client Map]
        L[WebSocket Map]
        M[Cache Map]
    end
    
    B --> K
    D --> L
    E --> M
```

### Composants architecturaux

| Composant | Responsabilité | Technologie |
|-----------|---------------|-------------|
| **Express Server** | API REST et middleware | Express.js |
| **WebSocket Server** | Communication temps réel | ws library |
| **WhatsApp Client** | Interface WhatsApp Web | whatsapp-web.js |
| **Cache Manager** | Optimisation performances | Map JavaScript |
| **Database Integration** | Persistance données | Convex API |

---

## ⚙️ Configuration et dépendances

### Imports et modules

```javascript
import express from "express";                    // Framework web
import WhatsAppWebJS from "whatsapp-web.js";     // Client WhatsApp
import qrcode from "qrcode";                      // Génération QR codes
import { createServer } from 'http';              // Serveur HTTP
import { WebSocketServer } from 'ws';             // WebSockets
import pkg from 'whatsapp-web.js';               // Composants additionnels
```

### Configuration Puppeteer

```javascript
puppeteer: {
    executablePath: 'C:\\Users\\marli\\.cache\\puppeteer\\chrome\\...',
    args: [
        '--no-sandbox',                    // Sécurité conteneur
        '--disable-setuid-sandbox',        // Permissions
        '--disable-dev-shm-usage',         // Mémoire partagée
        '--disable-web-security',          // CORS local
        '--disable-features=VizDisplayCompositor',
        '--disable-blink-features=AutomationControlled',
        '--no-first-run',                  // Optimisation démarrage
        '--no-default-browser-check',
        '--disable-extensions'
    ]
}
```

**⚠️ Note importante** : Le chemin Chrome est codé en dur et doit être rendu configurable pour la portabilité.

### Middleware Express

```javascript
// CORS - Autorise toutes les origines
app.use((req, res, next) => {
    res.header('Access-Control-Allow-Origin', '*');
    res.header('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
    res.header('Access-Control-Allow-Headers', 'Origin, X-Requested-With, Content-Type, Accept, Authorization');
    // Gestion preflight OPTIONS
    if (req.method === 'OPTIONS') {
        res.sendStatus(200);
    } else {
        next();
    }
});

// Logging des requêtes
app.use((req, res, next) => {
    console.log(`${new Date().toISOString()} - ${req.method} ${req.path}`);
    next();
});

// Parser JSON
app.use(express.json());
```

---

## 📊 Structures de données

### Maps principales

```javascript
// Stockage des clients WhatsApp par userId
const clients = new Map();
// Structure: userId -> WhatsApp Client Instance

// Connexions WebSocket actives
const wsConnections = new Map();
// Structure: userId -> WebSocket Connection

// Cache des conversations par utilisateur
const conversationsCache = new Map();
// Structure: userId -> Array<Conversation>
```

### Structure d'une conversation

```javascript
{
    id: "33123456789@c.us",              // ID WhatsApp unique
    name: "Jean Dupont",                 // Nom du contact
    phone: "33123456789",                // Numéro de téléphone
    lastMessage: "Bonjour comment ça va ?", // Dernier message
    lastMessageTime: 1640995200000,      // Timestamp du dernier message
    unreadCount: 3,                      // Nombre de messages non lus
    profilePicture: "data:image/jpeg..." // Photo de profil (base64)
}
```

### Structure d'un message

```javascript
{
    id: "msg_unique_id",                 // ID unique du message
    conversationId: "33123456789@c.us",  // ID de la conversation
    content: "Contenu du message",       // Texte du message
    type: "chat",                        // Type: chat, image, audio, video, document
    direction: "incoming",               // incoming ou outgoing
    timestamp: 1640995200000,            // Timestamp Unix
    status: "delivered",                 // sent, delivered, read, received
    media: {                             // Optionnel pour les médias
        mimetype: "image/jpeg",
        data: "base64_data",
        filename: "photo.jpg",
        size: 1024000
    }
}
```

---

## 🔌 Gestion des WebSockets

### Connexion WebSocket

```javascript
// URL de connexion: ws://localhost:3001/ws/:userId
wss.on('connection', (ws, req) => {
    const url = new URL(req.url, `http://${req.headers.host}`);
    const pathParts = url.pathname.split('/');
    
    if (pathParts[1] === 'ws' && pathParts[2]) {
        const userId = pathParts[2];
        console.log(`WebSocket connected for user: ${userId}`);
        wsConnections.set(userId, ws);
        
        // Gestion de la déconnexion
        ws.on('close', () => {
            console.log(`WebSocket disconnected for user: ${userId}`);
            wsConnections.delete(userId);
        });

        // Confirmation de connexion
        ws.send(JSON.stringify({
            type: 'connection_status',
            status: 'connected'
        }));
    }
});
```

### Fonction de diffusion

```javascript
function broadcastToUser(userId, data) {
    const ws = wsConnections.get(userId);
    if (ws && ws.readyState === 1) { // WebSocket.OPEN
        ws.send(JSON.stringify(data));
    }
}
```

### Types d'événements WebSocket

| Type d'événement | Description | Données |
|------------------|-------------|---------|
| `connection_status` | Statut de connexion WebSocket | `{ status: 'connected' }` |
| `auth_failure` | Échec d'authentification WhatsApp | `{ message: 'error_details' }` |
| `authenticated` | Authentification réussie | `{}` |
| `ready` | Client WhatsApp prêt | `{}` |
| `disconnected` | Déconnexion WhatsApp | `{ reason: 'disconnect_reason' }` |
| `qr_code` | Nouveau QR code généré | `{ qr: 'qr_string' }` |
| `new_message` | Nouveau message reçu | `{ conversationId, message }` |
| `message_sent` | Message envoyé confirmé | `{ conversationId, message }` |
| `media_sent` | Média envoyé confirmé | `{ conversationId, message }` |
| `messages_read` | Messages marqués comme lus | `{ phoneNumber }` |

---

## 👥 Gestion des clients WhatsApp

### Fonction getClient(userId)

```javascript
function getClient(userId) {
    // Vérification existence client
    if (clients.has(userId)) return clients.get(userId);

    // Création nouveau client
    const client = new Client({
        authStrategy: new LocalAuth({
            clientId: userId,           // ID unique pour isolation
            dataPath: "./sessions",    // Répertoire des sessions
        }),
        puppeteer: { /* configuration */ }
    });

    // Configuration des événements
    setupClientEvents(client, userId);
    
    // Initialisation et stockage
    client.initialize();
    clients.set(userId, client);
    return client;
}
```

### Cycle de vie d'un client

```mermaid
stateDiagram-v2
    [*] --> Initializing: getClient(userId)
    Initializing --> QR_Generated: Premier démarrage
    Initializing --> Authenticating: Session existante
    QR_Generated --> Authenticating: QR scanné
    Authenticating --> Ready: Succès
    Authenticating --> Auth_Failed: Échec
    Ready --> Disconnected: Perte connexion
    Auth_Failed --> QR_Generated: Retry
    Disconnected --> [*]: Nettoyage automatique
```

### Événements du client WhatsApp

```javascript
// Échec d'authentification
client.on('auth_failure', (msg) => {
    console.error(`❌ Auth failure for ${userId}:`, msg);
    broadcastToUser(userId, { type: 'auth_failure', message: msg });
});

// Authentification réussie
client.on('authenticated', () => {
    console.log(`✅ Client ${userId} authenticated successfully`);
    broadcastToUser(userId, { type: 'authenticated' });
});

// Client prêt à utiliser
client.on('ready', () => {
    console.log(`🚀 Client ${userId} is ready!`);
    conversationsCache.delete(userId); // Nettoyage cache
    broadcastToUser(userId, { type: 'ready' });
});

// Déconnexion
client.on('disconnected', (reason) => {
    console.log(`🔌 Client ${userId} disconnected:`, reason);
    // Nettoyage automatique
    clients.delete(userId);
    conversationsCache.delete(userId);
    broadcastToUser(userId, { type: 'disconnected', reason });
});
```

---

## 🌐 API REST Endpoints

### 1. Health Check

```http
GET /health
```

**Description** : Vérification de l'état du service

**Réponse** :
```json
{
    "status": "ok",
    "message": "WhatsApp service is running"
}
```

### 2. Génération QR Code

```http
GET /qr/:userId
```

**Description** : Génère ou récupère le QR code d'authentification

**Paramètres** :
- `userId` (string) : Identifiant unique de l'utilisateur

**Logique** :
1. Récupération/création du client
2. Vérification statut de connexion
3. Configuration listeners temporaires
4. Timeout de 90 secondes
5. Retour QR code ou statut

**Réponses** :
```json
// Client déconnecté - QR code généré
{
    "qr": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAA...",
    "status": "disconnected"
}

// Client déjà connecté
{
    "qr": null,
    "status": "connected"
}

// Timeout
{
    "qr": null,
    "status": "timeout"
}
```

### 3. Statut de connexion

```http
GET /status/:userId
```

**Description** : Vérifie le statut de connexion d'un utilisateur

**Réponse** :
```json
{
    "status": "connected" // ou "disconnected"
}
```

### 4. Liste des conversations

```http
GET /conversations/:userId
```

**Description** : Récupère la liste des conversations d'un utilisateur

**Fonctionnalités** :
- Cache intelligent (évite les appels répétés)
- Limite à 20 conversations récentes
- Récupération photos de profil
- Gestion des erreurs gracieuse

**Réponse** :
```json
{
    "success": true,
    "data": [
        {
            "id": "33123456789@c.us",
            "name": "Jean Dupont",
            "phone": "33123456789",
            "lastMessage": "Salut comment ça va ?",
            "lastMessageTime": 1640995200000,
            "unreadCount": 2,
            "profilePicture": "data:image/jpeg;base64,..."
        }
    ]
}
```

### 5. Messages d'une conversation

```http
GET /messages/:userId/:conversationId
```

**Description** : Récupère les messages d'une conversation spécifique

**Fonctionnalités** :
- Limite à 50 messages récents
- Téléchargement automatique des médias
- Marquage automatique comme lu
- Gestion des statuts de message

**Réponse** :
```json
{
    "success": true,
    "data": [
        {
            "id": "msg_12345",
            "conversationId": "33123456789@c.us",
            "content": "Bonjour !",
            "type": "chat",
            "direction": "incoming",
            "timestamp": 1640995200000,
            "status": "received",
            "media": null
        }
    ]
}
```

### 6. Envoi de message

```http
POST /message
Content-Type: application/json

{
    "userId": "user123",
    "to": "33123456789",
    "message": "Bonjour depuis l'API !"
}
```

**Description** : Envoie un message texte

**Validation** :
- `userId` : requis, string
- `to` : requis, numéro de téléphone
- `message` : requis, contenu du message

**Processus** :
1. Validation des paramètres
2. Vérification existence client
3. Envoi via WhatsApp
4. Sauvegarde en base de données
5. Notification WebSocket
6. Nettoyage du cache

**Réponse** :
```json
{
    "success": true,
    "messageId": "msg_67890"
}
```

### 7. Envoi de média

```http
POST /send-media
Content-Type: application/json

{
    "userId": "user123",
    "to": "33123456789",
    "base64": "iVBORw0KGgoAAAANSUhEUgAA...",
    "mimetype": "image/jpeg",
    "filename": "photo.jpg"
}
```

**Description** : Envoie un fichier média (image, audio, vidéo, document)

**Types de médias supportés** :
- Images : `image/*`
- Audio : `audio/*`
- Vidéo : `video/*`
- Documents : autres types MIME

### 8. Marquer comme lu

```http
POST /read
Content-Type: application/json

{
    "userId": "user123",
    "phoneNumber": "33123456789"
}
```

**Description** : Marque tous les messages d'une conversation comme lus

### 9. Vérification numéro WhatsApp

```http
POST /check-number
Content-Type: application/json

{
    "userId": "user123",
    "phoneNumber": "33123456789"
}
```

**Description** : Vérifie si un numéro est enregistré sur WhatsApp

**Réponse** :
```json
{
    "success": true,
    "isWhatsApp": true,
    "phoneNumber": "33123456789",
    "numberId": "33123456789@c.us"
}
```

---

## 🎯 Gestion des événements

### Réception de messages

```javascript
client.on('message', async (msg) => {
    try {
        // 🛡️ Filtrage des groupes (double vérification)
        if (msg.from.includes('-')) return;
        
        const chat = await msg.getChat();
        if (chat.isGroup) return;

        // 📥 Traitement du média (si présent)
        let media = null;
        if (msg.hasMedia) {
            const downloaded = await msg.downloadMedia();
            media = {
                mimetype: downloaded.mimetype,
                data: downloaded.data,
                filename: downloaded.filename || null,
                size: Buffer.from(downloaded.data, 'base64').length
            };
        }

        // 👤 Informations du contact
        const contact = await msg.getContact();
        const contactName = contact.pushname || contact.name || contact.number || 'Unknown';

        // 💾 Sauvegarde en base de données
        const response = await fetch(`https://mestrachat.com/api/whatsapp/message`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                type: 'incoming',
                clerkId: userId,
                whatsappMessageId: msg.id._serialized,
                fromNumber: msg.from.replace('@c.us', ''),
                contactName: contactName,
                content: msg.body,
                messageType: msg.type,
                timestamp: msg.timestamp * 1000,
                ...(media && { media: media })
            })
        });

        // 📡 Diffusion WebSocket
        broadcastToUser(userId, {
            type: 'new_message',
            conversationId: result.conversationId,
            message: { /* données du message */ }
        });

        // 🗑️ Nettoyage du cache
        conversationsCache.delete(userId);
        
    } catch (error) {
        console.error(`❌ Error processing message for ${userId}:`, error);
    }
});
```

### Filtrage des groupes

Le système utilise une **double vérification** pour s'assurer qu'aucun message de groupe n'est traité :

1. **Vérification rapide** : `msg.from.includes('-')`
   - Les IDs de groupe contiennent toujours un tiret
   - Filtrage immédiat sans appel API

2. **Vérification robuste** : `chat.isGroup`
   - Vérification officielle via l'API WhatsApp
   - Garantie de fiabilité

---

## 🗄️ Intégration base de données

### API Convex

Le service s'intègre avec une API Convex externe pour la persistance des données :

```javascript
// Endpoint de sauvegarde
const API_ENDPOINT = 'https://mestrachat.com/api/whatsapp/message';

// Structure des données sauvegardées
{
    type: 'incoming' | 'outgoing',      // Direction du message
    clerkId: 'user123',                 // ID utilisateur Clerk
    whatsappMessageId: 'msg_12345',     // ID WhatsApp unique
    fromNumber: '33123456789',          // Numéro expéditeur (incoming)
    toNumber: '33123456789',            // Numéro destinataire (outgoing)
    contactName: 'Jean Dupont',         // Nom du contact
    content: 'Contenu du message',      // Texte du message
    messageType: 'chat',                // Type de message
    timestamp: 1640995200000,           // Timestamp Unix
    media: {                            // Optionnel pour les médias
        mimetype: 'image/jpeg',
        data: 'base64_data',
        filename: 'photo.jpg',
        size: 1024000
    }
}
```

### Gestion des erreurs de sauvegarde

```javascript
try {
    // Tentative de sauvegarde
    const response = await fetch(API_ENDPOINT, { /* ... */ });
    const result = await response.json();
    
    // Utilisation de l'ID de conversation retourné
    broadcastToUser(userId, {
        conversationId: result.conversationId,
        // ...
    });
    
} catch (error) {
    console.error('Failed to save to database:', error);
    
    // Fallback : utilisation de l'ID WhatsApp original
    broadcastToUser(userId, {
        conversationId: msg.from, // ou chatId
        // ...
    });
}
```

---

## 🛡️ Sécurité et validation

### Validation des entrées

```javascript
// Exemple pour l'envoi de message
const { userId, to, message } = req.body;

if (!userId || !to || !message) {
    return res.status(400).json({ 
        error: "userId, to, and message required" 
    });
}

// Validation du client
const client = clients.get(userId);
if (!client) {
    return res.status(400).json({ 
        error: "Client not found" 
    });
}
```

### Points de sécurité actuels

✅ **Implémenté** :
- Validation des paramètres requis
- Vérification existence des clients
- Gestion des erreurs gracieuse
- Isolation des sessions par utilisateur

⚠️ **À améliorer** :
- CORS ouvert à toutes les origines
- Pas d'authentification sur les endpoints
- Pas de rate limiting
- Validation des numéros de téléphone basique

### Recommandations sécurité

```javascript
// 1. Authentification JWT
const jwt = require('jsonwebtoken');

const authenticateToken = (req, res, next) => {
    const authHeader = req.headers['authorization'];
    const token = authHeader && authHeader.split(' ')[1];
    
    if (!token) {
        return res.sendStatus(401);
    }
    
    jwt.verify(token, process.env.JWT_SECRET, (err, user) => {
        if (err) return res.sendStatus(403);
        req.user = user;
        next();
    });
};

// 2. Rate limiting
const rateLimit = require('express-rate-limit');

const limiter = rateLimit({
    windowMs: 15 * 60 * 1000, // 15 minutes
    max: 100, // limite par IP
    message: 'Trop de requêtes, réessayez plus tard'
});

app.use('/message', limiter);

// 3. Validation des numéros
const phoneRegex = /^\+?[1-9]\d{1,14}$/;

const validatePhoneNumber = (phone) => {
    return phoneRegex.test(phone.replace(/\s/g, ''));
};
```

---

## ⚠️ Gestion des erreurs

### Stratégie globale

Le service implémente une gestion d'erreurs à plusieurs niveaux :

1. **Validation des entrées** : Vérification des paramètres requis
2. **Try-catch locaux** : Gestion des erreurs spécifiques
3. **Fallbacks** : Solutions de repli en cas d'échec
4. **Logging détaillé** : Traçabilité des erreurs

### Exemples de gestion d'erreurs

```javascript
// Gestion d'erreur avec fallback
try {
    const downloaded = await msg.downloadMedia();
    media = { /* données média */ };
} catch (error) {
    console.warn('Failed to download media:', error.message);
    // Continuer sans le média
}

// Gestion d'erreur avec réponse appropriée
try {
    const sentMessage = await client.sendMessage(chatId, message);
    res.json({ success: true, messageId: sentMessage.id._serialized });
} catch (err) {
    console.error(err);
    res.status(500).json({ error: "Failed to send message" });
}
```

### Types d'erreurs courantes

| Type d'erreur | Cause | Gestion |
|---------------|-------|---------|
| **Validation** | Paramètres manquants | HTTP 400 + message explicite |
| **Client non trouvé** | userId invalide | HTTP 400 + "Client not found" |
| **Échec envoi** | Problème WhatsApp | HTTP 500 + log détaillé |
| **Média inaccessible** | Téléchargement échoué | Warning + continuation |
| **Base de données** | API Convex indisponible | Fallback + log d'erreur |

---

## ⚡ Performance et optimisation

### Cache intelligent

```javascript
// Cache des conversations par utilisateur
const conversationsCache = new Map();

// Vérification du cache avant appel API
if (conversationsCache.has(userId)) {
    return res.json({ 
        success: true, 
        data: conversationsCache.get(userId) 
    });
}

// Invalidation du cache lors de changements
conversationsCache.delete(userId); // Nouveau message reçu
```

### Optimisations implémentées

1. **Limitation des conversations** : Maximum 20 conversations récentes
2. **Limitation des messages** : Maximum 50 messages par conversation
3. **Cache en mémoire** : Évite les appels répétés à l'API WhatsApp
4. **Nettoyage automatique** : Suppression des clients déconnectés

### Métriques de performance

```javascript
// Monitoring recommandé
const metrics = {
    activeClients: clients.size,
    wsConnections: wsConnections.size,
    cacheSize: conversationsCache.size,
    uptime: process.uptime(),
    memory: process.memoryUsage()
};
```

### Optimisations futures

1. **Pool de connexions** : Limiter le nombre de clients simultanés
2. **Cache Redis** : Cache distribué pour la scalabilité
3. **Queue système** : Traitement asynchrone des messages
4. **Compression** : Gzip pour les réponses volumineuses
5. **CDN** : Pour les médias statiques

---

## 🚀 Démarrage et configuration

### Variables d'environnement

```bash
PORT=3001                    # Port du serveur (défaut: 3001)
NODE_ENV=production          # Environnement d'exécution
CHROME_PATH=/path/to/chrome  # Chemin vers Chrome (à implémenter)
```

### Commandes de démarrage

```bash
# Mode production
npm start

# Mode développement
npm run dev
```

### Endpoints de monitoring

```javascript
// Health check détaillé (à implémenter)
app.get('/health/detailed', (req, res) => {
    res.json({
        status: 'ok',
        timestamp: new Date().toISOString(),
        activeClients: clients.size,
        wsConnections: wsConnections.size,
        uptime: process.uptime(),
        memory: process.memoryUsage()
    });
});
```

---

## 📝 Notes importantes

### Limitations actuelles

1. **Chemin Chrome codé en dur** : Non portable entre environnements
2. **Pas de limite de clients** : Risque de surcharge mémoire
3. **Cache en mémoire uniquement** : Perte lors du redémarrage
4. **Pas de persistance des WebSockets** : Reconnexion manuelle requise

### Améliorations prioritaires

1. **Configuration externalisée** : Variables d'environnement
2. **Authentification robuste** : JWT ou API keys
3. **Rate limiting** : Protection contre les abus
4. **Monitoring avancé** : Métriques et alertes
5. **Tests automatisés** : Couverture de code

### Compatibilité

- **Node.js** : Version 18+ recommandée
- **Chrome/Chromium** : Version récente requise
- **Système** : Windows (chemin Chrome spécifique)
- **Réseau** : Accès internet requis pour WhatsApp Web

---

Cette documentation couvre tous les aspects techniques du fichier `server.js` et constitue une référence complète pour les développeurs travaillant sur ce projet.