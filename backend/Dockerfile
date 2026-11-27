FROM node:22-alpine AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build && npm prune --omit=dev

FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY package.json ./
# Thư mục lưu ảnh (bill, sản phẩm, QR quỹ) – mount volume vào đây
RUN mkdir -p /app/uploads && chown -R node:node /app/uploads
ENV UPLOAD_DIR=/app/uploads
USER node
EXPOSE 3000
# Chạy migration rồi khởi động API
CMD ["sh", "-c", "npx typeorm -d dist/database/data-source.js migration:run && node dist/main"]
