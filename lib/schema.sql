CREATE TABLE IF NOT EXISTS users (
  id            integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  login         text NOT NULL UNIQUE,
  name          text NOT NULL,
  role          text NOT NULL CHECK (role IN ('manager', 'owner')),
  password_hash text NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash text PRIMARY KEY,
  user_id    integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL
);

CREATE TABLE IF NOT EXISTS login_failures (
  id  integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  key text NOT NULL,
  at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS login_failures_key ON login_failures (key, at);

CREATE TABLE IF NOT EXISTS clients (
  id         integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name       text NOT NULL,
  phone      text NOT NULL DEFAULT '',
  manager_id integer NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS clients_manager ON clients (manager_id);

-- Гроші зберігаємо в копійках, цілим числом.
-- stage - лише те, що ставить людина. «Частково оплачено» й «оплачено» рахуються з оплат.
CREATE TABLE IF NOT EXISTS invoices (
  id          integer GENERATED ALWAYS AS IDENTITY (START WITH 1001) PRIMARY KEY,
  client_id   integer NOT NULL REFERENCES clients(id),
  subject     text NOT NULL,
  amount      bigint NOT NULL CHECK (amount > 0),
  issued_on   date NOT NULL,
  due_on      date NOT NULL,
  stage       text NOT NULL DEFAULT 'issued' CHECK (stage IN ('issued', 'awaiting', 'refund')),
  request_key uuid NOT NULL UNIQUE,
  created_at  timestamptz NOT NULL DEFAULT now(),
  CHECK (due_on >= issued_on)
);
CREATE INDEX IF NOT EXISTS invoices_client ON invoices (client_id);

CREATE TABLE IF NOT EXISTS payments (
  id          integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  invoice_id  integer NOT NULL REFERENCES invoices(id),
  amount      bigint NOT NULL CHECK (amount > 0),
  paid_on     date NOT NULL,
  note        text NOT NULL DEFAULT '',
  created_by  integer NOT NULL REFERENCES users(id),
  request_key uuid NOT NULL UNIQUE,
  created_at  timestamptz NOT NULL DEFAULT now(),
  voided_at   timestamptz,
  voided_by   integer REFERENCES users(id)
);
CREATE INDEX IF NOT EXISTS payments_invoice ON payments (invoice_id);

CREATE TABLE IF NOT EXISTS events (
  id         integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  invoice_id integer NOT NULL REFERENCES invoices(id),
  user_id    integer NOT NULL REFERENCES users(id),
  text       text NOT NULL,
  at         timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS events_invoice ON events (invoice_id);
