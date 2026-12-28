$env:PATH = [System.Environment]::GetEnvironmentVariable("PATH","Machine") + ";" + [System.Environment]::GetEnvironmentVariable("PATH","User")
Set-Location $PSScriptRoot

Write-Host "Building client..." -ForegroundColor Cyan
npm run build --workspace=client
if ($LASTEXITCODE -ne 0) { Write-Host "Client build failed" -ForegroundColor Red; exit 1 }

Write-Host "Building server..." -ForegroundColor Cyan
npm run build --workspace=server
if ($LASTEXITCODE -ne 0) { Write-Host "Server build failed" -ForegroundColor Red; exit 1 }

Write-Host "`nStarting PharmacyPOS..." -ForegroundColor Green
Write-Host "Open in browser: http://localhost:3001`n" -ForegroundColor Yellow

$env:NODE_ENV = "production"
node server/dist/index.js
