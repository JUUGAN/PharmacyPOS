# MediFlow Pharmacy POS — Setup Script
# Run this as Administrator on the client machine

$ErrorActionPreference = "Stop"
$AppDir = Split-Path -Parent $PSScriptRoot

function Write-Step($msg) { Write-Host "`n>>> $msg" -ForegroundColor Cyan }
function Write-Ok($msg)   { Write-Host "    OK: $msg" -ForegroundColor Green }
function Write-Fail($msg) { Write-Host "    ERROR: $msg" -ForegroundColor Red; exit 1 }

Write-Host ""
Write-Host "============================================" -ForegroundColor Cyan
Write-Host "   MediFlow Pharmacy POS — Setup Wizard    " -ForegroundColor Cyan
Write-Host "============================================" -ForegroundColor Cyan
Write-Host ""

# ── 1. Check Node.js ──────────────────────────────────────────────────────────
Write-Step "Checking Node.js..."
try {
    $nodeVersion = node --version 2>&1
    Write-Ok "Node.js $nodeVersion found"
} catch {
    Write-Fail "Node.js is not installed. Please install Node.js 20+ from https://nodejs.org and run this script again."
}

# ── 2. Install dependencies ───────────────────────────────────────────────────
Write-Step "Installing server dependencies..."
Set-Location "$AppDir\server"
npm install --omit=dev
Write-Ok "Server dependencies installed"

Write-Step "Installing client dependencies..."
Set-Location "$AppDir\client"
npm install --omit=dev
Write-Ok "Client dependencies installed"

Set-Location $AppDir
npm install --omit=dev
Write-Ok "Root dependencies installed"

# ── 3. Build client ───────────────────────────────────────────────────────────
Write-Step "Building client (this may take a minute)..."
Set-Location "$AppDir\client"
npm run build
Write-Ok "Client built to client/dist"

# ── 4. Create .env if it doesn't exist ───────────────────────────────────────
Write-Step "Creating environment config..."
Set-Location $AppDir
if (-not (Test-Path ".env")) {
    $jwtSecret = -join ((65..90) + (97..122) + (48..57) | Get-Random -Count 48 | ForEach-Object { [char]$_ })
    @"
DATABASE_URL="file:./prisma/pharmacy.db"
JWT_SECRET="$jwtSecret"
PORT=3001
NODE_ENV=production
"@ | Set-Content ".env"
    Write-Ok ".env created with random JWT secret"
} else {
    Write-Ok ".env already exists — keeping existing config"
}

# ── 5. Run database migrations ────────────────────────────────────────────────
Write-Step "Setting up database..."
Set-Location $AppDir
npx prisma migrate deploy
Write-Ok "Database migrations applied"

# ── 6. Seed default admin user ────────────────────────────────────────────────
Write-Step "Creating default admin user..."
Set-Location "$AppDir\server"
npx ts-node --project tsconfig.json src/seed.ts
Write-Ok "Default admin created (admin / admin123)"

# ── 7. Create startup shortcut on Desktop ────────────────────────────────────
Write-Step "Creating desktop shortcut..."
$desktop = [System.Environment]::GetFolderPath("Desktop")
$shortcut = "$desktop\MediFlow POS.lnk"
$wsh = New-Object -ComObject WScript.Shell
$lnk = $wsh.CreateShortcut($shortcut)
$lnk.TargetPath = "powershell.exe"
$lnk.Arguments = "-WindowStyle Minimized -File `"$AppDir\start-all.ps1`""
$lnk.WorkingDirectory = $AppDir
$lnk.Description = "Start MediFlow Pharmacy POS"
$lnk.Save()
Write-Ok "Desktop shortcut created: MediFlow POS"

# ── 8. Create start-all script ────────────────────────────────────────────────
Write-Step "Creating start-all script..."
@"
# Start MediFlow POS (server + open browser)
Set-Location "$AppDir"
Start-Process powershell -ArgumentList "-File `"$AppDir\start-server.ps1`"" -WindowStyle Minimized
Start-Sleep -Seconds 3
Start-Process "http://localhost:3001"
"@ | Set-Content "$AppDir\start-all.ps1"
Write-Ok "start-all.ps1 created"

Write-Host ""
Write-Host "============================================" -ForegroundColor Green
Write-Host "   Setup Complete!                          " -ForegroundColor Green
Write-Host "============================================" -ForegroundColor Green
Write-Host ""
Write-Host "   Default login:" -ForegroundColor Yellow
Write-Host "   Username : admin" -ForegroundColor White
Write-Host "   Password : admin123" -ForegroundColor White
Write-Host ""
Write-Host "   To start the system:" -ForegroundColor Yellow
Write-Host "   Double-click 'MediFlow POS' on the Desktop" -ForegroundColor White
Write-Host "   OR run: .\start-all.ps1" -ForegroundColor White
Write-Host ""
Write-Host "   Then open your browser to: http://localhost:3001" -ForegroundColor Cyan
Write-Host ""
