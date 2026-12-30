#!/bin/bash
# Subset two OFL faces to the glyphs the interface uses: Noto Serif SC Black for titles, Barlow Semi Condensed for figures.
set -euo pipefail
cd "$(dirname "$0")/.."
W='Mozilla/5.0 (Macintosh) AppleWebKit/537.36 Chrome/130 Safari/537.36'
get() { # family text output agent
  local css; css=$(curl -fsS -G -A "$4" --data-urlencode "family=$1" --data-urlencode "text=$2" https://fonts.googleapis.com/css2)
  curl -fsS "$(printf %s "$css" | sed -n 's/.*url(\([^)]*\)).*/\1/p' | head -1)" -o "$3"
}
TITLE=$(cat art/title-glyphs.txt)
get 'Noto Serif SC:wght@900' "$TITLE" public/fonts/title.woff2 "$W"
get 'Barlow Semi Condensed:wght@600' '0123456789.,%°-–+:/ ·¥×−ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz₂' public/fonts/number.woff2 "$W"
if [ -n "${LOGO_DIR:-}" ]; then
  get 'Noto Serif SC:wght@900' '珠穆朗玛峰' "$LOGO_DIR/title.ttf" x
  get 'Barlow Condensed:wght@800' '8848' "$LOGO_DIR/digits.ttf" x
fi
ls -la public/fonts
