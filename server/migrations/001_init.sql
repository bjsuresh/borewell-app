-- One row per borewell business. `rev` goes up by one for every record written;
-- devices ask for everything after the last rev they have seen.
CREATE TABLE companies (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name        text NOT NULL,
  rev         bigint NOT NULL DEFAULT 0,
  created_at  timestamptz NOT NULL DEFAULT now()
);

-- People who can sign in. A technician is linked to their record in `employees`.
CREATE TABLE users (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id            uuid NOT NULL REFERENCES companies ON DELETE CASCADE,
  phone                 text NOT NULL UNIQUE,
  name                  text NOT NULL,
  role                  text NOT NULL CHECK (role IN ('owner', 'office', 'technician')),
  employee_id           text,
  password_hash         text NOT NULL,
  recovery_hash         text,
  must_change_password  boolean NOT NULL DEFAULT false,
  active                boolean NOT NULL DEFAULT true,
  created_at            timestamptz NOT NULL DEFAULT now(),
  last_login_at         timestamptz,
  CHECK (role <> 'technician' OR employee_id IS NOT NULL)
);
CREATE INDEX users_company ON users (company_id);

-- Only a SHA-256 of each session token is stored.
CREATE TABLE sessions (
  token_hash    bytea PRIMARY KEY,
  user_id       uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  device        text,
  created_at    timestamptz NOT NULL DEFAULT now(),
  last_used_at  timestamptz NOT NULL DEFAULT now(),
  expires_at    timestamptz NOT NULL
);
CREATE INDEX sessions_user ON sessions (user_id);

-- Every business record: bills, jobs, invoices, transactions and so on.
-- A deleted record stays as an empty tombstone so other devices learn about it.
CREATE TABLE records (
  company_id  uuid NOT NULL REFERENCES companies ON DELETE CASCADE,
  collection  text NOT NULL,
  id          text NOT NULL,
  data        jsonb NOT NULL,
  rev         bigint NOT NULL,
  deleted     boolean NOT NULL DEFAULT false,
  updated_at  timestamptz NOT NULL DEFAULT now(),
  updated_by  uuid REFERENCES users ON DELETE SET NULL,
  PRIMARY KEY (company_id, collection, id)
);
CREATE UNIQUE INDEX records_rev ON records (company_id, rev);
