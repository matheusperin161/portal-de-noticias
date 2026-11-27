#!/usr/bin/env bash
# Publica a versão mais nova do GitHub na VPS. Uso, como root:  bash /var/www/mosaico/deploy/atualizar.sh
set -euo pipefail
sudo -u mosaico bash -c "cd /var/www/mosaico && git pull && npm ci --omit=dev && pm2 reload mosaico"
echo "Portal atualizado."
