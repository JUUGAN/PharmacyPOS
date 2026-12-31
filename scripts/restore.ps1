#Requires -Version 5.1
<#
.SYNOPSIS
    MediFlow POS — Restore a PostgreSQL backup.

.DESCRIPTION
    Lists available backups, prompts the user to pick one, then restores it.
    WARNING: This drops all existing data before restoring.

.PARAMETER BackupDir
    Directory containing pharmacy_*.sql backups.
    Default: C:\ProgramData\MediFlow\backups

.PARAMETER BackupFile
    Specific backup file to restore (overrides interactive selection).

.PARAMETER PgRestore
    Full path to the psql executable.
    Default: C:\Program Files\PostgreSQL\17\bin\psql.exe

.EXAMPLE
    .\restore.ps1
    .\restore.ps1 -BackupFile "C:\ProgramData\MediFlow\backups\pharmacy_2026-12-31_10-00-00.sql"
#>
param(
    [string]$BackupDir   = "C:\ProgramData\MediFlow\backups",
    [string]$BackupFile  = "",
    [string]$PsqlPath    = "C:\Program Files\PostgreSQL\17\bin\psql.exe"
)

Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

# ── Load .env ─────────────────────────────────────────────────────────────────
$envFile = Join-Path $PSScriptRoot "..\\.env"
if (Test-Path $envFile) {
    Get-Content $envFile | ForEach-Object {
        if ($_ -match "^\s*([^#=]+?)\s*=\s*(.*)\s*$") {
            $key = $Matches[1].Trim()
            $val = $Matches[2].Trim().Trim('"').Trim("'")
            if (-not [System.Environment]::GetEnvironmentVariable($key)) {
                [System.Environment]::SetEnvironmentVariable($key, $val, "Process")
            }
        }
    }
}

# ── Parse DATABASE_URL ────────────────────────────────────────────────────────
$dbUrl = $env:DATABASE_URL
if (-not $dbUrl) { Write-Error "DATABASE_URL not set in .env"; exit 1 }
if ($dbUrl -match "postgresql://([^:]+):([^@]+)@([^:/]+):?(\d*)/(.+)") {
    $dbUser = $Matches[1]; $dbPass = $Matches[2]
    $dbHost = $Matches[3]; $dbPort = if ($Matches[4]) { $Matches[4] } else { "5432" }
    $dbName = $Matches[5].Split("?")[0]
} else {
    Write-Error "Cannot parse DATABASE_URL"; exit 1
}

# ── Find psql ─────────────────────────────────────────────────────────────────
if (-not (Test-Path $PsqlPath)) {
    $found = Get-Command psql -ErrorAction SilentlyContinue
    if ($found) { $PsqlPath = $found.Source }
    else { Write-Error "psql not found at $PsqlPath and not in PATH"; exit 1 }
}

# ── Select backup file ────────────────────────────────────────────────────────
if (-not $BackupFile) {
    $backups = Get-ChildItem -Path $BackupDir -Filter "pharmacy_*.sql" |
        Sort-Object LastWriteTime -Descending

    if ($backups.Count -eq 0) {
        Write-Error "No backup files found in $BackupDir"; exit 1
    }

    Write-Host ""
    Write-Host "Available backups:"
    for ($i = 0; $i -lt $backups.Count; $i++) {
        $sizeKB = [math]::Round($backups[$i].Length / 1KB, 1)
        Write-Host "  [$($i+1)] $($backups[$i].Name)  ($sizeKB KB)"
    }
    Write-Host ""
    $choice = Read-Host "Enter number to restore (Ctrl+C to cancel)"
    $idx = [int]$choice - 1
    if ($idx -lt 0 -or $idx -ge $backups.Count) {
        Write-Error "Invalid selection"; exit 1
    }
    $BackupFile = $backups[$idx].FullName
}

if (-not (Test-Path $BackupFile)) {
    Write-Error "Backup file not found: $BackupFile"; exit 1
}

# ── Confirm ───────────────────────────────────────────────────────────────────
Write-Host ""
Write-Host "WARNING: This will REPLACE all data in database '$dbName' with:"
Write-Host "  $BackupFile"
Write-Host ""
$confirm = Read-Host "Type YES to continue"
if ($confirm -ne "YES") {
    Write-Host "Restore cancelled."; exit 0
}

# ── Restore ───────────────────────────────────────────────────────────────────
Write-Host "Restoring $BackupFile to '$dbName' ..."

$env:PGPASSWORD = $dbPass
try {
    # Drop all tables via psql, then restore
    $dropCmd = @"
DO `$`$ DECLARE
  r RECORD;
BEGIN
  FOR r IN (SELECT tablename FROM pg_tables WHERE schemaname = 'public') LOOP
    EXECUTE 'DROP TABLE IF EXISTS "' || r.tablename || '" CASCADE';
  END LOOP;
  FOR r IN (SELECT sequence_name FROM information_schema.sequences WHERE sequence_schema = 'public') LOOP
    EXECUTE 'DROP SEQUENCE IF EXISTS "' || r.sequence_name || '" CASCADE';
  END LOOP;
END `$`$;
"@
    $dropCmd | & $PsqlPath --host=$dbHost --port=$dbPort --username=$dbUser --no-password --dbname=$dbName

    # Restore from plain-text dump
    & $PsqlPath `
        --host=$dbHost `
        --port=$dbPort `
        --username=$dbUser `
        --no-password `
        --dbname=$dbName `
        --file=$BackupFile `
        --quiet

    if ($LASTEXITCODE -ne 0) { throw "psql exited with code $LASTEXITCODE" }
} finally {
    Remove-Item Env:\PGPASSWORD -ErrorAction SilentlyContinue
}

Write-Host ""
Write-Host "Restore complete. The database '$dbName' has been restored from:"
Write-Host "  $BackupFile"
Write-Host ""
Write-Host "Restart the MediFlow server for changes to take effect."
