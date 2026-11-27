#!/usr/bin/env bash
# Instala o portal Mosaico+ numa VPS Ubuntu (Hostinger ou outra), com:
# Node.js 20, PostgreSQL, PM2 (mantém o site ligado), Nginx e HTTPS grátis (Let's Encrypt).
# Uso, como root na VPS:  bash instalar-vps.sh
set -euo pipefail

DOMINIO="${DOMINIO:-mosaico-plus.com}"
REPO="${REPO:-https://github.com/matheusperin161/portal-de-noticias.git}"
PASTA=/var/www/mosaico
UPLOADS=/var/www/mosaico-uploads
USUARIO=mosaico

if [ "$(id -u)" -ne 0 ]; then echo "Rode como root (ou com sudo)."; exit 1; fi

read -rp "E-mail do administrador do portal: " ADMIN_EMAIL
read -rp "Nome que aparece como autor (ex.: Equipe Mosaico): " ADMIN_NAME
while true; do
  read -rsp "Senha do administrador (8 ou mais caracteres): " ADMIN_PASSWORD; echo
  if [ ${#ADMIN_PASSWORD} -lt 8 ]; then echo "A senha precisa ter pelo menos 8 caracteres."; continue; fi
  case "$ADMIN_PASSWORD" in *\"*) echo "Use uma senha sem aspas duplas."; continue;; esac
  break
done
read -rp "E-mail para o certificado HTTPS (avisos de renovação): " CERT_EMAIL

echo "==> Atualizando o sistema e instalando pacotes"
export DEBIAN_FRONTEND=noninteractive
apt-get update -y
apt-get install -y curl git nginx postgresql ufw ca-certificates
if ! command -v node >/dev/null || [ "$(node -v | cut -d. -f1 | tr -d v)" -lt 20 ]; then
  curl -fsSL https://deb.nodesource.com/setup_20.x | bash -
  apt-get install -y nodejs
fi
npm install -g pm2

echo "==> Criando o usuário do sistema e as pastas"
id "$USUARIO" >/dev/null 2>&1 || useradd --system --create-home --shell /bin/bash "$USUARIO"
mkdir -p "$UPLOADS"
if [ -d "$PASTA/.git" ]; then git -C "$PASTA" pull; else git clone "$REPO" "$PASTA"; fi
chown -R "$USUARIO:$USUARIO" "$PASTA" "$UPLOADS"

echo "==> Criando o banco de dados"
DB_SENHA=$(openssl rand -hex 16)
sudo -u postgres psql -v ON_ERROR_STOP=1 <<SQL
DO \$\$ BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'mosaico') THEN CREATE ROLE mosaico LOGIN PASSWORD '$DB_SENHA';
  ELSE ALTER ROLE mosaico PASSWORD '$DB_SENHA'; END IF;
END \$\$;
SQL
sudo -u postgres psql -tc "SELECT 1 FROM pg_database WHERE datname = 'mosaico'" | grep -q 1 || sudo -u postgres createdb -O mosaico mosaico

echo "==> Gravando as configurações (.env)"
cat > "$PASTA/.env" <<ENV
DATABASE_URL=postgresql://mosaico:$DB_SENHA@localhost:5432/mosaico
SESSION_SECRET=$(openssl rand -hex 32)
ADMIN_NAME="$ADMIN_NAME"
ADMIN_EMAIL=$ADMIN_EMAIL
ADMIN_PASSWORD="$ADMIN_PASSWORD"
UPLOAD_DIR=$UPLOADS
NODE_ENV=production
PORT=3000
ENV
chown "$USUARIO:$USUARIO" "$PASTA/.env"; chmod 600 "$PASTA/.env"

echo "==> Instalando as dependências e ligando o portal"
sudo -u "$USUARIO" bash -c "cd $PASTA && npm ci --omit=dev"
sudo -u "$USUARIO" bash -c "cd $PASTA && pm2 startOrReload deploy/ecosystem.config.js && pm2 save"
env PATH="$PATH:/usr/bin" pm2 startup systemd -u "$USUARIO" --hp "/home/$USUARIO" >/dev/null

echo "==> Configurando o Nginx para $DOMINIO"
sed "s/DOMINIO/$DOMINIO/g; s#UPLOADS#$UPLOADS#g" "$PASTA/deploy/nginx-mosaico.conf" > /etc/nginx/sites-available/mosaico
ln -sf /etc/nginx/sites-available/mosaico /etc/nginx/sites-enabled/mosaico
rm -f /etc/nginx/sites-enabled/default
nginx -t && systemctl reload nginx

echo "==> Firewall: só SSH, HTTP e HTTPS"
ufw allow OpenSSH >/dev/null; ufw allow 'Nginx Full' >/dev/null; ufw --force enable >/dev/null

echo "==> Certificado HTTPS"
apt-get install -y certbot python3-certbot-nginx
if certbot --nginx -d "$DOMINIO" -d "www.$DOMINIO" --non-interactive --agree-tos -m "$CERT_EMAIL" --redirect; then
  echo "HTTPS ativo."
else
  echo "AVISO: o HTTPS não foi ativado. Confira se o DNS de $DOMINIO já aponta para esta VPS e rode:"
  echo "  certbot --nginx -d $DOMINIO -d www.$DOMINIO --redirect"
fi

sleep 2
curl -fs http://127.0.0.1:3000/healthz >/dev/null && echo "Portal respondendo." || echo "AVISO: o portal não respondeu. Veja: sudo -u $USUARIO pm2 logs mosaico"
echo
echo "Pronto! Site: https://$DOMINIO   Painel: https://$DOMINIO/admin"
