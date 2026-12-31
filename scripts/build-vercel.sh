#!/usr/bin/env bash
# Build the MyFigcraft static site for Vercel (or any static host):
# - downloads the latest official FigCraft web release into public/editor/
# - copies all pages, assets, projects, and guides into public/
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
OUT="$ROOT/public"

rm -rf "$OUT"
mkdir -p "$OUT/editor" "$OUT/projects" "$OUT/guides"

FALLBACK_VERSION="v0.21.0"
VERSION="$FALLBACK_VERSION"

echo "==> Fetching latest storytold/figcraft release tag..."
API_JSON="$(curl -fsSL --max-time 30 https://api.github.com/repos/storytold/figcraft/releases/latest || true)"
if [ -n "$API_JSON" ] && command -v node >/dev/null 2>&1; then
  DETECTED="$(printf '%s' "$API_JSON" | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{try{const j=JSON.parse(s);process.stdout.write(j.tag_name||"")}catch(e){}})')"
  if [ -n "$DETECTED" ]; then VERSION="$DETECTED"; fi
fi
if [ "$VERSION" = "$FALLBACK_VERSION" ] && [ -n "$API_JSON" ] && ! printf '%s' "$API_JSON" | grep -q '"tag_name"'; then
  echo "WARN: GitHub API unreachable/rate-limited; using fallback ${FALLBACK_VERSION}"
fi

NUM="${VERSION#v}"
ZIP_URL="https://github.com/storytold/figcraft/releases/download/${VERSION}/figcraft-web-${NUM}.zip"
echo "==> Downloading FigCraft web ${VERSION} from ${ZIP_URL}"
TMP="$(mktemp -d)"
curl -fsSL --max-time 180 "$ZIP_URL" -o "$TMP/figcraft-web.zip"

# Extract zip portably (unzip, else python3 zipfile)
if command -v unzip >/dev/null 2>&1; then
  unzip -q "$TMP/figcraft-web.zip" -d "$TMP/unzip"
elif command -v python3 >/dev/null 2>&1; then
  python3 -m zipfile -e "$TMP/figcraft-web.zip" "$TMP/unzip"
else
  echo "ERROR: neither unzip nor python3 available"
  exit 1
fi

SRC_DIR="$(find "$TMP/unzip" -maxdepth 1 -type d -name 'figcraft-web-*' | head -n1)"
if [ -z "$SRC_DIR" ]; then
  echo "ERROR: extracted zip has no figcraft-web-* folder"
  ls -la "$TMP/unzip" || true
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
if [ -d guides ]; then cp -r guides/. "$OUT/guides/"; fi

echo "==> Built $OUT ($(du -sh "$OUT" | cut -f1))"
ls -la "$OUT" | head -n 30
