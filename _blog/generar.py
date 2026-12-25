#!/usr/bin/env python3
"""Genera el blog estático a partir de _blog/articulos/*.md. Solo usa la biblioteca estándar."""
import datetime, html, json, re, shutil, sys, unicodedata
from pathlib import Path

AQUI = Path(__file__).resolve().parent
RAIZ = AQUI.parent
WEB = 'https://graduado.social'
MESES = 'enero febrero marzo abril mayo junio julio agosto septiembre octubre noviembre diciembre'.split()
TEMAS = json.loads((AQUI / 'temas.json').read_text('utf-8'))
MENU = '      <a href="/blog/">Blog</a>\n'
DESCRIPCION = 'Artículos de opinión sobre trabajo, empresa y Seguridad Social de David Lara Rosa, graduado social.'
esc = html.escape


def norm(s):
    s = unicodedata.normalize('NFD', s)
    return ''.join(c for c in s if not unicodedata.combining(c)).lower()


def hashtags(titulo, texto):
    """Cada mención en el título vale 3 y en el texto 1; hacen falta 2 puntos. Máximo, cuatro temas."""
    t, x = norm(titulo), norm(texto)
    puntos = []
    for tema, patron in TEMAS.items():
        rx = re.compile(r'\b(?:' + patron + r')\b')
        n = 3 * len(list(rx.finditer(t))) + len(list(rx.finditer(x)))
        if n >= 2:
            puntos.append((-n, len(puntos), tema))
    return [p[2] for p in sorted(puntos)[:4]] or ['ActualidadLaboral']


def enlinea(s):
    s = esc(s)
    s = re.sub(r'\[([^\]]+)\]\(((?:https?://|mailto:|/)[^\s)]+)\)', r'<a href="\2">\1</a>', s)
    s = re.sub(r'\*\*(.+?)\*\*', r'<strong>\1</strong>', s)
    return re.sub(r'(?<!\*)\*([^*]+)\*(?!\*)', r'<em>\1</em>', s)


def a_html(md):
    out = []
    for b in re.split(r'\n\s*\n', md.strip()):
        lineas = [l.strip() for l in b.strip().splitlines()]
        if lineas[0].startswith('## '):
            out.append(f'<h2>{enlinea(lineas[0][3:])}</h2>')
            lineas = lineas[1:]
            if not lineas:
                continue
        if all(l.startswith('>') for l in lineas):
            out.append('<blockquote>' + enlinea(' '.join(l[1:].strip() for l in lineas)) + '</blockquote>')
        elif all(l.startswith('- ') for l in lineas):
            out.append('<ul>' + ''.join(f'<li>{enlinea(l[2:])}</li>' for l in lineas) + '</ul>')
        elif all(re.match(r'\d+\. ', l) for l in lineas):
            out.append('<ol>' + ''.join('<li>' + enlinea(l.split('. ', 1)[1]) + '</li>' for l in lineas) + '</ol>')
        else:
            out.append(f'<p>{enlinea(" ".join(lineas))}</p>')
    return '\n'.join(out)


def leer(f):
    m = re.match(r'---\n(.*?)\n---\n(.+)', f.read_text('utf-8').replace('\r\n', '\n'), re.S)
    if not m:
        sys.exit(f'{f.name}: falta la cabecera entre líneas ---')
    if not re.fullmatch(r'[a-z0-9]+(-[a-z0-9]+)*', f.stem):
        sys.exit(f'{f.name}: usa solo minúsculas sin tildes, números y guiones')
    d = {k.strip(): v.strip() for k, v in (l.split(':', 1) for l in m[1].splitlines() if l.strip())}
    for k in ('titulo', 'fecha', 'resumen'):
        if not d.get(k):
            sys.exit(f'{f.name}: falta «{k}»')
    dia = datetime.date.fromisoformat(d['fecha'])
    plano = re.sub(r'\]\([^)]*\)', ' ', m[2])
    plano = re.sub(r'[#>*\[\]]', ' ', plano)
    tags = hashtags(d['titulo'], d['resumen'] + ' ' + plano)
    palabras = re.findall(r'\w+', norm(' '.join([d['titulo'], d['resumen'], plano, *tags])))
    img = next((i for i in (f'/assets/img/blog/{f.stem}-cuadrada.jpg', f'/assets/img/blog/{f.stem}.jpg')
                if (RAIZ / i[1:]).exists()), '/assets/img/og.jpg')
    return dict(t=d['titulo'], r=d['resumen'], iso=d['fecha'], f=f'{dia.day} de {MESES[dia.month - 1]} de {dia.year}',
                url=f'/blog/{f.stem}/', slug=f.stem, cuerpo=a_html(m[2]), tags=tags, s=' '.join(dict.fromkeys(palabras)),
                img=img)


def ul_tags(p):
    return '<ul class="tags" aria-label="Hashtags">' + ''.join(
        f'<li><a href="/blog/#tema={esc(t)}">#{esc(t)}</a></li>' for t in p['tags']) + '</ul>'


def fecha(p):
    return f'<time datetime="{p["iso"]}">{p["f"]}</time>'


def pagina(base, titulo, desc, url, main, img='/assets/img/og.jpg', tipo='website', extra=''):
    """Reutiliza cabecera y pie de enlaces-utiles.html para que todo el sitio sea igual."""
    cab, resto = base.split('<main id="contenido">', 1)
    pie = resto.split('</main>', 1)[1]
    t, d = esc(titulo), esc(desc)

    def pon(patron, valor):
        nonlocal cab
        cab, n = re.subn(patron, lambda m: m[1] + valor + m[2], cab)
        if n != 1:
            sys.exit(f'La plantilla enlaces-utiles.html ha cambiado: no encuentro {patron}')
    pon(r'(<title>).*?(</title>)', t)
    pon(r'(<meta name="description" content=").*?(">)', d)
    pon(r'(<link rel="canonical" href=").*?(">)', WEB + url)
    pon(r'(<meta property="og:type" content=").*?(">)', tipo)
    pon(r'(<meta property="og:title" content=").*?(">)', t)
    pon(r'(<meta property="og:description" content=").*?(">)', d)
    pon(r'(<meta property="og:url" content=").*?(">)', WEB + url)
    pon(r'(<meta property="og:image" content=").*?(">)', WEB + img)
    if img.endswith('-cuadrada.jpg'):  # las redes la muestran entera como miniatura, sin recortarla
        pon(r'(<meta name="twitter:card" content=").*?(">)', 'summary')
        extra = '  <meta property="og:image:width" content="1080">\n  <meta property="og:image:height" content="1080">\n' + extra
    pon(r'(<link rel="stylesheet" href="/assets/css/)enlaces(\.css">)', 'blog')
    cab = cab.replace('</head>', extra + '</head>')
    return cab + '<main id="contenido">\n' + main + '\n</main>' + pie


def portada(posts):
    cuenta = {}
    for p in posts:
        for t in p['tags']:
            cuenta[t] = cuenta.get(t, 0) + 1
    orden = sorted(cuenta, key=lambda t: (-cuenta[t], norm(t)))
    barra = ''.join(f'<li><button type="button" data-tag="{esc(t)}" aria-pressed="false">#{esc(t)}<small>{cuenta[t]}</small></button></li>' for t in orden)
    a = posts[0]
    items = '\n'.join(
        f'<li data-tags="{esc(" ".join(p["tags"]))}" data-s="{esc(p["s"])}"{" hidden" if i == 0 else ""}><p class="op-meta">{fecha(p)}</p>'
        f'<div><h2><a href="{p["url"]}">{esc(p["t"])}</a></h2><p>{esc(p["r"])}</p>{ul_tags(p)}</div></li>' for i, p in enumerate(posts))
    return f'''<section class="page-hero">
  <div class="container"><h1>Blog</h1><p>Lo que pienso sobre trabajo, empresa y Seguridad Social, explicado sin tecnicismos.</p></div>
</section>
<section class="op">
  <div class="container">
    <div class="bl-bar" id="barra" hidden><input id="q" type="search" placeholder="Buscar" aria-label="Buscar en el blog" autocomplete="off"><ul class="tags all" id="tags" aria-label="Filtrar por hashtag">{barra}</ul><button type="button" id="mas" aria-expanded="false" aria-controls="tags" hidden></button></div>
    <p class="bl-status" role="status"><span id="cuantos"></span><button type="button" class="linkbtn" id="todos" hidden>Ver todos</button></p>
    <article class="op-main" id="ultimo"><div><p class="op-meta">{fecha(a)}</p><h2><a href="{a["url"]}">{esc(a["t"])}</a></h2></div><div><p>{esc(a["r"])}</p><a class="btn btn-dark" href="{a["url"]}">Leer el artículo</a>{ul_tags(a)}</div></article>
    <ul class="op-list" id="lista"{" hidden" if len(posts) == 1 else ""}>
{items}
    </ul>
  </div>
</section>
<script src="/assets/js/blog.js" defer></script>'''


def articulo(p):
    return f'''<article>
<header class="page-hero art-hero">
  <div class="container"><a href="/blog/">← Blog</a><h1>{esc(p["t"])}</h1><p>David Lara Rosa · Graduado Social · {fecha(p)}</p></div>
</header>
<div class="art">
  <div class="container">
    <div class="art-body">
<p class="intro">{esc(p["r"])}</p>
{p["cuerpo"]}
    </div>
    {ul_tags(p)}
    <div class="art-end"><h2>¿Te afecta algo de esto?</h2><p>Cuéntame tu caso y te digo cómo puedo ayudarte.</p><a class="btn btn-dark" href="mailto:contacto@graduado.social">Escríbeme</a></div>
    <p class="art-note">Artículo de opinión con información general. No sustituye al estudio de un caso concreto.</p>
  </div>
</div>
</article>'''


def main():
    posts = sorted((leer(f) for f in (AQUI / 'articulos').glob('*.md')), key=lambda p: (p['iso'], p['slug']), reverse=True)
    for f in RAIZ.glob('*.html'):
        t = f.read_text('utf-8').replace(MENU, '')
        if posts:
            ancla = '      <a href="/enlaces-utiles.html">Enlaces</a>'
            if t.count(ancla) != 1:
                sys.exit(f'{f.name}: no encuentro «Enlaces» en el menú')
            t = t.replace(ancla, MENU + ancla)
        f.write_text(t, 'utf-8')
    shutil.rmtree(RAIZ / 'blog', ignore_errors=True)
    if posts:
        base = (RAIZ / 'enlaces-utiles.html').read_text('utf-8')
        (RAIZ / 'blog').mkdir()
        (RAIZ / 'blog/index.html').write_text(pagina(base, 'Blog | Graduado Social · David Lara Rosa', DESCRIPCION, '/blog/', portada(posts)), 'utf-8')
        for p in posts:
            ld = json.dumps({'@context': 'https://schema.org', '@type': 'BlogPosting', 'headline': p['t'], 'description': p['r'],
                             'datePublished': p['iso'], 'url': WEB + p['url'], 'image': WEB + p['img'], 'inLanguage': 'es-ES', 'keywords': p['tags'],
                             'author': {'@type': 'Person', 'name': 'José David Lara Rosa', 'jobTitle': 'Graduado Social', 'url': WEB + '/'}},
                            ensure_ascii=False).replace('<', '\\u003c')
            d = RAIZ / 'blog' / p['slug']
            d.mkdir()
            (d / 'index.html').write_text(pagina(base, p['t'] + ' | Graduado Social', p['r'], p['url'], articulo(p), p['img'], 'article',
                                                 f'  <script type="application/ld+json">{ld}</script>\n'), 'utf-8')
    mapa = RAIZ / 'sitemap.xml'
    s = re.sub(r'  <url><loc>[^<]*/blog/.*?</url>\n', '', mapa.read_text('utf-8'))
    if posts:
        nuevas = [('/blog/', posts[0]['iso'])] + [(p['url'], p['iso']) for p in posts]
        s = s.replace('</urlset>', ''.join(f'  <url><loc>{WEB}{u}</loc><lastmod>{f}</lastmod></url>\n' for u, f in nuevas) + '</urlset>')
    mapa.write_text(s, 'utf-8')
    for p in posts:
        print(p['iso'], p['url'], ' '.join('#' + t for t in p['tags']))
    print(f'{len(posts)} artículos')


if __name__ == '__main__':
    main()
