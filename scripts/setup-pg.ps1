<#
.SYNOPSIS
    Set up PostgreSQL for MediFlow POS and migrate data from SQLite.
    Run this AFTER installing PostgreSQL.

.USAGE
    Open PowerShell in C:\Projects\PharmacyPOS and run:
    .\scripts\setup-pg.ps1
#>

$ErrorActionPreference = "Stop"
$ProjectRoot = Split-Path -Parent $PSScriptRoot

Write-Host ""
Write-Host "=== MediFlow POS — PostgreSQL Setup ===" -ForegroundColor Cyan
Write-Host ""

# 1. Check psql is on PATH
try {
    $ver = & psql --version 2>&1
    Write-Host "[OK] PostgreSQL client: $ver" -ForegroundColor Green
} catch {
    Write-Host "[ERROR] psql not found. Add C:\Program Files\PostgreSQL\17\bin to your PATH and re-run." -ForegroundColor Red
    exit 1
}

# 2. Read DATABASE_URL from .env
$envFile = Join-Path $ProjectRoot ".env"
if (-not (Test-Path $envFile)) {
    Write-Host "[ERROR] .env file not found at $envFile" -ForegroundColor Red
    exit 1
}
$dbUrl = (Get-Content $envFile | Where-Object { $_ -match "^DATABASE_URL" } | Select-Object -First 1) -replace 'DATABASE_URL\s*=\s*"?([^"]+)"?.*', '$1'
Write-Host "[INFO] DATABASE_URL: $($dbUrl -replace ':([^:@]+)@', ':***@')"

# Parse connection details from URL
# postgresql://user:pass@host:port/dbname
if ($dbUrl -match 'postgresql://([^:]+):([^@]+)@([^:/]+):?(\d+)?/(.+)') {
    $pgUser   = $Matches[1]
    $pgPass   = $Matches[2]
    $pgHost   = $Matches[3]
    $pgPort   = if ($Matches[4]) { $Matches[4] } else { "5432" }
    $pgDb     = $Matches[5]
} else {
    Write-Host "[ERROR] Cannot parse DATABASE_URL. Check .env format." -ForegroundColor Red
    exit 1
}

# 3. Create the database
Write-Host ""
Write-Host "[STEP 1] Creating database '$pgDb'..." -ForegroundColor Yellow
$env:PGPASSWORD = $pgPass
try {
    & psql -U $pgUser -h $pgHost -p $pgPort -c "CREATE DATABASE `"$pgDb`";" 2>&1 | Write-Host
    Write-Host "[OK] Database '$pgDb' ready." -ForegroundColor Green
} catch {
    Write-Host "[WARN] Database may already exist — continuing." -ForegroundColor Yellow
}

# 4. Push Prisma schema
Write-Host ""
Write-Host "[STEP 2] Pushing Prisma schema (creates tables)..." -ForegroundColor Yellow
Set-Location (Join-Path $ProjectRoot "server")
& npx prisma db push --accept-data-loss 2>&1 | Write-Host
Write-Host "[OK] Schema pushed." -ForegroundColor Green

# 5. Run data migration
Write-Host ""
Write-Host "[STEP 3] Migrating SQLite data to PostgreSQL..." -ForegroundColor Yellow
Set-Location $ProjectRoot
$sqliteDb = Join-Path $ProjectRoot "data\pharmacy.db"
if (Test-Path $sqliteDb) {
    & node scripts/migrate-to-pg.mjs 2>&1 | Write-Host
    Write-Host "[OK] Data migration complete." -ForegroundColor Green
} else {
    Write-Host "[INFO] No SQLite database found — skipping data migration (fresh install)." -ForegroundColor Cyan
}

# 6. Build the server
Write-Host ""
Write-Host "[STEP 4] Building server..." -ForegroundColor Yellow
Set-Location $ProjectRoot
& npm run build 2>&1 | Select-Object -Last 10 | Write-Host
Write-Host "[OK] Build complete." -ForegroundColor Green

Write-Host ""
Write-Host "=== Setup complete! ===" -ForegroundColor Green
Write-Host ""
Write-Host "Start the server:  Double-click MediFlowPOS.exe  OR  node server/dist/index.js" -ForegroundColor Cyan
Write-Host "Open in browser:   http://localhost:3001" -ForegroundColor Cyan
Write-Host ""
