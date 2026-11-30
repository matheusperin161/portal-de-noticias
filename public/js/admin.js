// Interações do painel do Mosaico+: senha com olho, editor de matérias (formatação, fotos no texto,
// pré-visualização, rascunho automático, atalhos), envio com barra de progresso e ordem das fotos.
(function () {
  'use strict';
  function ready(fn) { if (document.readyState !== 'loading') fn(); else document.addEventListener('DOMContentLoaded', fn); }
  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
  var store = {
    get: function (k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } },
    set: function (k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} },
    del: function (k) { try { localStorage.removeItem(k); } catch (e) {} }
  };

  ready(function () {
    // ---------- Senha: olho para mostrar/ocultar, aviso de Caps Lock e força da senha ----------
    $$('[data-pw-toggle]').forEach(function (btn) {
      var input = document.getElementById(btn.getAttribute('aria-controls'));
      btn.addEventListener('click', function () {
        var show = input.type === 'password';
        input.type = show ? 'text' : 'password';
        btn.setAttribute('aria-pressed', String(show));
        btn.setAttribute('aria-label', show ? 'Ocultar senha' : 'Mostrar senha');
        var end = input.value.length;
        input.focus();
        try { input.setSelectionRange(end, end); } catch (e) {}
      });
      // Ao enviar o formulário, a senha volta a ficar escondida (não fica visível no histórico da tela).
      if (input.form) input.form.addEventListener('submit', function () { input.type = 'password'; });
    });
    $$('.pw-field input').forEach(function (input) {
      var warn = document.querySelector('[data-caps-for="' + input.id + '"]');
      function caps(e) { if (warn && e.getModifierState) warn.hidden = !e.getModifierState('CapsLock'); }
      input.addEventListener('keydown', caps);
      input.addEventListener('keyup', caps);
      input.addEventListener('blur', function () { if (warn) warn.hidden = true; });
    });
    $$('[data-pw-meter]').forEach(function (input) {
      var meter = document.querySelector('[data-meter-for="' + input.id + '"]');
      var txt = meter.querySelector('.txt');
      var labels = ['Use 8 ou mais caracteres, misturando letras e números.', 'Fraca', 'Razoável', 'Boa', 'Forte'];
      input.addEventListener('input', function () {
        var v = input.value, score = 0;
        if (v.length >= 8) score++;
        if (v.length >= 12) score++;
        if (/[a-z]/.test(v) && /[A-Z]/.test(v)) score++;
        if (/\d/.test(v) && /[^A-Za-z0-9]/.test(v)) score++;
        if (/^(.)\1+$/.test(v) || /^(12345678|123456789|senha123|senha1234|password|mosaico\+?|mosaicoplus)$/i.test(v)) score = 1;
        if (!v) score = 0;
        meter.setAttribute('data-score', String(score));
        txt.textContent = v.length && v.length < 8 ? 'Faltam ' + (8 - v.length) + ' caracteres.' : labels[score];
      });
    });
    var confirmInput = document.getElementById('p2');
    if (confirmInput) {
      var first = document.getElementById('p');
      var check = function () { confirmInput.setCustomValidity(confirmInput.value && confirmInput.value !== first.value ? 'As senhas não são iguais.' : ''); };
      confirmInput.addEventListener('input', check);
      first.addEventListener('input', check);
    }

    // ---------- Prévia dos arquivos escolhidos ----------
    $$('input[type=file][data-preview]').forEach(function (input) {
      var box = document.getElementById(input.getAttribute('data-preview'));
      input.addEventListener('change', function () {
        box.textContent = '';
        Array.prototype.forEach.call(input.files, function (file) {
          var fig = document.createElement('figure');
          var el = document.createElement(file.type.indexOf('video') === 0 ? 'video' : 'img');
          el.src = URL.createObjectURL(file);
          if (el.tagName === 'VIDEO') { el.muted = true; el.preload = 'metadata'; } else { el.alt = ''; }
          var cap = document.createElement('figcaption');
          cap.textContent = file.name + ' · ' + (file.size / 1048576).toFixed(1) + ' MB';
          fig.appendChild(el);
          fig.appendChild(cap);
          box.appendChild(fig);
        });
        var now = $('[data-cover-now]');
        if (input.name === 'cover' && now) now.hidden = input.files.length > 0;
        markDirty();
      });
    });
    $$('[data-drop]').forEach(function (zone) {
      ['dragenter', 'dragover'].forEach(function (ev) { zone.addEventListener(ev, function () { zone.classList.add('over'); }); });
      ['dragleave', 'drop'].forEach(function (ev) { zone.addEventListener(ev, function () { zone.classList.remove('over'); }); });
    });

    // Textos que crescem sozinhos conforme a pessoa escreve.
    // Ao recalcular a altura, a caixa encolheria por um instante e a página "pularia".
    // Segura a altura do bloco em volta durante a medida, assim nada se mexe na tela.
    function grow(el) {
      var holder = el.parentNode;
      var y = window.scrollY;
      holder.style.minHeight = holder.offsetHeight + 'px';
      el.style.height = 'auto';
      el.style.height = el.scrollHeight + 'px';
      holder.style.minHeight = '';
      if (window.scrollY !== y) window.scrollTo({ top: y, behavior: 'instant' });
    }
    $$('[data-autogrow]').forEach(function (el) {
      grow(el);
      el.addEventListener('input', function () { grow(el); });
      window.addEventListener('resize', function () { grow(el); });
    });

    // Contadores do título e da linha fina, com o tamanho recomendado.
    $$('[data-count]').forEach(function (el) {
      var out = document.querySelector('[data-counter-for="' + el.id + '"]');
      var ideal = parseInt(el.getAttribute('data-count'), 10);
      function upd() {
        var n = el.value.length;
        out.textContent = n ? n + ' caracteres' + (n > ideal ? ' · o ideal é até ' + ideal : '') : '';
        out.classList.toggle('long', n > ideal);
      }
      el.addEventListener('input', upd);
      upd();
    });

    // Título e linha fina são de uma linha só: Enter pula para o próximo campo.
    $$('.writer-title, .writer-summary').forEach(function (el) {
      el.addEventListener('keydown', function (e) {
        if (e.key === 'Enter') { e.preventDefault(); var nxt = el.classList.contains('writer-title') ? $('#summary') : $('#body'); if (nxt) nxt.focus(); }
      });
    });

    // Prévia de como a matéria aparece no Google.
    var serp = $('[data-serp]');
    if (serp) {
      var st = $('[data-serp-title]'), sd = $('[data-serp-desc]'), ti = $('#title'), su = $('#summary');
      var cut = function (t, n) { t = t.replace(/\s+/g, ' ').trim(); return t.length > n ? t.slice(0, n - 1).replace(/\s+\S*$/, '') + '…' : t; };
      var upd = function () {
        st.textContent = cut((ti.value || 'Título da matéria') + ' · Mosaico+', 62);
        sd.textContent = cut(su.value || 'A linha fina aparece aqui, como resumo da matéria nos resultados de busca.', 160);
      };
      ti.addEventListener('input', upd); su.addEventListener('input', upd); upd();
    }

    var form = $('[data-post-form]');
    var body = $('[data-body]');
    var dirty = false, submitting = false, timer;
    function markDirty() { if (form) { dirty = true; } }

    if (body && form) {
      var csrf = form.getAttribute('data-csrf');
      var status = $('[data-inline-status]');
      function say(text, bad) {
        status.hidden = !text; status.textContent = text || ''; status.classList.toggle('bad', !!bad);
        clearTimeout(say.t);
        if (text && !bad) say.t = setTimeout(function () { status.hidden = true; }, 6000);
      }
      function changed() { body.dispatchEvent(new Event('input', { bubbles: true })); }

      // ---------- Formatação ----------
      function wrap(before, after, placeholder) {
        var s = body.selectionStart, e = body.selectionEnd, v = body.value;
        var sel = v.slice(s, e) || placeholder || 'texto';
        body.focus();
        body.setSelectionRange(s, e);
        // execCommand mantém o "desfazer" (Ctrl/⌘ + Z) funcionando; se não houver, troca direto.
        if (!document.execCommand || !document.execCommand('insertText', false, before + sel + after)) {
          body.value = v.slice(0, s) + before + sel + after + v.slice(e);
        }
        body.setSelectionRange(s + before.length, s + before.length + sel.length);
        changed();
      }
      function linePrefix(pre) {
        var s = body.selectionStart, v = body.value;
        var start = v.lastIndexOf('\n', s - 1) + 1;
        body.focus();
        body.setSelectionRange(start, start);
        if (!document.execCommand || !document.execCommand('insertText', false, pre)) body.value = v.slice(0, start) + pre + v.slice(start);
        body.setSelectionRange(s + pre.length, s + pre.length);
        changed();
      }
      $$('[data-md]').forEach(function (b) { b.addEventListener('click', function () { var m = b.getAttribute('data-md'); wrap(m, m); }); });
      $$('[data-md-line]').forEach(function (b) { b.addEventListener('click', function () { linePrefix(b.getAttribute('data-md-line')); }); });
      var linkBtn = $('[data-md-link]');
      if (linkBtn) linkBtn.addEventListener('click', addLink);
      function addLink() {
        var url = window.prompt('Cole o endereço do link:', 'https://');
        if (!url || url === 'https://') return;
        if (!/^(https?:\/\/|mailto:)/i.test(url)) url = 'https://' + url;
        wrap('[', '](' + url.replace(/[()\s]/g, encodeURIComponent) + ')', 'texto do link');
      }

      // ---------- Fotos no meio do texto ----------
      var caret = body.value.length;
      ['keyup', 'click', 'select', 'blur', 'input'].forEach(function (ev) { body.addEventListener(ev, function () { caret = body.selectionStart; }); });
      function insertBlock(md, selectFrom, selectLen) {
        var v = body.value, at = Math.min(caret, v.length);
        var eol = v.indexOf('\n', at);
        at = eol === -1 ? v.length : eol;
        var before = v.slice(0, at), after = v.slice(at);
        var pre = before && !/\n\n$/.test(before) ? (/\n$/.test(before) ? '\n' : '\n\n') : '';
        var post = after && !/^\n\n/.test(after) ? (/^\n/.test(after) ? '\n' : '\n\n') : '';
        body.focus();
        body.setSelectionRange(at, at);
        if (!document.execCommand || !document.execCommand('insertText', false, pre + md + post)) body.value = before + pre + md + post + after;
        var start = at + pre.length + (selectFrom || 0);
        body.setSelectionRange(start, start + (selectLen || 0));
        caret = at + pre.length + md.length;
        changed();
      }
      function carouselMd(items) {
        return ':::carrossel\n' + items.map(function (it) {
          return '![' + (it.cap || 'Legenda da foto') + '](' + it.src + ' "Foto: nome do fotógrafo")';
        }).join('\n') + '\n:::';
      }
      function insertImage(url, caption) {
        var v = body.value, at = Math.min(caret, v.length);
        // A foto nunca corta uma frase: entra no fim do parágrafo onde está o cursor.
        var eol = v.indexOf('\n', at);
        at = eol === -1 ? v.length : eol;
        var before = v.slice(0, at), after = v.slice(at);
        var label = caption || 'Legenda da foto';
        var md = '![' + label + '](' + url + ' "Foto: nome do fotógrafo")';
        var pre = before && !/\n\n$/.test(before) ? (/\n$/.test(before) ? '\n' : '\n\n') : '';
        var post = after && !/^\n\n/.test(after) ? (/^\n/.test(after) ? '\n' : '\n\n') : '';
        body.focus();
        body.setSelectionRange(at, at);
        if (!document.execCommand || !document.execCommand('insertText', false, pre + md + post)) body.value = before + pre + md + post + after;
        var start = at + pre.length + 2;
        body.setSelectionRange(start, start + label.length);
        caret = at + pre.length + md.length;
        changed();
      }
      function uploadImage(file) {
        if (!/^image\/(jpeg|png|webp|gif)$/.test(file.type)) { say('Esse arquivo não é uma foto JPG, PNG, WEBP ou GIF.', true); return; }
        if (file.size > 10 * 1048576) { say('Essa foto passa de 10 MB. Escolha uma menor.', true); return; }
        var fd = new FormData();
        fd.append('image', file);
        var xhr = new XMLHttpRequest();
        xhr.open('POST', '/admin/imagem-no-texto');
        xhr.setRequestHeader('x-csrf-token', csrf);
        if (photoBtn) photoBtn.disabled = true;
        xhr.upload.addEventListener('progress', function (ev) { if (ev.lengthComputable) say('Enviando a foto… ' + Math.round(ev.loaded / ev.total * 100) + '%'); });
        xhr.addEventListener('load', function () {
          if (photoBtn) photoBtn.disabled = false;
          var res = {}; try { res = JSON.parse(xhr.responseText); } catch (e) {}
          if (xhr.status === 200 && res.url) { insertImage(res.url, ''); say('Foto colocada no texto. Escreva a legenda e o crédito no lugar marcado.'); }
          else say(res.error || 'Não foi possível enviar a foto.', true);
        });
        xhr.addEventListener('error', function () { if (photoBtn) photoBtn.disabled = false; say('Sem conexão. Tente de novo.', true); });
        xhr.send(fd);
      }
      // Envia uma foto e devolve o endereço dela (Promise).
      function sendImage(file, label) {
        return new Promise(function (resolve, reject) {
          if (!/^image\/(jpeg|png|webp|gif)$/.test(file.type)) return reject(new Error(file.name + ' não é uma foto JPG, PNG, WEBP ou GIF.'));
          if (file.size > 10 * 1048576) return reject(new Error(file.name + ' passa de 10 MB.'));
          var fd = new FormData();
          fd.append('image', file);
          var xhr = new XMLHttpRequest();
          xhr.open('POST', '/admin/imagem-no-texto');
          xhr.setRequestHeader('x-csrf-token', csrf);
          xhr.upload.addEventListener('progress', function (ev) { if (ev.lengthComputable) say(label + Math.round(ev.loaded / ev.total * 100) + '%'); });
          xhr.addEventListener('load', function () {
            var res = {}; try { res = JSON.parse(xhr.responseText); } catch (e) {}
            if (xhr.status === 200 && res.url) resolve(res.url); else reject(new Error(res.error || 'Não foi possível enviar ' + file.name + '.'));
          });
          xhr.addEventListener('error', function () { reject(new Error('Sem conexão. Tente de novo.')); });
          xhr.send(fd);
        });
      }
      // Carrossel: escolhe várias fotos, envia uma por uma e monta o bloco no texto.
      var carBtn = $('[data-carousel-photo]');
      var carInput = $('[data-carousel-input]');
      if (carBtn && carInput) {
        carBtn.addEventListener('click', function () { caret = body.selectionStart; carInput.click(); });
        carInput.addEventListener('change', function () {
          var files = Array.prototype.slice.call(carInput.files).slice(0, 30);
          carInput.value = '';
          if (files.length < 2) { say('Escolha duas ou mais fotos para o carrossel. Para uma foto só, use Foto no texto.', true); return; }
          carBtn.disabled = true;
          var urls = [], errs = [], i = 0;
          (function nextFile() {
            if (i >= files.length) {
              carBtn.disabled = false;
              if (urls.length) {
                insertBlock(carouselMd(urls.map(function (u) { return { src: u }; })), 14, 15);
                say('Carrossel com ' + urls.length + ' fotos colocado no texto. Troque as legendas e os créditos.' + (errs.length ? ' ' + errs.join(' ') : ''), !!errs.length);
              } else say(errs.join(' ') || 'Nenhuma foto enviada.', true);
              return;
            }
            var f = files[i++];
            sendImage(f, 'Enviando foto ' + i + ' de ' + files.length + '… ').then(function (u) { urls.push(u); }, function (e) { errs.push(e.message); }).then(nextFile);
          })();
        });
      }
      var pickBtn = $('[data-build-carousel]');
      var picks = $$('[data-carousel-pick]');
      if (pickBtn) {
        var chosen = [];
        picks.forEach(function (cb) {
          cb.addEventListener('change', function () {
            chosen = chosen.filter(function (x) { return x !== cb; });
            if (cb.checked) chosen.push(cb);
            pickBtn.disabled = chosen.length < 2;
            pickBtn.textContent = chosen.length >= 2 ? 'Montar carrossel com ' + chosen.length + ' fotos' : 'Montar carrossel no texto';
          });
        });
        pickBtn.addEventListener('click', function () {
          insertBlock(carouselMd(chosen.map(function (cb) { return { src: cb.getAttribute('data-src'), cap: cb.getAttribute('data-cap') }; })), 14, 0);
          chosen.forEach(function (cb) { cb.checked = false; });
          chosen = [];
          pickBtn.disabled = true;
          pickBtn.textContent = 'Montar carrossel no texto';
          say('Carrossel colocado no texto, no fim do parágrafo onde estava o cursor.');
          body.scrollIntoView({ behavior: 'smooth', block: 'center' });
        });
      }
      // Incorporar post, vídeo, áudio ou infográfico de outro site.
      var embedBtn = $('[data-embed]');
      var dlg = $('[data-embed-dialog]');
      if (embedBtn && dlg) {
        var eInput = $('[data-embed-input]', dlg), eErr = $('[data-embed-error]', dlg), eOk = $('[data-embed-ok]', dlg);
        function closeDlg() { dlg.hidden = true; eErr.hidden = true; eInput.value = ''; body.focus(); }
        embedBtn.addEventListener('click', function () { caret = body.selectionStart; dlg.hidden = false; eInput.focus(); });
        $('[data-embed-cancel]', dlg).addEventListener('click', closeDlg);
        dlg.addEventListener('click', function (e) { if (e.target === dlg) closeDlg(); });
        dlg.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeDlg(); });
        eOk.addEventListener('click', function () {
          var code = eInput.value.trim().replace(/\s*\n\s*/g, ' ');
          if (!code) { eInput.focus(); return; }
          eOk.disabled = true;
          // O servidor confere se o site é aceito (a mesma regra da página pública).
          fetch('/admin/previa', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json', 'x-csrf-token': csrf }, body: JSON.stringify({ body: code }) })
            .then(function (r) { if (!r.ok) throw new Error(); return r.json(); })
            .then(function (d) {
              eOk.disabled = false;
              if (!/<iframe/.test(d.html || '')) {
                eErr.textContent = 'Esse link não é de um site aceito para incorporar, ou não é o link de um post/vídeo/gráfico. Confira se copiou o link do conteúdo (e não do perfil).';
                eErr.hidden = false;
                return;
              }
              insertBlock(code, 0, 0);
              closeDlg();
              say('Conteúdo incorporado. Clique em Pré-visualizar para ver como fica.');
            })
            .catch(function () { eOk.disabled = false; eErr.textContent = 'Sem conexão. Tente de novo.'; eErr.hidden = false; });
        });
      }

      var photoBtn = $('[data-inline-photo]');
      var photoInput = $('[data-inline-input]');
      if (photoBtn && photoInput) {
        photoBtn.addEventListener('click', function () { caret = body.selectionStart; photoInput.click(); });
        photoInput.addEventListener('change', function () { if (photoInput.files[0]) uploadImage(photoInput.files[0]); photoInput.value = ''; });
      }
      // Colar (Ctrl/⌘ + V) ou arrastar uma foto direto no texto.
      body.addEventListener('paste', function (e) {
        var items = (e.clipboardData && e.clipboardData.files) || [];
        if (items.length && /^image\//.test(items[0].type)) { e.preventDefault(); caret = body.selectionStart; uploadImage(items[0]); }
      });
      var pane = $('[data-write-pane]');
      body.addEventListener('dragover', function (e) {
        if (e.dataTransfer && Array.prototype.indexOf.call(e.dataTransfer.types, 'Files') !== -1) { e.preventDefault(); pane.classList.add('dropping'); }
      });
      body.addEventListener('dragleave', function () { pane.classList.remove('dropping'); });
      body.addEventListener('drop', function (e) {
        pane.classList.remove('dropping');
        var f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
        if (!f) return;
        e.preventDefault();
        body.focus();
        if (document.caretPositionFromPoint || document.caretRangeFromPoint) caret = body.selectionStart;
        uploadImage(f);
      });
      $$('[data-insert-src]').forEach(function (b) {
        b.addEventListener('click', function () {
          insertImage(b.getAttribute('data-insert-src'), b.getAttribute('data-insert-cap'));
          say('Foto colocada no texto, no ponto onde estava o cursor.');
          body.scrollIntoView({ behavior: 'smooth', block: 'center' });
        });
      });

      // ---------- Contagem de palavras ----------
      var wc = $('[data-wordcount]');
      function count() {
        var words = body.value.replace(/!\[[^\]]*\]\([^)]*\)/g, ' ').trim().split(/\s+/).filter(Boolean).length;
        wc.textContent = words + (words === 1 ? ' palavra' : ' palavras') + ' · ' + Math.max(1, Math.round(words / 200)) + ' min de leitura';
      }
      body.addEventListener('input', count);
      count();

      // ---------- Escrever / Pré-visualizar ----------
      var previewPane = $('[data-preview-pane]');
      var toolbar = $('[data-toolbar]');
      $$('[data-mode]').forEach(function (tab) {
        tab.addEventListener('click', function () {
          var preview = tab.getAttribute('data-mode') === 'preview';
          $$('[data-mode]').forEach(function (t) { t.setAttribute('aria-selected', String(t === tab)); });
          pane.hidden = preview;
          previewPane.hidden = !preview;
          toolbar.classList.toggle('disabled', preview);
          if (!preview) { body.focus(); return; }
          previewPane.innerHTML = '<p class="muted">Montando a pré-visualização…</p>';
          fetch('/admin/previa', {
            method: 'POST', credentials: 'same-origin',
            headers: { 'Content-Type': 'application/json', 'x-csrf-token': csrf },
            body: JSON.stringify({ body: body.value })
          }).then(function (r) { if (!r.ok) throw new Error(); return r.json(); })
            .then(function (d) {
              // O HTML vem do servidor já limpo pela mesma regra de segurança da página pública.
              previewPane.innerHTML = d.html || '<p class="muted">Nada escrito ainda.</p>';
              if (window.MosaicoCarousel) window.MosaicoCarousel(previewPane);
            })
            .catch(function () { previewPane.textContent = 'Não foi possível montar a pré-visualização. Verifique a conexão.'; });
        });
      });

      // ---------- Atalhos de teclado ----------
      document.addEventListener('keydown', function (e) {
        var mod = e.metaKey || e.ctrlKey;
        if (!mod) return;
        var k = e.key.toLowerCase();
        if (k === 's') { e.preventDefault(); if (form.requestSubmit) form.requestSubmit(); else form.submit(); return; }
        if (document.activeElement !== body) return;
        if (k === 'b') { e.preventDefault(); wrap('**', '**'); }
        else if (k === 'i') { e.preventDefault(); wrap('_', '_'); }
        else if (k === 'k') { e.preventDefault(); addLink(); }
      });

      // ---------- Rascunho automático neste navegador ----------
      var key = form.getAttribute('data-draft-key');
      var fields = ['title', 'summary', 'body', 'author_name', 'credits', 'format', 'video_url'];
      var saveState = $('[data-save-state]');
      var baseState = saveState.textContent;
      var original = snapshot();
      function snapshot() { var o = {}; fields.forEach(function (f) { var el = form.elements[f]; o[f] = el ? el.value : ''; }); return o; }
      function same(a, b) { return fields.every(function (f) { return (a[f] || '') === (b[f] || ''); }); }
      var saved = store.get(key);
      if (saved && saved.data && !same(saved.data, original)) {
        var box = $('[data-restore]');
        box.hidden = false;
        $('[data-restore-when]', box).textContent = '(de ' + new Date(saved.at).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) + ')';
        $('[data-restore-yes]', box).addEventListener('click', function () {
          fields.forEach(function (f) { var el = form.elements[f]; if (el && saved.data[f] != null) { el.value = saved.data[f]; el.dispatchEvent(new Event('input', { bubbles: true })); } });
          box.hidden = true;
          dirty = true;
        });
        $('[data-restore-no]', box).addEventListener('click', function () { store.del(key); box.hidden = true; });
      } else if (saved) store.del(key);
      form.addEventListener('input', function () {
        dirty = true;
        saveState.textContent = 'Alterações não salvas';
        saveState.classList.add('pending');
        clearTimeout(timer);
        timer = setTimeout(function () {
          if (submitting) return;
          var data = snapshot();
          if (same(data, original)) { store.del(key); saveState.textContent = baseState; saveState.classList.remove('pending'); return; }
          store.set(key, { at: Date.now(), data: data });
          saveState.textContent = 'Cópia guardada neste navegador · falta salvar';
        }, 800);
      });
      form.addEventListener('change', function () { dirty = true; });

      // Aviso antes de sair da página com alterações não salvas.
      window.addEventListener('beforeunload', function (e) {
        if (dirty && !submitting) { e.preventDefault(); e.returnValue = ''; }
      });
    }

    // ---------- Ordem das fotos e vídeos: arrastar os cartões ----------
    var list = $('[data-sortable]');
    if (list) {
      var dragging = null;
      list.addEventListener('dragstart', function (e) {
        dragging = e.target.closest('[data-media-item]');
        if (!dragging) return;
        dragging.classList.add('dragging');
        e.dataTransfer.effectAllowed = 'move';
        try { e.dataTransfer.setData('text/plain', ''); } catch (err) {}
      });
      list.addEventListener('dragover', function (e) {
        if (!dragging) return;
        e.preventDefault();
        var over = e.target.closest('[data-media-item]');
        if (!over || over === dragging) return;
        var r = over.getBoundingClientRect();
        var after = (e.clientX - r.left) > r.width / 2;
        list.insertBefore(dragging, after ? over.nextSibling : over);
      });
      list.addEventListener('dragend', function () {
        if (!dragging) return;
        dragging.classList.remove('dragging');
        dragging = null;
        $$('[data-media-item]', list).forEach(function (item, i) { $('[data-position]', item).value = i; });
        markDirty();
      });
      // Cartão marcado para excluir fica apagado, com opção de desfazer.
      $$('.del-toggle input', list).forEach(function (cb) {
        cb.addEventListener('change', function () {
          var item = cb.closest('[data-media-item]');
          item.classList.toggle('to-delete', cb.checked);
          cb.nextElementSibling.textContent = cb.checked ? 'Desfazer' : 'Excluir';
        });
      });
    }
    $$('.cover-box .del-toggle input').forEach(function (cb) {
      cb.addEventListener('change', function () {
        var img = $('[data-cover-now]');
        if (img) img.classList.toggle('to-delete', cb.checked);
        cb.nextElementSibling.textContent = cb.checked ? 'Manter capa' : 'Remover capa';
      });
    });

    // ---------- Envio com barra de progresso (vídeos podem demorar) ----------
    if (form) {
      form.addEventListener('submit', function (e) {
        if (!form.checkValidity()) return;
        e.preventDefault();
        submitting = true;
        if (typeof timer !== 'undefined') clearTimeout(timer);
        var bar = $('[data-upload-bar]', form);
        var fill = bar.querySelector('span');
        var btns = $$('[data-submit]', form);
        var hasFiles = $$('input[type=file]', form).some(function (i) { return i.files && i.files.length; });
        if (hasFiles) bar.hidden = false;
        btns.forEach(function (b) { b.disabled = true; b.textContent = hasFiles ? 'Enviando…' : 'Salvando…'; });
        var xhr = new XMLHttpRequest();
        xhr.open('POST', form.action);
        xhr.upload.addEventListener('progress', function (ev) {
          if (ev.lengthComputable) fill.style.width = Math.round(ev.loaded / ev.total * 100) + '%';
        });
        xhr.addEventListener('load', function () {
          var key = form.getAttribute('data-draft-key');
          if (xhr.status < 400) store.del(key);
          if (xhr.status < 400 && /\/admin\/materias\/\d+$/.test(xhr.responseURL || '')) store.del('mosaico-rascunho-nova');
          document.open(); document.write(xhr.responseText); document.close();
          if (xhr.responseURL && xhr.status < 400) history.replaceState(null, '', xhr.responseURL);
        });
        xhr.addEventListener('error', function () {
          submitting = false;
          btns.forEach(function (b) { b.disabled = false; b.textContent = 'Tentar de novo'; });
          alertBox('Não foi possível enviar. Verifique a conexão e tente de novo. O texto continua guardado neste navegador.');
        });
        xhr.send(new FormData(form));
      });
    }

    // Confirmação antes de excluir.
    $$('form[data-confirm]').forEach(function (f) {
      f.addEventListener('submit', function (e) {
        if (!window.confirm(f.getAttribute('data-confirm'))) e.preventDefault(); else submitting = true;
      });
    });

    function alertBox(text) {
      var p = document.createElement('p');
      p.className = 'flash warn';
      p.setAttribute('role', 'alert');
      p.textContent = text;
      form.parentNode.insertBefore(p, form);
      p.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  });
})();
