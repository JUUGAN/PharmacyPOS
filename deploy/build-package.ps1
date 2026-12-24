# MediFlow Pharmacy POS — Build Deployment Package
# Run from the project root to produce a clean zip ready for client installation
# Usage: .\deploy\build-package.ps1

param(
    [string]$Version = "1.0",
    [string]$OutputDir = "$PSScriptRoot"
)

$ErrorActionPreference = "Stop"
$ProjectRoot = Split-Path -Parent $PSScriptRoot
$PackageName = "MediFlow-POS-v$Version"
$TempDir = "$env:TEMP\$PackageName"
$ZipPath = "$OutputDir\$PackageName.zip"

function Write-Step($msg) { Write-Host "`n>>> $msg" -ForegroundColor Cyan }
function Write-Ok($msg)   { Write-Host "    OK: $msg" -ForegroundColor Green }

Write-Host ""
Write-Host "============================================" -ForegroundColor Cyan
Write-Host "   MediFlow POS — Build Package v$Version  " -ForegroundColor Cyan
Write-Host "============================================" -ForegroundColor Cyan

# Clean temp dir
if (Test-Path $TempDir) { Remove-Item $TempDir -Recurse -Force }
New-Item -ItemType Directory -Path $TempDir | Out-Null

# ── 1. Build the React client ─────────────────────────────────────────────────
Write-Step "Building React client..."
Set-Location "$ProjectRoot\client"
npm run build
Write-Ok "Client built"

# ── 2. Copy server source ─────────────────────────────────────────────────────
Write-Step "Copying server files..."
$serverDest = "$TempDir\server"
New-Item -ItemType Directory -Path $serverDest | Out-Null
Copy-Item "$ProjectRoot\server\src"         "$serverDest\src"         -Recurse
Copy-Item "$ProjectRoot\server\package.json" "$serverDest\package.json"
Copy-Item "$ProjectRoot\server\package-lock.json" "$serverDest\package-lock.json" -ErrorAction SilentlyContinue
Copy-Item "$ProjectRoot\server\tsconfig.json" "$serverDest\tsconfig.json"
Write-Ok "Server source copied"

# ── 3. Copy client build output ───────────────────────────────────────────────
Write-Step "Copying client build..."
$clientDest = "$TempDir\client"
New-Item -ItemType Directory -Path $clientDest | Out-Null
Copy-Item "$ProjectRoot\client\dist"         "$clientDest\dist" -Recurse
Copy-Item "$ProjectRoot\client\package.json" "$clientDest\package.json"
Copy-Item "$ProjectRoot\client\package-lock.json" "$clientDest\package-lock.json" -ErrorAction SilentlyContinue
Write-Ok "Client build copied"

# ── 4. Copy Prisma files ──────────────────────────────────────────────────────
Write-Step "Copying Prisma schema and migrations..."
$prismaDest = "$TempDir\prisma"
New-Item -ItemType Directory -Path $prismaDest | Out-Null
Copy-Item "$ProjectRoot\prisma\schema.prisma" "$prismaDest\schema.prisma"
if (Test-Path "$ProjectRoot\prisma\migrations") {
    Copy-Item "$ProjectRoot\prisma\migrations" "$prismaDest\migrations" -Recurse
}
Write-Ok "Prisma files copied"

# ── 5. Copy root package files ────────────────────────────────────────────────
Write-Step "Copying root package files..."
Copy-Item "$ProjectRoot\package.json" "$TempDir\package.json"
Copy-Item "$ProjectRoot\package-lock.json" "$TempDir\package-lock.json" -ErrorAction SilentlyContinue
if (Test-Path "$ProjectRoot\tsconfig.json") {
    Copy-Item "$ProjectRoot\tsconfig.json" "$TempDir\tsconfig.json"
}
Write-Ok "Root package files copied"

# ── 6. Copy deploy/ files ─────────────────────────────────────────────────────
Write-Step "Copying deployment scripts..."
$deployDest = "$TempDir\deploy"
New-Item -ItemType Directory -Path $deployDest | Out-Null
Copy-Item "$PSScriptRoot\setup.ps1"   "$deployDest\setup.ps1"
Copy-Item "$PSScriptRoot\INSTALL.html" "$deployDest\INSTALL.html"
Write-Ok "Deploy scripts copied"

# ── 7. Create .env.example ────────────────────────────────────────────────────
Write-Step "Creating .env.example..."
@'
# Copy this file to .env and fill in values
# The setup.ps1 script creates .env automatically

DATABASE_URL="file:./prisma/pharmacy.db"
JWT_SECRET="change-this-to-a-random-string"
PORT=3001
NODE_ENV=production
'@ | Set-Content "$TempDir\.env.example"
Write-Ok ".env.example created"

# ── 8. Create start-server.ps1 ────────────────────────────────────────────────
Write-Step "Creating start-server.ps1..."
@'
# Start MediFlow POS Server
# Keep this window open while using the system

$AppDir = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location "$AppDir\server"

Write-Host "Starting MediFlow POS server..." -ForegroundColor Cyan
Write-Host "Open your browser at: http://localhost:3001" -ForegroundColor Green
Write-Host "Press Ctrl+C to stop.`n" -ForegroundColor Yellow

node -r ts-node/register src/index.ts
'@ | Set-Content "$TempDir\start-server.ps1"
Write-Ok "start-server.ps1 created"

# ── 9. Zip everything ─────────────────────────────────────────────────────────
Write-Step "Creating ZIP archive..."
if (Test-Path $ZipPath) { Remove-Item $ZipPath -Force }
Compress-Archive -Path "$TempDir\*" -DestinationPath $ZipPath
Write-Ok "ZIP created: $ZipPath"

# Cleanup
Remove-Item $TempDir -Recurse -Force

$size = [math]::Round((Get-Item $ZipPath).Length / 1MB, 1)
Write-Host ""
Write-Host "============================================" -ForegroundColor Green
Write-Host "   Package ready!                           " -ForegroundColor Green
Write-Host "============================================" -ForegroundColor Green
Write-Host ""
Write-Host "   File : $ZipPath" -ForegroundColor White
Write-Host "   Size : ${size} MB" -ForegroundColor White
Write-Host ""
Write-Host "   What to do at the client site:" -ForegroundColor Yellow
Write-Host "   1. Copy MediFlow-POS-v$Version.zip to C:\" -ForegroundColor White
Write-Host "   2. Extract to C:\PharmacyPOS" -ForegroundColor White
Write-Host "   3. Open INSTALL.html for step-by-step guide" -ForegroundColor White
Write-Host "   4. Run: deploy\setup.ps1 (as Admin)" -ForegroundColor White
Write-Host ""
