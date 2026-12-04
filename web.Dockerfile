# The frontend container: the Expo web build served by Caddy, which also
# gets the HTTPS certificate and forwards /api/* to the backend container.
FROM node:22 AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
# The app calls the API at /api on the address the page came from.
RUN EXPO_PUBLIC_API_URL=/api npx expo export --platform web

FROM caddy:2-alpine
COPY Caddyfile /etc/caddy/Caddyfile
COPY --from=build /app/dist /srv
