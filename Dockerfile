FROM node:22-alpine

WORKDIR /app
ENV NODE_ENV=production

COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

COPY src ./src
COPY scripts ./scripts
COPY db ./db
COPY admin ./admin
# 어드민 'APK 배포' 탭에서 올린 테스트 APK 자리(docker-compose 의 apk 볼륨)
RUN mkdir -p /app/downloads && chown node:node /app/downloads

USER node
EXPOSE 4110
CMD ["node", "src/server.js"]
