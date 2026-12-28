#!/bin/sh
# Frames → the two files the app ships. Usage: ./encode.sh <frames dir> <out dir>
set -e
IN=$1; OUT=$2; TMP=$(mktemp -d)
# The loop is closed, so it may start anywhere. It starts here because the sun
# has just come into view, and this frame is also the poster.
FIRST=160; LAST=$(ls "$IN" | grep -c '^[0-9]*\.png$')
for i in $(seq $FIRST $((LAST - 1))) $(seq 0 $((FIRST - 1))); do
  ln -s "$(cd "$IN" && pwd)/$(printf %04d "$i").png" "$TMP/$(printf %04d $(( (i - FIRST + LAST) % LAST ))).png"
done
# Error-diffusion dither when going from 16 to 8 bits: the sky bands without it.
ffmpeg -y -loglevel error -framerate 30 -i "$TMP/%04d.png" \
  -vf "scale=out_color_matrix=bt709:out_range=tv:sws_dither=ed,format=yuv420p" \
  -c:v libx265 -tag:v hvc1 -preset slow -crf 23 -x265-params log-level=error \
  -color_primaries bt709 -color_trc bt709 -colorspace bt709 -an -movflags +faststart "$OUT/ride-scene.mp4"
ffmpeg -y -loglevel error -i "$TMP/0000.png" -c:v libwebp -quality 88 "$OUT/ride-scene.webp"
rm -r "$TMP"
