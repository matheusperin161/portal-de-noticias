const express = require('express');
const { pool } = require('../db');
const { bySlug } = require('../editorias');
const { renderBody, videoEmbed, readingTime } = require('../helpers');

const router = express.Router();
const LIST = `SELECT id, slug, title, summary, editoria, format, cover, featured, published_at
              FROM posts WHERE published = true`;

router.get('/', async (req, res, next) => {
  try {
    const { rows: featured } = await pool.query(`${LIST} AND featured = true ORDER BY published_at DESC LIMIT 1`);
    const lead = featured[0] || (await pool.query(`${LIST} ORDER BY published_at DESC LIMIT 1`)).rows[0] || null;
    const { rows: latest } = await pool.query(`${LIST} AND id <> $1 ORDER BY published_at DESC LIMIT 9`, [lead ? lead.id : 0]);
    const { rows: counts } = await pool.query('SELECT editoria, COUNT(*)::int AS n FROM posts WHERE published = true GROUP BY editoria');
    const count = Object.fromEntries(counts.map(c => [c.editoria, c.n]));
    res.render('home', { title: 'Mosaico+ · Portal de jornalismo especializado', lead, latest, count });
  } catch (e) { next(e); }
});

router.get('/editoria/:slug', async (req, res, next) => {
  const ed = bySlug(req.params.slug);
  if (!ed) return next();
  try {
    const { rows: posts } = await pool.query(`${LIST} AND editoria = $1 ORDER BY published_at DESC LIMIT 60`, [ed.slug]);
    res.render('editoria', { title: `${ed.name} · Mosaico+`, ed, posts });
  } catch (e) { next(e); }
});

router.get('/materia/:slug', async (req, res, next) => {
  try {
    const { rows } = await pool.query(
      `SELECT p.*, u.name AS author FROM posts p LEFT JOIN users u ON u.id = p.author_id WHERE p.slug = $1`, [req.params.slug]);
    const post = rows[0];
    if (!post || (!post.published && !req.session.user)) return next();
    const { rows: media } = await pool.query('SELECT * FROM media WHERE post_id = $1 ORDER BY position, id', [post.id]);
    const { rows: related } = await pool.query(`${LIST} AND editoria = $1 AND id <> $2 ORDER BY published_at DESC LIMIT 3`, [post.editoria, post.id]);
    res.render('materia', {
      title: `${post.title} · Mosaico+`,
      description: post.summary,
      post, ed: bySlug(post.editoria),
      bodyHtml: renderBody(post.body),
      embed: videoEmbed(post.video_url),
      images: media.filter(m => m.kind === 'image'),
      videos: media.filter(m => m.kind === 'video'),
      minutes: readingTime(post.body),
      related
    });
  } catch (e) { next(e); }
});

router.get('/busca', async (req, res, next) => {
  const q = String(req.query.q || '').trim().slice(0, 100);
  try {
    let posts = [];
    if (q) {
      ({ rows: posts } = await pool.query(
        `${LIST} AND (title ILIKE $1 OR summary ILIKE $1 OR body ILIKE $1) ORDER BY published_at DESC LIMIT 40`, ['%' + q + '%']));
    }
    res.render('busca', { title: 'Busca · Mosaico+', q, posts });
  } catch (e) { next(e); }
});

router.get('/sobre', (req, res) => res.render('sobre', { title: 'Sobre nós · Mosaico+' }));

module.exports = router;
