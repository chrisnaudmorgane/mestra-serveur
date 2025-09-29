import express from "express";
import WhatsAppWebJS from "whatsapp-web.js";
import qrcode from "qrcode";
import { createServer } from 'http';
import { WebSocketServer } from 'ws';
import pkg from 'whatsapp-web.js';

const { Client, LocalAuth } = WhatsAppWebJS;
const { MessageMedia } = pkg;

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
const sentMessageIds = new Map(); // Track messages sent via API to avoid duplicates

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
                
                // Get profile picture
                let profilePicture = null;
                try {
                    profilePicture = await contact.getProfilePicUrl();
                } catch (error) {
                    // Profile picture not available
                }

                return {
                    id: chat.id._serialized,
                    name: contact.pushname || contact.name || chat.name || 'Unknown',
                    phone: contact.number || chat.id.user,
                    lastMessage: lastMessage ? lastMessage.body : '',
                    lastMessageTime: lastMessage ? lastMessage.timestamp * 1000 : Date.now(),
                    unreadCount: chat.unreadCount || 0,
                    profilePicture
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
        
        const formattedMessages = await Promise.all(
            messages.map(async (msg) => {
                let media = null;
                
                // Handle media messages
                if (msg.hasMedia) {
                    try {
                        const downloaded = await msg.downloadMedia();
                        media = {
                            mimetype: downloaded.mimetype,
                            data: downloaded.data,
                            filename: downloaded.filename || null,
                            size: downloaded.data ? Buffer.from(downloaded.data, 'base64').length : 0
                        };
                    } catch (error) {
                        console.warn('Failed to download media:', error.message);
                    }
                }

                return {
                    id: msg.id._serialized,
                    conversationId: conversationId,
                    content: msg.body,
                    type: msg.type,
                    direction: msg.fromMe ? 'outgoing' : 'incoming',
                    timestamp: msg.timestamp * 1000,
                    status: msg.fromMe ? (msg.ack === 3 ? 'read' : msg.ack === 2 ? 'delivered' : 'sent') : 'received',
                    media
                };
            })
        );

        // Auto-mark as read when fetching messages
        try {
            await chat.sendSeen();
            console.log(`Messages marked as read for conversation: ${conversationId}`);
        } catch (error) {
            console.warn('Failed to mark messages as read:', error.message);
        }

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
        broadcastToUser(userId, {
            type: 'auth_failure',
            message: msg
        });
    });

    client.on('authenticated', () => {
        console.log(`✅ Client ${userId} authenticated successfully`);
        broadcastToUser(userId, {
            type: 'authenticated'
        });
    });

    client.on('ready', () => {
        console.log(`🚀 Client ${userId} is ready!`);
        // Clear conversations cache when client is ready
        conversationsCache.delete(userId);
        
        broadcastToUser(userId, {
            type: 'ready'
        });
    });

    client.on('disconnected', (reason) => {
        console.log(`🔌 Client ${userId} disconnected:`, reason);
        clients.delete(userId);
        conversationsCache.delete(userId);
        
        broadcastToUser(userId, {
            type: 'disconnected',
            reason
        });
    });

    // Handle incoming messages (only private messages, not groups)
    client.on('message', async (msg) => {
        try {
            // Filter out group messages - groups have "-" in their ID
            if (msg.from.includes('-')) return;

            // Additional check: verify it's not a group using chat info
            const chat = await msg.getChat();
            // Filter out groups
            if (chat.isGroup) return;

            // Filter out channels (WhatsApp Channels feature)
            if (chat.isChannel) return;

            // Filter out broadcast lists (legacy broadcast feature)
            if (chat.isBroadcast) return;

            let media = null;
            if (msg.hasMedia) {
                try {
                    const downloaded = await msg.downloadMedia();
                    media = {
                        mimetype: downloaded.mimetype,
                        data: downloaded.data,
                        filename: downloaded.filename || null,
                        size: downloaded.data ? Buffer.from(downloaded.data, 'base64').length : 0
                    };
                } catch (error) {
                    console.warn('Failed to download media:', error.message);
                }
            }

            // Get contact info
            const contact = await msg.getContact();
            const contactName = contact.pushname || contact.name || contact.number || 'Unknown';

            // Save message to database via our API
            try {
                const response = await fetch(`http://localhost:3000/api/whatsapp/message`, {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                    },
                    body: JSON.stringify({
                        type: 'incoming',
                        clerkId: userId,
                        whatsappMessageId: msg.id._serialized,
                        fromNumber: msg.from.replace('@c.us', ''),
                        contactName: contactName,
                        content: msg.body,
                        messageType: msg.type,
                        timestamp: msg.timestamp * 1000,
                        ...(media && { media: media }), // Only include media if it exists
                    }),
                });

                const result = await response.json();
                console.log('Message saved to Convex:', result);

                // Broadcast to WebSocket clients with the correct conversation ID
                broadcastToUser(userId, {
                    type: 'new_message',
                    conversationId: result.conversationId,
                    message: {
                        id: msg.id._serialized,
                        conversationId: result.conversationId,
                        content: msg.body,
                        type: msg.type,
                        direction: 'incoming',
                        timestamp: msg.timestamp * 1000,
                        status: 'received',
                        media
                    }
                });
            } catch (error) {
                console.error('Failed to save message to Convex:', error);
                
                // Fallback: broadcast with original conversation ID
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
                        status: 'received',
                        media
                    }
                });
            }

            // Clear conversations cache to force refresh
            conversationsCache.delete(userId);
        } catch (error) {
            console.error(`❌ Error processing message for ${userId}:`, error);
        }
    });

    // Handle ALL messages (including those sent from phone)
    client.on('message_create', async (msg) => {
        try {
            // Filter out group messages
            if (msg.from.includes('-')) return;
            
            const chat = await msg.getChat();
            if (chat.isGroup) return;

            if (chat.isChannel) return; // Skip channels if any

            if (chat.isBroadcast) return; // Skip broadcast lists

            // Only process outgoing messages sent from phone (not from our web interface)
            if (!msg.fromMe) return;

            // Skip if this message was sent via our API (to avoid duplicates)
            const userMessageIds = sentMessageIds.get(userId);
            if (userMessageIds && userMessageIds.has(msg.id._serialized)) {
                console.log(`⏭️ Skipping duplicate message sent via API: ${msg.id._serialized}`);
                return;
            }

            let media = null;
            if (msg.hasMedia) {
                try {
                    const downloaded = await msg.downloadMedia();
                    media = {
                        mimetype: downloaded.mimetype,
                        data: downloaded.data,
                        filename: downloaded.filename || null,
                        size: downloaded.data ? Buffer.from(downloaded.data, 'base64').length : 0
                    };
                } catch (error) {
                    console.warn('Failed to download media for outgoing message:', error.message);
                }
            }

            // Get contact info
            const contact = await msg.getContact();
            const contactName = contact.pushname || contact.name || contact.number || 'Unknown';

            console.log(`📱 Outgoing message from phone detected: ${msg.body} to ${contactName}`);

            // Save outgoing message sent from phone to database
            try {
                const response = await fetch(`http://localhost:3000/api/whatsapp/message`, {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                    },
                    body: JSON.stringify({
                        type: 'outgoing',
                        clerkId: userId,
                        whatsappMessageId: msg.id._serialized,
                        toNumber: msg.to.replace('@c.us', ''),
                        content: msg.body,
                        messageType: msg.type,
                        timestamp: msg.timestamp * 1000,
                        ...(media && { media: media }),
                    }),
                });

                const result = await response.json();
                console.log('📱 Phone outgoing message saved to Convex:', result);

                // Broadcast to WebSocket clients
                broadcastToUser(userId, {
                    type: 'message_sent_from_phone',
                    conversationId: result.conversationId,
                    message: {
                        id: msg.id._serialized,
                        conversationId: result.conversationId,
                        content: msg.body,
                        type: msg.type,
                        direction: 'outgoing',
                        timestamp: msg.timestamp * 1000,
                        status: 'sent',
                        media
                    }
                });

            } catch (error) {
                console.error('Failed to save phone outgoing message:', error);
            }

            // Clear conversations cache
            conversationsCache.delete(userId);

        } catch (error) {
            console.error(`❌ Error processing outgoing message from phone for ${userId}:`, error);
        }
    });

    client.on('qr', (qr) => {
        console.log(`📱 QR Code generated for ${userId}`);
        broadcastToUser(userId, {
            type: 'qr_code',
            qr
        });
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
    }, 90000);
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

        // Track this message ID to avoid duplicate processing
        if (!sentMessageIds.has(userId)) {
            sentMessageIds.set(userId, new Set());
        }
        sentMessageIds.get(userId).add(sentMessage.id._serialized);
        
        // Clean up old message IDs (keep only last 100 per user)
        const userMessageIds = sentMessageIds.get(userId);
        if (userMessageIds.size > 100) {
            const idsArray = Array.from(userMessageIds);
            const toDelete = idsArray.slice(0, idsArray.length - 100);
            toDelete.forEach(id => userMessageIds.delete(id));
        }

        // Clear conversations cache
        conversationsCache.delete(userId);

        // Save outgoing message to database via our API
        try {
            const response = await fetch(`http://localhost:3000/api/whatsapp/message`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({
                    type: 'outgoing',
                    clerkId: userId,
                    whatsappMessageId: sentMessage.id._serialized,
                    toNumber: to,
                    content: message,
                    messageType: 'text',
                    timestamp: Date.now(),
                }),
            });

            const result = await response.json();
            console.log('Outgoing message saved to Convex:', result);

            // Create message object for broadcast
            const messageData = {
                id: sentMessage.id._serialized,
                conversationId: result.conversationId,
                content: message,
                type: 'chat',
                direction: 'outgoing',
                timestamp: Date.now(),
                status: 'sent'
            };

            // Broadcast to WebSocket clients
            broadcastToUser(userId, {
                type: 'message_sent',
                conversationId: result.conversationId,
                message: messageData
            });
        } catch (error) {
            console.error('Failed to save outgoing message to Convex:', error);
            
            // Fallback: use original logic
            const messageData = {
                id: sentMessage.id._serialized,
                conversationId: chatId,
                content: message,
                type: 'chat',
                direction: 'outgoing',
                timestamp: Date.now(),
                status: 'sent'
            };

            broadcastToUser(userId, {
                type: 'message_sent',
                conversationId: chatId,
                message: messageData
            });
        }

        res.json({ success: true, messageId: sentMessage.id._serialized });
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: "Failed to send message" });
    }
});

// Mark message as read
app.post("/read", async (req, res) => {
    const { userId, phoneNumber } = req.body;
    
    if (!userId || !phoneNumber) {
        return res.status(400).json({ error: "userId and phoneNumber required" });
    }

    const client = clients.get(userId);
    if (!client) {
        return res.status(400).json({ error: "Client not found" });
    }

    try {
        // Format phone number to WhatsApp chat ID
        const chatId = `${phoneNumber.replace(/[^\d]/g, '')}@c.us`;
        const chat = await client.getChatById(chatId);
        await chat.sendSeen(); // Mark conversation as read
        
        // Broadcast read status
        broadcastToUser(userId, {
            type: 'messages_read',
            phoneNumber: phoneNumber
        });

        res.json({ success: true });
    } catch (err) {
        console.error("Failed to mark message as read:", err);
        res.status(500).json({ error: "Failed to mark message as read" });
    }
});

// Send media
app.post("/send-media", async (req, res) => {
    const { userId, to, base64, mimetype, filename } = req.body;
    
    if (!userId || !to || !base64 || !mimetype) {
        return res.status(400).json({ error: "userId, to, base64, and mimetype required" });
    }

    const client = clients.get(userId);
    if (!client) {
        return res.status(400).json({ error: "Client not found" });
    }

    try {
        const media = new MessageMedia(mimetype, base64, filename || "file");
        const chatId = `${to}@c.us`;
        const sent = await client.sendMessage(chatId, media);

        // Track this message ID to avoid duplicate processing
        if (!sentMessageIds.has(userId)) {
            sentMessageIds.set(userId, new Set());
        }
        sentMessageIds.get(userId).add(sent.id._serialized);

        // Clear conversations cache
        conversationsCache.delete(userId);

        // Save media message to database via our API
        try {
            const mediaType = mimetype.startsWith('image/') ? 'image' :
                mimetype.startsWith('audio/') ? 'audio' :
                mimetype.startsWith('video/') ? 'video' : 'document';

            const response = await fetch(`http://localhost:3000/api/whatsapp/message`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({
                    type: 'outgoing',
                    clerkId: userId,
                    whatsappMessageId: sent.id._serialized,
                    toNumber: to,
                    content: filename || 'Media',
                    messageType: mediaType,
                    timestamp: Date.now(),
                    media: {
                        mimetype,
                        data: base64,
                        filename,
                        size: Buffer.from(base64, 'base64').length
                    }
                }),
            });

            const result = await response.json();
            console.log('Media message saved to database:', result);

            // Broadcast media sent with correct conversation ID
            broadcastToUser(userId, {
                type: 'media_sent',
                conversationId: result.conversationId,
                message: {
                    id: sent.id._serialized,
                    conversationId: result.conversationId,
                    content: filename || 'Media',
                    type: mediaType,
                    direction: 'outgoing',
                    timestamp: Date.now(),
                    status: 'sent',
                    media: {
                        mimetype,
                        data: base64,
                        filename,
                        size: Buffer.from(base64, 'base64').length
                    }
                }
            });
        } catch (error) {
            console.error('Failed to save media message to database:', error);
            
            // Fallback broadcast
            broadcastToUser(userId, {
                type: 'media_sent',
                conversationId: chatId,
                message: {
                    id: sent.id._serialized,
                    conversationId: chatId,
                    content: filename || 'Media',
                    type: 'media',
                    direction: 'outgoing',
                    timestamp: Date.now(),
                    status: 'sent',
                    media: {
                        mimetype,
                        data: base64,
                        filename,
                        size: Buffer.from(base64, 'base64').length
                    }
                }
            });
        }

        res.json({ success: true, id: sent.id._serialized });
    } catch (err) {
        console.error("Failed to send media:", err);
        res.status(500).json({ error: "Failed to send media" });
    }
});

// Check if a number is on WhatsApp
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
        
        res.json({ 
            success: true, 
            isWhatsApp: isWA,
            phoneNumber,
            numberId 
        });
    } catch (err) {
        console.error("Error checking number:", err);
        res.status(500).json({ error: "Failed to check number" });
    }
});

// Get media file
app.get("/media/:userId/:messageId", async (req, res) => {
    const { userId, messageId } = req.params;
    const client = clients.get(userId);
    
    if (!client) {
        return res.status(400).json({ error: "Client not found" });
    }

    try {
        // This would need to be implemented based on how you store media
        // For now, return a placeholder response
        res.status(501).json({ error: "Media retrieval not implemented yet" });
    } catch (err) {
        console.error("Error retrieving media:", err);
        res.status(500).json({ error: "Failed to retrieve media" });
    }
});

const PORT = process.env.PORT || 3001;
server.listen(PORT, '0.0.0.0', () => {
    console.log(`WhatsApp service running on http://localhost:${PORT}`);
    console.log(`Health check available at: http://localhost:${PORT}/health`);
    console.log(`WebSocket endpoint: ws://localhost:${PORT}/ws/:userId`);
});