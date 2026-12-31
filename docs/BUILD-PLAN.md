# Build Plan: FigCraft Online di GitHub (untuk project PAIISOL)

## Ringkasan situasi

| Item | Hasil pengecekan |
|---|---|
| Lokasi project PAIISOL | `C:\Users\LENOVO\Documents\PIIIP\figcraft\` (file utama: `PAIISOL-Service-Hub.figcraft` 5.5 MB, versi v51, plus banyak backup `.bak`) |
| File `.figcraft` | Format ZIP berisi `document.json`, `images/`, `versions/`, `thumbnail.png` |
| Repo figcraft upstream | `github.com/storytold/figcraft` — Rust, MIT/Apache-2.0, versi v0.21.0 |
| Web build resmi | `figcraft-web-0.21.0.zip` (14.2 MB) tersedia di GitHub Releases — **statis, tanpa server** |
| figcraft.net | Situs pihak ketiga yang hosting build web yang sama (tidak resmi) |
| Repo Anda | `github.com/arifariow/MyFigcraftShows` — baru dibuat, hanya berisi README |

## Kenapa pendekatan ini cocok untuk Anda

1. **Gratis 100%** — GitHub Pages tidak butuh server, tidak ada biaya.
2. **Realtime editing** — FigCraft web menyimpan otomatis ke IndexedDB browser (auto-save tiap ~1 detik setelah perubahan).
3. **Simpan ke GitHub** — file `.figcraft` di-commit ke repo, bisa dibuka langsung dari URL.
4. **Persis sama dengan desktop** — UI dan format file identik, teman Anda yang pemula tidak perlu belajar tool baru.

## Arsitektur

```mermaid
flowchart LR
    A[Browser teman Anda] --> B[GitHub Pages<br/>arifariow.github.io/MyFigcraftShows]
    B --> C[FigCraft Web App<br/>statis, WASM]
    C --> D[(IndexedDB<br/>auto-save lokal browser)]
    C --> E[File .figcraft<br/>di repo GitHub]
    E --> C
```

**Tingkat 2 (opsional, untuk realtime multi-user):** tambahkan `figcraft-server` di VPS dengan Docker, konfigurasi `<meta name="figcraft-server">` di index.html.

## Fase 1: Deploy FigCraft Web ke GitHub Pages (hari 1)

1. Download `figcraft-web-0.21.0.zip` dari GitHub Releases storytold/figcraft.
2. Extract dan commit isi folder ke branch `gh-pages` repo MyFigcraft.
3. Enable GitHub Pages di Settings → Pages → Source: gh-pages branch.
4. Verifikasi: buka `https://arifariow.github.io/MyFigcraftShows/` — editor FigCraft harus tampil.

## Fase 2: Upload project PAIISOL ke repo (hari 1)

5. Commit `PAIISOL-Service-Hub.figcraft` ke folder `projects/` di repo.
6. Buat halaman `index.md` atau link generator untuk membuka file dari URL.

## Fase 3: Workflow auto-update (hari 2)

7. Buat GitHub Action untuk auto-download release figcraft terbaru dan deploy ke gh-pages.
8. Test end-to-end: buka di browser, edit, simpan, verifikasi tersimpan.

## Fase 4 (opsional): Realtime collaboration dengan figcraft-server

9. Deploy `figcraft-server` Docker container di VPS (Railway/Render/Fly.io/VPS).
10. Tambahkan `<meta name="figcraft-server" content="wss://server-anda/">` di index.html.
11. Set `team_publish = true` untuk workspace mode — setiap edit tersimpan realtime ke server.

## Batasan penting

- GitHub Pages hanya hosting statis — tidak bisa realtime sync antar user tanpa server tambahan.
- Untuk kolaborasi realtime penuh (multi-user melihat perubahan langsung), perlu figcraft-server di VPS.
- File `.figcraft` dibuka manual (drag & drop ke browser) — belum ada file dialog di web build.
