#!/usr/bin/env bash
# Render the README media and the short film.
#
#   scripts/capture/render.sh
#
# Needs: node (>=22), ffmpeg, img2webp (from `brew install webp`), and the
# Remotion deps in scripts/capture/remotion.
#
# The inputs are the recordings made by scripts/capture/flow.mjs:
#   flow-<mode>.webm        the raw capture
#   flow-<mode>.webm.offset where the action starts inside the capture
#   flow-<mode>.json        the caption timeline, written by the same script
set -euo pipefail

here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
repo="$(cd "$here/../.." && pwd)"
remotion="$here/remotion"
out="$repo/docs/images"
work="$remotion/out"

cd "$remotion"
mkdir -p "$work" "$out"

trim() {
  # Cut the page-load dead time off the front and hand the result to the
  # browser-friendly h264 encoder.
  local name="$1"
  local offset
  offset="$(cat "$work/$name.webm.offset")"
  local start
  start="$(python3 -c "print(max(0, $offset - 0.12))")"
  ffmpeg -v error -ss "$start" -i "$work/$name.webm" \
    -c:v libx264 -crf 18 -pix_fmt yuv420p -movflags +faststart -y "$work/$name.mp4"
  echo "  $name.mp4  $(ffprobe -v error -show_entries format=duration -of csv=p=0 "$work/$name.mp4")s"
}

echo "trimming the captures"
for name in flow-loop flow-loop-en flow-film; do trim "$name"; done

echo "rendering the loops"
for lang in Zh En; do
  lower="$(echo "$lang" | tr '[:upper:]' '[:lower:]')"
  frames="$work/loop-$lower"
  rm -rf "$frames"
  mkdir -p "$frames"
  npx remotion render "AtlasLoop$lang" "$frames" --sequence --image-format=png >/dev/null
  # 12 fps is plenty for a short interaction, and halves the file.
  img2webp -loop 0 -kmin 8 -kmax 16 -lossy -q 72 -m 6 -sharp_yuv -d 83 \
    $(ls "$frames"/element-*.png | awk 'NR%2==1') \
    -o "$out/atlas-loop.$lower.webp"
  echo "  $out/atlas-loop.$lower.webp"
done

echo "rendering the film"
npx remotion render AtlasFlow "$work/atlas-intro.mp4" --codec=h264 --crf=18 >/dev/null
echo "  $work/atlas-intro.mp4 (attach it to a GitHub release)"
