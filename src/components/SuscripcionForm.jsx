import { useEffect, useState } from "react";
import PhoneInput, { isValidPhoneNumber } from "react-phone-number-input";
import flags from "react-phone-number-input/flags";
import es from "react-phone-number-input/locale/es";
import "react-phone-number-input/style.css";

const PLANES = [
  { id: "mensual", nombre: "Mensual", usd: 7 },
  { id: "trimestral", nombre: "Trimestral", usd: 17 },
  { id: "semestral", nombre: "Semestral", usd: 34 },
];
const fmtBs = new Intl.NumberFormat("es-VE", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function SuscripcionForm({ correoAviso = "anadiaaistudio@gmail.com" }) {
  const [tipo, setTipo] = useState("V");
  const [numero, setNumero] = useState("");
  const [nombre, setNombre] = useState("");
  const [correo, setCorreo] = useState("");
  const [telefono, setTelefono] = useState();
  const [plan, setPlan] = useState("mensual");
  const [tasa, setTasa] = useState(null);
  const [referencia, setReferencia] = useState("");
  const [errores, setErrores] = useState({});
  const [estado, setEstado] = useState({ kind: "", msg: "" });
  const [enviando, setEnviando] = useState(false);
  const [listo, setListo] = useState(null);

  useEffect(() => {
    const leer = (d) => {
      if (!d) return;
      if (d.plan) setPlan(d.plan);
      setTasa(Number.isFinite(d.tasa) ? d.tasa : null);
    };
    leer(window.__ephylosPlan);
    const on = (ev) => leer(ev.detail);
    window.addEventListener("ephylos:plan", on);
    return () => window.removeEventListener("ephylos:plan", on);
  }, []);

  const elegir = (id) => {
    setPlan(id);
    window.dispatchEvent(new CustomEvent("ephylos:elegir-plan", { detail: { plan: id } }));
  };

  const planSel = PLANES.find((p) => p.id === plan) || PLANES[0];
  const montoBs = tasa ? Number((tasa * planSel.usd).toFixed(2)) : null;
  const identificacion = tipo === "V" || tipo === "E" ? `${tipo}-${numero.trim()}` : numero.trim();

  function validar() {
    const e = {};
    if (numero.replace(/[^0-9A-Za-z]/g, "").length < 4) e.identificacion = "Indique su número de identificación.";
    if (nombre.trim().length < 3 || !/\s/.test(nombre.trim())) e.nombre = "Indique su nombre y apellido.";
    if (!EMAIL_RE.test(correo.trim())) e.correo = "Indique un correo válido.";
    if (!telefono || !isValidPhoneNumber(telefono)) e.telefono = "Indique un número telefónico válido.";
    if (!/^[0-9A-Za-z./-]{4,40}$/.test(referencia.trim())) e.referencia = "Indique el número de referencia del Pago Móvil.";
    return e;
  }

  async function onSubmit(ev) {
    ev.preventDefault();
    const e = validar();
    setErrores(e);
    if (Object.keys(e).length) {
      setEstado({ kind: "err", msg: "Revise los campos marcados." });
      const first = Object.keys(e)[0];
      document.getElementById(`sf-${first}`)?.focus();
      return;
    }
    setEnviando(true);
    setEstado({ kind: "", msg: "Enviando su suscripción…" });
    const payload = {
      identificacion,
      nombre: nombre.trim(),
      correo: correo.trim(),
      telefono,
      plan,
      tasa,
      monto_bs: montoBs,
      referencia: referencia.trim(),
    };
    let data = null;
    let apiOk = false;
    try {
      const res = await fetch("/api/suscribir", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify(payload),
      });
      data = await res.json().catch(() => null);
      apiOk = res.ok && data && data.ok;
      if (!apiOk && data && data.errores) setErrores(data.errores);
    } catch {
      apiOk = false;
    }

    // Aviso interno a Anadia AI Studio (sin contraseñas).
    if (apiOk || !data || !data.errores) {
      try {
        await fetch(`https://formsubmit.co/ajax/${encodeURIComponent(correoAviso)}`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Accept: "application/json" },
          body: JSON.stringify({
            _subject: "Nueva suscripción ePhylos",
            _template: "table",
            _captcha: "false",
            identificacion,
            nombre: payload.nombre,
            correo: payload.correo,
            telefono: payload.telefono,
            plan,
            monto_usd: planSel.usd,
            monto_bs: montoBs,
            tasa,
            referencia: payload.referencia,
            guardado_en_base: apiOk ? "sí" : "no",
          }),
        });
      } catch {
        /* el aviso es secundario */
      }
    }

    setEnviando(false);
    if (apiOk) {
      setListo(data);
      setEstado({ kind: "ok", msg: "" });
    } else if (data && data.error === "datos_en_uso") {
      setEstado({ kind: "err", msg: data.mensaje });
    } else if (data && data.errores) {
      setEstado({ kind: "err", msg: "Revise los campos marcados." });
    } else {
      setEstado({ kind: "err", msg: `No pudimos registrar su suscripción ahora. Escríbanos a ${correoAviso} con sus datos y el número de referencia.` });
    }
  }

  if (listo) {
    return (
      <div className="sf-done" role="status" aria-live="polite">
        <p className="sf-done-kicker">Suscripción recibida</p>
        <h3>Gracias, {nombre.trim().split(/\s+/)[0]}.</h3>
        <p>
          Registramos su referencia <strong>{referencia.trim()}</strong> del plan {planSel.nombre.toLowerCase()} ({planSel.usd} USD
          {montoBs ? ` · ${fmtBs.format(montoBs)} Bs` : ""}).
        </p>
        {listo.nuevo ? (
          listo.correo_enviado ? (
            <p>Le enviamos a <strong>{correo.trim()}</strong> una contraseña temporal y las instrucciones para entrar en <a href="/miembros/">Miembros</a>. Al entrar por primera vez le pediremos crear su propia contraseña.</p>
          ) : (
            <p>Creamos su cuenta de miembro. Le enviaremos a <strong>{correo.trim()}</strong> una contraseña temporal y las instrucciones para entrar en <a href="/miembros/">Miembros</a> cuando verifiquemos el pago.</p>
          )
        ) : (
          <p>Su cuenta de miembro ya existía: siga entrando en <a href="/miembros/">Miembros</a> con su contraseña de siempre.</p>
        )}
        <p className="sf-help">El alta queda sujeta a la verificación del pago.</p>
      </div>
    );
  }

  const err = (k) => errores[k] && <p className="sf-err" id={`sf-${k}-err`}>{errores[k]}</p>;

  return (
    <form className="sf" onSubmit={onSubmit} noValidate>
      <div className="sf-field">
        <label htmlFor="sf-identificacion">Número de identificación</label>
        <div className="sf-id-row">
          <select aria-label="Tipo de documento" value={tipo} onChange={(e) => setTipo(e.target.value)}>
            <option value="V">V</option>
            <option value="E">E</option>
            <option value="P">Pasaporte</option>
            <option value="O">Otro</option>
          </select>
          <input
            id="sf-identificacion"
            type="text"
            inputMode={tipo === "V" || tipo === "E" ? "numeric" : "text"}
            autoComplete="off"
            maxLength={30}
            placeholder={tipo === "V" || tipo === "E" ? "12345678" : "Número del documento"}
            value={numero}
            onChange={(e) => setNumero(e.target.value)}
            aria-invalid={!!errores.identificacion}
          />
        </div>
        <p className="sf-help">Cédula venezolana (V o E) o, si reside fuera, pasaporte u otro documento.</p>
        {err("identificacion")}
      </div>

      <div className="sf-field">
        <label htmlFor="sf-nombre">Nombre completo</label>
        <input id="sf-nombre" type="text" autoComplete="name" maxLength={120} value={nombre} onChange={(e) => setNombre(e.target.value)} aria-invalid={!!errores.nombre} />
        {err("nombre")}
      </div>

      <div className="sf-field">
        <label htmlFor="sf-correo">Correo electrónico</label>
        <input id="sf-correo" type="email" inputMode="email" autoComplete="email" maxLength={160} value={correo} onChange={(e) => setCorreo(e.target.value)} aria-invalid={!!errores.correo} />
        <p className="sf-help">Aquí recibirá su contraseña temporal para entrar en Miembros.</p>
        {err("correo")}
      </div>

      <div className="sf-field">
        <label htmlFor="sf-telefono">Número telefónico</label>
        <PhoneInput
          id="sf-telefono"
          className="sf-phone"
          international
          countryCallingCodeEditable={false}
          defaultCountry="VE"
          flags={flags}
          labels={es}
          value={telefono}
          onChange={setTelefono}
          autoComplete="tel"
          aria-invalid={!!errores.telefono}
        />
        {err("telefono")}
      </div>

      <div className="sf-field">
        <label htmlFor="sf-plan">Plan</label>
        <select id="sf-plan" className="sf-select" value={plan} onChange={(e) => elegir(e.target.value)}>
          {PLANES.map((p) => (
            <option key={p.id} value={p.id}>
              {p.nombre} · {p.usd} USD{tasa ? ` · ${fmtBs.format(Number((tasa * p.usd).toFixed(2)))} Bs` : ""}
            </option>
          ))}
        </select>
        {err("plan")}
      </div>

      <div className="sf-field">
        <label htmlFor="sf-referencia">Número de referencia del Pago Móvil</label>
        <input id="sf-referencia" type="text" inputMode="numeric" autoComplete="off" maxLength={40} placeholder="Ej.: 004512345678" value={referencia} onChange={(e) => setReferencia(e.target.value)} aria-invalid={!!errores.referencia} />
        {err("referencia")}
      </div>

      <div className="sf-total">
        <span>Total del plan {planSel.nombre.toLowerCase()}</span>
        <strong>{planSel.usd} USD{montoBs ? ` · ${fmtBs.format(montoBs)} Bs` : ""}</strong>
      </div>

      <p className={`sf-status ${estado.kind === "ok" ? "is-ok" : ""} ${estado.kind === "err" ? "is-err" : ""}`} role="status" aria-live="polite">{estado.msg}</p>
      <button type="submit" className="submit-btn" disabled={enviando}>{enviando ? "Enviando…" : "Completar suscripción"}</button>
      <p className="sf-help">Al enviar, creamos su cuenta de miembro y le enviamos una contraseña temporal por correo. El alta queda sujeta a la verificación del pago.</p>
    </form>
  );
}
