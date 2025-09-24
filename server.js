// import express from "express";
// import WhatsAppWebJS from "whatsapp-web.js";
// import qrcode from "qrcode";
// import { execSync } from "child_process";

// const { Client, LocalAuth } = WhatsAppWebJS;

// const app = express();

// // Add CORS middleware
// app.use((req, res, next) => {
//   res.header('Access-Control-Allow-Origin', '*');
//   res.header('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
//   res.header('Access-Control-Allow-Headers', 'Origin, X-Requested-With, Content-Type, Accept, Authorization');
  
//   if (req.method === 'OPTIONS') {
//     res.sendStatus(200);
//   } else {
//     next();
//   }
// });

// // Add request logging
// app.use((req, res, next) => {
//   console.log(`${new Date().toISOString()} - ${req.method} ${req.path}`);
//   next();
// });

// app.use(express.json());

// // Stocke les clients WhatsApp par userId
// const clients = new Map();

// // Health check endpoint
// app.get("/health", (req, res) => {
//   res.json({ status: "ok", message: "WhatsApp service is running" });
// });

// // Crée ou récupère un client WhatsApp pour un userId
// function getClient(userId) {
//   if (clients.has(userId)) return clients.get(userId);

//   const client = new Client({
//     authStrategy: new LocalAuth({
//       clientId: userId,
//       dataPath: "./sessions",
//     }),
//     puppeteer: { 
//       // headless: true, // Mode production
//       executablePath: 'C:\\Users\\marli\\.cache\\puppeteer\\chrome\\win64-140.0.7339.82\\chrome-win64\\chrome.exe',
//       args: [
//         '--no-sandbox',
//         '--disable-setuid-sandbox',
//         '--disable-dev-shm-usage',
//         '--disable-web-security',
//         '--disable-features=VizDisplayCompositor',
//         '--disable-blink-features=AutomationControlled',
//         '--no-first-run',
//         '--no-default-browser-check',
//         '--disable-extensions'
//       ]
//     },
//   });

//   // Add comprehensive event handling
//   client.on('auth_failure', (msg) => {
//     console.error(`❌ Auth failure for ${userId}:`, msg);
//   });

//   client.on('authenticated', () => {
//     console.log(`✅ Client ${userId} authenticated successfully`);
//   });

//   client.on('ready', () => {
//     console.log(`🚀 Client ${userId} is ready!`);
//   });

//   client.on('disconnected', (reason) => {
//     console.log(`🔌 Client ${userId} disconnected:`, reason);
//     // Remove from clients map so it can be recreated
//     clients.delete(userId);
//   });

//   client.on('qr', (qr) => {
//     console.log(`📱 QR Code generated for ${userId}`);
//   });

//   client.on('loading_screen', (percent, message) => {
//     console.log(`⏳ Loading screen for ${userId}: ${percent}% - ${message}`);
//   });

//   client.on('change_state', (state) => {
//     console.log(`🔄 State changed for ${userId}: ${state}`);
//   });

//   client.on('change_battery', (batteryInfo) => {
//     console.log(`🔋 Battery info for ${userId}:`, batteryInfo);
//   });

//   // Initialize immediately
//   console.log(`🔄 Initializing WhatsApp client for ${userId}`);
//   client.initialize();
  
//   clients.set(userId, client);
//   return client;
// }

// // Génération du QR code
// app.get("/qr/:userId", (req, res) => {
//   const { userId } = req.params;
//   const client = getClient(userId);

//   // Check if client is already ready
//   if (client.info) {
//     return res.json({ qr: null, status: "connected" });
//   }

//   // Set up event listeners
//   let responded = false;

//   const handleQR = (qr) => {
//     if (!responded) {
//       responded = true;
//       qrcode.toDataURL(qr).then((url) => {
//         res.json({ qr: url, status: "disconnected" });
//       });
//     }
//   };

//   const handleReady = () => {
//     console.log(`Client ${userId} ready`);
//     if (!responded) {
//       responded = true;
//       res.json({ qr: null, status: "connected" });
//     }
//   };

//   const handleAuth = () => {
//     console.log(`Client ${userId} authenticated`);
//     if (!responded) {
//       responded = true;
//       res.json({ qr: null, status: "connected" });
//     }
//   };

//   // Add event listeners
//   client.once("qr", handleQR);
//   client.once("ready", handleReady);
//   client.once("authenticated", handleAuth);

//   // Timeout after 30 seconds
//   setTimeout(() => {
//     if (!responded) {
//       responded = true;
//       res.json({ qr: null, status: "timeout" });
//     }
//   }, 30000);
// });

// // Statut de connexion
// app.get("/status/:userId", (req, res) => {
//   const { userId } = req.params;
//   const client = clients.get(userId);
//   if (!client) return res.json({ status: "disconnected" });
//   res.json({ status: client.info ? "connected" : "disconnected" });
// });

// // Envoi de message
// app.post("/message", async (req, res) => {
//   const { userId, to, message } = req.body;
//   if (!userId || !to || !message) return res.status(400).json({ error: "userId, to, and message required" });

//   const client = clients.get(userId);
//   if (!client) return res.status(400).json({ error: "Client not found" });

//   try {
//     const chatId = `${to}@c.us`;
//     await client.sendMessage(chatId, message);
//     res.json({ success: true });
//   } catch (err) {
//     console.error(err);
//     res.status(500).json({ error: "Failed to send message" });
//   }
// });

// // Réception de messages
// clients.forEach((client, userId) => {
//   client.on("message", (msg) => {
//     console.log(`Message reçu pour ${userId}: ${msg.body}`);
//     // Ici tu peux stocker dans ta DB (Convex ou autre)
//   });
// });

// const PORT = process.env.PORT || 3001;
// app.listen(PORT, '0.0.0.0', () => {
//   console.log(`WhatsApp service running on http://localhost:${PORT}`);
//   console.log(`Health check available at: http://localhost:${PORT}/health`);
// });

// Add these improvements to your WhatsApp server

import express from "express";
import WhatsAppWebJS from "whatsapp-web.js";
import qrcode from "qrcode";
import { createServer } from 'http';
import { WebSocketServer } from 'ws';

const { Client, LocalAuth } = WhatsAppWebJS;
const app = express();
const server = createServer(app);
const wss = new WebSocketServer({ server });

// Store WebSocket connections by userId
const wsConnections = new Map();

// Add CORS middleware
app.use((req, res, next) => {
  res.header('Access-Control-Allow-Origin', '*');
  res.header('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
  res.header('Access-Control-Allow-Headers', 'Origin, X-Requested-With, Content-Type, Accept, Authorization');
  if (req.method === 'OPTIONS') {
    res.sendStatus(200);
  } else {
    next();
  }
});

// Add request logging
app.use((req, res, next) => {
  console.log(`${new Date().toISOString()} - ${req.method} ${req.path}`);
  next();
});

app.use(express.json());

// Store clients and their data
const clients = new Map();
const conversationsCache = new Map(); // Cache conversations by userId
const messagesCache = new Map(); // Cache messages by conversationId

// WebSocket handling
wss.on('connection', (ws, req) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  const pathParts = url.pathname.split('/');
  
  if (pathParts[1] === 'ws' && pathParts[2]) {
    const userId = pathParts[2];
    console.log(`WebSocket connected for user: ${userId}`);
    
    wsConnections.set(userId, ws);
    
    ws.on('close', () => {
      console.log(`WebSocket disconnected for user: ${userId}`);
      wsConnections.delete(userId);
    });
    
    // Send connection status
    ws.send(JSON.stringify({
      type: 'connection_status',
      status: 'connected'
    }));
  }
});

// Broadcast to WebSocket clients
function broadcastToUser(userId, data) {
  const ws = wsConnections.get(userId);
  if (ws && ws.readyState === 1) { // WebSocket.OPEN
    ws.send(JSON.stringify(data));
  }
}

// Health check endpoint
app.get("/health", (req, res) => {
  res.json({ status: "ok", message: "WhatsApp service is running" });
});

// Get conversations for a user
app.get("/conversations/:userId", async (req, res) => {
  const { userId } = req.params;
  const client = clients.get(userId);
  
  if (!client || !client.info) {
    return res.json({ success: false, data: [] });
  }
  
  try {
    // Check cache first
    if (conversationsCache.has(userId)) {
      return res.json({ success: true, data: conversationsCache.get(userId) });
    }
    
    const chats = await client.getChats();
    const conversations = await Promise.all(
      chats.slice(0, 20).map(async (chat) => { // Limit to 20 most recent
        const contact = await chat.getContact();
        const lastMessage = chat.lastMessage;
        
        return {
          id: chat.id._serialized,
          name: contact.pushname || contact.name || chat.name || 'Unknown',
          phone: contact.number || chat.id.user,
          lastMessage: lastMessage ? lastMessage.body : '',
          lastMessageTime: lastMessage ? lastMessage.timestamp * 1000 : Date.now(),
          unreadCount: chat.unreadCount || 0,
          profilePicture: null // Can be added later
        };
      })
    );
    
    // Cache the conversations
    conversationsCache.set(userId, conversations);
    
    res.json({ success: true, data: conversations });
  } catch (error) {
    console.error('Error fetching conversations:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// Get messages for a conversation
app.get("/messages/:userId/:conversationId", async (req, res) => {
  const { userId, conversationId } = req.params;
  const client = clients.get(userId);
  
  if (!client || !client.info) {
    return res.json({ success: false, data: [] });
  }
  
  try {
    const chat = await client.getChatById(conversationId);
    const messages = await chat.fetchMessages({ limit: 50 });
    
    const formattedMessages = messages.map(msg => ({
      id: msg.id._serialized,
      conversationId: conversationId,
      content: msg.body,
      type: msg.type,
      direction: msg.fromMe ? 'outgoing' : 'incoming',
      timestamp: msg.timestamp * 1000,
      status: msg.fromMe ? (msg.ack === 3 ? 'read' : msg.ack === 2 ? 'delivered' : 'sent') : 'received'
    }));
    
    res.json({ success: true, data: formattedMessages });
  } catch (error) {
    console.error('Error fetching messages:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// Create or get WhatsApp client
function getClient(userId) {
  if (clients.has(userId)) return clients.get(userId);

  const client = new Client({
    authStrategy: new LocalAuth({
      clientId: userId,
      dataPath: "./sessions",
    }),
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
    },
  });

  // Event handlers
  client.on('auth_failure', (msg) => {
    console.error(`❌ Auth failure for ${userId}:`, msg);
  });

  client.on('authenticated', () => {
    console.log(`✅ Client ${userId} authenticated successfully`);
  });

  client.on('ready', () => {
    console.log(`🚀 Client ${userId} is ready!`);
    // Clear conversations cache when client is ready
    conversationsCache.delete(userId);
  });

  client.on('disconnected', (reason) => {
    console.log(`🔌 Client ${userId} disconnected:`, reason);
    clients.delete(userId);
    conversationsCache.delete(userId);
  });

  // Handle incoming messages
  client.on('message', async (msg) => {
    console.log(`📨 Message received for ${userId}: ${msg.body}`);
    
    // Clear conversations cache to force refresh
    conversationsCache.delete(userId);
    
    // Broadcast to WebSocket clients
    broadcastToUser(userId, {
      type: 'new_message',
      conversationId: msg.from,
      message: {
        id: msg.id._serialized,
        conversationId: msg.from,
        content: msg.body,
        type: msg.type,
        direction: 'incoming',
        timestamp: msg.timestamp * 1000,
        status: 'received'
      }
    });
  });

  client.on('qr', (qr) => {
    console.log(`📱 QR Code generated for ${userId}`);
  });

  console.log(`🔄 Initializing WhatsApp client for ${userId}`);
  client.initialize();
  clients.set(userId, client);
  return client;
}

// QR Code generation
app.get("/qr/:userId", (req, res) => {
  const { userId } = req.params;
  const client = getClient(userId);

  if (client.info) {
    return res.json({ qr: null, status: "connected" });
  }

  let responded = false;
  
  const handleQR = (qr) => {
    if (!responded) {
      responded = true;
      qrcode.toDataURL(qr).then((url) => {
        res.json({ qr: url, status: "disconnected" });
      });
    }
  };

  const handleReady = () => {
    if (!responded) {
      responded = true;
      res.json({ qr: null, status: "connected" });
    }
  };

  client.once("qr", handleQR);
  client.once("ready", handleReady);

  setTimeout(() => {
    if (!responded) {
      responded = true;
      res.json({ qr: null, status: "timeout" });
    }
  }, 30000);
});

// Connection status
app.get("/status/:userId", (req, res) => {
  const { userId } = req.params;
  const client = clients.get(userId);
  
  if (!client) return res.json({ status: "disconnected" });
  res.json({ status: client.info ? "connected" : "disconnected" });
});

// Send message
app.post("/message", async (req, res) => {
  const { userId, to, message } = req.body;
  
  if (!userId || !to || !message) {
    return res.status(400).json({ error: "userId, to, and message required" });
  }

  const client = clients.get(userId);
  if (!client) {
    return res.status(400).json({ error: "Client not found" });
  }

  try {
    const chatId = `${to}@c.us`;
    const sentMessage = await client.sendMessage(chatId, message);
    
    // Clear conversations cache
    conversationsCache.delete(userId);
    
    // Broadcast to WebSocket clients
    broadcastToUser(userId, {
      type: 'new_message',
      conversationId: chatId,
      message: {
        id: sentMessage.id._serialized,
        conversationId: chatId,
        content: message,
        type: 'chat',
        direction: 'outgoing',
        timestamp: Date.now(),
        status: 'sent'
      }
    });
    
    res.json({ success: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Failed to send message" });
  }
});

app.post("/check-number", async (req, res) => {
  const { userId, phoneNumber } = req.body;
  if (!userId || !phoneNumber) {
    return res.status(400).json({ error: "userId and phoneNumber required" });
  }

  const client = clients.get(userId);
  if (!client) {
    return res.status(400).json({ error: "Client not found" });
  }
  try {
    const numberId = `${phoneNumber}@c.us`;
    const isWA = await client.isRegisteredUser(numberId);


    if (isWA) {
      return res.json({ success: true, isWhatsApp: true });
    } else {
      return res.json({ success: true, isWhatsApp: false });
    }

  } catch (err) {
    console.error("Error checking number:", err);
    res.status(500).json({ error: "Failed to check number" });
  }
});

const PORT = process.env.PORT || 3001;
server.listen(PORT, '0.0.0.0', () => {
  console.log(`WhatsApp service running on http://localhost:${PORT}`);
  console.log(`Health check available at: http://localhost:${PORT}/health`);
  console.log(`WebSocket endpoint: ws://localhost:${PORT}/ws/:userId`);
});