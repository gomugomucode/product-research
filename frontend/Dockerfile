FROM node:22-bookworm-slim
WORKDIR /app
COPY package.json .
RUN npm install
COPY app ./app
COPY public ./public
COPY *.mjs ./
ARG NEXT_PUBLIC_GOOGLE_CLIENT_ID
ENV API_ORIGIN=http://api:8000 NEXT_TELEMETRY_DISABLED=1
RUN npm run build && chown -R node:node .next
USER node
CMD ["npm","start"]
