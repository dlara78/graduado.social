// Buscador y hashtags del blog. Todo ocurre en la página: sin cookies, sin peticiones y sin seguimiento.
(function () {
  var id = function (x) { return document.getElementById(x); };
  var barra = id('barra'), q = id('q'), tags = id('tags'), mas = id('mas'), lista = id('lista'), ultimo = id('ultimo'), todos = id('todos');
  if (!barra) return;
  var items = Array.from(lista.children), etiquetas = Array.from(tags.children), abierto = false, tema = '';
  var norm = function (s) { return s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(); };
  var delEnlace = function () {
    var m = location.hash.match(/^#tema=(.+)$/), t = '';
    try { t = m ? decodeURIComponent(m[1]) : ''; } catch (e) { t = ''; }
    return etiquetas.some(function (e) { return e.firstChild.dataset.tag === t; }) ? t : '';
  };

  // Una sola fila: las etiquetas que no caben quedan detrás de «+N»
  function ajusta() {
    etiquetas.forEach(function (e) { e.hidden = false; e.style.order = e.firstChild.dataset.tag === tema ? -1 : 0; });
    tags.classList.toggle('open', abierto);
    mas.setAttribute('aria-expanded', abierto);
    mas.removeAttribute('aria-label');
    mas.hidden = true;
    if (abierto) { mas.hidden = false; mas.textContent = 'Menos'; return; }
    if (tags.scrollWidth <= tags.clientWidth) return;
    mas.hidden = false;
    mas.textContent = '+' + etiquetas.length;
    var v = etiquetas.slice().sort(function (a, b) { return a.style.order - b.style.order; }), n = 0;
    while (v.length > 1 && tags.scrollWidth > tags.clientWidth) { v.pop().hidden = true; n++; }
    mas.textContent = '+' + n;
    mas.setAttribute('aria-label', 'Mostrar ' + n + ' hashtags más');
  }

  function pinta() {
    var palabras = norm(q.value).split(/[^\p{L}\p{N}]+/u).filter(Boolean), filtra = !!(tema || palabras.length), n = 0;
    items.forEach(function (li, i) {
      var ok = (!tema || li.dataset.tags.split(' ').indexOf(tema) >= 0) && palabras.every(function (p) { return li.dataset.s.indexOf(p) >= 0; });
      if (ok) n++;
      li.hidden = filtra ? !ok : i === 0;
    });
    ultimo.hidden = filtra;
    lista.hidden = filtra ? !n : items.length === 1;
    todos.hidden = !filtra;
    id('cuantos').textContent = !filtra ? '' : n === 0 ? 'No hay artículos que coincidan. Prueba con otra palabra o quita el filtro.' : n === 1 ? '1 artículo' : n + ' artículos';
    etiquetas.forEach(function (e) { e.firstChild.setAttribute('aria-pressed', e.firstChild.dataset.tag === tema); });
    ajusta();
  }

  function pon(t) {
    tema = t;
    history.replaceState(null, '', location.pathname + (t ? '#tema=' + encodeURIComponent(t) : ''));
    pinta();
  }

  tags.addEventListener('click', function (e) {
    var b = e.target.closest('button');
    if (b) pon(b.dataset.tag === tema ? '' : b.dataset.tag);
  });
  mas.addEventListener('click', function () { abierto = !abierto; ajusta(); });
  todos.addEventListener('click', function () { q.value = ''; pon(''); q.focus(); });
  q.addEventListener('input', pinta);
  window.addEventListener('hashchange', function () { tema = delEnlace(); q.value = ''; pinta(); window.scrollTo(0, 0); });
  window.addEventListener('resize', ajusta);
  barra.hidden = false;
  tema = delEnlace();
  pinta();
  if (document.fonts) document.fonts.ready.then(ajusta);
})();
