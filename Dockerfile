FROM node:22-bookworm-slim
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts
COPY server.js api-handler.js tokenizer.js local-media.js insea.js youtube-import.js ./
COPY public/ ./public/
ENV HOST=0.0.0.0 PORT=3000
USER node
EXPOSE 3000
CMD ["node","server.js"]
