<#
  Builds a signed installer and publishes it as a GitHub release that installed copies update from.
  Usage:  .\scripts\release.ps1 -Notes "What changed"
  Needs:  the signing key at ~\.tauri\recipe-manager-update.key (never commit it; losing it means
          every installed copy must be reinstalled by hand), and `gh` signed in.
  Bump the version in package.json, src-tauri/tauri.conf.json and src-tauri/Cargo.toml first.
#>
param([string]$Notes = '', [string]$Repo = 'cosmintoncean/RecipeManager', [switch]$DryRun)
$ErrorActionPreference = 'Stop'
Set-Location "$PSScriptRoot\.."
$version = (Get-Content package.json -Raw | ConvertFrom-Json).version
$key = "$HOME\.tauri\recipe-manager-update.key"
if (-not (Test-Path $key)) { throw "Signing key not found at $key" }
npm test; if ($LASTEXITCODE) { throw 'Tests failed' }
$env:TAURI_SIGNING_PRIVATE_KEY = (Get-Content $key -Raw)
$env:TAURI_SIGNING_PRIVATE_KEY_PASSWORD = ''
npm run installer; if ($LASTEXITCODE) { throw 'Build failed' }

$built = "src-tauri\target\release\bundle\nsis\Recipe Manager_${version}_x64-setup.exe"
$out = New-Item -ItemType Directory -Force release\publish
$file = "RecipeManager_${version}_x64-setup.exe"      # no spaces, so the download address is predictable
Copy-Item $built "$out\$file" -Force
Copy-Item "$built.sig" "$out\$file.sig" -Force
$url = "https://github.com/$Repo/releases/download/v$version/$file"
$manifest = (node scripts/make-update-manifest.mjs "$out\$file" $url $Notes) -join "`n"
# Plain UTF-8: a byte order mark at the start would make the update file unreadable to the app.
[IO.File]::WriteAllText("$((Resolve-Path $out).Path)\latest.json", $manifest, (New-Object Text.UTF8Encoding $false))
if ($DryRun) { "Built $out. Nothing was published."; return }
gh release create "v$version" "$out\$file" "$out\latest.json" --repo $Repo --title "Recipe Manager $version" --notes "$Notes`n`nInstalled copies update themselves. For a new PC, download the setup file below."
