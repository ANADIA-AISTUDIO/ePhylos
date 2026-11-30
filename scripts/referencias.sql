CREATE TABLE IF NOT EXISTS referencias (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  referencia TEXT NOT NULL,
  nombre TEXT NOT NULL,
  correo TEXT NOT NULL,
  monto_bs REAL,
  tasa REAL,
  plan TEXT,
  fecha TEXT NOT NULL,
  user_agent TEXT,
  created_at TEXT DEFAULT (datetime('now'))
);
