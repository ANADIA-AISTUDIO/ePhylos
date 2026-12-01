import { useState } from "react";

/**
 * Formulario de la página Contacto.
 * El aviso sale por FormSubmit, el mismo canal que ya usa SuscripcionForm y que
 * funciona en Cloudflare Pages sin secretos. enviarCorreo no está operativo:
 * EMAIL_PROVIDER queda en "off", EMAIL_FROM vacío y no hay clave de proveedor.
 * El primer envío real a este buzón hace que FormSubmit mande un correo de
 * activación a su dueño; hasta que lo confirme, el texto no llega al buzón.
 */
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function limpio(v, max) {
  return String(v ?? "").replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
}

function limpioMensaje(v, max) {
  return String(v ?? "")
    .replace(/\r\n/g, "\n")
    .replace(/[\u0000-\u0009\u000b\u000c\u000e-\u001f\u007f]/g, "")
    .trim()
    .slice(0, max);
}

export function validarContacto({ nombre, correo, asunto, mensaje }) {
  const e = {};
  if (nombre.length < 2) e.nombre = "Indique su nombre.";
  if (!EMAIL_RE.test(correo)) e.correo = "Indique un correo válido.";
  if (asunto.length > 140) e.asunto = "El asunto es demasiado largo.";
  if (!mensaje) e.mensaje = "Escriba su mensaje.";
  else if (mensaje.length < 10) e.mensaje = "El mensaje es demasiado breve.";
  return e;
}

export default function ContactoForm({ destino }) {
  const [nombre, setNombre] = useState("");
  const [correo, setCorreo] = useState("");
  const [asunto, setAsunto] = useState("");
  const [mensaje, setMensaje] = useState("");
  const [honey, setHoney] = useState("");
  const [errores, setErrores] = useState({});
  const [estado, setEstado] = useState({ kind: "", msg: "" });
  const [enviando, setEnviando] = useState(false);
  const [listo, setListo] = useState(false);

  function datos() {
    return {
      nombre: limpio(nombre, 80),
      correo: limpio(correo, 160).toLowerCase(),
      asunto: limpio(asunto, 140),
      mensaje: limpioMensaje(mensaje, 4000),
    };
  }

  async function onSubmit(ev) {
    ev.preventDefault();
    if (enviando) return;
    const d = datos();
    const e = validarContacto(d);
    setErrores(e);
    if (Object.keys(e).length) {
      setEstado({ kind: "err", msg: "Revise los campos marcados." });
      const first = Object.keys(e)[0];
      document.getElementById(`cf-${first}`)?.focus();
      return;
    }
    if (honey.trim()) {
      setListo(true);
      return;
    }
    if (!destino || !EMAIL_RE.test(destino)) {
      setEstado({ kind: "err", msg: "No pudimos enviar el mensaje. Inténtelo más tarde." });
      return;
    }

    setEnviando(true);
    setEstado({ kind: "", msg: "Enviando su mensaje…" });
    const subject = d.asunto ? `Contacto ePhylos: ${d.asunto}` : "Contacto ePhylos";
    let ok = false;
    try {
      const res = await fetch(`https://formsubmit.co/ajax/${encodeURIComponent(destino)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({
          _subject: subject,
          _template: "table",
          _captcha: "false",
          _replyto: d.correo,
          nombre: d.nombre,
          correo: d.correo,
          asunto: d.asunto || "(sin asunto)",
          mensaje: d.mensaje,
        }),
      });
      const data = await res.json().catch(() => null);
      ok = res.ok && !!data && (data.success === true || data.success === "true");
    } catch {
      ok = false;
    }
    setEnviando(false);
    if (ok) {
      setCorreo(d.correo);
      setListo(true);
      setEstado({ kind: "ok", msg: "" });
    } else {
      setEstado({
        kind: "err",
        msg: `No pudimos enviar el mensaje. Escríbanos a ${destino} o por WhatsApp.`,
      });
    }
  }

  if (listo) {
    return (
      <div className="cf-done" role="status" aria-live="polite">
        <p className="cf-done-kicker">Mensaje enviado</p>
        <h3>Gracias.</h3>
        <p>Su mensaje fue enviado a la redacción. Si hace falta una respuesta, la recibirá en {correo.trim()}.</p>
      </div>
    );
  }

  const err = (k) => errores[k] && <p className="cf-err" id={`cf-${k}-err`}>{errores[k]}</p>;

  return (
    <form className="cf" onSubmit={onSubmit} noValidate>
      <div className="cf-honey" aria-hidden="true">
        <label htmlFor="cf-honey">Empresa</label>
        <input
          id="cf-honey"
          name="_honey"
          type="text"
          tabIndex={-1}
          autoComplete="off"
          value={honey}
          onChange={(e) => setHoney(e.target.value)}
        />
      </div>

      <div className="cf-field">
        <label htmlFor="cf-nombre">Nombre</label>
        <input
          id="cf-nombre"
          name="nombre"
          type="text"
          autoComplete="name"
          maxLength={80}
          value={nombre}
          onChange={(e) => setNombre(e.target.value)}
          aria-invalid={!!errores.nombre}
          aria-describedby={errores.nombre ? "cf-nombre-err" : undefined}
          required
        />
        {err("nombre")}
      </div>

      <div className="cf-field">
        <label htmlFor="cf-correo">Correo</label>
        <input
          id="cf-correo"
          name="correo"
          type="email"
          inputMode="email"
          autoComplete="email"
          maxLength={160}
          value={correo}
          onChange={(e) => setCorreo(e.target.value)}
          aria-invalid={!!errores.correo}
          aria-describedby={errores.correo ? "cf-correo-err" : undefined}
          required
        />
        {err("correo")}
      </div>

      <div className="cf-field">
        <label htmlFor="cf-asunto">Asunto <span className="cf-opt">opcional</span></label>
        <input
          id="cf-asunto"
          name="asunto"
          type="text"
          autoComplete="off"
          maxLength={140}
          value={asunto}
          onChange={(e) => setAsunto(e.target.value)}
          aria-invalid={!!errores.asunto}
          aria-describedby={errores.asunto ? "cf-asunto-err" : undefined}
        />
        {err("asunto")}
      </div>

      <div className="cf-field">
        <label htmlFor="cf-mensaje">Mensaje</label>
        <textarea
          id="cf-mensaje"
          name="mensaje"
          rows={6}
          maxLength={4000}
          value={mensaje}
          onChange={(e) => setMensaje(e.target.value)}
          aria-invalid={!!errores.mensaje}
          aria-describedby={errores.mensaje ? "cf-mensaje-err" : undefined}
          required
        />
        {err("mensaje")}
      </div>

      <p className={`cf-status ${estado.kind === "ok" ? "is-ok" : ""} ${estado.kind === "err" ? "is-err" : ""}`} role="status" aria-live="polite">{estado.msg}</p>
      <button type="submit" className="cf-submit" disabled={enviando}>{enviando ? "Enviando…" : "Enviar mensaje"}</button>
    </form>
  );
}
