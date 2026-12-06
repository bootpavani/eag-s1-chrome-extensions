#!/usr/bin/env bash
# Rebuilds media/play-break-buddy-demo.mp4 from scratch.
# Needs: Node + Playwright, Python 3 + Pillow, ffmpeg.
set -euo pipefail
cd "$(dirname "$0")"

node capture.js cap      # 1. screenshots of the real extension running in Chromium
node cards.js cap        # 2. title / intro / outro cards
python3 compose.py       # 3. frames with browser frame, popup, cursor and captions -> frames/, plan.txt

# 4. one clip per shot, then join them without re-encoding
mkdir -p seg && rm -f seg/* list.txt
while read -r name sec fi fo; do
  vf="format=yuv420p,loop=-1:1,trim=duration=$sec"
  [ "$fi" = 1 ] && vf="$vf,fade=t=in:st=0:d=0.35"
  [ "$fo" = 1 ] && vf="$vf,fade=t=out:st=$(python3 -c "print($sec-0.35)"):d=0.35"
  ffmpeg -nostdin -v error -y -framerate 30 -i "frames/$name.jpg" -vf "$vf" -r 30 \
    -c:v libx264 -crf 18 -preset veryfast -pix_fmt yuv420p "seg/tmp_$name.mp4"
  mv "seg/tmp_$name.mp4" "seg/$name.mp4"
  echo "file 'seg/$name.mp4'" >> list.txt
done < plan.txt

ffmpeg -nostdin -v error -y -f concat -safe 0 -i list.txt -c copy ../../media/play-break-buddy-demo.mp4
echo "Done: media/play-break-buddy-demo.mp4"
