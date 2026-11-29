// Incorporar conteúdo de outros sites na matéria, como no WordPress: um link sozinho numa linha
// (ou o código <iframe> que o site oferece) vira o post, vídeo, áudio ou infográfico funcionando.
// Só sites desta lista são aceitos, para ninguém conseguir colocar código perigoso no portal.

const HOSTS = [
  'www.youtube-nocookie.com', 'player.vimeo.com', 'www.instagram.com', 'www.tiktok.com', 'open.spotify.com',
  'platform.twitter.com', 'www.facebook.com', 'www.canva.com', 'flo.uri.sh', 'datawrapper.dwcdn.net',
  'e.infogram.com', 'view.genially.com', 'view.genial.ly', 'www.google.com', 'docs.google.com',
  'w.soundcloud.com', 'create.piktochart.com', 'public.tableau.com', 'www.arcgis.com', 'storymaps.arcgis.com',
  'app.powerbi.com', 'lookerstudio.google.com', 'e.issuu.com', 'www.slideshare.net', 'embed.podcasts.apple.com'
];

const host = u => u.hostname.replace(/^m\./, 'www.').toLowerCase();
const clampH = h => Math.max(150, Math.min(1400, Math.round((Number(h) || 0) / 50) * 50));

function fromUrl(raw) {
  let u;
  try { u = new URL(String(raw).trim().replace(/&amp;/g, '&')); } catch { return null; }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
  const h = host(u), p = u.pathname;
  let m;

  // Vídeos
  if (/(^|\.)youtube\.com$/.test(h) || h === 'youtu.be' || h === 'www.youtube-nocookie.com') {
    let id = u.searchParams.get('v');
    if (!id && h === 'youtu.be') id = p.slice(1);
    if (!id && (m = p.match(/^\/(?:embed|shorts|live)\/([\w-]{6,})/))) id = m[1];
    if (!id || !/^[\w-]{6,20}$/.test(id)) return null;
    return { src: 'https://www.youtube-nocookie.com/embed/' + id, kind: /^\/shorts\//.test(p) ? 'vertical' : 'video', title: 'Vídeo do YouTube' };
  }
  if (/(^|\.)vimeo\.com$/.test(h) && (m = p.match(/\/(?:video\/)?(\d{5,})/))) return { src: 'https://player.vimeo.com/video/' + m[1], kind: 'video', title: 'Vídeo do Vimeo' };

  // Redes sociais
  if (/(^|\.)instagram\.com$/.test(h) && (m = p.match(/^\/(?:[\w.]+\/)?(p|reel|reels|tv)\/([\w-]{5,})/))) {
    const t = m[1] === 'reels' ? 'reel' : m[1];
    return { src: 'https://www.instagram.com/' + t + '/' + m[2] + '/embed/captioned/', kind: 'social', height: 800, title: 'Post do Instagram' };
  }
  if (/(^|\.)tiktok\.com$/.test(h) && (m = p.match(/\/video\/(\d{8,})/) || p.match(/^\/embed\/(?:v2\/)?(\d{8,})/))) return { src: 'https://www.tiktok.com/embed/v2/' + m[1], kind: 'social', height: 750, title: 'Vídeo do TikTok' };
  if (/^(www\.)?(twitter|x)\.com$/.test(h) && (m = p.match(/\/status(?:es)?\/(\d{5,})/))) return { src: 'https://platform.twitter.com/embed/Tweet.html?id=' + m[1] + '&lang=pt', kind: 'social', height: 600, title: 'Post do X' };
  if (h === 'platform.twitter.com' && /^\/embed\/Tweet\.html$/.test(p) && /^\d+$/.test(u.searchParams.get('id') || '')) return { src: 'https://platform.twitter.com/embed/Tweet.html?id=' + u.searchParams.get('id') + '&lang=pt', kind: 'social', height: 600, title: 'Post do X' };
  if (/(^|\.)facebook\.com$/.test(h) || h === 'fb.watch') {
    if (/^\/plugins\/(post|video)\.php$/.test(p)) { const inner = u.searchParams.get('href'); return inner ? fromUrl(inner) : null; }
    const isVideo = /\/videos?\/|\/watch|\/reel\//.test(p) || h === 'fb.watch';
    const href = encodeURIComponent('https://www.facebook.com' + p + (u.search || ''));
    return { src: 'https://www.facebook.com/plugins/' + (isVideo ? 'video' : 'post') + '.php?href=' + href + '&show_text=true&width=500', kind: isVideo ? 'video' : 'social', height: isVideo ? 0 : 650, title: 'Post do Facebook' };
  }

  // Áudio
  if (h === 'open.spotify.com' && (m = p.match(/^\/(?:intl-[\w-]+\/)?(?:embed\/)?(track|episode|show|album|playlist|artist)\/([A-Za-z0-9]{10,})/))) {
    return { src: 'https://open.spotify.com/embed/' + m[1] + '/' + m[2], kind: 'audio', height: /track|episode/.test(m[1]) ? 152 : 352, title: 'Áudio do Spotify' };
  }
  if (/(^|\.)soundcloud\.com$/.test(h) && h !== 'w.soundcloud.com') return { src: 'https://w.soundcloud.com/player/?url=' + encodeURIComponent(u.origin + p) + '&visual=false', kind: 'audio', height: 166, title: 'Áudio do SoundCloud' };
  if (h === 'podcasts.apple.com' || h === 'embed.podcasts.apple.com') return { src: 'https://embed.podcasts.apple.com' + p + (u.search || ''), kind: 'audio', height: 175, title: 'Podcast' };

  // Infográficos, mapas e apresentações
  if (/(^|\.)canva\.com$/.test(h) && (m = p.match(/^\/design\/([\w-]+)(?:\/([\w-]+))?/))) return { src: 'https://www.canva.com/design/' + m[1] + '/' + (m[2] && m[2] !== 'view' ? m[2] + '/' : '') + 'view?embed', kind: 'ratio', title: 'Design do Canva' };
  if ((h === 'flo.uri.sh' || h === 'public.flourish.studio') && (m = p.match(/^\/(visualisation|story)\/(\d+)/))) return { src: 'https://flo.uri.sh/' + m[1] + '/' + m[2] + '/embed', kind: 'graphic', height: 600, title: 'Infográfico' };
  if (h === 'datawrapper.dwcdn.net' && (m = p.match(/^\/(\w{5})(?:\/(\d+))?/))) return { src: 'https://datawrapper.dwcdn.net/' + m[1] + '/' + (m[2] ? m[2] + '/' : ''), kind: 'graphic', height: 500, title: 'Gráfico' };
  if (/(^|\.)datawrapper\.de$/.test(h) && (m = p.match(/^\/_\/(\w{5})/))) return { src: 'https://datawrapper.dwcdn.net/' + m[1] + '/', kind: 'graphic', height: 500, title: 'Gráfico' };
  if (/(^|\.)infogram\.com$/.test(h) && (m = p.match(/^\/([\w-]{6,})/))) return { src: 'https://e.infogram.com/' + m[1] + '?src=embed', kind: 'graphic', height: 700, title: 'Infográfico' };
  if (/^view\.genial(ly\.com|\.ly)$/.test(h) && (m = p.match(/^\/([\w-]{10,})/))) return { src: 'https://view.genially.com/' + m[1], kind: 'ratio', title: 'Genially' };
  if (h === 'www.google.com' && /^\/maps\/embed/.test(p)) return { src: u.href, kind: 'graphic', height: 450, title: 'Mapa' };
  if (h === 'docs.google.com' && /^\/(presentation|document|spreadsheets|forms)\//.test(p)) {
    const pres = /^\/presentation\//.test(p);
    let s = u.href;
    if (pres) s = s.replace(/\/(pub|edit)(\?.*)?$/, '/embed$2');
    if (/^\/forms\//.test(p) && !/embedded=true/.test(s)) s += (u.search ? '&' : '?') + 'embedded=true';
    return { src: s, kind: pres ? 'ratio' : 'graphic', height: 700, title: 'Documento' };
  }
  if (h === 'create.piktochart.com' && /^\/embed\//.test(p)) return { src: u.href, kind: 'graphic', height: 800, title: 'Infográfico' };
  if (h === 'public.tableau.com' && /^\/views\//.test(p)) return { src: 'https://public.tableau.com' + p + '?:showVizHome=no&:embed=true', kind: 'graphic', height: 700, title: 'Painel de dados' };
  if ((h === 'www.arcgis.com' || h === 'storymaps.arcgis.com') && p.length > 1) return { src: u.href, kind: 'graphic', height: 650, title: 'Mapa' };
  if (h === 'app.powerbi.com' && /^\/view/.test(p)) return { src: u.href, kind: 'ratio', title: 'Painel de dados' };
  if (h === 'lookerstudio.google.com' && /\/embed\//.test(p)) return { src: u.href, kind: 'ratio', title: 'Painel de dados' };
  if (h === 'e.issuu.com' || (/(^|\.)issuu\.com$/.test(h) && /\/docs\//.test(p))) return { src: h === 'e.issuu.com' ? u.href : 'https://e.issuu.com/embed.html?u=' + encodeURIComponent(p.split('/')[1]) + '&d=' + encodeURIComponent(p.split('/docs/')[1] || ''), kind: 'ratio', title: 'Publicação' };
  return null;
}

// Aceita o link puro ou o código de incorporação que o site oferece (<iframe ...> ou o <blockquote> do Instagram/TikTok/X).
function parseEmbed(block) {
  const text = String(block || '').trim();
  if (!text || text.length > 5000) return null;
  if (/^https?:\/\/\S+$/i.test(text)) return fromUrl(text);
  let m = text.match(/^<iframe\b[^>]*\bsrc\s*=\s*["']([^"']+)["'][^>]*>\s*(?:<\/iframe>)?/i);
  if (m) {
    const src = m[1].replace(/&amp;/g, '&');
    const hm = text.match(/\bheight\s*=\s*["']?(\d{2,4})/i);
    const known = fromUrl(src);
    if (known) { if (hm && known.kind === 'graphic') known.height = Number(hm[1]); return known; }
    let u; try { u = new URL(src); } catch { return null; }
    if (u.protocol !== 'https:' || !HOSTS.includes(u.hostname)) return null;
    return { src: u.href, kind: 'graphic', height: hm ? Number(hm[1]) : 600, title: 'Conteúdo incorporado' };
  }
  if (/^<blockquote\b/i.test(text)) {
    m = text.match(/(?:data-instgrm-permalink|cite|href)\s*=\s*["'](https:\/\/(?:www\.)?(?:instagram\.com|tiktok\.com|twitter\.com|x\.com)\/[^"'\s]+)["']/i);
    if (m) return fromUrl(m[1]);
  }
  return null;
}

const esc = t => String(t || '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function embedHtml(e) {
  const hClass = e.height ? ' h-' + clampH(e.height) : '';
  return '<figure class="embed embed-' + e.kind + hClass + '"><iframe src="' + esc(e.src) + '" title="' + esc(e.title) +
    '" loading="lazy" allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture; web-share" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe></figure>';
}

const HEIGHT_CLASSES = [];
for (let h = 150; h <= 1400; h += 50) HEIGHT_CLASSES.push('h-' + h);

module.exports = { HOSTS, fromUrl, parseEmbed, embedHtml, HEIGHT_CLASSES };
