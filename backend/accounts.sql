CREATE TABLE IF NOT EXISTS pi_accounts (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    org text NOT NULL,
    username text NOT NULL,
    role text NOT NULL CHECK (role IN ('owner','editor','viewer')),
    project text,
    password_hash text,
    active boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (org,username),
    FOREIGN KEY (org,project) REFERENCES bi_projects(org,slug),
    CHECK (role <> 'owner' OR project IS NULL)
);
CREATE TABLE IF NOT EXISTS pi_sessions (
    fingerprint text PRIMARY KEY,
    account_id bigint NOT NULL REFERENCES pi_accounts(id),
    expires timestamptz NOT NULL DEFAULT now() + interval '8 hours'
);
CREATE INDEX IF NOT EXISTS pi_sessions_account ON pi_sessions(account_id);
CREATE TABLE IF NOT EXISTS pi_invites (
    fingerprint text PRIMARY KEY,
    account_id bigint NOT NULL UNIQUE REFERENCES pi_accounts(id),
    expires timestamptz NOT NULL DEFAULT now() + interval '24 hours'
);
CREATE TABLE IF NOT EXISTS pi_login_limits (
    fingerprint text PRIMARY KEY,
    attempts integer NOT NULL,
    until_at timestamptz NOT NULL
);
