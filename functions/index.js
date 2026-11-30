// Portada: en cada visita, el bloque principal muestra un artículo publicado elegido al azar.
// La elección se hace en el servidor (Cloudflare) y la respuesta no se guarda en caché.
const esc = (t) => String(t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export async function onRequestGet(ctx) {
  const url = new URL(ctx.request.url);
  const pagina = await ctx.next();
  try {
    const res = await ctx.env.ASSETS.fetch(new URL("/portada-articulos.json", url.origin));
    const lista = await res.json();
    if (!Array.isArray(lista) || !lista.length) return pagina;
    const a = lista[Math.floor(Math.random() * lista.length)];
    const enHero = (sel) => `.hero ${sel}`;
    let figura = 0;
    const salida = new HTMLRewriter()
      .on('[data-hero="titulo"]', { element(e) { e.setInnerContent(a.titulo); } })
      .on('[data-hero="resumen"]', { element(e) { e.setInnerContent(a.resumen); } })
      .on('[data-hero="enlace"]', { element(e) { e.setAttribute("href", `/articulos/${a.slug}`); } })
      .on(enHero(".diptych img"), { element(e) {
        e.setAttribute("src", a.imagen);
        if (e.getAttribute("alt")) e.setAttribute("alt", `Ilustración de ${a.titulo}`);
      } })
      .on(enHero(".diptych figcaption"), { element(e) { e.setInnerContent(a.autores[figura++] ?? ""); } })
      .on('meta[property="og:image"]', { element(e) { e.setAttribute("content", new URL(a.imagen, url.origin).href); } })
      .transform(pagina);
    const h = new Headers(salida.headers);
    h.set("Cache-Control", "no-store");
    return new Response(salida.body, { status: salida.status, headers: h });
  } catch {
    return pagina;
  }
}
