FROM node:22-alpine
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY server ./server
ENV NODE_ENV=production HOST=0.0.0.0 PORT=5000
USER node
EXPOSE 5000
CMD ["node", "server/server.js"]
