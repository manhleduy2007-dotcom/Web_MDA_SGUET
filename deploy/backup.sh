#!/usr/bin/env bash
# Sao lưu database + ảnh tải lên → /var/backups/mda (giữ 14 bản gần nhất)
set -euo pipefail
cd "$(dirname "$0")/.."
DC="docker compose -f docker-compose.yml -f docker-compose.prod.yml"
DIR=/var/backups/mda; mkdir -p "$DIR"
T=$(date +%Y%m%d-%H%M)
$DC exec -T db pg_dump -U postgres --clean --if-exists mda_sguet | gzip > "$DIR/db-$T.sql.gz"
$DC exec -T api tar -C /app -czf - uploads > "$DIR/uploads-$T.tgz"
ls -1t "$DIR"/db-*.sql.gz | tail -n +15 | xargs -r rm --
ls -1t "$DIR"/uploads-*.tgz | tail -n +15 | xargs -r rm --
echo "$(date '+%F %T') ✔ $DIR/db-$T.sql.gz ($(du -h "$DIR/db-$T.sql.gz" | cut -f1)), uploads-$T.tgz"
