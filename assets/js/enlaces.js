// Buscador de la página de enlaces (funciona en el navegador: no envía ni guarda nada)
(function () {
  var box = document.querySelector('.links-search');
  if (!box) return;
  var input = box.querySelector('input');
  var status = box.querySelector('.links-status');
  function plain(t) { return t.toLowerCase().replace(/@/g, 'a').normalize('NFD').replace(/[\u0300-\u036f]/g, ''); }
  var groups = Array.prototype.map.call(document.querySelectorAll('.links-group'), function (el) {
    var title = plain(el.querySelector('h2').textContent);
    return { el: el, items: Array.prototype.map.call(el.querySelectorAll('li'), function (li) {
      return { el: li, text: title + ' ' + plain(li.querySelector('strong').textContent + ' ' + li.textContent) };
    }) };
  });
  function filter() {
    var words = plain(input.value).split(/\s+/).filter(Boolean);
    var total = 0;
    groups.forEach(function (g) {
      var shown = 0;
      g.items.forEach(function (i) {
        var ok = words.every(function (w) { return i.text.indexOf(w) !== -1; });
        i.el.hidden = !ok;
        if (ok) shown++;
      });
      g.el.hidden = !shown;
      total += shown;
    });
    status.textContent = !words.length ? '' : total === 0 ? 'No hay enlaces que coincidan con la búsqueda.' : total === 1 ? '1 enlace' : total + ' enlaces';
  }
  input.addEventListener('input', filter);
  box.hidden = false;
  if (input.value) filter();
})();
