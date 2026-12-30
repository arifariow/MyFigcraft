# Panduan Pemakaian — PAIISOL Live Viewer

## Untuk Anda (Editor)

### 1. Jalankan Auto-Sync Watcher

Buka PowerShell dan jalankan:

```powershell
powershell -ExecutionPolicy Bypass -File "C:\Users\LENOVO\.gemini\antigravity\scratch\MyFigcraft\scripts\watch-paiisol.ps1"
```

Script ini akan:
- Memantau file `.figcraft` di folder kerja Anda
- Setiap file berubah dan disimpan, otomatis commit & push ke GitHub
- Mendeteksi file yang sedang aktif di FigCraft (tab paling depan)

**Tips:** Biarkan jendela PowerShell terbuka di background selama bekerja.

### 2. Alur Kerja Harian

1. Buka FigCraft desktop, edit file `PAIISOL-Service-Hub.figcraft`
2. Simpan (Ctrl+S) — watcher otomatis push dalam 5 detik
3. Selesai — teman otomatis melihat versi baru dalam ≤60 detik

## Untuk Teman Anda (Penonton)

### Buka Desain

Cukup buka satu link:

```
https://arifariow.github.io/MyFigcraft/viewer.html
```

### Yang Terjadi Otomatis

- Halaman memuat desain terbaru dari GitHub
- Setiap 60 detik cek update — kalau Anda push versi baru, halaman otomatis reload
- Tidak perlu refresh manual, tidak perlu minta link baru

### Dua Mode Tampilan

| Tombol | Fungsi |
|---|---|
| **Mode Presentasi** | Klik-klik prototype seperti aplikasi asli — cocok untuk halaman berprototype |
| **Mode Editor** | Zoom & scroll bebas melihat semua halaman dan layer |

Mode tersimpan di browser — pilihan terakhir tetap aktif saat buka lagi.

## Arsitektur

```
Anda edit di FigCraft desktop
        │
        ▼ Ctrl+S
File .figcraft tersimpan
        │
        ▼ (≤5 detik)
Watcher script: git commit & push
        │
        ▼
GitHub repo MyFigcraft
        │
        ▼ (≤60 detik)
Viewer teman auto-reload dengan versi baru
```

## Troubleshooting

| Masalah | Solusi |
|---|---|
| Watcher tidak push | Cek jendela PowerShell masih terbuka; cek koneksi internet |
| Teman lihat versi lama | Tunggu maksimal 60 detik, atau refresh halaman |
| GitHub Pages 404 | Aktifkan di Settings → Pages → Source: GitHub Actions |
| File tidak terbuka | Pastikan file `.figcraft` ada di folder `projects/` repo |
