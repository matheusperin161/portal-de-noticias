const path = require('path');
const fs = require('fs');

// Na VPS as configurações ficam no arquivo .env da raiz do projeto (no Railway elas vêm do painel).
const ENV_FILE = path.join(__dirname, '..', '.env');
if (fs.existsSync(ENV_FILE) && typeof process.loadEnvFile === 'function') process.loadEnvFile(ENV_FILE);
const express = require('express');
const session = require('express-session');
const PgSession = require('connect-pg-simple')(session);
const helmet = require('helmet');

const { pool, migrate, getSettings } = require('./db');
const { EDITORIAS, icon } = require('./editorias');
const { NETWORKS, socialIcon } = require('./social');
const { fmtDate, initials } = require('./helpers');

const app = express();
// Muda a cada reinício: o navegador baixa o CSS e o JS novos depois de uma atualização.
const ASSET_V = Date.now().toString(36);
const PORT = process.env.PORT || 3000;
// Na VPS o portal escuta só dentro do servidor (HOST=127.0.0.1); quem fala com a internet é o Nginx.
const HOST = process.env.HOST || '0.0.0.0';
const PROD = process.env.NODE_ENV === 'production' || !!process.env.RAILWAY_ENVIRONMENT;
const UPLOAD_DIR = path.resolve(process.env.UPLOAD_DIR || path.join(__dirname, '..', 'uploads'));
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

if (!process.env.SESSION_SECRET && PROD) {
  console.error('Faltou a variável SESSION_SECRET.');
  process.exit(1);
}

app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, '..', 'views'));
app.set('trust proxy', 1);
app.disable('x-powered-by');

app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'"],
      styleSrc: ["'self'", 'https://fonts.googleapis.com'],
      fontSrc: ["'self'", 'https://fonts.gstatic.com'],
      imgSrc: ["'self'", 'data:', 'blob:'],
      mediaSrc: ["'self'", 'blob:'],
      frameSrc: require('./embeds').HOSTS.map(h => 'https://' + h),
      formAction: ["'self'"],
      upgradeInsecureRequests: PROD ? [] : null
    }
  },
  crossOriginEmbedderPolicy: false,
  referrerPolicy: { policy: 'strict-origin-when-cross-origin' }
}));
app.use((req, res, next) => {
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=(), usb=()');
  next();
});

app.use(express.urlencoded({ extended: false, limit: '2mb' }));
app.use(express.json({ limit: '1mb' }));
app.use('/static', express.static(path.join(__dirname, '..', 'public'), { maxAge: PROD ? '7d' : 0 }));
app.use('/uploads', express.static(UPLOAD_DIR, {
  maxAge: '30d', dotfiles: 'deny', index: false, redirect: false,
  setHeaders: res => res.setHeader('Content-Security-Policy', "default-src 'none'; img-src 'self'; media-src 'self'; style-src 'unsafe-inline'")
}));

app.use(session({
  store: new PgSession({ pool, createTableIfMissing: true }),
  secret: process.env.SESSION_SECRET || 'troque-este-segredo-em-desenvolvimento',
  name: 'mosaico.sid',
  resave: false,
  saveUninitialized: false,
  rolling: true,
  cookie: { httpOnly: true, sameSite: 'lax', secure: PROD, maxAge: 1000 * 60 * 60 * 24 * 7 }
}));

// Dados que todas as páginas usam: editorias, redes sociais, usuário logado.
app.use(async (req, res, next) => {
  try {
    res.locals.settings = await getSettings();
  } catch (e) { return next(e); }
  res.locals.EDITORIAS = EDITORIAS;
  // Só as redes que têm link cadastrado aparecem no site.
  res.locals.socials = NETWORKS.filter(n => res.locals.settings['social_' + n.key])
    .map(n => ({ ...n, url: res.locals.settings['social_' + n.key] }));
  res.locals.socialIcon = socialIcon;
  res.locals.icon = icon;
  res.locals.fmtDate = fmtDate;
  res.locals.initials = initials;
  res.locals.assetV = ASSET_V;
  res.locals.user = req.session.user || null;
  res.locals.path = req.path;
  res.locals.flash = req.session.flash || null;
  delete req.session.flash;
  next();
});

app.get('/healthz', (req, res) => res.type('text').send('ok'));
const seo = require('./seo');
app.use(seo.seoLocals);
app.use('/', seo.router);
app.use('/admin', require('./routes/admin')(UPLOAD_DIR));
app.use('/', require('./routes/public'));

app.use((req, res) => res.status(404).render('404', { title: 'Página não encontrada', noindex: true }));
app.use((err, req, res, next) => {
  console.error(err);
  if (err.code === 'LIMIT_FILE_SIZE') return res.status(413).send('Arquivo grande demais. Fotos até 10 MB e vídeos até 200 MB.');
  if (err.name === 'MulterError') return res.status(400).send('Envio inválido. Confira os arquivos e tente de novo.');
  if (err.type === 'entity.too.large') return res.status(413).send('Conteúdo grande demais.');
  res.status(500).send('Algo deu errado. Tente de novo em instantes.');
});

migrate()
  .then(() => app.listen(PORT, HOST, () => console.log(`Mosaico+ no ar em ${HOST}:${PORT}`)))
  .catch(err => { console.error('Erro ao preparar o banco:', err); process.exit(1); });
