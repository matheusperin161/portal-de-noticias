const crypto = require('crypto');
const { marked } = require('marked');
const sanitizeHtml = require('sanitize-html');

function slugify(text) {
  return String(text)
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
    .slice(0, 80) || 'materia';
}

// Texto da matéria em Markdown simples, limpo de qualquer HTML perigoso.
// Imagens no meio do texto: ![Legenda](/uploads/arquivo.jpg "Crédito da foto")
const esc = t => String(t || '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const UPLOAD_SRC = /^\/uploads\/[\w.-]+$/;
const renderer = new marked.Renderer();
renderer.image = function ({ href, title, text }) {
  if (!UPLOAD_SRC.test(href || '')) return '';
  const cap = [text ? '<span>' + esc(text) + '</span>' : '', title ? '<small>' + esc(title) + '</small>' : ''].join('');
  return '<figure class="inline-fig"><img src="' + esc(href) + '" alt="' + esc(text) + '" loading="lazy">' + (cap ? '<figcaption>' + cap + '</figcaption>' : '') + '</figure>';
};

function renderBody(md) {
  let html = marked.parse(md || '', { breaks: true, renderer });
  // Uma imagem sozinha no parágrafo vira um bloco de foto, fora do <p>.
  html = html.replace(/<p>\s*(<figure class="inline-fig">[\s\S]*?<\/figure>)\s*<\/p>/g, '$1');
  return sanitizeHtml(html, {
    allowedTags: ['p', 'br', 'strong', 'em', 'b', 'i', 'a', 'ul', 'ol', 'li', 'h2', 'h3', 'blockquote', 'hr', 'code', 'figure', 'figcaption', 'img', 'span', 'small'],
    allowedAttributes: { a: ['href', 'title'], img: ['src', 'alt', 'loading'], figure: ['class'] },
    allowedClasses: { figure: ['inline-fig'] },
    allowedSchemes: ['http', 'https', 'mailto'],
    exclusiveFilter: frame => frame.tag === 'img' && !UPLOAD_SRC.test(frame.attribs.src || ''),
    transformTags: { a: sanitizeHtml.simpleTransform('a', { target: '_blank', rel: 'noopener noreferrer' }) }
  });
}

// Arquivos enviados que aparecem no meio do texto (para apagar junto com a matéria).
function inlineFiles(md) {
  return [...String(md || '').matchAll(/\(\/uploads\/([\w.-]+)/g)].map(m => m[1]);
}

// "Fotos: Ana Souza" em cada linha vira uma lista de créditos.
function parseCredits(text) {
  return String(text || '').split(/\r?\n/).map(l => l.trim()).filter(Boolean).map(l => {
    const i = l.indexOf(':');
    return i > 0 ? { role: l.slice(0, i).trim(), name: l.slice(i + 1).trim() } : { role: '', name: l };
  });
}

const initials = name => String(name || 'M+').trim().split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase() || 'M';

// Converte um link do YouTube ou do Vimeo no endereço do player incorporado.
function videoEmbed(url) {
  if (!url) return null;
  let m = url.match(/(?:youtube\.com\/(?:watch\?v=|shorts\/|embed\/)|youtu\.be\/)([\w-]{6,})/);
  if (m) return 'https://www.youtube-nocookie.com/embed/' + m[1];
  m = url.match(/vimeo\.com\/(?:video\/)?(\d+)/);
  if (m) return 'https://player.vimeo.com/video/' + m[1];
  return null;
}

const fmtDate = d => new Date(d).toLocaleDateString('pt-BR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'America/Sao_Paulo' });

function readingTime(md) {
  const words = String(md || '').trim().split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.round(words / 200));
}

// Proteção contra envio de formulário por outro site (CSRF). Só o painel usa:
// assim, visitantes comuns não ganham uma sessão no banco a cada visita.
function csrf(req, res, next) {
  if (!req.session.csrf) req.session.csrf = crypto.randomBytes(24).toString('hex');
  res.locals.csrf = req.session.csrf;
  next();
}

function sameToken(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

function checkCsrf(req, res, next) {
  const sent = (req.body && req.body._csrf) || req.get('x-csrf-token');
  if (!sameToken(sent, req.session.csrf)) {
    if (typeof req.discardUploads === 'function') req.discardUploads();
    return res.status(403).send('Formulário expirado. Volte, recarregue a página e tente de novo.');
  }
  next();
}

// Confere no banco, a cada acesso ao painel, se a conta ainda existe, qual é o papel dela
// e se a senha não foi trocada em outro lugar (o que encerra as sessões antigas).
function requireLogin(pool) {
  return async (req, res, next) => {
    const s = req.session.user;
    if (!s) return res.redirect('/admin/entrar?next=' + encodeURIComponent(req.originalUrl));
    try {
      const { rows } = await pool.query('SELECT id, name, email, role, session_version FROM users WHERE id = $1', [s.id]);
      const u = rows[0];
      if (!u || u.session_version !== s.v) {
        return req.session.destroy(() => res.redirect('/admin/entrar'));
      }
      req.session.user = { id: u.id, name: u.name, email: u.email, role: u.role, v: u.session_version };
      res.locals.user = req.session.user;
      next();
    } catch (e) { next(e); }
  };
}

function requireAdmin(req, res, next) {
  if (!req.session.user || req.session.user.role !== 'admin') return res.status(403).send('Só administradores podem acessar esta área.');
  next();
}

// Depois do login, só volta para páginas do próprio painel.
function safeNext(dest) {
  dest = String(dest || '');
  return /^\/admin(?:[\/?#]|$)/.test(dest) && !/[\\\s]|\/\//.test(dest) ? dest : '/admin';
}

// Confere o conteúdo real do arquivo (e não só o nome ou o tipo que o navegador informou).
function fileKind(filePath) {
  let buf;
  try {
    const fd = require('fs').openSync(filePath, 'r');
    buf = Buffer.alloc(16);
    require('fs').readSync(fd, buf, 0, 16, 0);
    require('fs').closeSync(fd);
  } catch { return null; }
  const hex = buf.toString('hex');
  const ascii = buf.toString('latin1');
  if (hex.startsWith('ffd8ff')) return 'image';
  if (hex.startsWith('89504e470d0a1a0a')) return 'image';
  if (ascii.startsWith('GIF87a') || ascii.startsWith('GIF89a')) return 'image';
  if (ascii.startsWith('RIFF') && ascii.slice(8, 12) === 'WEBP') return 'image';
  if (hex.startsWith('1a45dfa3')) return 'video';
  if (['ftyp', 'moov', 'mdat', 'wide', 'free', 'skip', 'pnot'].includes(ascii.slice(4, 8))) return 'video';
  return null;
}

function cleanUrl(u) {
  u = String(u || '').trim();
  if (!u) return '';
  if (u.length > 500) return '';
  if (!/^https?:\/\//i.test(u)) u = 'https://' + u;
  try {
    const url = new URL(u);
    if (!/^https?:$/.test(url.protocol) || !url.hostname.includes('.')) return '';
    return url.toString();
  } catch { return ''; }
}

module.exports = { slugify, renderBody, inlineFiles, parseCredits, initials, videoEmbed, fmtDate, readingTime, csrf, checkCsrf, requireLogin, requireAdmin, safeNext, fileKind, cleanUrl };
