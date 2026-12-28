# POS Craft on your own server: the app and its shop API in one small container, data in one SQLite file on /data.
#   docker compose up -d        then open http://localhost:8080
# Works on AWS Lightsail, Alibaba Cloud ECS, Google Compute Engine, DigitalOcean, a mini PC in the shop.
# To keep data in Supabase instead, set SUPABASE_URL and SUPABASE_SECRET_KEY (see docker-compose.yml).
FROM node:22-alpine
WORKDIR /srv
COPY package.json ./
COPY server/ server/
COPY app/ app/
ENV PORT=8080 DATA_DIR=/data NODE_ENV=production
RUN mkdir -p /data && chown node:node /data
VOLUME /data
EXPOSE 8080
USER node
CMD ["node", "--no-warnings", "server/node.js"]
