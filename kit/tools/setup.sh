#!/usr/bin/env bash
# Creates a new short project:  bash tools/setup.sh <project_dir>
# Needs: node >= 22.6 (type stripping), python3 + numpy + Pillow + scipy, ffmpeg, Playwright Chromium.
set -e
KIT="$(cd "$(dirname "$0")/.." && pwd)"; P="${1:?project dir}"
SLUG="$(basename "$P")"
mkdir -p "$P/web/lib" "$P/work" "$P/stills" "$P/out"
cp "$KIT"/engine/*.js "$KIT"/engine/index.html "$P/web/"
cp "$KIT"/example/soldier/world.js "$P/web/world.js"
cp "$KIT"/example/soldier/story.js "$P/web/story.js"
cp "$KIT"/example/soldier/audio.py "$P/audio.py"
cp "$KIT"/tools/*.mjs "$KIT"/tools/*.py "$KIT"/tools/*.html "$KIT"/tools/finish.sh "$KIT"/tools/finish.ps1 "$P/" 2>/dev/null || true
printf '%s' "$KIT" > "$P/.kitroot"
if [ -f "$KIT/templates/NOTES.md" ] && [ ! -f "$P/work/NOTES.md" ]; then
  cp "$KIT/templates/NOTES.md" "$P/work/NOTES.md"
fi

if [ ! -f "$P/meta.json" ]; then
cat > "$P/meta.json" <<EOF
{
  "slug": "$SLUG",
  "outputName": "$SLUG",
  "renderMode": "A",
  "scale": 1.3333333333333333,
  "bgMode": "3d-frame",
  "heroFrame": 5,
  "bgImage": null,
  "thumbLayout": "top-impact",
  "titleLines": ["SHORT HOOK", "TWIST?!"],
  "accentLine": 2,
  "accentPreset": "curiosity",
  "badge": "",
  "showSubtitles": true,
  "subtitleStyle": "active-baris",
  "showWatermark": true,
  "watermarkText": null,
  "watermarkPosition": "top-left"
}
EOF
fi

if [ ! -f "$P/web/lib/three.module.js" ]; then
  if [ -f "$KIT/vendor/three.module.js" ]; then
    cp "$KIT/vendor/three.module.js" "$P/web/lib/three.module.js"
  else
    ( cd /tmp && rm -rf _three && mkdir _three && cd _three && npm pack three@0.160.0 >/dev/null 2>&1 && tar xzf three-0.160.0.tgz && cp package/build/three.module.js "$P/web/lib/" ) \
    || ( cd /tmp && rm -rf _t3 && git clone -q --depth 1 --filter=blob:none --sparse --branch r160 https://github.com/mrdoob/three.js _t3 && cd _t3 && git sparse-checkout set build && cp build/three.module.js "$P/web/lib/" )
  fi
fi
if [ -f "$KIT/vendor/GLTFLoader.js" ]; then
  cp "$KIT/vendor/GLTFLoader.js" "$P/web/lib/GLTFLoader.js"
fi

if [ ! -f "$KIT/vendor/toon.ts" ]; then mkdir -p "$KIT/vendor"; git clone -q --depth 1 https://github.com/mromidev/claude-animated-shorts /tmp/_cas && cp /tmp/_cas/templates/bridge/toon.ts "$KIT/vendor/toon.ts"; fi
node -e "const m=require('node:module'),fs=require('fs');fs.writeFileSync('$P/web/toonbase.js',m.stripTypeScriptTypes(fs.readFileSync('$KIT/vendor/toon.ts','utf8'),{mode:'transform'}))"
if [ -f "$P/web/cast_extra.js" ]; then
  cat "$P/web/toonbase.js" "$P/web/cast_extra.js" > "$P/web/toon.js"
elif [ -f "$P/web/roman.js" ]; then
  cat "$P/web/toonbase.js" "$P/web/roman.js" > "$P/web/toon.js"
else
  cp "$P/web/toonbase.js" "$P/web/toon.js"
fi

if [ -e "$(npm root -g)/playwright" ]; then
  mkdir -p "$P/node_modules"; [ -e "$P/node_modules/playwright" ] || ln -sf "$(npm root -g)/playwright" "$P/node_modules/playwright"
elif [ -e "$KIT/node_modules/playwright" ]; then
  mkdir -p "$P/node_modules"; [ -e "$P/node_modules/playwright" ] || ln -sf "$KIT/node_modules/playwright" "$P/node_modules/playwright"
fi
echo "ready: $P   (edit web/world.js + web/story.js + meta.json; /pbr/* & channel.json resolved zero-copy from $KIT)"
