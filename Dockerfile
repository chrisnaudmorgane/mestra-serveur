FROM ghcr.io/puppeteer/puppeteer:latest

# On passe en root temporairement pour installer les dépendances
USER root
WORKDIR /app
COPY package*.json ./

# Donne les droits d'écriture à pptruser sur /app
RUN mkdir -p /app/node_modules && chown -R pptruser:pptruser /app

# Installation des dépendances
RUN npm ci --omit=dev

# On revient à l'utilisateur sécurisé
USER pptruser
COPY . .

CMD ["node", "server.js"]
