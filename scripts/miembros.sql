-- Migración no destructiva (2026-11-26). Mantiene las filas existentes de `referencias`.
-- Ejecutar una sola vez:
--   npx wrangler d1 execute ephylos-referencias --remote --file=scripts/miembros.sql
ALTER TABLE referencias ADD COLUMN identificacion TEXT;
ALTER TABLE referencias ADD COLUMN telefono TEXT;
ALTER TABLE referencias ADD COLUMN monto_usd REAL;
ALTER TABLE referencias ADD COLUMN miembro_id INTEGER;
ALTER TABLE referencias ADD COLUMN actualizado TEXT;

CREATE TABLE IF NOT EXISTS miembros (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  identificacion TEXT NOT NULL UNIQUE,
  nombre TEXT NOT NULL,
  correo TEXT NOT NULL UNIQUE,
  telefono TEXT,
  plan TEXT,
  estado TEXT NOT NULL DEFAULT 'pendiente_verificacion',
  clave_hash TEXT NOT NULL,
  debe_cambiar_clave INTEGER NOT NULL DEFAULT 1,
  clave_enviada INTEGER NOT NULL DEFAULT 0,
  reset_hash TEXT,
  reset_expira TEXT,
  intentos_fallidos INTEGER NOT NULL DEFAULT 0,
  bloqueado_hasta TEXT,
  user_agent TEXT,
  creado TEXT NOT NULL,
  actualizado TEXT,
  ultimo_acceso TEXT
);
CREATE INDEX IF NOT EXISTS idx_referencias_miembro ON referencias(miembro_id);
