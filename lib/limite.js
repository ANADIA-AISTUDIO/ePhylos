/**
 * Tope de la serie: con MAX_ARTICULO = "78", cualquier ruta cuyo nombre
 * empiece por un número mayor responde 404, aunque una copia antigua siga en caché del borde.
 * Qué mes se puede leer lo decide el calendario en el build, no este tope.
 * Sin la variable, no hace nada.
 */
export async function limitarSerie({ request, env, params, next }, campo) {
  const max = Number(env.MAX_ARTICULO || 0);
  const nombre = String(params[campo] || "");
  const n = Number((nombre.match(/^(\d{2})-/) || [])[1]);
  if (max > 0 && Number.isFinite(n) && n > max) {
    const pagina = await env.ASSETS.fetch(new URL("/404.html", request.url));
    return new Response(pagina.body, {
      status: 404,
      headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" },
    });
  }
  return next();
}
