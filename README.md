# Mosaico+ · Portal de jornalismo especializado

Portal com páginas públicas animadas e um painel com login para publicar matérias com texto, foto de capa, galeria de fotos, vídeos enviados ou link do YouTube/Vimeo, além de cadastrar os links das redes sociais.

**Tecnologias:** Node.js 20+, Express, PostgreSQL, EJS (páginas geradas no servidor) e JavaScript puro para as animações.

## O que tem

**Site público**
- Capa com título animado palavra por palavra, flor das editorias interativa (cada pétala leva à editoria), faixa de editorias correndo, reportagem de capa, últimas matérias e grade das seis editorias.
- Página de cada editoria, página da matéria (barra de leitura, galeria em tela cheia, vídeos, botão de copiar link), busca, "Sobre nós" e página 404.
- Os blocos aparecem suavemente ao rolar e o cabeçalho encolhe. Quem usa "reduzir movimento" no sistema vê tudo sem animação.

**Painel (`/admin`)**
- Login com senha criptografada, proteção contra formulários falsos e limite de tentativas.
- Criar, editar e excluir matérias: título, linha fina, texto com botões de formatação, editoria, formato, foto de capa, várias fotos, vídeos (MP4, WEBM, MOV até 200 MB), link do YouTube/Vimeo, rascunho ou publicada e "reportagem de capa".
- Legenda, ordem e exclusão de cada foto ou vídeo já enviado. Barra de progresso no envio.
- "Redes e textos": links do Instagram, TikTok, Facebook, Spotify, YouTube e X, e o texto do "Sobre nós".
- "Usuários" (só administradores): adicionar e remover quem pode publicar. Cada pessoa pode trocar a própria senha.

## Rodar no seu computador

1. Instale o [Node.js 20 ou mais novo](https://nodejs.org) e o [PostgreSQL](https://www.postgresql.org/download/).
2. Crie um banco chamado `mosaico`.
3. Na pasta do projeto, copie `.env.example` para `.env` e preencha.
4. Rode:
   ```bash
   npm install
   node --env-file=.env src/server.js
   ```
5. Abra http://localhost:3000 e entre no painel em http://localhost:3000/admin com o e-mail e a senha do `.env`.

As tabelas do banco são criadas sozinhas quando o portal liga.

## Colocar no Railway

### 1. Subir o código para o GitHub
1. Crie um repositório novo no GitHub (pode ser privado), por exemplo `mosaico-portal`.
2. Na pasta do projeto:
   ```bash
   git init
   git add .
   git commit -m "Portal Mosaico+"
   git branch -M main
   git remote add origin https://github.com/SEU-USUARIO/mosaico-portal.git
   git push -u origin main
   ```
   O `.gitignore` já deixa de fora `node_modules`, `uploads` e o `.env` (as senhas nunca vão para o GitHub).

### 2. Criar o projeto no Railway
1. Entre em [railway.com](https://railway.com) com a sua conta do GitHub.
2. **New Project → Deploy from GitHub repo** e escolha o `mosaico-portal`.
3. O Railway reconhece o Node.js sozinho. O arquivo `railway.json` já define o comando de início e a verificação de saúde (`/healthz`).

### 3. Adicionar o banco de dados
1. Dentro do projeto, clique em **+ Create → Database → Add PostgreSQL**.
2. Pronto: o Railway cria o banco. Vamos ligá-lo ao portal no próximo passo.

### 4. Criar o volume para as fotos e vídeos
Sem isso, as fotos somem a cada atualização do site.
1. Clique no serviço do portal (não no do banco) → **Settings → Volumes → + New Volume** (ou clique com o botão direito no serviço → **Attach volume**).
2. Em **Mount path**, escreva `/data`.

### 5. Configurar as variáveis
No serviço do portal → **Variables → + New Variable**, adicione:

| Variável | Valor |
|---|---|
| `DATABASE_URL` | `${{Postgres.DATABASE_URL}}` (o Railway completa sozinho; se o banco tiver outro nome, use o nome dele no lugar de `Postgres`) |
| `SESSION_SECRET` | uma frase longa e aleatória (pode gerar em https://www.random.org/strings ou com `openssl rand -hex 32`) |
| `ADMIN_NAME` | o nome que vai aparecer como autor, por exemplo `Equipe Mosaico` |
| `ADMIN_EMAIL` | o e-mail de quem vai administrar |
| `ADMIN_PASSWORD` | uma senha forte, com 8 ou mais caracteres |
| `UPLOAD_DIR` | `/data/uploads` |
| `NODE_ENV` | `production` |

Depois de salvar, o Railway refaz o deploy sozinho. O administrador é criado na primeira vez que o portal liga. Depois disso, troque a senha pelo painel (clicando no seu nome) e, se quiser, apague a variável `ADMIN_PASSWORD`.

### 6. Gerar o endereço do site
1. No serviço do portal → **Settings → Networking → Generate Domain**.
2. O Railway dá um endereço como `mosaico-portal-production.up.railway.app`.
3. Para usar um domínio próprio (ex.: `mosaicomais.com.br`), use **+ Custom Domain** no mesmo lugar e siga as instruções de DNS.

### 7. Primeiro acesso
1. Abra `https://SEU-ENDERECO/admin` e entre com `ADMIN_EMAIL` e `ADMIN_PASSWORD`.
2. Em **Redes e textos**, cole os links das redes sociais.
3. Em **Nova matéria**, publique a primeira reportagem e marque "Reportagem de capa".
4. Em **Usuários**, cadastre quem mais do grupo vai publicar.

### Atualizar o site depois
Cada `git push` para o GitHub faz o Railway publicar a versão nova sozinho. O banco e as fotos do volume continuam lá.

## Hospedar numa VPS (Hostinger ou outra) com domínio próprio

A pasta `deploy/` tem tudo pronto para uma VPS com **Ubuntu 22.04 ou 24.04**:
- `instalar-vps.sh`: instala o que faltar (Node.js 20, PostgreSQL, PM2, Nginx, Certbot), cria o banco, liga o portal na porta 3100 e ativa o HTTPS grátis. Pode rodar numa VPS que já tem outros sites: ele não mexe nos sites existentes do Nginx.
- `atualizar.sh`: publica a versão mais nova do GitHub.
- `ecosystem.config.js` e `nginx-mosaico.conf`: configurações usadas pelo instalador.

### 1. Apontar o domínio para a VPS
No hPanel da Hostinger, em **Domínios → mosaico-plus.com → DNS / Nameservers**, deixe estes registros (apague outros registros `A` de `@` e `www`):

| Tipo | Nome | Aponta para |
|---|---|---|
| A | @ | IP da sua VPS |
| A | www | IP da sua VPS |

O IP aparece em **VPS → Gerenciar**. A mudança costuma valer em minutos, mas pode levar algumas horas.

### 2. Instalar
Acesse a VPS pelo Terminal (`ssh root@IP-DA-VPS`) e rode:
```bash
git clone https://github.com/matheusperin161/portal-de-noticias.git /var/www/mosaico
bash /var/www/mosaico/deploy/instalar-vps.sh
```
O script pergunta o e-mail e a senha do administrador e o e-mail para o certificado HTTPS. No fim, o site fica em `https://mosaico-plus.com` e o painel em `https://mosaico-plus.com/admin`.

Se o repositório for privado, o `git clone` vai pedir usuário e um token do GitHub (Settings → Developer settings → Personal access tokens).

### 3. Atualizar depois de cada `git push`
```bash
bash /var/www/mosaico/deploy/atualizar.sh
```

### Onde ficam as coisas na VPS
- Código: `/var/www/mosaico` (configurações em `.env`)
- Fotos e vídeos: `/var/www/mosaico-uploads`
- Ver o que está acontecendo: `pm2 logs mosaico`
- Reiniciar: `pm2 restart mosaico`
- Cópia de segurança do banco: `sudo -u postgres pg_dump mosaico > mosaico-backup.sql`

## Aparecer no Google

O portal já entrega ao Google tudo o que ele precisa:
- `https://mosaico-plus.com/sitemap.xml` com a capa, as editorias e todas as matérias publicadas (atualiza sozinho);
- `https://mosaico-plus.com/robots.txt` liberando o site e escondendo o painel e a busca;
- título, descrição, imagem de compartilhamento e dados estruturados de notícia (`NewsArticle`) em cada matéria;
- ícones do site para aparecer ao lado do resultado.

Para cadastrar no Google Search Console (passo a passo completo):
1. Acesse https://search.google.com/search-console e entre com a conta Google do projeto.
2. **Adicionar propriedade → Domínio**, digite `mosaico-plus.com`.
3. O Google mostra um registro **TXT**. No hPanel da Hostinger: **Domínios → mosaico-plus.com → DNS / Nameservers**, adicione um registro **TXT**, nome `@`, com o valor que o Google deu.
4. Volte ao Search Console e clique em **Verificar** (pode levar alguns minutos).
5. Em **Sitemaps**, envie `sitemap.xml`.
6. Em **Inspeção de URL**, cole o endereço da capa e de cada matéria nova e clique em **Solicitar indexação**.

Se preferir o método "Arquivo HTML" (como no ConnectTruck), coloque no `.env` da VPS `GOOGLE_VERIFICATION_FILE=googleXXXXXXXX.html` (o nome do arquivo que o Google der) e reinicie com `pm2 restart mosaico`. Para o método "Tag HTML", use `GOOGLE_SITE_VERIFICATION=código`.

## Se algo der errado
- **Deploy falha com "Faltou a variável DATABASE_URL"**: confira o passo 5 e se o banco foi criado no mesmo projeto.
- **"Faltou a variável SESSION_SECRET"**: adicione essa variável.
- **As fotos sumiram depois de atualizar**: o volume não foi criado em `/data` ou o `UPLOAD_DIR` não é `/data/uploads`.
- **Não consigo entrar**: o administrador só é criado quando o banco está vazio. Se errou o e-mail na primeira vez, apague o banco e crie de novo, ou peça ajuda para trocar direto na tabela `users`.
- **Logs**: no Railway, clique no serviço → **Deployments → View logs**.

## Estrutura
```
src/server.js          servidor, segurança e sessões
src/db.js              tabelas e primeiro administrador
src/routes/public.js   páginas do site
src/routes/admin.js    painel, login, uploads, redes e usuários
src/editorias.js       as seis editorias e seus ícones
views/                 páginas (EJS)
public/css             visual do site e do painel
public/js              animações e interações
```
