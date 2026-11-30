const express = require('express');
const { pool } = require('../db');
const { bySlug } = require('../editorias');
const { renderBody, readingTime, parseCredits } = require('../helpers');
const { fromUrl, embedHtml } = require('../embeds');

const router = express.Router();
const PAGE = 20;

// Paginação por "marcador" (data + número da última matéria mostrada): rápida mesmo com milhares de matérias,
// e não repete nem pula matérias quando uma nova é publicada no meio do caminho.
function parseCursor(raw) {
  const m = String(raw || '').match(/^(\d{4}-\d{2}-\d{2}T[\d:.]+Z)_(\d{1,9})$/);
  if (!m || isNaN(Date.parse(m[1]))) return null;
  return { ts: m[1], id: Number(m[2]) };
}
const makeCursor = p => new Date(p.published_at).toISOString() + '_' + p.id;

async function listPage({ editoria, q, before }) {
  const where = [], args = [];
  if (editoria) { args.push(editoria); where.push(`p.editoria = $${args.length}`); }
  if (q) { args.push('%' + q.replace(/[\\%_]/g, c => '\\' + c) + '%'); where.push(`(p.title ILIKE $${args.length} OR p.summary ILIKE $${args.length} OR p.body ILIKE $${args.length})`); }
  if (before) { args.push(before.ts, before.id); where.push(`(p.published_at, p.id) < ($${args.length - 1}::timestamptz, $${args.length})`); }
  const sql = `${LIST}${where.length ? ' AND ' + where.join(' AND ') : ''} ORDER BY p.published_at DESC, p.id DESC LIMIT ${PAGE + 1}`;
  const { rows } = await pool.query(sql, args);
  const more = rows.length > PAGE;
  const posts = rows.slice(0, PAGE);
  return { posts, next: more ? makeCursor(posts[posts.length - 1]) : null };
}
const LIST = `SELECT p.id, p.slug, p.title, p.summary, p.editoria, p.format, p.cover, p.featured, p.published_at,
              COALESCE(NULLIF(p.author_name, ''), u.name, 'Equipe Mosaico+') AS author,
              GREATEST(1, ROUND(COALESCE(array_length(regexp_split_to_array(trim(p.body), '\\s+'), 1), 0) / 200.0))::int AS minutes
              FROM posts p LEFT JOIN users u ON u.id = p.author_id WHERE p.published = true`;

const ROTATE_MS = 5 * 60 * 60 * 1000;

router.get('/', async (req, res, next) => {
  try {
    // Reportagem de capa: as matérias publicadas (de preferência as com foto) se revezam a cada 5 horas.
    let { rows: pool5 } = await pool.query(`${LIST} AND p.cover IS NOT NULL ORDER BY p.published_at DESC LIMIT 12`);
    if (!pool5.length) pool5 = (await pool.query(`${LIST} ORDER BY p.published_at DESC LIMIT 12`)).rows;
    const lead = pool5.length ? pool5[Math.floor(Date.now() / ROTATE_MS) % pool5.length] : null;
    // A matéria da capa também aparece na lista de baixo (20 por vez).
    const { posts: latest, next: nextCursor } = await listPage({ before: parseCursor(req.query.antes) });
    const { rows: counts } = await pool.query('SELECT editoria, COUNT(*)::int AS n FROM posts WHERE published = true GROUP BY editoria');
    const count = Object.fromEntries(counts.map(c => [c.editoria, c.n]));
    const total = counts.reduce((a, c) => a + c.n, 0);
    res.render('home', {
      nextCursor, total, paged: !!req.query.antes, noindex: !!req.query.antes,
      title: 'Mosaico+ (Mosaico Plus) · Portal de jornalismo especializado',
      description: 'Mosaico Plus: notícias e reportagens aprofundadas de meio ambiente, rural, esporte, política, moda e cultura no Oeste catarinense. Jornalismo especializado e de interesse público.',
      lead, latest, count
    });
  } catch (e) { next(e); }
});

router.get('/editoria/:slug', async (req, res, next) => {
  const ed = bySlug(req.params.slug);
  if (!ed) return next();
  try {
    const { posts, next: nextCursor } = await listPage({ editoria: ed.slug, before: parseCursor(req.query.antes) });
    res.render('editoria', {
      nextCursor, noindex: !!req.query.antes,
      title: `${ed.name}: notícias e reportagens · Mosaico+`,
      description: `${ed.name} no Mosaico+: ${ed.desc}`.slice(0, 300),
      ed, posts,
      jsonld: [{ '@type': 'CollectionPage', name: ed.name + ' · Mosaico+', url: res.locals.siteUrl + '/editoria/' + ed.slug, isPartOf: { '@id': res.locals.siteUrl + '/#site' } }]
    });
  } catch (e) { next(e); }
});

router.get('/materia/:slug', async (req, res, next) => {
  try {
    const { rows } = await pool.query(
      `SELECT p.*, COALESCE(NULLIF(p.author_name, ''), u.name, 'Equipe Mosaico+') AS author FROM posts p LEFT JOIN users u ON u.id = p.author_id WHERE p.slug = $1`, [req.params.slug]);
    const post = rows[0];
    if (!post || (!post.published && !req.session.user)) return next();
    const { rows: media } = await pool.query('SELECT * FROM media WHERE post_id = $1 ORDER BY position, id', [post.id]);
    const { rows: related } = await pool.query(`${LIST} AND p.editoria = $1 AND p.id <> $2 ORDER BY p.published_at DESC LIMIT 3`, [post.editoria, post.id]);
    const base = res.locals.siteUrl;
    const url = base + '/materia/' + post.slug;
    const ed = bySlug(post.editoria);
    const images = [post.cover, ...media.filter(m => m.kind === 'image').map(m => m.filename)].filter(Boolean).slice(0, 5).map(f => base + '/uploads/' + f);
    const desc = post.summary || String(post.body || '').replace(/!\[[^\]]*\]\([^)]*\)|[#>*_\[\]()`~:-]|https?:\/\/\S+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 160);
    res.render('materia', {
      title: `${post.title} · Mosaico+`,
      shareTitle: post.title,
      description: desc,
      noindex: !post.published,
      ogType: 'article',
      pageImage: images[0] || null,
      articleMeta: { published: new Date(post.published_at).toISOString(), modified: new Date(post.updated_at || post.published_at).toISOString(), section: ed ? ed.name : '' },
      jsonld: [{
        '@type': 'NewsArticle',
        '@id': url + '#materia',
        mainEntityOfPage: url,
        headline: post.title.slice(0, 110),
        description: desc,
        image: images.length ? images : [res.locals.ogImage],
        datePublished: new Date(post.published_at).toISOString(),
        dateModified: new Date(post.updated_at || post.published_at).toISOString(),
        articleSection: ed ? ed.name : undefined,
        inLanguage: 'pt-BR',
        author: [{ '@type': 'Person', name: post.author }],
        publisher: { '@id': base + '/#organizacao' }
      }, {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Mosaico+', item: base + '/' },
          { '@type': 'ListItem', position: 2, name: ed ? ed.name : 'Matérias', item: base + '/editoria/' + post.editoria },
          { '@type': 'ListItem', position: 3, name: post.title, item: url }
        ]
      }],
      post, ed: bySlug(post.editoria),
      bodyHtml: renderBody(post.body),
      embed: post.video_url && fromUrl(post.video_url) ? embedHtml(fromUrl(post.video_url)) : null,
      images: media.filter(m => m.kind === 'image'),
      videos: media.filter(m => m.kind === 'video'),
      minutes: readingTime(post.body),
      credits: parseCredits(post.credits),
      related
    });
  } catch (e) { next(e); }
});

router.get('/busca', async (req, res, next) => {
  const q = String(req.query.q || '').trim().slice(0, 100);
  try {
    let posts = [], nextCursor = null;
    if (q) ({ posts, next: nextCursor } = await listPage({ q, before: parseCursor(req.query.antes) }));
    res.render('busca', { title: 'Busca · Mosaico+', q, posts, nextCursor, noindex: true });
  } catch (e) { next(e); }
});

// Próxima leva de matérias, sem recarregar a página (botão "Carregar mais" e abas da capa).
router.get('/mais', async (req, res, next) => {
  try {
    const ed = req.query.ed && bySlug(String(req.query.ed)) ? String(req.query.ed) : null;
    const q = String(req.query.q || '').trim().slice(0, 100) || null;
    const { posts, next: cursor } = await listPage({ editoria: ed, q, before: parseCursor(req.query.antes) });
    req.app.render('partials/cards', { ...res.locals, posts }, (err, html) => {
      if (err) return next(err);
      res.set('Cache-Control', 'no-store').set('X-Robots-Tag', 'noindex').json({ html, next: cursor, count: posts.length });
    });
  } catch (e) { next(e); }
});

router.get('/sobre', (req, res) => res.render('sobre', { title: 'Sobre nós · Mosaico+', description: 'Conheça o Mosaico+ (Mosaico Plus), portal de jornalismo especializado criado por estudantes de Jornalismo da Unochapecó, em Chapecó (SC).' }));

module.exports = router;
