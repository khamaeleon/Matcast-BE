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
# 어드민이 등록한 음식 사진 자리(food-photos 볼륨), 후기 사진 자리(review-photos 볼륨)
RUN mkdir -p /app/downloads /app/food-photos /app/review-photos && chown node:node /app/downloads /app/food-photos /app/review-photos

USER node
EXPOSE 4110
CMD ["node", "src/server.js"]
