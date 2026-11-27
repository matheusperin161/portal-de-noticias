#!/usr/bin/env bash
# Instala o portal Mosaico+ numa VPS Ubuntu (Hostinger ou outra), com:
# Node.js 20, PostgreSQL, PM2 (mantém o site ligado), Nginx e HTTPS grátis (Let's Encrypt).
# Feito para conviver com outros sites na mesma VPS: só instala o que falta, não mexe
# nos sites que já existem no Nginx e não liga o firewall se ele estiver desligado.
# Uso, como root na VPS:  bash instalar-vps.sh
set -euo pipefail

DOMINIO="${DOMINIO:-mosaico-plus.com}"
REPO="${REPO:-https://github.com/matheusperin161/portal-de-noticias.git}"
PASTA=/var/www/mosaico
UPLOADS=/var/www/mosaico-uploads
USUARIO=mosaico
PORTA="${PORTA:-3100}"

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

if ss -tln | grep -qE "[:.]$PORTA\s"; then echo "A porta $PORTA já está em uso por outro programa. Rode de novo com outra, ex.: PORTA=3200 bash instalar-vps.sh"; exit 1; fi
if [ -e /etc/nginx/sites-enabled/mosaico ] && ! grep -q "$DOMINIO" /etc/nginx/sites-enabled/mosaico; then echo "Já existe um site 'mosaico' no Nginx que não é do $DOMINIO. Confira antes de continuar."; exit 1; fi

echo "==> Instalando só o que estiver faltando"
export DEBIAN_FRONTEND=noninteractive
FALTA=""
for pac in curl git nginx postgresql certbot python3-certbot-nginx ca-certificates; do
  dpkg -s "$pac" >/dev/null 2>&1 || FALTA="$FALTA $pac"
done
if [ -n "$FALTA" ]; then apt-get update -y && apt-get install -y $FALTA; fi
if ! command -v node >/dev/null || [ "$(node -v | cut -d. -f1 | tr -d v)" -lt 20 ]; then
  curl -fsSL https://deb.nodesource.com/setup_20.x | bash -
  apt-get install -y nodejs
fi
command -v pm2 >/dev/null || npm install -g pm2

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
PORT=$PORTA
ENV
chown "$USUARIO:$USUARIO" "$PASTA/.env"; chmod 600 "$PASTA/.env"

echo "==> Instalando as dependências e ligando o portal"
sudo -u "$USUARIO" bash -c "cd $PASTA && npm ci --omit=dev"
sudo -u "$USUARIO" bash -c "cd $PASTA && pm2 startOrReload deploy/ecosystem.config.js && pm2 save"
env PATH="$PATH:/usr/bin" pm2 startup systemd -u "$USUARIO" --hp "/home/$USUARIO" >/dev/null

echo "==> Configurando o Nginx para $DOMINIO"
sed "s/DOMINIO/$DOMINIO/g; s#UPLOADS#$UPLOADS#g; s/PORTA/$PORTA/g" "$PASTA/deploy/nginx-mosaico.conf" > /etc/nginx/sites-available/mosaico
ln -sf /etc/nginx/sites-available/mosaico /etc/nginx/sites-enabled/mosaico
if ! nginx -t; then
  echo "A configuração do Nginx deu erro. Desfazendo para não afetar os outros sites."
  rm -f /etc/nginx/sites-enabled/mosaico; exit 1
fi
systemctl reload nginx

if ufw status | grep -q "Status: active"; then
  echo "==> Firewall ativo: liberando HTTP e HTTPS"
  ufw allow 'Nginx Full' >/dev/null
fi

echo "==> Certificado HTTPS"
if certbot --nginx -d "$DOMINIO" -d "www.$DOMINIO" --non-interactive --agree-tos -m "$CERT_EMAIL" --redirect; then
  echo "HTTPS ativo."
else
  echo "AVISO: o HTTPS não foi ativado. Confira se o DNS de $DOMINIO já aponta para esta VPS e rode:"
  echo "  certbot --nginx -d $DOMINIO -d www.$DOMINIO --redirect"
fi

sleep 2
curl -fs http://127.0.0.1:$PORTA/healthz >/dev/null && echo "Portal respondendo." || echo "AVISO: o portal não respondeu. Veja: sudo -u $USUARIO pm2 logs mosaico"
echo
echo "Pronto! Site: https://$DOMINIO   Painel: https://$DOMINIO/admin"
