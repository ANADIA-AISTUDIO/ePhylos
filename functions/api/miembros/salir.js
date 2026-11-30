/** POST /api/miembros/salir — cierra la sesión. */
import { json, borrarCookie } from "../../../lib/miembros.js";

export async function onRequestPost() {
  return json({ ok: true }, 200, { "Set-Cookie": borrarCookie() });
}
