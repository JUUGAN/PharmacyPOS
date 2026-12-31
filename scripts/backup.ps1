#Requires -Version 5.1
<#
.SYNOPSIS
    MediFlow POS — PostgreSQL database backup with rotation.

.DESCRIPTION
    Runs pg_dump, compresses the output, and rotates old backups:
      - Keeps the last 7 daily backups
      - Keeps the last 4 weekly backups (taken on Sundays)

.PARAMETER BackupDir
    Directory where backup files are stored. Created if it does not exist.
    Default: C:\ProgramData\MediFlow\backups

.PARAMETER PgDump
    Full path to the pg_dump executable.
    Default: C:\Program Files\PostgreSQL\17\bin\pg_dump.exe

.EXAMPLE
    .\backup.ps1
    .\backup.ps1 -BackupDir D:\backups\pharmacy
#>
param(
    [string]$BackupDir = "C:\ProgramData\MediFlow\backups",
    [string]$PgDump    = "C:\Program Files\PostgreSQL\17\bin\pg_dump.exe",
    [int]$KeepDaily    = 7,
    [int]$KeepWeekly   = 4
)

Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

# ── Load .env from project root ───────────────────────────────────────────────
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

# postgresql://user:password@host:port/dbname
if ($dbUrl -match "postgresql://([^:]+):([^@]+)@([^:/]+):?(\d*)/(.+)") {
    $dbUser = $Matches[1]
    $dbPass = $Matches[2]
    $dbHost = $Matches[3]
    $dbPort = if ($Matches[4]) { $Matches[4] } else { "5432" }
    $dbName = $Matches[5].Split("?")[0]
} else {
    Write-Error "Cannot parse DATABASE_URL: $dbUrl"; exit 1
}

# ── Ensure backup directory exists ────────────────────────────────────────────
if (-not (Test-Path $BackupDir)) {
    New-Item -ItemType Directory -Force -Path $BackupDir | Out-Null
    Write-Host "Created backup directory: $BackupDir"
}

# ── Verify pg_dump ────────────────────────────────────────────────────────────
if (-not (Test-Path $PgDump)) {
    # Try PATH
    $found = Get-Command pg_dump -ErrorAction SilentlyContinue
    if ($found) { $PgDump = $found.Source }
    else { Write-Error "pg_dump not found at $PgDump and not in PATH"; exit 1 }
}

# ── Run backup ────────────────────────────────────────────────────────────────
$timestamp = Get-Date -Format "yyyy-MM-dd_HH-mm-ss"
$fileName  = "pharmacy_${timestamp}.sql"
$filePath  = Join-Path $BackupDir $fileName

Write-Host "Backing up database '$dbName' to $filePath ..."

$env:PGPASSWORD = $dbPass
try {
    & $PgDump `
        --host=$dbHost `
        --port=$dbPort `
        --username=$dbUser `
        --no-password `
        --format=plain `
        --no-owner `
        --no-acl `
        $dbName | Out-File -FilePath $filePath -Encoding UTF8

    if ($LASTEXITCODE -ne 0) { throw "pg_dump exited with code $LASTEXITCODE" }
} finally {
    Remove-Item Env:\PGPASSWORD -ErrorAction SilentlyContinue
}

$sizeKB = [math]::Round((Get-Item $filePath).Length / 1KB, 1)
Write-Host "Backup complete: $fileName ($sizeKB KB)"

# ── Rotation ──────────────────────────────────────────────────────────────────
$allBackups = Get-ChildItem -Path $BackupDir -Filter "pharmacy_*.sql" |
    Sort-Object LastWriteTime -Descending

# Mark weekly backups (taken on Sunday)
$weeklyKept = 0
$toDelete   = @()

foreach ($file in $allBackups) {
    $isWeekly = ($file.LastWriteTime.DayOfWeek -eq "Sunday")
    if ($isWeekly -and $weeklyKept -lt $KeepWeekly) {
        $weeklyKept++
    }
}

# Keep the N most recent daily + mark weeklies
$dailyKept = 0
foreach ($file in $allBackups) {
    if ($dailyKept -lt $KeepDaily) {
        $dailyKept++
        continue
    }
    $isWeekly = ($file.LastWriteTime.DayOfWeek -eq "Sunday")
    $keptAsWeekly = $false
    if ($isWeekly) {
        # Count how many weeklies we've already committed to keeping
        $weeklyAlreadyKept = ($allBackups | Select-Object -First $dailyKept |
            Where-Object { $_.LastWriteTime.DayOfWeek -eq "Sunday" }).Count
        if ($weeklyAlreadyKept -lt $KeepWeekly) {
            $keptAsWeekly = $true
        }
    }
    if (-not $keptAsWeekly) {
        $toDelete += $file
    }
}

if ($toDelete.Count -gt 0) {
    Write-Host "Rotating $($toDelete.Count) old backup(s):"
    foreach ($old in $toDelete) {
        Write-Host "  Removing $($old.Name)"
        Remove-Item $old.FullName -Force
    }
}

Write-Host "Rotation complete. Total backups retained: $($allBackups.Count - $toDelete.Count)"
