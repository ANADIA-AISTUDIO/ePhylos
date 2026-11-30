/** Calendario editorial de ePhylos.
 *  El mes 0 (diciembre de 2026) abre el 26 de noviembre de 2026, día del lanzamiento.
 *  Cada mes siguiente empieza el día 1.
 *  La comparación usa la fecha civil de America/Caracas.
 *  EPHYLOS_AS_OF=YYYY-MM-DD (o una fecha ISO) adelanta el reloj solo en el build.
 */

const MES0_OPEN = "2026-11-26";

export const TIMEZONE = "America/Caracas";

export const MONTHS_ES = [
  "enero",
  "febrero",
  "marzo",
  "abril",
  "mayo",
  "junio",
  "julio",
  "agosto",
  "septiembre",
  "octubre",
  "noviembre",
  "diciembre",
] as const;

export interface Edition {
  mes: number;
  /** 2026-12-01 */
  inicio: string;
  nombre: string;
  anuncio: string;
  ancla: string;
}

export function mesFromNumero(numero: number): number {
  return Math.floor((numero - 1) / 5);
}

function editionMonthStart(mes: number): string {
  const date = new Date(Date.UTC(2026, 11 + mes, 1));
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, "0");
  return `${year}-${month}-01`;
}

/** Fecha en que el mes pasa a poder leerse. El nombre de la edición sigue siendo el mes editorial. */
export function editionStartISO(mes: number): string {
  return mes === 0 ? MES0_OPEN : editionMonthStart(mes);
}

export function editionMeta(mes: number): Edition {
  const inicio = editionStartISO(mes);
  const label = editionMonthStart(mes);
  const [year, month] = label.split("-").map(Number);
  const nombreMes = MONTHS_ES[month - 1];
  const nombre = `${nombreMes.charAt(0).toUpperCase()}${nombreMes.slice(1)} ${year}`;
  return {
    mes,
    inicio,
    nombre,
    anuncio: `Próximamente · ${nombreMes} ${year}`,
    ancla: `mes-${mes}`,
  };
}

function parseAsOf(value: string): Date {
  const trimmed = value.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    return new Date(`${trimmed}T12:00:00-04:00`);
  }
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) {
    throw new Error(`EPHYLOS_AS_OF no es una fecha válida: ${value}`);
  }
  return parsed;
}

/** Fecha civil YYYY-MM-DD en America/Caracas. */
export function caracasDate(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

export function referenceDate(): string {
  const override = process.env.EPHYLOS_AS_OF;
  const instant = override ? parseAsOf(override) : new Date();
  return caracasDate(instant);
}

export function isEditionOpen(mes: number, today = referenceDate()): boolean {
  return today >= editionStartISO(mes);
}
