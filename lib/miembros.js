/**
 * Utilidades compartidas del área de miembros de ePhylos (Pages Functions).
 * - Contraseñas: PBKDF2-SHA256 (WebCrypto), 100.000 iteraciones, sal aleatoria de 16 bytes.
 *   Formato guardado: pbkdf2$100000$<sal_b64url>$<hash_b64url>. Nunca se guarda la clave en claro.
 * - Sesión: cookie HttpOnly firmada con HMAC-SHA256 (secreto SESSION_SECRET).
 * - Correo: interruptor EMAIL_PROVIDER = off | cloudflare | brevo | resend (ver enviarCorreo).
 */
const enc = new TextEncoder();
const ITER = 100000;
export const COOKIE = "eph_sesion";
const SESION_SEG = 60 * 60 * 24 * 7; // 7 días
const SESION_CAMBIO_SEG = 60 * 30; // 30 min para cambiar la clave temporal

export const PLANES = {
  mensual: { usd: 7, meses: 1 },
  trimestral: { usd: 17, meses: 3 },
  semestral: { usd: 34, meses: 6 },
};
export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      ...headers,
    },
  });
}

export function clean(v, max) {
  return String(v ?? "").replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, max);
}

/** Normaliza un documento: mayúsculas, sin espacios, puntos ni guiones. «V-12.345.678» → «V12345678». */
export function normalizarId(v) {
  return String(v ?? "").toUpperCase().replace(/[^0-9A-Z]/g, "").slice(0, 40);
}

export function ahoraCaracas(offsetSeg = 0) {
  const d = new Date(Date.now() + offsetSeg * 1000);
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Caracas",
    year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
  }).formatToParts(d);
  const g = (t) => parts.find((p) => p.type === t)?.value;
  return `${g("year")}-${g("month")}-${g("day")}T${g("hour")}:${g("minute")}:${g("second")}-04:00`;
}

function b64url(bytes) {
  let s = "";
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  for (const b of arr) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function unb64url(s) {
  const t = s.replace(/-/g, "+").replace(/_/g, "/");
  const bin = atob(t + "=".repeat((4 - (t.length % 4)) % 4));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

/** Clave temporal: 8 caracteres alfanuméricos aleatorios (sin 0/O/1/l/I para evitar confusiones). */
export function claveTemporal(len = 8) {
  const abc = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789";
  const out = [];
  const buf = new Uint8Array(1);
  while (out.length < len) {
    crypto.getRandomValues(buf);
    if (buf[0] < 256 - (256 % abc.length)) out.push(abc[buf[0] % abc.length]);
  }
  return out.join("");
}

async function derivar(clave, sal, iter = ITER) {
  const key = await crypto.subtle.importKey("raw", enc.encode(clave), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: sal, iterations: iter }, key, 256);
  return new Uint8Array(bits);
}

export async function hashClave(clave) {
  const sal = crypto.getRandomValues(new Uint8Array(16));
  const h = await derivar(clave, sal);
  return `pbkdf2$${ITER}$${b64url(sal)}$${b64url(h)}`;
}

export async function verificarClave(clave, guardado) {
  if (!guardado || typeof guardado !== "string") return false;
  const [alg, iterS, salS, hashS] = guardado.split("$");
  if (alg !== "pbkdf2") return false;
  const iter = Number(iterS);
  if (!Number.isInteger(iter) || iter < 1000 || iter > 100000) return false;
  const h = await derivar(clave, unb64url(salS), iter);
  const esperado = unb64url(hashS);
  if (h.length !== esperado.length) return false;
  let diff = 0;
  for (let i = 0; i < h.length; i++) diff |= h[i] ^ esperado[i];
  return diff === 0;
}

async function hmac(secret, data) {
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(data)));
}

function huella(claveHash) {
  // Cambia cuando cambia la clave: invalida sesiones antiguas.
  return String(claveHash || "").slice(-10);
}

export async function crearCookieSesion(env, miembro, { cambio = false } = {}) {
  if (!env.SESSION_SECRET) throw new Error("sin_session_secret");
  const seg = cambio ? SESION_CAMBIO_SEG : SESION_SEG;
  const payload = { u: miembro.id, c: cambio ? 1 : 0, h: huella(miembro.clave_hash), e: Math.floor(Date.now() / 1000) + seg };
  const body = b64url(enc.encode(JSON.stringify(payload)));
  const sig = b64url(await hmac(env.SESSION_SECRET, body));
  return `${COOKIE}=${body}.${sig}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${seg}`;
}

export function borrarCookie() {
  return `${COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`;
}

/** Devuelve { miembro, cambio } si la cookie es válida; si no, null. */
export async function leerSesion(request, env) {
  if (!env.SESSION_SECRET || !env.DB) return null;
  const cookie = request.headers.get("Cookie") || "";
  const m = cookie.match(new RegExp(`(?:^|;\\s*)${COOKIE}=([^;]+)`));
  if (!m) return null;
  const [body, sig] = m[1].split(".");
  if (!body || !sig) return null;
  const esperado = b64url(await hmac(env.SESSION_SECRET, body));
  if (esperado.length !== sig.length) return null;
  let diff = 0;
  for (let i = 0; i < sig.length; i++) diff |= esperado.charCodeAt(i) ^ sig.charCodeAt(i);
  if (diff !== 0) return null;
  let p;
  try { p = JSON.parse(new TextDecoder().decode(unb64url(body))); } catch { return null; }
  if (!p || !p.u || !p.e || p.e < Math.floor(Date.now() / 1000)) return null;
  const miembro = await env.DB.prepare("SELECT * FROM miembros WHERE id = ?").bind(p.u).first();
  if (!miembro || huella(miembro.clave_hash) !== p.h) return null;
  return { miembro, cambio: p.c === 1 || miembro.debe_cambiar_clave === 1 };
}

export function validarClaveNueva(clave) {
  if (typeof clave !== "string" || clave.length < 8) return "La contraseña debe tener al menos 8 caracteres.";
  if (clave.length > 128) return "La contraseña es demasiado larga.";
  if (!/[A-Za-z]/.test(clave) || !/[0-9]/.test(clave)) return "Use al menos una letra y un número.";
  return null;
}

/* ---------------------------- Correo ---------------------------- */

/**
 * Envía un correo según env.EMAIL_PROVIDER:
 *   off        → no envía (por defecto). Devuelve { enviado:false, motivo:"correo_desactivado" }.
 *   cloudflare → Cloudflare Email Service (REST). Requiere CF_EMAIL_API_TOKEN (secreto) y un
 *                EMAIL_FROM en un dominio dado de alta en Email Sending de la cuenta.
 *   brevo      → Brevo (plan gratuito). Requiere BREVO_API_KEY (secreto) y EMAIL_FROM verificado.
 *   resend     → Resend. Requiere RESEND_API_KEY (secreto) y EMAIL_FROM en dominio verificado.
 * Salvaguarda: si EMAIL_SOLO_PRUEBAS = "1", solo envía a las direcciones de EMAIL_PERMITIDOS.
 */
export async function enviarCorreo(env, { to, subject, text, html }) {
  const proveedor = String(env.EMAIL_PROVIDER || "off").toLowerCase();
  if (proveedor === "off") return { enviado: false, motivo: "correo_desactivado" };
  if (String(env.EMAIL_SOLO_PRUEBAS ?? "1") === "1") {
    const permitidos = String(env.EMAIL_PERMITIDOS || "").toLowerCase().split(/[,\s]+/).filter(Boolean);
    if (!permitidos.includes(String(to).toLowerCase())) return { enviado: false, motivo: "solo_pruebas" };
  }
  const from = env.EMAIL_FROM;
  const fromName = env.EMAIL_FROM_NAME || "ePhylos";
  const replyTo = env.EMAIL_REPLY_TO || "anadiaaistudio@gmail.com";
  if (!from) return { enviado: false, motivo: "sin_email_from" };
  try {
    let res;
    if (proveedor === "cloudflare") {
      if (!env.CF_EMAIL_API_TOKEN || !env.CF_ACCOUNT_ID) return { enviado: false, motivo: "sin_credencial" };
      res = await fetch(`https://api.cloudflare.com/client/v4/accounts/${env.CF_ACCOUNT_ID}/email/sending/send`, {
        method: "POST",
        headers: { Authorization: `Bearer ${env.CF_EMAIL_API_TOKEN}`, "Content-Type": "application/json" },
        body: JSON.stringify({ to, from: { address: from, name: fromName }, reply_to: replyTo, subject, text, html }),
      });
    } else if (proveedor === "brevo") {
      if (!env.BREVO_API_KEY) return { enviado: false, motivo: "sin_credencial" };
      res = await fetch("https://api.brevo.com/v3/smtp/email", {
        method: "POST",
        headers: { "api-key": env.BREVO_API_KEY, "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ sender: { email: from, name: fromName }, to: [{ email: to }], replyTo: { email: replyTo }, subject, textContent: text, htmlContent: html }),
      });
    } else if (proveedor === "resend") {
      if (!env.RESEND_API_KEY) return { enviado: false, motivo: "sin_credencial" };
      res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, "Content-Type": "application/json" },
        body: JSON.stringify({ from: `${fromName} <${from}>`, to: [to], reply_to: replyTo, subject, text, html }),
      });
    } else {
      return { enviado: false, motivo: "proveedor_desconocido" };
    }
    if (!res.ok) return { enviado: false, motivo: `proveedor_${res.status}` };
    return { enviado: true };
  } catch {
    return { enviado: false, motivo: "error_red" };
  }
}

function esc(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

export function correoClaveTemporal({ nombre, clave, url, recuperacion = false }) {
  const saludo = `Hola, ${nombre}:`;
  const motivo = recuperacion
    ? "Recibimos una solicitud para restablecer su contraseña de ePhylos."
    : "Gracias por suscribirse a ePhylos. Recibimos su referencia de Pago Móvil y creamos su cuenta de miembro.";
  const text = [
    saludo, "", motivo, "",
    `Su contraseña temporal es: ${clave}`, "",
    "Cómo entrar por primera vez:",
    `1. Abra ${url}`,
    "2. Escriba su número de identificación o su correo y la contraseña temporal.",
    "3. El sistema le pedirá crear una contraseña nueva (mínimo 8 caracteres, con letras y números) y repetirla.",
    "4. Desde ese momento, la contraseña temporal deja de servir.", "",
    recuperacion
      ? "Esta contraseña temporal vence en 24 horas. Si usted no pidió el cambio, ignore este mensaje: su contraseña actual sigue funcionando."
      : "El acceso completo queda sujeto a la verificación de su pago.",
    "", "ePhylos · Anadia AI Studio",
  ].join("\n");
  const html = `<div style="font-family:Arial,Helvetica,sans-serif;font-size:16px;line-height:1.5;color:#0b0d12;max-width:560px">
<p>${esc(saludo)}</p><p>${esc(motivo)}</p>
<p>Su contraseña temporal es:</p>
<p style="font-family:Consolas,Menlo,monospace;font-size:24px;letter-spacing:3px;background:#0b0d12;color:#c6f432;display:inline-block;padding:10px 18px;border-radius:10px">${esc(clave)}</p>
<p><strong>Cómo entrar por primera vez</strong></p>
<ol><li>Abra <a href="${esc(url)}">${esc(url)}</a>.</li>
<li>Escriba su número de identificación o su correo y la contraseña temporal.</li>
<li>El sistema le pedirá crear una contraseña nueva (mínimo 8 caracteres, con letras y números) y repetirla.</li>
<li>Desde ese momento, la contraseña temporal deja de servir.</li></ol>
<p style="color:#555">${esc(recuperacion ? "Esta contraseña temporal vence en 24 horas. Si usted no pidió el cambio, ignore este mensaje: su contraseña actual sigue funcionando." : "El acceso completo queda sujeto a la verificación de su pago.")}</p>
<p>ePhylos · Anadia AI Studio</p></div>`;
  return { subject: recuperacion ? "ePhylos: contraseña temporal para entrar" : "Bienvenido a ePhylos: su contraseña temporal", text, html };
}
