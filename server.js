import express from "express";
import WhatsAppWebJS from "whatsapp-web.js";
import qrcode from "qrcode";
import { execSync } from "child_process";

const { Client, LocalAuth } = WhatsAppWebJS;

const app = express();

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

// Stocke les clients WhatsApp par userId
const clients = new Map();

// Function to find Chrome executable
function findChrome() {
  const possiblePaths = [
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    process.env.LOCALAPPDATA + '\\Google\\Chrome\\Application\\chrome.exe'
  ];
  
  for (const path of possiblePaths) {
    try {
      if (require('fs').existsSync(path)) {
        console.log(`✅ Found Chrome at: ${path}`);
        return path;
      }
    } catch (e) {
      continue;
    }
  }
  
  console.log('❌ Chrome not found in standard locations');
  return null;
}

// Health check endpoint
app.get("/health", (req, res) => {
  res.json({ status: "ok", message: "WhatsApp service is running" });
});

// Crée ou récupère un client WhatsApp pour un userId
function getClient(userId) {
  if (clients.has(userId)) return clients.get(userId);

  const client = new Client({
    authStrategy: new LocalAuth({
      clientId: userId,
      dataPath: "./sessions",
    }),
    puppeteer: { 
      // headless: true, // Mode production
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

  // Add comprehensive event handling
  client.on('auth_failure', (msg) => {
    console.error(`❌ Auth failure for ${userId}:`, msg);
  });

  client.on('authenticated', () => {
    console.log(`✅ Client ${userId} authenticated successfully`);
  });

  client.on('ready', () => {
    console.log(`🚀 Client ${userId} is ready!`);
  });

  client.on('disconnected', (reason) => {
    console.log(`🔌 Client ${userId} disconnected:`, reason);
    // Remove from clients map so it can be recreated
    clients.delete(userId);
  });

  client.on('qr', (qr) => {
    console.log(`📱 QR Code generated for ${userId}`);
  });

  client.on('loading_screen', (percent, message) => {
    console.log(`⏳ Loading screen for ${userId}: ${percent}% - ${message}`);
  });

  client.on('change_state', (state) => {
    console.log(`🔄 State changed for ${userId}: ${state}`);
  });

  client.on('change_battery', (batteryInfo) => {
    console.log(`🔋 Battery info for ${userId}:`, batteryInfo);
  });

  // Initialize immediately
  console.log(`🔄 Initializing WhatsApp client for ${userId}`);
  client.initialize();
  
  clients.set(userId, client);
  return client;
}

// Génération du QR code
app.get("/qr/:userId", (req, res) => {
  const { userId } = req.params;
  const client = getClient(userId);

  // Check if client is already ready
  if (client.info) {
    return res.json({ qr: null, status: "connected" });
  }

  // Set up event listeners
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
    console.log(`Client ${userId} ready`);
    if (!responded) {
      responded = true;
      res.json({ qr: null, status: "connected" });
    }
  };

  const handleAuth = () => {
    console.log(`Client ${userId} authenticated`);
    if (!responded) {
      responded = true;
      res.json({ qr: null, status: "connected" });
    }
  };

  // Add event listeners
  client.once("qr", handleQR);
  client.once("ready", handleReady);
  client.once("authenticated", handleAuth);

  // Timeout after 30 seconds
  setTimeout(() => {
    if (!responded) {
      responded = true;
      res.json({ qr: null, status: "timeout" });
    }
  }, 30000);
});

// Statut de connexion
app.get("/status/:userId", (req, res) => {
  const { userId } = req.params;
  const client = clients.get(userId);
  if (!client) return res.json({ status: "disconnected" });
  res.json({ status: client.info ? "connected" : "disconnected" });
});

// Envoi de message
app.post("/message", async (req, res) => {
  const { userId, to, message } = req.body;
  if (!userId || !to || !message) return res.status(400).json({ error: "userId, to, and message required" });

  const client = clients.get(userId);
  if (!client) return res.status(400).json({ error: "Client not found" });

  try {
    const chatId = `${to}@c.us`;
    await client.sendMessage(chatId, message);
    res.json({ success: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Failed to send message" });
  }
});

// Réception de messages
clients.forEach((client, userId) => {
  client.on("message", (msg) => {
    console.log(`Message reçu pour ${userId}: ${msg.body}`);
    // Ici tu peux stocker dans ta DB (Convex ou autre)
  });
});

const PORT = process.env.PORT || 3001;
app.listen(PORT, '0.0.0.0', () => {
  console.log(`WhatsApp service running on http://localhost:${PORT}`);
  console.log(`Health check available at: http://localhost:${PORT}/health`);
});
