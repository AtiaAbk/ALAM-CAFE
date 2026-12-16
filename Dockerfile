FROM node:20-bookworm-slim

RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates \
  && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY package.json package-lock.json ./
COPY prisma ./prisma

RUN npm ci

COPY . .

ENV NODE_ENV=production
RUN npm run build

RUN mkdir -p /app/prisma/data /app/public/uploads

EXPOSE 3000

CMD ["sh", "-c", "npx prisma migrate deploy && npm run start"]
