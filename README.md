# MyFigcraft

FigCraft Online — clone statis [figcraft.net](https://figcraft.net/) yang di-host sendiri di GitHub Pages,
plus runner untuk proyek **PAIISOL Service Hub r49**.

## Apa ini?

Situs statis ala figcraft.net yang meng-host **build web resmi FigCraft v0.21.0** (Rust/WASM, tanpa modifikasi) di folder `editor/`, lengkap dengan:

- Beranda bergaya figcraft.net (`index.html`) — dark/light theme, editor tertanam, fitur, template, perbandingan, FAQ, footer
- Halaman info: `templates.html`, `guides.html`, `download.html`, `about.html`
- **`run.html`** — membuka `projects/PAIISOL-Service-Hub-r49.figcraft` langsung ke editor via host-bridge resmi FigCraft (`?host=parent&save=managed`)
- **`player.html`** — memutar 46 flow prototipe PAIISOL r49 layar penuh lewat `#present=<file>&start=<frame>`
- **`viewer.html`** — viewer presentasi sederhana untuk r49
- `flows.json` — daftar 46 flow (nama + frame id) diekstrak dari r49

## URL setelah deploy

Base: `https://arifariow.github.io/MyFigcraftShows/`

| Halaman | URL |
| :--- | :--- |
| Beranda (clone figcraft.net) | `https://arifariow.github.io/MyFigcraftShows/` |
| Editor + PAIISOL r49 | `https://arifariow.github.io/MyFigcraftShows/run.html` |
| Editor file PAIISOL lain | `https://arifariow.github.io/MyFigcraftShows/run.html?file=projects/PAIISOL-Service-Hub-v51.figcraft` |
| Presenter prototipe r49 | `https://arifariow.github.io/MyFigcraftShows/player.html` |
| Galeri 56 frame r49 | `https://arifariow.github.io/MyFigcraftShows/frames.html` |
| Viewer live | `https://arifariow.github.io/MyFigcraftShows/viewer.html` |
| Editor langsung (kosong) | `https://arifariow.github.io/MyFigcraftShows/editor/index.html` |
| File r49 mentah | `https://arifariow.github.io/MyFigcraftShows/projects/PAIISOL-Service-Hub-r49.figcraft` |
| Templates | `https://arifariow.github.io/MyFigcraftShows/templates.html` |
| Guides (16 artikel lokal) | `https://arifariow.github.io/MyFigcraftShows/guides.html` |
| Download | `https://arifariow.github.io/MyFigcraftShows/download.html` |
| About | `https://arifariow.github.io/MyFigcraftShows/about.html` |
| Contact / Privacy / Terms / Disclaimer | `contact.html` · `privacy-policy.html` · `terms-of-service.html` · `disclaimer.html` |

## Struktur repo

```
index.html / run.html / player.html / viewer.html / frames.html
templates.html / guides.html / download.html / about.html
contact.html / privacy-policy.html / terms-of-service.html / disclaimer.html
flows.json / r49-frames.json / logo.svg / .nojekyll
guides/                 # 16 artikel panduan lokal (dari figcraft.net)
assets/                 # css, js, article.css, logo, font Inter, gambar webp
  shots/                # 21 screenshot r49
  frames/               # 56 render frame r49 (WebP 0.5x)
projects/               # file .figcraft (r49, v51, Flow-Atlas, Boards, Alur)
docs/                   # dokumen build plan & panduan
scripts/                # watcher auto-sync lama
.github/workflows/      # CI/CD deploy ke GitHub Pages (unduh figcraft-web resmi -> site/editor/)
```

## PAIISOL Service Hub r49

Sumber: `C:\Users\LENOVO\Documents\PIIIP\PAIISOL-Service-Hub-r49.figcraft` (5.9 MB, 31 Des 2026 13:26).

- 3 halaman: `01 · Screens` (57 frame top-level), `02 · Design system`, `03 · Wireflow`
- 4.983 node, 5 styles, 31 variabel, 35 gambar
- 46 flow prototipe, 820 interaksi, 1.000 aksi

## Cara kerja host-bridge (`run.html`)

Halaman `run.html` memuat editor resmi di iframe `editor/index.html?host=parent&save=managed` (same-origin).
Saat editor mengirim `figcraft:ready`, halaman membalas `figcraft:host` lalu mengirim byte file r49 lewat `figcraft:open`.
Saat pengguna menekan Simpan (Ctrl+S) di editor, editor mengirim `figcraft:save`; halaman mengunduh hasilnya, menyimpan salinan ke IndexedDB browser, dan membalas `figcraft:saved`.

## Deploy ke Vercel + Auto-Sync (Auto-Save → Auto-Push → Vercel Redeploy)

Repo: `arifariow/MyFigcraftShows` (branch `main`). Build web resmi FigCraft v0.21.0 sudah di-commit di folder `editor/`, jadi Vercel tidak perlu unduh apa pun saat build.

Vercel sudah siap dikonfigurasi lewat [vercel.json](vercel.json) + [scripts/build-vercel.sh](scripts/build-vercel.sh):

1. Import repo `arifariow/MyFigcraftShows` di Vercel → framework **Other**, build command `bash scripts/build-vercel.sh`, output `public` (otomatis dibaca dari `vercel.json`).
   - `api/publish.js` adalah **Node Serverless Function** standar (`module.exports`), tidak perlu `functions`/`runtime` di `vercel.json`.
2. Tambah Environment Variables di Vercel Project Settings:
   - `GITHUB_TOKEN` (**wajib** untuk auto-push) — fine-grained PAT / classic PAT dengan izin `contents: write` pada repo `arifariow/MyFigcraftShows`.
   - `GITHUB_REPO` (opsional, default `arifariow/MyFigcraftShows`)
   - `GITHUB_BRANCH` (opsional, default `main`)
   - `PUBLISH_SECRET` (opsional; kalau diset, isi juga di Studio → Paste Hub → field Secret)
3. Auto-Sync di Studio ([run.html](run.html)):
   - Klik **☁ Auto-Sync: OFF** → menjadi **ON** (disimpan di `localStorage`).
   - Saat ON: perubahan di editor (`figcraft:dirty`) memicu autosave (`file.save`) 3 detik setelah edit terakhir; setiap Save (`file.save` / Ctrl+S) mengirim file ke Edge Function `POST /api/publish` → commit ke GitHub → **Vercel otomatis redeploy**.
   - File contoh resmi (`projects/examples/*`) tidak di-push agar repo tidak berubah.
   - Ada juga tombol **⬆ Push Sekarang ke GitHub** untuk push manual byte aktif.
4. Endpoint Vercel: [api/publish.js](api/publish.js) (Edge Function, tanpa dependency) — validasi `projects/*`, commit via GitHub Contents API dengan SHA lama (update/create), balas `{ok, sha, commit}`.
5. Custom domain `.dev`: tambah di Vercel → Settings → Domains, arahkan DNS (A `76.76.21.21` atau CNAME `cname.vercel-dns.com` untuk www). HTTPS otomatis.

## Setup GitHub Pages

Workflow `.github/workflows/deploy-figcraft.yml` mengunduh release web FigCraft terbaru ke `site/editor/`, menyalin halaman + `assets/` + `projects/`, lalu deploy ke GitHub Pages saat push ke `main`.
Pastikan Settings → Pages → Source: **GitHub Actions**.

## Lisensi & kredit

FigCraft oleh ArtCraft Team & kontributor, MIT OR Apache-2.0 — `github.com/storytold/figcraft`. Situs ini tidak resmi dan tidak berafiliasi dengan ArtCraft atau Figma, Inc.
