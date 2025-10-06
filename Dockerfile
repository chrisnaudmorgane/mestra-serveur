# ---- Étape 1 : Base Puppeteer ----
FROM ghcr.io/puppeteer/puppeteer:latest

# Passer en root pour installer les dépendances
USER root

# Définir le dossier de travail
WORKDIR /app

# Copier les fichiers de dépendances
COPY package*.json ./

# Donner les bons droits
RUN mkdir -p /app/node_modules && chown -R pptruser:pptruser /app

# ✅ Installer Google Chrome stable (essentiel pour WhatsApp-web.js)
RUN apt-get update && \
    apt-get install -y wget gnupg ca-certificates fonts-liberation libasound2 libatk-bridge2.0-0 libatk1.0-0 \
    libcups2 libdrm2 libxkbcommon0 libxdamage1 libxrandr2 libgbm1 libgtk-3-0 libnss3 libxcomposite1 libxss1 \
    libxshmfence1 libxfixes3 libxrandr2 libpango-1.0-0 libpangocairo-1.0-0 && \
    wget -qO- https://dl.google.com/linux/linux_signing_key.pub | apt-key add - && \
    sh -c 'echo "deb [arch=amd64] http://dl.google.com/linux/chrome/deb/ stable main" >> /etc/apt/sources.list.d/google.list' && \
    apt-get update && apt-get install -y google-chrome-stable && \
    rm -rf /var/lib/apt/lists/*

# Installer les dépendances Node
RUN npm ci --omit=dev

# Repasser sur l’utilisateur sécurisé
USER pptruser

# Copier le reste des fichiers
COPY . .

# Exposer le port
EXPOSE 3002

# Lancer le serveur
CMD ["node", "server.js"]
