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
const { csrf, fmtDate, initials } = require('./helpers');

const app = express();
const PORT = process.env.PORT || 3000;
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
      frameSrc: ['https://www.youtube-nocookie.com', 'https://player.vimeo.com'],
      formAction: ["'self'"],
      upgradeInsecureRequests: PROD ? [] : null
    }
  },
  crossOriginEmbedderPolicy: false
}));

app.use(express.urlencoded({ extended: false, limit: '2mb' }));
app.use(express.json({ limit: '1mb' }));
app.use('/static', express.static(path.join(__dirname, '..', 'public'), { maxAge: PROD ? '7d' : 0 }));
app.use('/uploads', express.static(UPLOAD_DIR, { maxAge: '30d' }));

app.use(session({
  store: new PgSession({ pool, createTableIfMissing: true }),
  secret: process.env.SESSION_SECRET || 'troque-este-segredo-em-desenvolvimento',
  name: 'mosaico.sid',
  resave: false,
  saveUninitialized: false,
  cookie: { httpOnly: true, sameSite: 'lax', secure: PROD, maxAge: 1000 * 60 * 60 * 24 * 7 }
}));
app.use(csrf);

// Dados que todas as páginas usam: editorias, redes sociais, usuário logado.
app.use(async (req, res, next) => {
  try {
    res.locals.settings = await getSettings();
  } catch (e) { return next(e); }
  res.locals.EDITORIAS = EDITORIAS;
  res.locals.icon = icon;
  res.locals.fmtDate = fmtDate;
  res.locals.initials = initials;
  res.locals.user = req.session.user || null;
  res.locals.path = req.path;
  res.locals.flash = req.session.flash || null;
  delete req.session.flash;
  next();
});

app.get('/healthz', (req, res) => res.type('text').send('ok'));
app.use('/admin', require('./routes/admin')(UPLOAD_DIR));
app.use('/', require('./routes/public'));

app.use((req, res) => res.status(404).render('404', { title: 'Página não encontrada' }));
app.use((err, req, res, next) => {
  console.error(err);
  if (err.code === 'LIMIT_FILE_SIZE') return res.status(413).send('Arquivo grande demais. Fotos até 10 MB e vídeos até 200 MB.');
  res.status(500).send('Algo deu errado. Tente de novo em instantes.');
});

migrate()
  .then(() => app.listen(PORT, () => console.log(`Mosaico+ no ar na porta ${PORT}`)))
  .catch(err => { console.error('Erro ao preparar o banco:', err); process.exit(1); });
