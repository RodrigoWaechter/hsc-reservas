#!/bin/sh
# Inicializacao do Postgres em contêiner (M8): replica o papel do
# db/scripts/setup-local-db.ps1 — roles, dono do banco, schema app e
# permissoes basicas. As politicas RLS e funcoes SQL sao aplicadas
# depois pelo servico "preparo" (migracoes + db/functions).
# Executa apenas na primeira inicializacao do volume de dados.
set -eu

if [ -z "${HSC_OWNER_PASSWORD:-}" ] || [ -z "${HSC_APP_PASSWORD:-}" ]; then
  echo "Defina HSC_OWNER_PASSWORD e HSC_APP_PASSWORD no docker/.env" >&2
  exit 1
fi

psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" <<SQL
DO \$do\$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'hsc_owner') THEN
    CREATE ROLE hsc_owner LOGIN PASSWORD '$HSC_OWNER_PASSWORD';
  ELSE
    ALTER ROLE hsc_owner LOGIN PASSWORD '$HSC_OWNER_PASSWORD';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'hsc_app') THEN
    CREATE ROLE hsc_app LOGIN PASSWORD '$HSC_APP_PASSWORD';
  ELSE
    ALTER ROLE hsc_app LOGIN PASSWORD '$HSC_APP_PASSWORD';
  END IF;
END
\$do\$;

ALTER DATABASE $POSTGRES_DB OWNER TO hsc_owner;
ALTER ROLE hsc_owner CREATEDB;
CREATE SCHEMA IF NOT EXISTS app AUTHORIZATION hsc_owner;
GRANT USAGE ON SCHEMA app TO hsc_app;
SQL

echo "Roles hsc_owner/hsc_app e schema app prontos."
