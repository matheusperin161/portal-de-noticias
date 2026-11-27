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

// Proteção contra envio de formulário por outro site (CSRF).
function csrf(req, res, next) {
  if (!req.session.csrf) req.session.csrf = crypto.randomBytes(24).toString('hex');
  res.locals.csrf = req.session.csrf;
  next();
}
function checkCsrf(req, res, next) {
  const sent = (req.body && req.body._csrf) || req.get('x-csrf-token');
  if (!sent || sent !== req.session.csrf) return res.status(403).send('Formulário expirado. Volte, recarregue a página e tente de novo.');
  next();
}

function requireLogin(req, res, next) {
  if (!req.session.user) return res.redirect('/admin/entrar?next=' + encodeURIComponent(req.originalUrl));
  next();
}
function requireAdmin(req, res, next) {
  if (!req.session.user || req.session.user.role !== 'admin') return res.status(403).send('Só administradores podem acessar esta área.');
  next();
}

function cleanUrl(u) {
  u = String(u || '').trim();
  if (!u) return '';
  if (!/^https?:\/\//i.test(u)) u = 'https://' + u;
  try { return new URL(u).toString(); } catch { return ''; }
}

module.exports = { slugify, renderBody, inlineFiles, parseCredits, initials, videoEmbed, fmtDate, readingTime, csrf, checkCsrf, requireLogin, requireAdmin, cleanUrl };
