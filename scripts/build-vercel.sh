#!/usr/bin/env bash
# Build the MyFigcraft static site for Vercel (or any static host):
# Copies pages/assets/projects/guides into public/.
# The official FigCraft web build lives in ./editor (committed to the repo),
# so the Vercel build needs no network call and never fails on GitHub API rate limits.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
OUT="$ROOT/public"

rm -rf "$OUT"
mkdir -p "$OUT/editor" "$OUT/projects" "$OUT/guides"

cd "$ROOT"

if [ -d editor ] && [ -f editor/index.html ]; then
  echo "==> Copying committed FigCraft web build from ./editor"
  cp -r editor/. "$OUT/editor/"
else
  echo "WARN: ./editor missing — fetching latest official FigCraft web release..."
  TMP="$(mktemp -d)"
  VERSION="v0.21.0"
  API_JSON="$(curl -fsSL --max-time 30 https://api.github.com/repos/storytold/figcraft/releases/latest || true)"
  if [ -n "$API_JSON" ] && command -v node >/dev/null 2>&1; then
    DETECTED="$(printf '%s' "$API_JSON" | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{try{const j=JSON.parse(s);process.stdout.write(j.tag_name||"")}catch(e){}})')"
    if [ -n "$DETECTED" ]; then VERSION="$DETECTED"; fi
  fi
  NUM="${VERSION#v}"
  curl -fsSL --max-time 180 "https://github.com/storytold/figcraft/releases/download/${VERSION}/figcraft-web-${NUM}.zip" -o "$TMP/fc.zip"
  if command -v unzip >/dev/null 2>&1; then unzip -q "$TMP/fc.zip" -d "$TMP/unzip"; else python3 -m zipfile -e "$TMP/fc.zip" "$TMP/unzip"; fi
  SRC_DIR="$(find "$TMP/unzip" -maxdepth 1 -type d -name 'figcraft-web-*' | head -n1)"
  [ -n "$SRC_DIR" ] || { echo "ERROR: no figcraft-web-* inside zip"; exit 1; }
  cp -r "$SRC_DIR"/. "$OUT/editor/"
  rm -rf "$TMP"
fi

echo "==> Copying site files..."
for f in index.html home.html board.html run.html player.html viewer.html frames.html files.html templates.html guides.html \
         download.html about.html contact.html privacy-policy.html terms-of-service.html disclaimer.html \
         flows.json r49-frames.json files.json logo.svg README.md .nojekyll CNAME manifest.json sw.js; do
  if [ -f "$f" ]; then cp "$f" "$OUT/$f"; fi
done
for f in template-*.html; do
  if [ -f "$f" ]; then cp "$f" "$OUT/$f"; fi
done
cp -r assets "$OUT/assets"
cp -r projects/. "$OUT/projects/"
if [ -d guides ]; then cp -r guides/. "$OUT/guides/"; fi

echo "==> Built $OUT ($(du -sh "$OUT" | cut -f1))"
ls -la "$OUT" | head -n 30
