# Blog de graduado.social

Cada artículo es un archivo `_blog/articulos/direccion-del-articulo.md`:

    ---
    titulo: Título del artículo
    fecha: 2027-01-19
    resumen: Una o dos frases. Se ven en la portada y al pegar el enlace en redes.
    ---
    Primer párrafo.

    ## Subtítulo

    > Frase destacada

    Texto con **negrita**, *cursiva* y [enlaces](https://www.boe.es/).

Después de añadir o cambiar un artículo:

    python3 _blog/generar.py

El programa crea `blog/`, calcula los hashtags y actualiza el menú y `sitemap.xml`.
La carpeta `blog/` se rehace entera cada vez: no se edita a mano.
Sin artículos no se crea la sección ni aparece en el menú.

- Hashtags: salen de `temas.json` (nombre del tema y palabras que lo delatan, en minúsculas y sin tildes).
- Imagen para redes, opcional: `assets/img/blog/direccion-del-articulo-cuadrada.jpg` (1080 × 1080) o, sin `-cuadrada`, horizontal (1200 × 630). Si falta, se usa la general.
- Este repositorio es público: no guardes aquí borradores.
