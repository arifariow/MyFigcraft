# Panduan PAIISOL Service Hub r49 — MyFigcraft

Situs ini adalah clone statis `figcraft.net` yang meng-host build web resmi FigCraft v0.21.0 dan proyek **PAIISOL Service Hub r49**.

## URL Cepat

| Tujuan | URL |
| :--- | :--- |
| Beranda | https://arifariow.github.io/MyFigcraftShows/ |
| Jalankan r49 di Editor | https://arifariow.github.io/MyFigcraftShows/run.html |
| Presentasi Prototipe (46 flow) | https://arifariow.github.io/MyFigcraftShows/player.html |
| Galeri 56 frame r49 | https://arifariow.github.io/MyFigcraftShows/frames.html |
| Viewer live | https://arifariow.github.io/MyFigcraftShows/viewer.html |
| Editor resmi kosong (all-files) | https://arifariow.github.io/MyFigcraftShows/editor/index.html |
| File r49 (.figcraft) | https://arifariow.github.io/MyFigcraftShows/projects/PAIISOL-Service-Hub-r49.figcraft |

## Cara pakai harian

1. **Melihat / memutar prototipe**: buka `player.html`. Pilih salah satu dari 46 flow (Portal Utama, Form, Tracker, FAQ, Detail Tiket, Koordinator, dll), lalu klik **Putar Flow**. Prototipe tampil layar penuh; klik hotspots untuk berpindah layar.
2. **Mengedit desain**: buka `run.html`. File r49 dibuka otomatis di editor FigCraft setelah WASM selesai dimuat (≈15 MB, caching browser). Klik **File → Save** (Ctrl+S) untuk mengunduh `.figcraft` terbaru; salinan juga disimpan di IndexedDB browser.
3. **Melihat semua halaman tanpa interaksi**: buka `frames.html` — galeri 56 frame r49 (tampilan desktop, overlay, sheet).

## Peringatan GPU / browser

Editor FigCraft membutuhkan WebGPU atau WebGL2. Jika layar editor hitam/blank:
- Coba Chrome/Edge terbaru (desktop).
- Tambahkan `?webgl` di URL editor (`editor/index.html?webgl`) atau tambahkan query tersebut di iframe `run.html`.
- Jika memakai browser lama atau GPU bermasalah, gunakan `frames.html` / screenshot storyboard di beranda.

## Struktur proyek PAIISOL

| File | Isi |
| :--- | :--- |
| `projects/PAIISOL-Service-Hub-r49.figcraft` | File utama r49, 5.9 MB, 3 halaman, 57 frame, 46 flow, 820 interaksi |
| `projects/PAIISOL-Flow-Atlas.figcraft` | Atlas alur (6+ halaman diagram) |
| `projects/PAIISOL-Boards.figcraft` | Whiteboard catatan |
| `projects/PAIISOL-Alur.figcraft` | Diagram alur program |
| `flows.json` | Metadata 46 flow: `{name, start, frameName}` |
| `r49-frames.json` | Metadata 56 frame: `{id, name, width, height, children}` |

## Realtime collaboration

Editor FigCraft bisa join sesi live melalui tombol Share jika kamu edit di desktop app. Build web di situs ini statis — file `.figcraft` diperbarui dengan push ke repo / watcher.
