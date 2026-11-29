const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const express = require('express');
const multer = require('multer');
const bcrypt = require('bcryptjs');
const rateLimit = require('express-rate-limit');

const { pool, SOCIAL_KEYS } = require('../db');
const { EDITORIAS, bySlug } = require('../editorias');
const { renderBody, slugify, csrf, checkCsrf, requireLogin, requireAdmin, safeNext, fileKind, cleanUrl, inlineFiles } = require('../helpers');

const IMAGE_TYPES = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp', 'image/gif': '.gif' };
const VIDEO_TYPES = { 'video/mp4': '.mp4', 'video/webm': '.webm', 'video/quicktime': '.mov' };
const MAX_IMAGE = 10 * 1024 * 1024;
const MAX_PASSWORD = 128;
// Hash usado para gastar o mesmo tempo quando o e-mail não existe (não revela quais e-mails têm conta).
const DUMMY_HASH = bcrypt.hashSync('mosaico-senha-que-nao-existe', 12);

module.exports = function adminRouter(UPLOAD_DIR) {
  const router = express.Router();
  router.use(csrf);

  // Números de matéria/usuário inválidos voltam para o painel em vez de gerar erro no banco.
  router.param('id', (req, res, next, id) => {
    if (!/^\d{1,9}$/.test(id)) return res.redirect('/admin');
    next();
  });

  const upload = multer({
    storage: multer.diskStorage({
      destination: UPLOAD_DIR,
      filename: (req, file, cb) => {
        const ext = IMAGE_TYPES[file.mimetype] || VIDEO_TYPES[file.mimetype] || '';
        cb(null, Date.now().toString(36) + '-' + crypto.randomBytes(6).toString('hex') + ext);
      }
    }),
    limits: { fileSize: 200 * 1024 * 1024, files: 30, fields: 400, fieldSize: 200 * 1024, parts: 450 },
    fileFilter: (req, file, cb) => {
      const isVideoField = file.fieldname === 'videos';
      const ok = isVideoField ? VIDEO_TYPES[file.mimetype] : IMAGE_TYPES[file.mimetype];
      cb(null, !!ok);
    }
  }).fields([{ name: 'cover', maxCount: 1 }, { name: 'images', maxCount: 20 }, { name: 'videos', maxCount: 5 }]);

  const removeFile = name => {
    const base = path.basename(String(name || ''));
    if (!base || base.startsWith('.') || !/^[\w.-]+$/.test(base)) return;
    fs.unlink(path.join(UPLOAD_DIR, base), () => {});
  };

  // Apaga uma foto do meio do texto só se nenhuma outra matéria usar o mesmo arquivo.
  async function removeIfUnused(name) {
    const { rows } = await pool.query(
      `SELECT 1 FROM posts WHERE cover = $1 OR body LIKE '%' || $2 || '%'
       UNION ALL SELECT 1 FROM media WHERE filename = $1 LIMIT 1`, [name, '/uploads/' + name]);
    if (!rows.length) removeFile(name);
  }

  // Depois do envio: descarta arquivos cujo conteúdo real não é foto/vídeo (ex.: página disfarçada de .jpg).
  function verifyUploads(req, res, next) {
    const all = [].concat(...Object.values(req.files || {}), req.file ? [req.file] : []);
    req.discardUploads = () => all.forEach(f => removeFile(f.filename));
    const fake = [];
    for (const f of all) {
      const want = f.fieldname === 'videos' ? 'video' : 'image';
      if (fileKind(f.path) !== want) { fake.push(f.originalname); removeFile(f.filename); f.dropped = true; }
    }
    if (req.files) for (const k of Object.keys(req.files)) req.files[k] = req.files[k].filter(f => !f.dropped);
    if (req.file && req.file.dropped) req.file = null;
    req.fakeUploads = fake;
    next();
  }
  const flash = (req, type, text) => { req.session.flash = { type, text }; };

  // ---------- Entrar e sair ----------
  const loginLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 10, standardHeaders: true, legacyHeaders: false, skipSuccessfulRequests: true,
    message: 'Muitas tentativas de login. Espere 15 minutos e tente de novo.' });
  // Segundo limite, por e-mail: segura quem tenta adivinhar a senha de uma conta trocando de IP.
  const emailLimiter = rateLimit({ windowMs: 60 * 60 * 1000, limit: 20, standardHeaders: false, legacyHeaders: false,
    keyGenerator: req => 'email:' + String(req.body.email || '').trim().toLowerCase().slice(0, 200),
    message: 'Muitas tentativas para este e-mail. Espere 1 hora e tente de novo.' });

  router.get('/entrar', (req, res) => {
    if (req.session.user) return res.redirect('/admin');
    res.render('admin/login', { title: 'Entrar · Mosaico+', error: null, next: safeNext(req.query.next), email: '' });
  });

  router.post('/entrar', loginLimiter, checkCsrf, emailLimiter, async (req, res, next) => {
    const email = String(req.body.email || '').trim().toLowerCase().slice(0, 200);
    const password = String(req.body.password || '').slice(0, MAX_PASSWORD);
    const dest = safeNext(req.body.next);
    try {
      const { rows } = await pool.query('SELECT * FROM users WHERE email = $1', [email]);
      const u = rows[0];
      const ok = await bcrypt.compare(password, u ? u.password_hash : DUMMY_HASH);
      if (!u || !ok) {
        return res.status(401).render('admin/login', { title: 'Entrar · Mosaico+', error: 'E-mail ou senha incorretos.', next: dest, email });
      }
      req.session.regenerate(err => {
        if (err) return next(err);
        req.session.user = { id: u.id, name: u.name, email: u.email, role: u.role, v: u.session_version };
        res.redirect(dest);
      });
    } catch (e) { next(e); }
  });

  router.post('/sair', checkCsrf, (req, res) => req.session.destroy(() => res.redirect('/')));

  router.use(requireLogin(pool));

  // ---------- Painel ----------
  router.get('/', async (req, res, next) => {
    const ed = bySlug(req.query.editoria) ? req.query.editoria : '';
    try {
      const { rows: posts } = await pool.query(
        `SELECT p.id, p.slug, p.title, p.editoria, p.featured, p.published, p.cover, p.published_at,
                (SELECT COUNT(*)::int FROM media m WHERE m.post_id = p.id) AS media_count
         FROM posts p ${ed ? 'WHERE p.editoria = $1' : ''} ORDER BY p.published_at DESC LIMIT 200`, ed ? [ed] : []);
      res.render('admin/dashboard', { title: 'Painel · Mosaico+', posts, filter: ed });
    } catch (e) { next(e); }
  });

  // ---------- Matérias ----------
  const emptyPost = { id: null, title: '', summary: '', body: '', editoria: EDITORIAS[0].slug, format: '', cover: null, video_url: '', featured: false, published: true };

  router.get('/materias/nova', (req, res) => res.render('admin/post-form', { title: 'Nova matéria · Mosaico+', post: emptyPost, media: [], errors: [] }));

  router.get('/materias/:id', async (req, res, next) => {
    try {
      const { rows } = await pool.query('SELECT * FROM posts WHERE id = $1', [req.params.id]);
      if (!rows[0]) return res.redirect('/admin');
      const { rows: media } = await pool.query('SELECT * FROM media WHERE post_id = $1 ORDER BY position, id', [rows[0].id]);
      res.render('admin/post-form', { title: 'Editar matéria · Mosaico+', post: rows[0], media, errors: [] });
    } catch (e) { next(e); }
  });

  function readPost(body) {
    return {
      title: String(body.title || '').replace(/\s+/g, ' ').trim().slice(0, 200),
      summary: String(body.summary || '').trim().slice(0, 400),
      body: String(body.body || '').slice(0, 100000),
      editoria: bySlug(body.editoria) ? body.editoria : '',
      format: String(body.format || '').trim().slice(0, 80),
      video_url: cleanUrl(body.video_url),
      author_name: String(body.author_name || '').trim().slice(0, 120),
      credits: String(body.credits || '').slice(0, 2000),
      featured: body.featured === 'on',
      published: body.published === 'on'
    };
  }

  // Fotos grandes demais são descartadas (o limite geral de 200 MB é para vídeos).
  function oversizeImages(files) {
    const bad = [];
    for (const f of [...(files.cover || []), ...(files.images || [])]) {
      if (f.size > MAX_IMAGE) { bad.push(f.originalname); removeFile(f.filename); f.dropped = true; }
    }
    return bad;
  }

  async function uniqueSlug(title, id) {
    const base = slugify(title);
    let slug = base, i = 2;
    for (;;) {
      const { rows } = await pool.query('SELECT id FROM posts WHERE slug = $1 AND id <> $2', [slug, id || 0]);
      if (!rows.length) return slug;
      slug = `${base}-${i++}`;
    }
  }

  async function saveMedia(client, postId, files, captions) {
    const { rows } = await client.query('SELECT COALESCE(MAX(position), -1) AS p FROM media WHERE post_id = $1', [postId]);
    let pos = rows[0].p + 1;
    for (const f of (files.images || []).filter(f => !f.dropped)) {
      await client.query('INSERT INTO media (post_id, kind, filename, caption, position) VALUES ($1, $2, $3, $4, $5)', [postId, 'image', f.filename, '', pos++]);
    }
    for (const f of files.videos || []) {
      await client.query('INSERT INTO media (post_id, kind, filename, caption, position) VALUES ($1, $2, $3, $4, $5)', [postId, 'video', f.filename, '', pos++]);
    }
  }

  async function savePost(req, res, next, id) {
    const files = req.files || {};
    const data = readPost(req.body);
    const errors = [];
    if (!data.title) errors.push('Escreva o título.');
    if (!data.editoria) errors.push('Escolha a editoria.');
    const bad = oversizeImages(files);
    if (bad.length) errors.push('Estas fotos passam de 10 MB e não foram salvas: ' + bad.join(', ') + '.');
    if (req.fakeUploads && req.fakeUploads.length) errors.push('Estes arquivos não são fotos ou vídeos de verdade e foram descartados: ' + req.fakeUploads.join(', ') + '.');
    if (req.body.video_url && !(data.video_url && require('../embeds').fromUrl(data.video_url))) errors.push('Esse link de vídeo/conteúdo não é de um site aceito para incorporar e não vai aparecer na matéria.');

    if (!data.title || !data.editoria) {
      for (const list of Object.values(files)) list.forEach(f => removeFile(f.filename));
      const { rows: media } = id ? await pool.query('SELECT * FROM media WHERE post_id = $1 ORDER BY position, id', [id]) : { rows: [] };
      return res.status(400).render('admin/post-form', { title: 'Matéria · Mosaico+', post: { ...data, id, cover: req.body.current_cover || null }, media, errors });
    }

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const slug = await uniqueSlug(data.title, id);
      const newCover = (files.cover || []).find(f => !f.dropped);
      let postId = id;
      let oldCover = null;

      if (data.featured) await client.query('UPDATE posts SET featured = false WHERE featured = true AND id <> $1', [id || 0]);

      if (id) {
        const { rows } = await client.query('SELECT cover FROM posts WHERE id = $1', [id]);
        if (!rows[0]) { await client.query('ROLLBACK'); return res.redirect('/admin'); }
        oldCover = rows[0].cover;
        const cover = newCover ? newCover.filename : (req.body.remove_cover === 'on' ? null : oldCover);
        await client.query(
          `UPDATE posts SET slug=$1, title=$2, summary=$3, body=$4, editoria=$5, format=$6, cover=$7, video_url=$8,
             featured=$9, published=$10, author_name=$11, credits=$12, updated_at=now() WHERE id=$13`,
          [slug, data.title, data.summary, data.body, data.editoria, data.format, cover, data.video_url || null, data.featured, data.published, data.author_name, data.credits, id]);
        if (cover !== oldCover) removeFile(oldCover); else oldCover = null;

        // Legendas, exclusões e ordem das fotos e vídeos já enviados.
        const { rows: existing } = await client.query('SELECT id, filename FROM media WHERE post_id = $1', [id]);
        const del = [].concat(req.body.delete_media || []).map(Number);
        for (const m of existing) {
          if (del.includes(m.id)) {
            await client.query('DELETE FROM media WHERE id = $1', [m.id]);
            removeFile(m.filename);
          } else {
            const caption = String(req.body['caption_' + m.id] || '').slice(0, 300);
            const position = parseInt(req.body['position_' + m.id], 10);
            const pos = Number.isFinite(position) ? Math.max(-9999, Math.min(9999, position)) : null;
            await client.query('UPDATE media SET caption = $1, position = COALESCE($2, position) WHERE id = $3', [caption, pos, m.id]);
          }
        }
      } else {
        const { rows } = await client.query(
          `INSERT INTO posts (slug, title, summary, body, editoria, format, cover, video_url, featured, published, author_id, author_name, credits)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) RETURNING id`,
          [slug, data.title, data.summary, data.body, data.editoria, data.format, newCover ? newCover.filename : null, data.video_url || null, data.featured, data.published, req.session.user.id, data.author_name, data.credits]);
        postId = rows[0].id;
      }

      await saveMedia(client, postId, files);
      await client.query('COMMIT');
      flash(req, errors.length ? 'warn' : 'ok', errors.length ? 'Matéria salva. ' + errors.join(' ') : (id ? 'Matéria atualizada.' : 'Matéria publicada.'));
      res.redirect('/admin/materias/' + postId);
    } catch (e) {
      await client.query('ROLLBACK').catch(() => {});
      for (const list of Object.values(files)) list.forEach(f => removeFile(f.filename));
      next(e);
    } finally {
      client.release();
    }
  }

  // Foto enviada para o meio do texto: salva o arquivo e devolve o endereço para o editor.
  const inlineUpload = multer({
    storage: multer.diskStorage({
      destination: UPLOAD_DIR,
      filename: (req, file, cb) => cb(null, Date.now().toString(36) + '-' + crypto.randomBytes(6).toString('hex') + IMAGE_TYPES[file.mimetype])
    }),
    limits: { fileSize: MAX_IMAGE, files: 1 },
    fileFilter: (req, file, cb) => cb(null, !!IMAGE_TYPES[file.mimetype])
  }).single('image');

  router.post('/imagem-no-texto', (req, res, next) => {
    // O token vem no cabeçalho: confere antes de aceitar qualquer arquivo.
    const sent = req.get('x-csrf-token') || '';
    const ok = typeof req.session.csrf === 'string' && sent.length === req.session.csrf.length &&
      crypto.timingSafeEqual(Buffer.from(sent), Buffer.from(req.session.csrf));
    if (!ok) return res.status(403).json({ error: 'Sessão expirada. Recarregue a página.' });
    inlineUpload(req, res, err => {
      if (err) return res.status(400).json({ error: err.code === 'LIMIT_FILE_SIZE' ? 'A foto passa de 10 MB.' : 'Não foi possível enviar a foto.' });
      verifyUploads(req, res, () => {
        if (!req.file) return res.status(400).json({ error: 'Escolha uma foto JPG, PNG, WEBP ou GIF.' });
        res.json({ url: '/uploads/' + req.file.filename });
      });
    });
  });

  // Pré-visualização do texto no editor, com a mesma limpeza de segurança da página pública.
  router.post('/previa', express.json({ limit: '300kb' }), checkCsrf, (req, res) => {
    res.json({ html: renderBody(String((req.body && req.body.body) || '').slice(0, 100000)) });
  });

  router.post('/materias', upload, verifyUploads, checkCsrf, (req, res, next) => savePost(req, res, next, null).catch(next));
  router.post('/materias/:id', upload, verifyUploads, checkCsrf, (req, res, next) => savePost(req, res, next, parseInt(req.params.id, 10)).catch(next));

  router.post('/materias/:id/excluir', checkCsrf, async (req, res, next) => {
    try {
      const { rows: media } = await pool.query('SELECT filename FROM media WHERE post_id = $1', [req.params.id]);
      const { rows } = await pool.query('DELETE FROM posts WHERE id = $1 RETURNING cover, body', [req.params.id]);
      if (rows[0]) {
        removeFile(rows[0].cover);
        media.forEach(m => removeFile(m.filename));
        for (const f of new Set(inlineFiles(rows[0].body))) await removeIfUnused(f);
      }
      flash(req, 'ok', 'Matéria excluída.');
      res.redirect('/admin');
    } catch (e) { next(e); }
  });

  // ---------- Redes sociais e "Sobre nós" ----------
  router.get('/configuracoes', (req, res) => res.render('admin/settings', { title: 'Redes e textos · Mosaico+', SOCIAL_KEYS, NETWORKS: require('../social').NETWORKS }));

  router.post('/configuracoes', checkCsrf, async (req, res, next) => {
    try {
      for (const k of SOCIAL_KEYS) {
        await pool.query('UPDATE settings SET value = $1 WHERE key = $2', [cleanUrl(String(req.body['social_' + k] || '')), 'social_' + k]);
      }
      await pool.query("UPDATE settings SET value = $1 WHERE key = 'about'", [String(req.body.about || '').slice(0, 5000)]);
      flash(req, 'ok', 'Redes sociais e textos salvos.');
      res.redirect('/admin/configuracoes');
    } catch (e) { next(e); }
  });

  // ---------- Usuários ----------
  router.get('/usuarios', requireAdmin, async (req, res, next) => {
    try {
      const { rows: users } = await pool.query('SELECT id, name, email, role, created_at FROM users ORDER BY created_at');
      res.render('admin/users', { title: 'Usuários · Mosaico+', users, error: null });
    } catch (e) { next(e); }
  });

  router.post('/usuarios', requireAdmin, checkCsrf, async (req, res, next) => {
    const name = String(req.body.name || '').trim().slice(0, 100);
    const email = String(req.body.email || '').trim().toLowerCase();
    const password = String(req.body.password || '');
    const role = req.body.role === 'admin' ? 'admin' : 'editor';
    try {
      if (!name || email.length > 200 || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || password.length < 8 || password.length > MAX_PASSWORD) {
        const { rows: users } = await pool.query('SELECT id, name, email, role, created_at FROM users ORDER BY created_at');
        return res.status(400).render('admin/users', { title: 'Usuários · Mosaico+', users, error: 'Preencha nome, um e-mail válido e uma senha com pelo menos 8 caracteres.' });
      }
      await pool.query('INSERT INTO users (name, email, password_hash, role) VALUES ($1, $2, $3, $4)', [name, email, await bcrypt.hash(password, 12), role]);
      flash(req, 'ok', `${name} agora pode entrar no painel.`);
      res.redirect('/admin/usuarios');
    } catch (e) {
      if (e.code === '23505') { flash(req, 'warn', 'Já existe um usuário com esse e-mail.'); return res.redirect('/admin/usuarios'); }
      next(e);
    }
  });

  router.post('/usuarios/:id/excluir', requireAdmin, checkCsrf, async (req, res, next) => {
    try {
      if (Number(req.params.id) === req.session.user.id) { flash(req, 'warn', 'Você não pode excluir a sua própria conta.'); return res.redirect('/admin/usuarios'); }
      await pool.query('DELETE FROM users WHERE id = $1', [req.params.id]);
      flash(req, 'ok', 'Usuário removido.');
      res.redirect('/admin/usuarios');
    } catch (e) { next(e); }
  });

  router.get('/senha', (req, res) => res.render('admin/password', { title: 'Minha senha · Mosaico+', error: null }));

  router.post('/senha', checkCsrf, async (req, res, next) => {
    try {
      const { rows } = await pool.query('SELECT password_hash FROM users WHERE id = $1', [req.session.user.id]);
      if (!rows[0] || !(await bcrypt.compare(String(req.body.current || ''), rows[0].password_hash))) {
        return res.status(400).render('admin/password', { title: 'Minha senha · Mosaico+', error: 'A senha atual não confere.' });
      }
      const nova = String(req.body.password || '');
      if (nova.length < 8 || nova.length > MAX_PASSWORD) return res.status(400).render('admin/password', { title: 'Minha senha · Mosaico+', error: 'A nova senha precisa ter entre 8 e 128 caracteres.' });
      if (nova !== String(req.body.confirm ?? nova)) return res.status(400).render('admin/password', { title: 'Minha senha · Mosaico+', error: 'A confirmação não é igual à nova senha.' });
      // Trocar a senha encerra as sessões abertas em outros aparelhos.
      const { rows: up } = await pool.query('UPDATE users SET password_hash = $1, session_version = session_version + 1 WHERE id = $2 RETURNING session_version', [await bcrypt.hash(nova, 12), req.session.user.id]);
      req.session.user.v = up[0].session_version;
      flash(req, 'ok', 'Senha alterada.');
      res.redirect('/admin');
    } catch (e) { next(e); }
  });

  return router;
};
