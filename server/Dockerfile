FROM node:22-alpine

# Prisma necesita OpenSSL en Alpine
RUN apk add --no-cache openssl

WORKDIR /app

COPY package*.json ./
COPY prisma ./prisma
RUN npm ci --omit=dev && npx prisma generate

COPY src ./src

ENV NODE_ENV=production
EXPOSE 4000

# Las imagenes subidas se guardan aqui; montar un volumen para conservarlas
RUN mkdir -p uploads/products && chown -R node:node /app
USER node

CMD ["sh", "-c", "npx prisma migrate deploy && node src/server.js"]
