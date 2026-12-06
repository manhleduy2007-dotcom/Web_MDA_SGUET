#!/usr/bin/env bash
# =====================================================================
#  Cài web Mùa Đông Ấm lên VPS (Ubuntu/Debian) – chạy 1 lần:
#    git clone https://github.com/manhleduy2007-dotcom/Web_MDA_SGUET.git
#    cd Web_MDA_SGUET && sudo bash deploy/setup.sh
#  Trước đó: trỏ bản ghi A của tên miền về IP của VPS.
# =====================================================================
set -euo pipefail
cd "$(dirname "$0")/.."
ROOT=$(pwd)
G='\033[32m'; Y='\033[33m'; R='\033[31m'; B='\033[1m'; X='\033[0m'
say() { echo -e "${G}✔${X} $*"; }
[ "$(id -u)" = 0 ] || { echo -e "${R}Chạy bằng sudo: sudo bash deploy/setup.sh${X}"; exit 1; }

# 1. Giờ Việt Nam (backup lúc 23:30 theo giờ VN, log dễ đọc)
timedatectl set-timezone Asia/Ho_Chi_Minh 2>/dev/null || true

# 2. Docker
if ! command -v docker >/dev/null; then
  echo "Đang cài Docker…"; curl -fsSL https://get.docker.com | sh
fi
say "Docker $(docker --version | cut -d' ' -f3 | tr -d ,)"

# 3. VPS RAM nhỏ → thêm swap 2 GB để build không bị thiếu bộ nhớ
if [ "$(free -m | awk '/Mem:/{print $2}')" -lt 2500 ] && ! swapon --show | grep -q /swapfile; then
  fallocate -l 2G /swapfile && chmod 600 /swapfile && mkswap /swapfile >/dev/null && swapon /swapfile
  grep -q /swapfile /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
  say "Đã thêm 2 GB swap"
fi

# 4. File .env (chỉ tạo lần đầu – chạy lại script không đổi mật khẩu)
if [ ! -f .env ]; then
  read -rp "Tên miền (vd muadongam.id.vn): " DOMAIN
  read -rsp "Mật khẩu cho tài khoản admin (để trống = tự tạo): " ADMIN_PW; echo
  ADMIN_PW=${ADMIN_PW:-$(openssl rand -base64 12 | tr -d '/+=')}
  cat > .env <<ENV
DOMAIN=$DOMAIN
DB_PASSWORD=$(openssl rand -hex 16)
JWT_SECRET=$(openssl rand -hex 32)
SEED_ADMIN_USERNAME=admin
SEED_ADMIN_PASSWORD=$ADMIN_PW
ENV
  chmod 600 .env
  say "Đã tạo .env (mật khẩu ngẫu nhiên cho database và JWT)"
  echo -e "${Y}Mật khẩu admin: ${B}$ADMIN_PW${X}${Y} – lưu lại, đăng nhập xong nên đổi.${X}"
fi
set -a; . ./.env; set +a

# 5. Kiểm tra tên miền đã trỏ về VPS chưa (HTTPS cần điều này)
MYIP=$(curl -fsS4 https://api.ipify.org || true)
DNSIP=$(getent ahostsv4 "$DOMAIN" | awk '{print $1; exit}' || true)
if [ -n "$MYIP" ] && [ "$MYIP" != "$DNSIP" ]; then
  echo -e "${Y}⚠ $DOMAIN đang trỏ về '${DNSIP:-chưa có}', còn IP VPS là $MYIP.${X}"
  echo -e "${Y}  Vào trang quản lý tên miền, tạo bản ghi A: @ → $MYIP. HTTPS sẽ tự có khi DNS cập nhật (5–30 phút).${X}"
fi

# 6. Chạy
DC="docker compose -f docker-compose.yml -f docker-compose.prod.yml"
$DC up -d --build
echo "Đợi backend khởi động…"
for i in $(seq 1 60); do
  $DC exec -T api wget -qO- http://localhost:3000/api/health >/dev/null 2>&1 && break; sleep 3
done
$DC exec -T api node dist/database/seed.js
say "Đã tạo dữ liệu ban đầu (admin, 3 kho, mặt hàng 2026)"

# 7. Sao lưu tự động mỗi tối 23:30
chmod +x deploy/backup.sh deploy/update.sh
( crontab -l 2>/dev/null | grep -v 'deploy/backup.sh'; echo "30 23 * * * $ROOT/deploy/backup.sh >> /var/log/mda-backup.log 2>&1" ) | crontab -
say "Đã hẹn sao lưu database + ảnh lúc 23:30 mỗi tối (giữ 14 bản)"

echo
echo -e "${B}━━ XONG ━━${X}  Mở: ${B}https://$DOMAIN${X}  ·  đăng nhập: admin"
echo "Cập nhật code mới:  sudo bash deploy/update.sh"
echo "Sao lưu ngay:        sudo bash deploy/backup.sh"
