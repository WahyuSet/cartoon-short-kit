#!/usr/bin/env bash
# Encode Pass 1 clean master frames + mix -> out/<Title>_clean.mp4, then run short_qa.py.
# Usage: bash finish.sh "Title Of Short"
set -e
T="${1:-short}"
mkdir -p out
F="out/${T// /-}_clean.mp4"

# Master mix_raw.wav -> mix.wav unless mix.wav already exists and is newer (e.g. from mix.py --master).
if [ ! -f mix.wav ] || { [ -f mix_raw.wav ] && [ mix_raw.wav -nt mix.wav ]; }; then
  MEAS=$(ffmpeg -hide_banner -i mix_raw.wav -af "ebur128=framelog=verbose" -f null - 2>&1 | awk '/^\s+I:/{val=$2} END{print val}')
  GAIN=$(python3 -c "print(f'{-14.0 - float(\"$MEAS\"):.2f}')" 2>/dev/null || python -c "print(f'{-14.0 - float(\"$MEAS\"):.2f}')")
  echo "loudness=${MEAS} LUFS -> linear gain=${GAIN} dB + limiter -1 dBFS"
  ffmpeg -v error -y -i mix_raw.wav -af "volume=${GAIN}dB,alimiter=limit=-1dB:level=false" -ar 48000 -ac 2 mix.wav
else
  echo "audio: reusing pre-mastered mix.wav"
fi

if [ "${VIDEO_ENCODER:-gpu}" != "cpu" ] && ffmpeg -v error -y -framerate 30 -i frames/f%04d.jpg -i mix.wav -map 0:v:0 -map 1:a:0 -c:v h264_nvenc -preset p5 -rc vbr -cq 17 -b:v 0 -pix_fmt yuv420p -c:a aac -b:a 256k -shortest -movflags +faststart "$F" 2>/dev/null; then
  echo "video encoder: h264_nvenc (GPU)"
else
  echo "video encoder: libx264 (CPU)"
  ffmpeg -v error -y -framerate 30 -i frames/f%04d.jpg -i mix.wav -map 0:v:0 -map 1:a:0 -c:v libx264 -preset slow -crf 16 -pix_fmt yuv420p -c:a aac -b:a 256k -shortest -movflags +faststart "$F"
fi

ffprobe -v error -show_entries format=duration -show_entries stream=width,height,r_frame_rate -of compact "$F"
if [ -f short_qa.py ]; then
  if [ -f work/shots.json ]; then
    python3 short_qa.py "$F" out/qa_clean work/shots.json --cam 2>/dev/null || python short_qa.py "$F" out/qa_clean work/shots.json --cam
  else
    python3 short_qa.py "$F" out/qa_clean --cam 2>/dev/null || python short_qa.py "$F" out/qa_clean --cam
  fi
fi
echo "CLEAN_MASTER $F"
