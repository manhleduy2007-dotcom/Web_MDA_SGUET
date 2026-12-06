#!/usr/bin/env bash
# Lấy code mới nhất từ GitHub và chạy lại (dữ liệu giữ nguyên; migration tự chạy khi backend khởi động)
set -euo pipefail
cd "$(dirname "$0")/.."
bash deploy/backup.sh            # sao lưu trước khi cập nhật cho chắc
git pull --ff-only
docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d --build
docker image prune -f >/dev/null
echo "✔ Đã cập nhật – tải lại trang web (F5)"
