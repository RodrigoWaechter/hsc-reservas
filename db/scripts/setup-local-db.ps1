param(
  [string]$PostgresUser = 'postgres',
  [string]$PostgresPassword,
  [string]$OwnerPassword,
  [string]$AppPassword
)

$ErrorActionPreference = 'Stop'

if (-not $OwnerPassword) {
  $OwnerPassword = [guid]::NewGuid().ToString('N') + [guid]::NewGuid().ToString('N')
}
if (-not $AppPassword) {
  $AppPassword = [guid]::NewGuid().ToString('N') + [guid]::NewGuid().ToString('N')
}
if (-not $PostgresPassword) {
  $PostgresPassword = Read-Host "Senha do superusuario $PostgresUser"
}

$psqlPath = $null
$cmd = Get-Command psql -ErrorAction SilentlyContinue
if ($cmd) { $psqlPath = $cmd.Source }
if (-not $psqlPath) {
  $pgRoot = 'C:\Program Files\PostgreSQL'
  if (Test-Path $pgRoot) {
    $ver = Get-ChildItem $pgRoot -Directory | Sort-Object Name -Descending | Select-Object -First 1
    $cand = Join-Path $ver.FullName 'bin\psql.exe'
    if (Test-Path $cand) { $psqlPath = $cand }
  }
}
if (-not $psqlPath) {
  throw 'psql.exe nao encontrado. Instale o PostgreSQL ou ajuste o caminho no script.'
}

function Invoke-Sql {
  param([string]$Db, [string]$User, [string]$Password, [string]$Sql)
  $env:PGPASSWORD = $Password
  & $psqlPath -h localhost -p 5432 -U $User -d $Db -v ON_ERROR_STOP=1 -c $Sql
  if ($LASTEXITCODE -ne 0) {
    throw "Falha ao executar SQL no banco [$Db]: $Sql"
  }
}

# 1. Roles da aplicacao (cria ou reajusta a senha)
$rolesSql = @"
DO `$do`$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'hsc_owner') THEN
    CREATE ROLE hsc_owner LOGIN PASSWORD '$OwnerPassword';
  ELSE
    ALTER ROLE hsc_owner LOGIN PASSWORD '$OwnerPassword';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'hsc_app') THEN
    CREATE ROLE hsc_app LOGIN PASSWORD '$AppPassword';
  ELSE
    ALTER ROLE hsc_app LOGIN PASSWORD '$AppPassword';
  END IF;
END
`$do`$;
"@
Invoke-Sql 'postgres' $PostgresUser $PostgresPassword $rolesSql

# 2. Banco de dados (so cria se nao existir)
$row = & $psqlPath -h localhost -p 5432 -U $PostgresUser -d postgres -tAc `
  "SELECT COUNT(*) FROM pg_database WHERE datname = 'hsc_reservas'"
if ([int]($row -join '') -eq 0) {
  Invoke-Sql 'postgres' $PostgresUser $PostgresPassword 'CREATE DATABASE hsc_reservas OWNER hsc_owner;'
}

# 3. Schema app e permissoes padrao para o papel de execucao
$grantSql = @"
CREATE SCHEMA IF NOT EXISTS app AUTHORIZATION hsc_owner;
GRANT USAGE ON SCHEMA app TO hsc_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA app GRANT ALL ON TABLES TO hsc_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA app GRANT ALL ON SEQUENCES TO hsc_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA app GRANT EXECUTE ON FUNCTIONS TO hsc_app;
ALTER ROLE hsc_owner CREATEDB;
"@
Invoke-Sql 'hsc_reservas' $PostgresUser $PostgresPassword $grantSql

Write-Output ''
Write-Output 'Banco, roles e schema criados com sucesso.'
Write-Output "Senhas geradas -> hsc_owner: $OwnerPassword | hsc_app: $AppPassword"
Write-Output ''
Write-Output 'Linhas para o .env:'
Write-Output "DATABASE_URL_OWNER=postgres://hsc_owner:$OwnerPassword@localhost:5432/hsc_reservas"
Write-Output "DATABASE_URL_APP=postgres://hsc_app:$AppPassword@localhost:5432/hsc_reservas"
