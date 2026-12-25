# Installs the app, starts it, uninstalls it, and checks what is left behind.
# It writes to the registry, so it refuses to run anywhere except on a disposable build machine.
$ErrorActionPreference = 'Stop'
if ($env:GITHUB_ACTIONS -ne 'true') { throw 'This check runs only in GitHub Actions.' }

$run = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Run'
$menu = 'HKCU:\Software\Classes\*\shell\BestBefore'
$shortcut = Join-Path ([Environment]::GetFolderPath('Programs')) 'BestBefore.lnk'
$data = Join-Path $env:APPDATA 'BestBefore'
$sample = Join-Path $env:RUNNER_TEMP 'keep-me.txt'
'This file belongs to the user.' | Set-Content $sample

function Assert([bool]$condition, [string]$what) {
  if (-not $condition) { throw "failed: $what" }
  Write-Host "ok: $what"
}
function Wait-Until([scriptblock]$check, [int]$seconds = 60) {
  for ($i = 0; $i -lt $seconds * 2; $i++) { if (& $check) { return $true }; Start-Sleep -Milliseconds 500 }
  return $false
}
function Get-Uninstaller {
  Get-ItemProperty 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*' -ErrorAction SilentlyContinue |
    Where-Object { $_.DisplayName -eq 'BestBefore' }
}
function Get-Autostart { (Get-ItemProperty $run -ErrorAction SilentlyContinue).BestBefore }

$setup = (Get-ChildItem dist/BestBefore-Setup-*.exe).FullName
Start-Process $setup '/S' -Wait
Assert (Wait-Until { Get-Uninstaller }) 'the app is listed among installed programs'
$folder = Split-Path ((Get-Uninstaller).UninstallString -replace '^"([^"]+)".*$', '$1')
$program = Join-Path $folder 'BestBefore.exe'
Assert (Test-Path $program) 'the program is installed for the current user'
Assert (Test-Path $shortcut) 'the Start menu has an entry'
Assert ((Get-Content (Join-Path $folder 'resources/language.txt')) -eq 'en') 'the installer language is passed on'

New-Item -ItemType Directory -Force $data | Out-Null
$state = node -e "import('./src/core/store.js').then(({ emptyState }) => { const s = emptyState(); Object.assign(s.settings, { language: 'pl', background: true, contextMenu: true }); console.log(JSON.stringify(s)); })"
[IO.File]::WriteAllText((Join-Path $data 'data.json'), $state)
Start-Process $program '--background'
Assert (Wait-Until { Get-Autostart }) 'background work adds autostart'
Assert ((Get-Autostart) -eq "`"$program`" --background") 'autostart starts the installed program'
Assert (Wait-Until { Test-Path -LiteralPath "$menu\command" }) 'the right-click entry is added'
$command = (Get-Item -LiteralPath "$menu\command").GetValue('')
Assert ($command -eq "`"$program`" --add `"%1`"") 'the right-click entry opens the installed program'
Assert ((Get-Item -LiteralPath $menu).GetValue('MUIVerb') -match 'termin') 'the right-click entry is in the chosen language'
Get-Process BestBefore | Stop-Process -Force

Start-Process (Join-Path $folder 'Uninstall BestBefore.exe') '/S' -Wait
Assert (Wait-Until { -not (Test-Path $program) }) 'the program is gone'
Assert (Wait-Until { -not (Get-Uninstaller) }) 'it is no longer listed among installed programs'
Assert (-not (Get-Autostart)) 'autostart is gone'
Assert (-not (Test-Path -LiteralPath $menu)) 'the right-click entry is gone'
Assert (-not (Test-Path $shortcut)) 'the Start menu entry is gone'
Assert (Test-Path $sample) 'files of the user are untouched'
Assert (Test-Path (Join-Path $data 'data.json')) 'a silent uninstall keeps the list'
