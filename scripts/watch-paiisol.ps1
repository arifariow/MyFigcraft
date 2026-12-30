# PAIISOL Auto-Sync Watcher
# Pantau file .figcraft yang aktif di FigCraft, auto commit & push ke GitHub.
# Jalankan: powershell -ExecutionPolicy Bypass -File watch-paiisol.ps1

$ErrorActionPreference = "Stop"

# === KONFIGURASI ===
$RepoDir     = "C:\Users\LENOVO\.gemini\antigravity\scratch\MyFigcraft"   # folder repo MyFigcraft
$FigcraftDir = "C:\Users\LENOVO\Documents\PIIIP\figcraft"                  # folder kerja figcraft PIIIP
$ProjectsDir = Join-Path $RepoDir "projects"
$PollSeconds = 5
$GitName  = "arifariow"
$GitEmail = "arifariow@users.noreply.github.com"

# File yang di-watch (urutan prioritas: file aktif FigCraft)
$WatchFiles = @(
    "PAIISOL-Service-Hub.figcraft",
    "PAIISOL-Service-Hub-v51.figcraft"
)

# === FUNGSI BANTU ===
function Get-ActiveFigcraftFile {
    # Baca state.json FigCraft untuk file yang sedang aktif (tab paling depan)
    $stateFile = "$env:APPDATA\FigCraft\state.json"
    if (-not (Test-Path $stateFile)) { return $null }
    try {
        $state = Get-Content $stateFile -Raw | ConvertFrom-Json
        $tabs = $state.prefs.session.windows[0].tabs
        if ($tabs -and $tabs.Count -gt 0) {
            return $tabs[0].path  # tab pertama = tab aktif
        }
    } catch { return $null }
    return $null
}

function Test-FileChanged {
    param($Path, $LastHash)
    if (-not (Test-Path $Path)) { return $false }
    $hash = (Get-FileHash -Path $Path -Algorithm SHA256 -ErrorAction SilentlyContinue).Hash
    return ($hash -and ($hash -ne $LastHash))
}

function Sync-File {
    param($SourcePath)
    $name = Split-Path $SourcePath -Leaf
    $dest = Join-Path $ProjectsDir $name
    try {
        # Copy ke repo
        Copy-Item $SourcePath $dest -Force
        # Commit & push
        git -C $RepoDir add "projects/$name"
        git -C $RepoDir -c user.name=$GitName -c user.email=$GitEmail commit -m "Auto-sync: update $name $(Get-Date -Format 'yyyy-MM-dd HH:mm')"
        git -C $RepoDir push origin main
        Write-Host "[OK] $name synced & pushed $(Get-Date -Format 'HH:mm:ss')" -ForegroundColor Green
        return $true
    } catch {
        Write-Host "[ERR] Gagal sync ${name}: $_" -ForegroundColor Red
        return $false
    }
}

# === SETUP ===
New-Item -ItemType Directory -Path $ProjectsDir -Force | Out-Null
Write-Host "=== PAIISOL Auto-Sync Watcher ===" -ForegroundColor Cyan
Write-Host "Repo: $RepoDir"
Write-Host "Poll setiap $PollSeconds detik. Ctrl+C untuk berhenti." -ForegroundColor Yellow
Write-Host ""

# Hash terakhir tiap file (agar tidak push tanpa perubahan)
$lastHashes = @{}
foreach ($f in $WatchFiles) {
    $p = Join-Path $FigcraftDir $f
    if (Test-Path $p) {
        $lastHashes[$f] = (Get-FileHash -Path $p -Algorithm SHA256).Hash
    }
}

# === LOOP UTAMA ===
while ($true) {
    Start-Sleep -Seconds $PollSeconds

    # Deteksi file aktif dari state FigCraft
    $active = Get-ActiveFigcraftFile
    $activeName = if ($active) { Split-Path $active -Leaf } else { $null }

    # Cek tiap file watch-list
    foreach ($f in $WatchFiles) {
        $src = Join-Path $FigcraftDir $f
        if (-not (Test-Path $src)) { continue }

        # Prioritaskan file aktif; file lain hanya sync kalau berubah
        $isActive = ($f -eq $activeName)
        $changed = Test-FileChanged -Path $src -LastHash $lastHashes[$f]
        if ($changed) {
            $lastHashes[$f] = (Get-FileHash -Path $src -Algorithm SHA256).Hash
            if ($isActive -or $f -eq "PAIISOL-Service-Hub.figcraft") {
                Sync-File -SourcePath $src | Out-Null
            }
        }
    }
}
