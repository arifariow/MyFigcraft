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

Base: `https://arifariow.github.io/MyFigcraft/`

| Halaman | URL |
| :--- | :--- |
| Beranda (clone figcraft.net) | `https://arifariow.github.io/MyFigcraft/` |
| Editor + PAIISOL r49 | `https://arifariow.github.io/MyFigcraft/run.html` |
| Presenter prototipe r49 | `https://arifariow.github.io/MyFigcraft/player.html` |
| Viewer lama | `https://arifariow.github.io/MyFigcraft/viewer.html` |
| Editor langsung (kosong) | `https://arifariow.github.io/MyFigcraft/editor/index.html` |
| File r49 mentah | `https://arifariow.github.io/MyFigcraft/projects/PAIISOL-Service-Hub-r49.figcraft` |

## Struktur repo

```
index.html / run.html / player.html / viewer.html
templates.html / guides.html / download.html / about.html
flows.json / logo.svg / .nojekyll
assets/                 # css, js, logo, font Inter, gambar webp, screenshot r49
projects/               # file .figcraft (termasuk PAIISOL-Service-Hub-r49.figcraft)
docs/                   # dokumen lama build plan & panduan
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

## Setup GitHub Pages

Workflow `.github/workflows/deploy-figcraft.yml` mengunduh release web FigCraft terbaru ke `site/editor/`, menyalin halaman + `assets/` + `projects/`, lalu deploy ke GitHub Pages saat push ke `main`.
Pastikan Settings → Pages → Source: **GitHub Actions**.

## Lisensi & kredit

FigCraft oleh ArtCraft Team & kontributor, MIT OR Apache-2.0 — `github.com/storytold/figcraft`. Situs ini tidak resmi dan tidak berafiliasi dengan ArtCraft atau Figma, Inc.
