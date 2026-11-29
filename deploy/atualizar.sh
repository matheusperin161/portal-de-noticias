#!/usr/bin/env bash
# Publica a versão mais nova do GitHub na VPS. Uso, como root:  bash /var/www/mosaico/deploy/atualizar.sh
set -euo pipefail
cd /var/www/mosaico
git pull
npm ci --omit=dev
pm2 reload deploy/ecosystem.config.js --update-env
pm2 save
sleep 2
curl -fs http://127.0.0.1:3100/healthz >/dev/null && echo "Portal atualizado e respondendo." || echo "AVISO: o portal não respondeu. Veja: pm2 logs mosaico"
