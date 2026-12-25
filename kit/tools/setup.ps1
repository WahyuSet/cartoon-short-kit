param([Parameter(Mandatory = $true)][string]$ProjectDir)
$ErrorActionPreference = "Stop"
$Kit = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
$P = [System.IO.Path]::GetFullPath($ProjectDir)
$Slug = Split-Path -Leaf $P

foreach ($d in @("web\lib", "work", "stills", "out", "node_modules")) {
  New-Item -ItemType Directory -Force -Path (Join-Path $P $d) | Out-Null
}

Copy-Item "$Kit\engine\*.js", "$Kit\engine\index.html" "$P\web\" -Force
Copy-Item "$Kit\example\soldier\world.js" "$P\web\world.js" -Force
Copy-Item "$Kit\example\soldier\story.js" "$P\web\story.js" -Force
Copy-Item "$Kit\example\soldier\audio.py" "$P\audio.py" -Force
Copy-Item "$Kit\tools\*.mjs", "$Kit\tools\*.py", "$Kit\tools\*.html", "$Kit\tools\finish.sh", "$Kit\tools\finish.ps1" "$P\" -Force

# Record kit root so render.mjs/package.mjs/thumb.mjs resolve kit/vendor/pbr & kit/channel.json zero-copy.
[System.IO.File]::WriteAllText((Join-Path $P ".kitroot"), $Kit, [System.Text.UTF8Encoding]::new($false))

# Starter production notes log (do not overwrite if project already has notes)
$notesSrc = Join-Path $Kit "templates\NOTES.md"
$notesDst = Join-Path $P "work\NOTES.md"
if ((Test-Path $notesSrc) -and -not (Test-Path $notesDst)) {
  Copy-Item $notesSrc $notesDst
}

# Starter meta.json (do not overwrite if user already customized it)
$metaDst = Join-Path $P "meta.json"
if (-not (Test-Path $metaDst)) {
  $starterMeta = @"
{
  "slug": "$Slug",
  "outputName": "$Slug",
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
"@
  [System.IO.File]::WriteAllText($metaDst, $starterMeta, [System.Text.UTF8Encoding]::new($false))
}

$threeDst = Join-Path $P "web\lib\three.module.js"
if (-not (Test-Path $threeDst)) {
  $threeVendor = Join-Path $Kit "vendor\three.module.js"
  if (Test-Path $threeVendor) {
    Copy-Item $threeVendor $threeDst -Force
  } else {
    throw "Missing $threeVendor. Vendor three.js r160 first."
  }
}

$gltfVendor = Join-Path $Kit "vendor\GLTFLoader.js"
if (Test-Path $gltfVendor) {
  Copy-Item $gltfVendor (Join-Path $P "web\lib\GLTFLoader.js") -Force
}

$toonVendor = Join-Path $Kit "vendor\toon.ts"
if (-not (Test-Path $toonVendor)) {
  throw "Missing $toonVendor. Vendor toon.ts first."
}
$toonBase = Join-Path $P "web\toonbase.js"
node -e "const m=require('node:module'),fs=require('fs');fs.writeFileSync(process.argv[2],m.stripTypeScriptTypes(fs.readFileSync(process.argv[1],'utf8'),{mode:'transform'}))" $toonVendor $toonBase
if ($LASTEXITCODE -ne 0) { throw "Failed to strip TypeScript types from toon.ts (requires Node >= 22.6)" }

$toonOut = Join-Path $P "web\toon.js"
$extraSrc = if (Test-Path (Join-Path $P "web\cast_extra.js")) { Join-Path $P "web\cast_extra.js" } elseif (Test-Path (Join-Path $P "web\roman.js")) { Join-Path $P "web\roman.js" } else { $null }
$baseTxt = [System.IO.File]::ReadAllText($toonBase, [System.Text.Encoding]::UTF8)
$fullTxt = if ($extraSrc) { $baseTxt + "`n" + [System.IO.File]::ReadAllText($extraSrc, [System.Text.Encoding]::UTF8) } else { $baseTxt }
[System.IO.File]::WriteAllText($toonOut, $fullTxt, [System.Text.UTF8Encoding]::new($false))

# Link playwright from kit/node_modules or global npm root
$pwDst = Join-Path $P "node_modules\playwright"
if (-not (Test-Path $pwDst)) {
  $kitPw = Join-Path $Kit "node_modules\playwright"
  $globalRoot = (npm root -g).Trim()
  $globalPw = Join-Path $globalRoot "playwright"
  if (Test-Path $kitPw) {
    New-Item -ItemType Junction -Path $pwDst -Target $kitPw | Out-Null
  } elseif (Test-Path $globalPw) {
    New-Item -ItemType Junction -Path $pwDst -Target $globalPw | Out-Null
  } else {
    Write-Warning "playwright not linked. Run: npm i -g playwright (with PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1 if Chromium is already cached)"
  }
}

Write-Host "ready: $P"
Write-Host "edit web/world.js + web/story.js + meta.json; /pbr/* & channel.json resolved zero-copy from $Kit"
