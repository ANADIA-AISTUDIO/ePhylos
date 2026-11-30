/**
 * POST /api/miembros/recuperar — { usuario }. Genera una contraseña temporal de recuperación
 * (vence en 24 h, no reemplaza la actual hasta que se usa) y la envía por correo si el envío está activo.
 * Respuesta genérica para no revelar si la cuenta existe.
 */
import { json, clean, normalizarId, ahoraCaracas, claveTemporal, hashClave, enviarCorreo, correoClaveTemporal } from "../../../lib/miembros.js";

export async function onRequestPost({ request, env }) {
  if (!env.DB) return json({ ok: false, error: "no_configurado" }, 503);
  let b;
  try { b = await request.json(); } catch { return json({ ok: false, error: "json_invalido" }, 400); }
  const usuario = clean(b.usuario, 160);
  const generico = {
    ok: true,
    correo_activo: String(env.EMAIL_PROVIDER || "off").toLowerCase() !== "off",
    mensaje: "Si los datos corresponden a una cuenta, enviaremos una contraseña temporal a su correo.",
  };
  if (usuario.length < 4) return json(generico);
  let m;
  if (usuario.includes("@")) {
    m = await env.DB.prepare("SELECT * FROM miembros WHERE correo = ?").bind(usuario.toLowerCase()).first();
  } else {
    const id = normalizarId(usuario);
    m = await env.DB.prepare("SELECT * FROM miembros WHERE identificacion IN (?, ?, ?) LIMIT 1").bind(id, "V" + id, "E" + id).first();
  }
  if (!m) return json(generico);
  // Máximo una solicitud cada 10 minutos.
  if (m.reset_expira && Date.parse(m.reset_expira) - 24 * 3600 * 1000 + 10 * 60 * 1000 > Date.now()) return json(generico);
  if (String(env.EMAIL_PROVIDER || "off").toLowerCase() === "off") return json(generico);
  const temporal = claveTemporal(8);
  const hash = await hashClave(temporal);
  const r = await enviarCorreo(env, {
    to: m.correo,
    ...correoClaveTemporal({ nombre: m.nombre, clave: temporal, url: new URL("/miembros/", request.url).toString(), recuperacion: true }),
  });
  if (r.enviado) {
    await env.DB.prepare("UPDATE miembros SET reset_hash = ?, reset_expira = ?, clave_enviada = 1, actualizado = ? WHERE id = ?")
      .bind(hash, ahoraCaracas(24 * 3600), ahoraCaracas(), m.id).run();
  }
  return json(generico);
}
