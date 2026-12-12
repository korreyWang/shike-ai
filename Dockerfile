FROM node:24-bookworm-slim
WORKDIR /app
COPY server.mjs diary.mjs package.json ./
RUN npm install --omit=dev
COPY dist ./dist
RUN mkdir -p /data && chown node:node /data
ENV HOST=0.0.0.0 PORT=8787 DATA_DIR=/data NODE_ENV=production
USER node
EXPOSE 8787
CMD ["node","server.mjs"]
