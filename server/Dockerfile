# The backend container: the Express API. docker-compose.prod.yml builds it.
FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production

COPY package.json package-lock.json ./
RUN npm ci --omit=dev

COPY src ./src
# An empty .env so db:start doesn't create one: the settings come from
# docker-compose.prod.yml.
RUN touch .env

EXPOSE 4000
# Create any missing tables and triggers, add the demo data if the database
# is empty, then start the API.
CMD ["sh", "-c", "node src/database/start.js && exec node src/index.js"]
