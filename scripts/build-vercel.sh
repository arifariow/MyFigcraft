#!/usr/bin/env bash
# Build the MyFigcraft static site for Vercel (or any static host):
# - downloads the latest official FigCraft web release into public/editor/
# - copies all pages, assets, projects, and guides into public/
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
OUT="$ROOT/public"

rm -rf "$OUT"
mkdir -p "$OUT/editor" "$OUT/projects" "$OUT/guides"

echo "==> Fetching latest storytold/figcraft release tag..."
API_JSON="$(curl -fsSL https://api.github.com/repos/storytold/figcraft/releases/latest || true)"
VERSION="$(printf '%s' "$API_JSON" | grep -oP '"tag_name": "\K[^"]+' | head -n1 || true)"
if [ -z "$VERSION" ]; then
  echo "WARN: cannot resolve latest release; pinning fallback v0.21.0"
  VERSION="v0.21.0"
fi
NUM="${VERSION#v}"
ZIP_URL="https://github.com/storytold/figcraft/releases/download/${VERSION}/figcraft-web-${NUM}.zip"
echo "==> Downloading FigCraft web ${VERSION} from ${ZIP_URL}"
TMP="$(mktemp -d)"
curl -fsSL "$ZIP_URL" -o "$TMP/figcraft-web.zip"
unzip -q "$TMP/figcraft-web.zip" -d "$TMP/unzip"
SRC_DIR="$(find "$TMP/unzip" -maxdepth 1 -type d -name 'figcraft-web-*' | head -n1)"
if [ -z "$SRC_DIR" ]; then
  echo "ERROR: extracted zip has no figcraft-web-* folder"
  exit 1
fi
cp -r "$SRC_DIR"/. "$OUT/editor/"
rm -rf "$TMP"

echo "==> Copying site files..."
cd "$ROOT"
for f in index.html run.html player.html viewer.html frames.html files.html templates.html guides.html \
         download.html about.html contact.html privacy-policy.html terms-of-service.html disclaimer.html \
         flows.json r49-frames.json files.json logo.svg README.md .nojekyll CNAME; do
  if [ -f "$f" ]; then cp "$f" "$OUT/$f"; fi
done
cp -r assets "$OUT/assets"
cp -r projects/. "$OUT/projects/"
cp -r guides/. "$OUT/guides/" 2>/dev/null || true

# Keep server headers for static hosts that read them (Vercel mainly uses vercel.json)
cp -f editor/_headers "$OUT/editor/_headers" 2>/dev/null || true

echo "==> Built $OUT ($(du -sh "$OUT" | cut -f1))"
