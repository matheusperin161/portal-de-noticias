// Animações do portal Mosaico+. Tudo em JavaScript puro, sem bibliotecas.
(function () {
  'use strict';
  var root = document.documentElement;
  var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  root.classList.add('js');

  function ready(fn) {
    if (document.readyState !== 'loading') fn(); else document.addEventListener('DOMContentLoaded', fn);
  }

  ready(function () {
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
      // Fotos no meio do texto também abrem em tela cheia.
      document.querySelectorAll('.inline-fig img').forEach(function (im) {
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

    // 7. Abas das editorias na capa: filtram as matérias com uma transição suave.
    var tabs = document.querySelector('[data-tabs]');
    var tabGrid = document.querySelector('[data-tab-grid]');
    if (tabs && tabGrid) {
      var tabEmpty = document.querySelector('[data-tab-empty]');
      var tabLink = document.querySelector('[data-tab-link]');
      var cards = Array.prototype.slice.call(tabGrid.querySelectorAll('.card'));
      tabs.addEventListener('click', function (e) {
        var b = e.target.closest('[data-tab]');
        if (!b) return;
        var ed = b.getAttribute('data-tab');
        tabs.querySelectorAll('[data-tab]').forEach(function (t) { t.setAttribute('aria-selected', String(t === b)); });
        b.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'nearest', inline: 'center' });
        tabGrid.classList.add('switching');
        setTimeout(function () {
          var shown = 0;
          cards.forEach(function (c) {
            var on = ed === 'todas' || c.getAttribute('data-ed') === ed;
            c.hidden = !on;
            if (on) { c.classList.add('in'); shown++; }
          });
          if (tabEmpty) { tabEmpty.hidden = shown > 0; if (tabLink) tabLink.href = '/editoria/' + ed; }
          tabGrid.classList.remove('switching');
        }, reduce ? 0 : 180);
      });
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
