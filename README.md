# Mestra Serveur - Service WhatsApp

## Description

Mestra Serveur est un service Node.js qui permet d'intégrer WhatsApp Web dans vos applications via une API REST. Il utilise la bibliothèque `whatsapp-web.js` pour gérer les connexions WhatsApp et offre des endpoints pour envoyer des messages, gérer les connexions et obtenir les codes QR d'authentification.

## Fonctionnalités

- 🔐 **Authentification multi-utilisateurs** : Gestion de plusieurs sessions WhatsApp simultanées
- 📱 **Génération de QR codes** : Authentification via QR code pour chaque utilisateur
- 💬 **Envoi de messages** : API pour envoyer des messages WhatsApp
- 📊 **Monitoring** : Endpoints de santé et de statut
- 🔄 **Reconnexion automatique** : Gestion automatique des déconnexions
- 🌐 **CORS activé** : Compatible avec les applications web front-end

## Installation

### Prérequis

- Node.js (version 18 ou supérieure)
- pnpm (gestionnaire de paquets)
- Chrome/Chromium installé sur le système

### Installation des dépendances

```bash
pnpm install
```

## Configuration

Le service utilise les paramètres suivants :

- **Port** : 3001 (par défaut) ou variable d'environnement `PORT`
- **Sessions** : Stockées dans le dossier `./sessions`
- **Chrome** : Chemin configuré pour Windows dans le code

## Utilisation

### Démarrage du serveur

```bash
# Mode production
pnpm start

# Mode développement (avec rechargement automatique)
pnpm dev
```

Le serveur sera accessible sur `http://localhost:3001`

### Endpoints API

#### 1. Health Check
```http
GET /health
```
Vérifie que le service fonctionne correctement.

#### 2. Génération du QR Code
```http
GET /qr/:userId
```
Génère un QR code pour l'authentification WhatsApp d'un utilisateur.

**Paramètres :**
- `userId` : Identifiant unique de l'utilisateur

**Réponse :**
```json
{
  "qr": "data:image/png;base64,...", // QR code en base64
  "status": "disconnected" // ou "connected"
}
```

#### 3. Statut de connexion
```http
GET /status/:userId
```
Vérifie le statut de connexion d'un utilisateur.

**Réponse :**
```json
{
  "status": "connected" // ou "disconnected"
}
```

#### 4. Envoi de message
```http
POST /message
Content-Type: application/json

{
  "userId": "user123",
  "to": "33123456789",
  "message": "Bonjour depuis l'API!"
}
```

**Paramètres :**
- `userId` : Identifiant de l'utilisateur connecté
- `to` : Numéro de téléphone du destinataire (format international sans +)
- `message` : Contenu du message

**Réponse :**
```json
{
  "success": true
}
```

## Exemple d'utilisation

### 1. Connexion d'un nouvel utilisateur

```javascript
// 1. Obtenir le QR code
const response = await fetch('http://localhost:3001/qr/user123');
const { qr, status } = await response.json();

if (status === 'disconnected' && qr) {
  // Afficher le QR code à l'utilisateur
  document.getElementById('qrcode').src = qr;
}

// 2. Vérifier le statut périodiquement
const checkStatus = async () => {
  const statusResponse = await fetch('http://localhost:3001/status/user123');
  const { status } = await statusResponse.json();
  
  if (status === 'connected') {
    console.log('Utilisateur connecté !');
    // Masquer le QR code et activer l'envoi de messages
  }
};

setInterval(checkStatus, 2000);
```

### 2. Envoi d'un message

```javascript
const sendMessage = async () => {
  const response = await fetch('http://localhost:3001/message', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      userId: 'user123',
      to: '33123456789',
      message: 'Bonjour depuis mon application!'
    })
  });
  
  const result = await response.json();
  if (result.success) {
    console.log('Message envoyé avec succès');
  }
};
```

## Gestion des erreurs

Le service gère automatiquement :
- Les déconnexions WhatsApp (reconnexion automatique)
- Les échecs d'authentification
- Les timeouts de génération de QR code (30 secondes)
- Les erreurs d'envoi de messages

## Logs

Le service affiche des logs détaillés pour :
- ✅ Authentifications réussies
- 🚀 Clients prêts
- 🔌 Déconnexions
- 📱 Génération de QR codes
- ⏳ États de chargement
- 🔄 Changements d'état

## Sécurité

- CORS activé pour toutes les origines (à configurer selon vos besoins)
- Sessions isolées par utilisateur
- Authentification via QR code WhatsApp officiel

## Support

Pour toute question ou problème, consultez la documentation technique ou les logs du serveur.