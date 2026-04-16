# ─── Backend API + Socket.IO ──────────────────────────────────────────────────
FROM node:22-alpine

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --omit=dev

COPY . .

# Run migrations then start server
EXPOSE 3001
CMD ["sh", "-c", "npx sequelize-cli db:migrate && node server.js"]
