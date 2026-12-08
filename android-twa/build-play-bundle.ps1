# TubeTV Android Play Store (TWA) Build Script
# Generates a < 2 MB signed Android App Bundle (.aab) wrapping https://www.tube.co.ke
# Prerequisites: Node.js 18+ (Bubblewrap will offer to auto-install JDK 17 & Android SDK on first run)

$ErrorActionPreference = "Stop"
Push-Location $PSScriptRoot

Write-Host ">>> Building TubeTV Android Trusted Web Activity (.aab)..." -ForegroundColor Cyan

if (-not (Test-Path ".\build.gradle")) {
  Write-Host ">>> Initializing Android project from twa-manifest.json..." -ForegroundColor Yellow
  npx --yes @bubblewrap/cli update
}

npx --yes @bubblewrap/cli build

Write-Host ""
Write-Host ">>> Done! Your Google Play upload bundle is ready:" -ForegroundColor Green
Write-Host "    android-twa\app-release-bundle.aab" -ForegroundColor White
Write-Host ">>> Follow docs\GOOGLE_PLAY_PUBLISHING_GUIDE.md to upload to Google Play Console." -ForegroundColor Cyan

Pop-Location
