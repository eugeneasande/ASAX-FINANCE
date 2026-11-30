# ASAX FINANCE API installer for PowerShell (Windows PowerShell 5.1 and PowerShell 7)
#   irm https://finance.asax.co.ke/apicli.ps1 | iex
$ErrorActionPreference = 'Stop'
try { [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12 } catch {}
$Base = 'https://finance.asax.co.ke'
function Test-Node { [bool](Get-Command node -ErrorAction SilentlyContinue) }
if (-not (Test-Node)) {
  Write-Host 'Node.js 18+ is required.' -ForegroundColor Yellow
  if (Get-Command winget -ErrorAction SilentlyContinue) {
    $a = Read-Host 'Install it now with winget? (y/N)'
    if ($a -match '^[yY]') {
      winget install -e --id OpenJS.NodeJS.LTS
      $env:Path = [Environment]::GetEnvironmentVariable('Path','Machine') + ';' + [Environment]::GetEnvironmentVariable('Path','User')
    }
  }
  if (-not (Test-Node)) { Write-Host 'Install Node from https://nodejs.org, then run this again.' -ForegroundColor Yellow; return }
}
$major = [int](node -p "process.versions.node.split('.')[0]")
if ($major -lt 18) { Write-Host "Node 18+ is required (found $(node -v))." -ForegroundColor Yellow; return }
$t = Join-Path $env:TEMP 'asax-api-install.js'
try { Invoke-WebRequest -UseBasicParsing "$Base/asax-api.js" -OutFile $t -Headers @{ 'Cache-Control' = 'no-cache' } }
catch { Write-Host "Download failed: $($_.Exception.Message). Check that $Base/asax-api.js is uploaded." -ForegroundColor Red; return }
node $t install
Remove-Item $t -ErrorAction SilentlyContinue
$bin = Join-Path $env:USERPROFILE '.asax\bin'
if (($env:Path -split ';') -notcontains $bin) { $env:Path += ";$bin" }   # works in THIS window right away
Write-Host 'Ready. Try:  asaxapi doctor' -ForegroundColor Green