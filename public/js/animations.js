// Animações do portal Mosaico+. Tudo em JavaScript puro, sem bibliotecas.
(function () {
  'use strict';
  // Carrossel de fotos no meio da matéria: arrasta com o dedo (ou rolagem lateral),
  // setas, bolinhas, contador e teclado (← →).
  function setupCarousels(root) {
    (root || document).querySelectorAll('.carousel').forEach(function (c) {
      if (c.getAttribute('data-ready')) return;
      c.setAttribute('data-ready', '1');
      var track = c.querySelector('.carousel-track');
      var slides = Array.prototype.slice.call(track.children);
      if (!slides.length) return;
      c.setAttribute('role', 'region');
      c.setAttribute('aria-roledescription', 'carrossel');
      c.setAttribute('aria-label', 'Carrossel de ' + slides.length + ' fotos');
      track.setAttribute('tabindex', '0');
      slides.forEach(function (sl, i) {
        sl.setAttribute('role', 'group');
        sl.setAttribute('aria-roledescription', 'foto');
        sl.setAttribute('aria-label', (i + 1) + ' de ' + slides.length);
      });
      if (slides.length < 2) { c.classList.add('single'); return; }
      function mk(tag, cls, html, label) {
        var el = document.createElement(tag); el.className = cls;
        if (html) el.innerHTML = html;
        if (label) el.setAttribute('aria-label', label);
        if (tag === 'button') el.type = 'button';
        return el;
      }
      var prev = mk('button', 'carousel-btn prev', '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 18l-6-6 6-6"/></svg>', 'Foto anterior');
      var next = mk('button', 'carousel-btn next', '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>', 'Próxima foto');
      var bar = mk('div', 'carousel-bar');
      var dots = mk('div', 'carousel-dots');
      var counter = mk('span', 'carousel-count');
      counter.setAttribute('aria-live', 'polite');
      slides.forEach(function (sl, i) {
        var d = mk('button', 'carousel-dot', '', 'Ir para a foto ' + (i + 1));
        d.addEventListener('click', function () { go(i); });
        dots.appendChild(d);
      });
      bar.appendChild(dots);
      bar.appendChild(counter);
      c.appendChild(prev);
      c.appendChild(next);
      c.appendChild(bar);
      var current = 0;
      function go(i) {
        i = Math.max(0, Math.min(slides.length - 1, i));
        track.scrollTo({ left: slides[i].offsetLeft - track.offsetLeft, behavior: reduce ? 'auto' : 'smooth' });
      }
      function placeArrows() {
        var img = slides[0].querySelector('img');
        if (img && img.offsetHeight) { var top = (img.offsetHeight / 2 - 24) + 'px'; prev.style.top = top; next.style.top = top; }
      }
      slides.forEach(function (sl) { var im = sl.querySelector('img'); if (im) im.addEventListener('load', placeArrows); });
      function update() {
        placeArrows();
        var x = track.scrollLeft, best = 0, dist = Infinity;
        slides.forEach(function (sl, i) { var d = Math.abs(sl.offsetLeft - track.offsetLeft - x); if (d < dist) { dist = d; best = i; } });
        current = best;
        counter.textContent = (current + 1) + ' / ' + slides.length;
        Array.prototype.forEach.call(dots.children, function (d, i) { d.setAttribute('aria-current', i === current ? 'true' : 'false'); });
        prev.disabled = current === 0;
        next.disabled = current === slides.length - 1;
      }
      prev.addEventListener('click', function () { go(current - 1); });
      next.addEventListener('click', function () { go(current + 1); });
      track.addEventListener('keydown', function (e) {
        if (e.key === 'ArrowLeft') { e.preventDefault(); go(current - 1); }
        if (e.key === 'ArrowRight') { e.preventDefault(); go(current + 1); }
      });
      var t;
      track.addEventListener('scroll', function () { clearTimeout(t); t = setTimeout(update, 60); }, { passive: true });
      window.addEventListener('resize', update);
      update();
    });
  }
  window.MosaicoCarousel = setupCarousels;

  var root = document.documentElement;
  var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  root.classList.add('js');

  function ready(fn) {
    if (document.readyState !== 'loading') fn(); else document.addEventListener('DOMContentLoaded', fn);
  }

  ready(function () {
    setupCarousels(document);
    // 1. Títulos que sobem palavra por palavra.
    document.querySelectorAll('[data-split]').forEach(function (el) {
      if (reduce) return;
      var i = 0;
      function wrapText(node) {
        Array.prototype.slice.call(node.childNodes).forEach(function (child) {
          if (child.nodeType === 3) {
            var frag = document.createDocumentFragment();
            child.textContent.split(/(\s+)/).forEach(function (part) {
              if (!part) return;
              if (/^\s+$/.test(part)) { frag.appendChild(document.createTextNode(part)); return; }
              var outer = document.createElement('span');
              outer.className = 'split-word';
              var inner = document.createElement('span');
              inner.textContent = part;
              outer.style.setProperty('--w', i++);
              outer.appendChild(inner);
              frag.appendChild(outer);
            });
            node.replaceChild(frag, child);
          } else if (child.nodeType === 1) {
            wrapText(child);
          }
        });
      }
      wrapText(el);
    });

    // 2. Blocos que aparecem suavemente ao rolar a página, em sequência.
    var items = document.querySelectorAll('[data-reveal]');
    if (reduce || !('IntersectionObserver' in window)) {
      items.forEach(function (el) { el.classList.add('in'); });
    } else {
      var io = new IntersectionObserver(function (entries) {
        var batch = 0;
        entries.forEach(function (entry) {
          if (!entry.isIntersecting) return;
          entry.target.style.setProperty('--d', (batch++ * 0.08) + 's');
          entry.target.classList.add('in');
          io.unobserve(entry.target);
        });
      }, { rootMargin: '0px 0px -8% 0px', threshold: 0.08 });
      items.forEach(function (el) { io.observe(el); });
    }

    // 3. Cabeçalho que encolhe e ganha sombra ao rolar; barra de leitura nas matérias.
    var header = document.querySelector('[data-header]');
    var progress = document.querySelector('[data-progress]');
    var ticking = false;
    function onScroll() {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(function () {
        var y = window.scrollY;
        if (header) header.classList.toggle('scrolled', y > 12);
        if (progress) {
          var max = document.documentElement.scrollHeight - window.innerHeight;
          progress.style.transform = 'scaleX(' + (max > 0 ? Math.min(1, y / max) : 0) + ')';
        }
        ticking = false;
      });
    }
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();

    // 4. Menu do celular.
    var btn = document.querySelector('[data-menu-btn]');
    var menu = document.querySelector('[data-menu]');
    if (btn && menu) {
      btn.addEventListener('click', function () {
        var open = btn.getAttribute('aria-expanded') === 'true';
        btn.setAttribute('aria-expanded', String(!open));
        btn.setAttribute('aria-label', open ? 'Abrir menu' : 'Fechar menu');
        menu.hidden = open;
      });
    }

    // 5. Flor das editorias: ao passar o mouse numa pétala, ela se destaca e mostra o nome.
    document.querySelectorAll('[data-flower]').forEach(function (box) {
      var svg = box.querySelector('.flor-grande');
      var label = box.querySelector('[data-flower-label]');
      if (!svg) return;
      if (label && window.matchMedia && window.matchMedia('(hover: none)').matches) label.textContent = 'Toque numa pétala para abrir a editoria';
      var initial = label ? label.textContent : '';
      svg.querySelectorAll('a').forEach(function (a) {
        var petal = a.querySelector('.petala');
        function on() {
          svg.classList.add('has-hover');
          petal.classList.add('on');
          if (label) { label.textContent = a.getAttribute('aria-label'); label.classList.add('on'); }
        }
        function off() {
          svg.classList.remove('has-hover');
          petal.classList.remove('on');
          if (label) { label.textContent = initial; label.classList.remove('on'); }
        }
        a.addEventListener('mouseenter', on);
        a.addEventListener('focus', on);
        a.addEventListener('mouseleave', off);
        a.addEventListener('blur', off);
      });
      // A flor gira devagar acompanhando a rolagem.
      if (!reduce) {
        window.addEventListener('scroll', function () {
          var r = box.getBoundingClientRect();
          if (r.bottom < 0 || r.top > window.innerHeight) return;
          svg.style.rotate = (window.scrollY * 0.06) + 'deg';
        }, { passive: true });
      }
    });

    // 6. Galeria com tela cheia (lightbox), com setas do teclado.
    var lb = document.querySelector('[data-lightbox]');
    if (lb) {
      // Fotos no meio do texto (soltas ou no carrossel) também abrem em tela cheia.
      document.querySelectorAll('.inline-fig img, .carousel-slide img').forEach(function (im) {
        im.setAttribute('data-zoom-src', im.getAttribute('src'));
        var fc = im.parentNode.querySelector('figcaption');
        im.setAttribute('data-caption', fc ? Array.prototype.map.call(fc.children, function (c) { return c.textContent.trim(); }).join(' · ') : '');
      });
      var shots = Array.prototype.slice.call(document.querySelectorAll('[data-zoom-src]'));
      var cover = document.querySelector('[data-zoom]');
      if (cover) shots.unshift(cover);
      var img = lb.querySelector('[data-lb-img]');
      var cap = lb.querySelector('[data-lb-cap]');
      var current = 0, lastFocus = null;
      function show(i) {
        current = (i + shots.length) % shots.length;
        var el = shots[current];
        img.src = el.getAttribute('data-zoom-src') || el.getAttribute('src');
        cap.textContent = el.getAttribute('data-caption') || '';
      }
      function open(i) { lastFocus = document.activeElement; show(i); lb.hidden = false; document.body.style.overflow = 'hidden'; lb.querySelector('[data-lb-close]').focus(); }
      function close() { lb.hidden = true; document.body.style.overflow = ''; if (lastFocus) lastFocus.focus(); }
      shots.forEach(function (el, i) { el.addEventListener('click', function () { open(i); }); });
      lb.querySelector('[data-lb-close]').addEventListener('click', close);
      lb.querySelector('[data-lb-prev]').addEventListener('click', function () { show(current - 1); });
      lb.querySelector('[data-lb-next]').addEventListener('click', function () { show(current + 1); });
      lb.addEventListener('click', function (e) { if (e.target === lb) close(); });
      document.addEventListener('keydown', function (e) {
        if (lb.hidden) return;
        if (e.key === 'Escape') close();
        if (e.key === 'ArrowLeft') show(current - 1);
        if (e.key === 'ArrowRight') show(current + 1);
      });
      if (shots.length < 2) lb.querySelectorAll('.lb-nav').forEach(function (b) { b.hidden = true; });
    }

    // 7. Lista de matérias: carrega de 20 em 20 sem recarregar a página. Abas da capa buscam no servidor.
    var list = document.querySelector('[data-list]');
    if (list) {
      var busy = false, autoLoads = 0;
      var listCtl = { ed: '', q: '', next: null };
      var moreBox = document.querySelector('[data-load-more]');
      var moreBtn = moreBox && moreBox.querySelector('[data-more-btn]');
      var moreStatus = moreBox && moreBox.querySelector('[data-more-status]');
      if (moreBtn) { listCtl.ed = moreBtn.getAttribute('data-ed') || ''; listCtl.q = moreBtn.getAttribute('data-q') || ''; listCtl.next = moreBtn.getAttribute('data-next'); }
      // Se a página não tinha botão (menos de 20 matérias), cria um escondido para as abas usarem.
      if (!moreBox) {
        moreBox = document.createElement('div'); moreBox.className = 'load-more'; moreBox.hidden = true;
        moreBox.innerHTML = '<a class="btn outline" href="#" data-more-btn>Carregar mais matérias</a><p class="load-status muted" data-more-status aria-live="polite"></p>';
        (document.querySelector('[data-tab-empty]') || list).after(moreBox);
        moreBtn = moreBox.querySelector('[data-more-btn]'); moreStatus = moreBox.querySelector('[data-more-status]');
      }
      function setNext(n) {
        listCtl.next = n;
        moreBox.hidden = !n;
        if (n) moreBtn.href = '?' + (listCtl.q ? 'q=' + encodeURIComponent(listCtl.q) + '&' : '') + 'antes=' + encodeURIComponent(n);
      }
      function fetchPage(replace) {
        if (busy) return Promise.resolve();
        busy = true;
        moreBtn.classList.add('loading');
        moreBtn.textContent = 'Carregando…';
        var url = '/mais?' + [listCtl.ed ? 'ed=' + encodeURIComponent(listCtl.ed) : '', listCtl.q ? 'q=' + encodeURIComponent(listCtl.q) : '', !replace && listCtl.next ? 'antes=' + encodeURIComponent(listCtl.next) : ''].filter(Boolean).join('&');
        return fetch(url, { headers: { 'Accept': 'application/json' } })
          .then(function (r) { if (!r.ok) throw new Error(); return r.json(); })
          .then(function (d) {
            var tmp = document.createElement('div');
            tmp.innerHTML = d.html;
            var cards = Array.prototype.slice.call(tmp.children);
            if (replace) list.textContent = '';
            cards.forEach(function (c, i) {
              c.style.setProperty('--d', (i % 3) * 0.06 + 's');
              list.appendChild(c);
              requestAnimationFrame(function () { requestAnimationFrame(function () { c.classList.add('in'); }); });
            });
            setNext(d.next);
            moreStatus.textContent = cards.length ? (replace ? '' : cards.length + ' matérias carregadas.') : '';
            var empty = document.querySelector('[data-tab-empty]');
            if (empty) empty.hidden = list.children.length > 0;
          })
          .catch(function () { moreStatus.textContent = 'Não foi possível carregar. Toque no botão para tentar de novo.'; })
          .then(function () { busy = false; moreBtn.classList.remove('loading'); moreBtn.textContent = 'Carregar mais matérias'; });
      }
      moreBtn.addEventListener('click', function (e) { e.preventDefault(); autoLoads = 0; fetchPage(false); });
      // Carrega sozinho ao chegar perto do fim da lista (até 3 vezes seguidas, para o rodapé continuar acessível).
      if ('IntersectionObserver' in window) {
        new IntersectionObserver(function (entries) {
          if (entries[0].isIntersecting && listCtl.next && !busy && autoLoads < 3 && !moreBox.hidden) { autoLoads++; fetchPage(false); }
        }, { rootMargin: '600px 0px' }).observe(moreBox);
      }
      var tabs = document.querySelector('[data-tabs]');
      if (tabs) {
        tabs.addEventListener('click', function (e) {
          var b = e.target.closest('[data-tab]');
          if (!b || b.getAttribute('aria-selected') === 'true') return;
          var ed = b.getAttribute('data-tab');
          tabs.querySelectorAll('[data-tab]').forEach(function (t) { t.setAttribute('aria-selected', String(t === b)); });
          b.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'nearest', inline: 'center' });
          listCtl.ed = ed === 'todas' ? '' : ed;
          autoLoads = 0;
          list.classList.add('switching');
          fetchPage(true).then(function () { list.classList.remove('switching'); });
        });
      }
    }

    // 8. Copiar o link da matéria.
    var copyBtn = document.querySelector('[data-copy-link]');
    if (copyBtn) {
      copyBtn.addEventListener('click', function () {
        var done = document.querySelector('[data-copied]');
        var url = window.location.href;
        var p = navigator.clipboard ? navigator.clipboard.writeText(url) : Promise.reject();
        p.then(function () { done.textContent = 'Link copiado'; }, function () { done.textContent = url; })
          .then(function () { done.hidden = false; setTimeout(function () { done.hidden = true; }, 2500); });
      });
    }
  });
})();
