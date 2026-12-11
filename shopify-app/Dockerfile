FROM node:22-alpine
RUN apk add --no-cache openssl

EXPOSE 3000

WORKDIR /app

ENV NODE_ENV=production

# Workspace manifests first, so `npm ci` resolves the pixel extension workspace.
COPY package.json package-lock.json ./
COPY extensions/solen-pixel/package.json ./extensions/solen-pixel/package.json

RUN npm ci --omit=dev && npm cache clean --force

COPY . .

# The storefront runtime is committed already built (extensions/solen-theme): only the server is built here.
RUN npx react-router build

CMD ["npm", "run", "docker-start"]
