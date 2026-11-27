// Interações do painel: prévia de fotos e vídeos, arrastar e soltar, barra de envio e formatação do texto.
(function () {
  'use strict';
  function ready(fn) { if (document.readyState !== 'loading') fn(); else document.addEventListener('DOMContentLoaded', fn); }

  ready(function () {
    // Prévia dos arquivos escolhidos.
    document.querySelectorAll('input[type=file][data-preview]').forEach(function (input) {
      var box = document.getElementById(input.getAttribute('data-preview'));
      input.addEventListener('change', function () {
        box.innerHTML = '';
        Array.prototype.forEach.call(input.files, function (file) {
          var fig = document.createElement('figure');
          var url = URL.createObjectURL(file);
          var el = document.createElement(file.type.indexOf('video') === 0 ? 'video' : 'img');
          el.src = url;
          if (el.tagName === 'VIDEO') { el.muted = true; el.preload = 'metadata'; } else { el.alt = ''; }
          var cap = document.createElement('figcaption');
          cap.textContent = file.name + ' · ' + (file.size / 1048576).toFixed(1) + ' MB';
          fig.appendChild(el);
          fig.appendChild(cap);
          box.appendChild(fig);
        });
      });
    });

    // Destaque ao arrastar arquivos por cima.
    document.querySelectorAll('[data-drop]').forEach(function (zone) {
      ['dragenter', 'dragover'].forEach(function (ev) { zone.addEventListener(ev, function () { zone.classList.add('over'); }); });
      ['dragleave', 'drop'].forEach(function (ev) { zone.addEventListener(ev, function () { zone.classList.remove('over'); }); });
    });

    // Formatação do texto em Markdown.
    var body = document.querySelector('[data-body]');
    if (body) {
      function wrap(before, after) {
        var s = body.selectionStart, e = body.selectionEnd, v = body.value;
        var sel = v.slice(s, e) || 'texto';
        body.value = v.slice(0, s) + before + sel + after + v.slice(e);
        body.focus();
        body.setSelectionRange(s + before.length, s + before.length + sel.length);
      }
      document.querySelectorAll('[data-md]').forEach(function (b) {
        b.addEventListener('click', function () { var m = b.getAttribute('data-md'); wrap(m, m); });
      });
      document.querySelectorAll('[data-md-line]').forEach(function (b) {
        b.addEventListener('click', function () {
          var pre = b.getAttribute('data-md-line');
          var s = body.selectionStart, v = body.value;
          var start = v.lastIndexOf('\n', s - 1) + 1;
          body.value = v.slice(0, start) + pre + v.slice(start);
          body.focus();
          body.setSelectionRange(s + pre.length, s + pre.length);
        });
      });
      var linkBtn = document.querySelector('[data-md-link]');
      if (linkBtn) linkBtn.addEventListener('click', function () { wrap('[', '](https://)'); });
    }

    // Envio com barra de progresso (útil para vídeos grandes).
    var form = document.querySelector('[data-post-form]');
    if (form && window.XMLHttpRequest && window.FormData) {
      form.addEventListener('submit', function (e) {
        var hasFiles = Array.prototype.some.call(form.querySelectorAll('input[type=file]'), function (i) { return i.files.length; });
        if (!hasFiles) return;
        e.preventDefault();
        var bar = form.querySelector('[data-upload-bar]');
        var fill = bar.querySelector('span');
        var btn = form.querySelector('[data-submit]');
        bar.hidden = false;
        btn.disabled = true;
        btn.textContent = 'Enviando…';
        var xhr = new XMLHttpRequest();
        xhr.open('POST', form.action);
        xhr.upload.addEventListener('progress', function (ev) {
          if (ev.lengthComputable) fill.style.width = Math.round(ev.loaded / ev.total * 100) + '%';
        });
        xhr.addEventListener('load', function () {
          document.open(); document.write(xhr.responseText); document.close();
          if (xhr.responseURL && xhr.status < 400) history.replaceState(null, '', xhr.responseURL);
        });
        xhr.addEventListener('error', function () {
          btn.disabled = false; btn.textContent = 'Tentar de novo';
          alertBox('Não foi possível enviar. Verifique a conexão e tente de novo.');
        });
        xhr.send(new FormData(form));
      });
    }

    // Confirmação antes de excluir.
    document.querySelectorAll('form[data-confirm]').forEach(function (f) {
      f.addEventListener('submit', function (e) { if (!window.confirm(f.getAttribute('data-confirm'))) e.preventDefault(); });
    });

    function alertBox(text) {
      var p = document.createElement('p');
      p.className = 'flash warn';
      p.setAttribute('role', 'alert');
      p.textContent = text;
      form.parentNode.insertBefore(p, form);
    }
  });
})();
