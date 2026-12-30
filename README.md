# MyFigcraft

FigCraft Online — di-host sendiri di GitHub Pages, tanpa batasan figma.net.

## Apa ini?

Editor desain FigCraft (open-source, Rust) yang berjalan sepenuhnya di browser Anda. Tidak ada server, tidak ada akun, tidak ada batasan.

- **Editor online**: `https://arifariow.github.io/MyFigcraft/`
- **Project PAIISOL**: file `.figcraft` tersimpan di folder `projects/`
- **Auto-save**: perubahan tersimpan otomatis di browser (IndexedDB)

## Struktur repo

```
projects/           # File .figcraft project
docs/BUILD-PLAN.md  # Rencana build lengkap
.github/workflows/  # CI/CD auto-deploy ke GitHub Pages
```

## Cara pakai

1. **Teman buka viewer**: `https://arifariow.github.io/MyFigcraft/viewer.html`
2. File project tampil sebagai prototype (mode presentasi, view-only)
3. Setiap Anda push ke repo, halaman teman otomatis reload dengan versi baru dalam ≤60 detik
4. Untuk edit: buka editor utama, drag & drop file `.figcraft` dari folder `projects/`

## Setup GitHub Pages

1. Buka **Settings → Pages** di repo ini
2. Source: **GitHub Actions**
3. Workflow `deploy-figcraft.yml` otomatis deploy saat push ke `main`

## Realtime collaboration (opsional)

Lihat `docs/BUILD-PLAN.md` Fase 4 untuk setup `figcraft-server` di VPS.
