CREATE TABLE contas_state (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  owner TEXT,
  revision INTEGER NOT NULL CHECK (revision > 0),
  payload TEXT NOT NULL
);
