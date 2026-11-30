// Tudo o que ajuda o Google a encontrar e mostrar bem o portal:
// robots.txt, sitemap.xml, manifesto do app, verificação do Search Console e dados estruturados.
const express = require('express');
const { pool } = require('./db');
const { EDITORIAS } = require('./editorias');

const PROD = process.env.NODE_ENV === 'production' || !!process.env.RAILWAY_ENVIRONMENT;

// Endereço oficial do site (sem barra no fim). Na VPS: https://mosaico-plus.com
function siteUrl(req) {
  if (process.env.SITE_URL) return process.env.SITE_URL.replace(/\/+$/, '');
  if (PROD) return 'https://mosaico-plus.com';
  return req.protocol + '://' + req.get('host');
}

// JSON seguro para ir dentro de <script type="application/ld+json">.
const ld = obj => JSON.stringify(obj).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026');

const xmlEsc = s => String(s).replace(/[<>&'"]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' }[c]));

const router = express.Router();

router.get('/robots.txt', (req, res) => {
  const base = siteUrl(req);
  res.type('text/plain').send([
    'User-agent: *',
    'Allow: /',
    'Disallow: /admin',
    'Disallow: /busca',
    'Disallow: /mais',
    'Disallow: /*?antes=',
    '',
    'Sitemap: ' + base + '/sitemap.xml',
    ''
  ].join('\n'));
});

router.get('/sitemap.xml', async (req, res, next) => {
  try {
    const base = siteUrl(req);
    const { rows } = await pool.query(
      `SELECT slug, cover, title, updated_at, published_at FROM posts WHERE published = true ORDER BY published_at DESC LIMIT 5000`);
    const last = rows[0] ? new Date(rows[0].updated_at).toISOString() : new Date().toISOString();
    const urls = [
      { loc: base + '/', lastmod: last, priority: '1.0', changefreq: 'daily' },
      ...EDITORIAS.map(e => ({ loc: base + '/editoria/' + e.slug, lastmod: last, priority: '0.8', changefreq: 'daily' })),
      { loc: base + '/sobre', priority: '0.5', changefreq: 'monthly' },
      ...rows.map(p => ({
        loc: base + '/materia/' + p.slug,
        lastmod: new Date(p.updated_at || p.published_at).toISOString(),
        priority: '0.9',
        image: p.cover ? { loc: base + '/uploads/' + p.cover, title: p.title } : null
      }))
    ];
    const xml = '<?xml version="1.0" encoding="UTF-8"?>\n' +
      '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">\n' +
      urls.map(u => '  <url><loc>' + xmlEsc(u.loc) + '</loc>' +
        (u.lastmod ? '<lastmod>' + u.lastmod + '</lastmod>' : '') +
        (u.changefreq ? '<changefreq>' + u.changefreq + '</changefreq>' : '') +
        '<priority>' + u.priority + '</priority>' +
        (u.image ? '<image:image><image:loc>' + xmlEsc(u.image.loc) + '</image:loc></image:image>' : '') +
        '</url>').join('\n') +
      '\n</urlset>\n';
    res.type('application/xml').set('Cache-Control', 'public, max-age=900').send(xml);
  } catch (e) { next(e); }
});

// Ícone do site na raiz: é onde o Google e os navegadores procuram primeiro.
router.get('/favicon.ico', (req, res) => {
  res.set('Cache-Control', 'public, max-age=604800').sendFile(require('path').join(__dirname, '..', 'public', 'img', 'favicon.ico'));
});

router.get('/manifest.webmanifest', (req, res) => {
  res.type('application/manifest+json').send(JSON.stringify({
    name: 'Mosaico+ · Portal de jornalismo especializado',
    short_name: 'Mosaico+',
    lang: 'pt-BR',
    start_url: '/',
    display: 'standalone',
    background_color: '#FBF7F2',
    theme_color: '#7B1E2E',
    icons: [
      { src: '/static/img/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/static/img/icon-512.png', sizes: '512x512', type: 'image/png' }
    ]
  }));
});

// Verificação do Google Search Console pelo método "Arquivo HTML", como no ConnectTruck:
// coloque GOOGLE_VERIFICATION_FILE=googleXXXXXXXX.html no .env da VPS.
router.get(/^\/(google[0-9a-f]{8,32}\.html)$/, (req, res, next) => {
  const file = process.env.GOOGLE_VERIFICATION_FILE;
  if (!file || file !== req.params[0]) return next();
  res.type('text/html').send('google-site-verification: ' + file);
});

// Dados comuns a todas as páginas: endereço canônico, imagem de compartilhamento e "quem somos" para o Google.
function seoLocals(req, res, next) {
  const base = siteUrl(req);
  res.locals.siteUrl = base;
  res.locals.canonical = base + req.path.replace(/\/+$/, '') || base + '/';
  if (req.path === '/') res.locals.canonical = base + '/';
  res.locals.ogImage = base + '/static/img/og-mosaico.jpg';
  res.locals.googleVerification = process.env.GOOGLE_SITE_VERIFICATION || '';
  res.locals.ld = ld;
  res.locals.orgLd = {
    '@type': 'NewsMediaOrganization',
    '@id': base + '/#organizacao',
    name: 'Mosaico+',
    alternateName: ['Mosaico Plus', 'Mosaico Mais'],
    url: base + '/',
    logo: { '@type': 'ImageObject', url: base + '/static/img/icon-512.png', width: 512, height: 512 },
    description: 'Portal de jornalismo especializado em meio ambiente, rural, esporte, política, moda e cultura.',
    sameAs: (res.locals.socials || []).map(s => s.url)
  };
  next();
}

module.exports = { router, seoLocals, siteUrl };
