<#
.SYNOPSIS
  Build a distributable Pharmacy POS package for a specific customer.

.USAGE
  .\build-customer.ps1 -CustomerName "Acme Pharmacy" -ConfigFile ".\acme-config.json"

  Creates: .\dist\AcmePharmacy-PharmacyPOS.zip
#>
param(
  [Parameter(Mandatory)][string]$CustomerName,
  [string]$ConfigFile = ".\customer-config.sample.json",
  [string]$OutputDir = ".\dist"
)

$ErrorActionPreference = "Stop"
$slug = $CustomerName -replace "[^a-zA-Z0-9]", ""
$outPath = Join-Path $OutputDir "$slug-PharmacyPOS"

Write-Host "Building Pharmacy POS for: $CustomerName" -ForegroundColor Cyan

# 1. Install dependencies
Write-Host "Installing dependencies..." -ForegroundColor Gray
Set-Location (Split-Path $PSScriptRoot -Parent)
npm install | Out-Null

# 2. Build React client
Write-Host "Building React frontend..." -ForegroundColor Gray
Set-Location "client"
npm run build | Out-Null
Set-Location ".."

# 3. Build server TypeScript
Write-Host "Compiling server..." -ForegroundColor Gray
Set-Location "server"
npx tsc | Out-Null
Set-Location ".."

# 4. Create dist structure
Write-Host "Assembling package..." -ForegroundColor Gray
Remove-Item -Recurse -Force $outPath -ErrorAction SilentlyContinue
New-Item -ItemType Directory -Force $outPath | Out-Null
New-Item -ItemType Directory -Force "$outPath\data" | Out-Null

# Copy server compiled output
Copy-Item -Recurse "server\dist" "$outPath\server"
Copy-Item -Recurse "node_modules" "$outPath\node_modules"

# Copy client build into server\client\dist so Express serves it
New-Item -ItemType Directory -Force "$outPath\client" | Out-Null
Copy-Item -Recurse "client\dist" "$outPath\client\dist"

# Copy Prisma files
Copy-Item -Recurse "prisma" "$outPath\prisma"

# 5. Write customer config as seed data
Write-Host "Applying customer config..." -ForegroundColor Gray
$config = Get-Content $ConfigFile | ConvertFrom-Json
$configPath = "$outPath\customer-config.json"
$config | ConvertTo-Json | Set-Content $configPath

# 6. Create startup script
@"
`$env:NODE_ENV = "production"
`$env:PORT = "3001"
Set-Location "`$PSScriptRoot"
node server/src/index.js
"@ | Set-Content "$outPath\start.ps1"

# 7. Create installer
@"
`$installPath = "C:\PharmacyPOS-$slug"
Write-Host "Installing Pharmacy POS for $CustomerName to `$installPath" -ForegroundColor Cyan
Copy-Item -Recurse "`$PSScriptRoot" "`$installPath" -Force
# Create desktop shortcut
`$shell = New-Object -ComObject WScript.Shell
`$shortcut = `$shell.CreateShortcut([Environment]::GetFolderPath("Desktop") + "\Pharmacy POS.lnk")
`$shortcut.TargetPath = "http://localhost:3001"
`$shortcut.Save()
# Schedule to run on startup via Task Scheduler
`$action = New-ScheduledTaskAction -Execute "pwsh" -Argument "-WindowStyle Hidden -File `"`$installPath\start.ps1`""
`$trigger = New-ScheduledTaskTrigger -AtLogOn
`$settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries
Register-ScheduledTask -TaskName "PharmacyPOS-$slug" -Action `$action -Trigger `$trigger -Settings `$settings -Force | Out-Null
# Apply customer settings to DB
Set-Location `$installPath
npx prisma migrate deploy --schema prisma\schema.prisma
node -e "
  const prisma = require('./node_modules/.prisma/client');
  const config = require('./customer-config.json');
  const client = new prisma.PrismaClient();
  Promise.all(Object.entries(config).map(([k,v]) => client.setting.upsert({where:{key:k},create:{key:k,value:String(v)},update:{value:String(v)}})))
    .then(() => { console.log('Settings applied'); client.disconnect(); });
"
Write-Host "Installation complete! Open http://localhost:3001 in your browser." -ForegroundColor Green
Write-Host "Default login: admin / admin123   (change this immediately)" -ForegroundColor Yellow
"@ | Set-Content "$outPath\Install-PharmacyPOS.ps1"

# 8. Zip it
Write-Host "Creating ZIP archive..." -ForegroundColor Gray
New-Item -ItemType Directory -Force $OutputDir | Out-Null
Compress-Archive -Path $outPath -DestinationPath "$outPath.zip" -Force
Remove-Item -Recurse -Force $outPath

Write-Host ""
Write-Host "Done! Package: $outPath.zip" -ForegroundColor Green
Write-Host "Deliver this ZIP to the customer and have them run Install-PharmacyPOS.ps1 as Administrator." -ForegroundColor Cyan
