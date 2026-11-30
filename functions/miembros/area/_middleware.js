/** Protege /miembros/area/: sin sesión válida → /miembros/; con clave temporal → cambio de clave. */
import { leerSesion } from "../../../lib/miembros.js";

export async function onRequest(context) {
  const { request, env, next } = context;
  const s = await leerSesion(request, env).catch(() => null);
  const base = new URL(request.url);
  if (!s) return Response.redirect(new URL("/miembros/", base).toString(), 302);
  if (s.cambio) return Response.redirect(new URL("/miembros/?cambiar=1", base).toString(), 302);
  const res = await next();
  const out = new Response(res.body, res);
  out.headers.set("Cache-Control", "private, no-store");
  out.headers.set("X-Robots-Tag", "noindex");
  return out;
}
