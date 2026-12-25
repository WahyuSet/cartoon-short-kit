param([string]$Title = "short")
$ErrorActionPreference = "Stop"
New-Item -ItemType Directory -Force -Path "out" | Out-Null
$Slug = ($Title -replace ' ', '-')
$F = "out/${Slug}_clean.mp4"

# Master mix_raw.wav -> mix.wav unless mix.wav already exists and is newer (e.g. from mix.py --master).
$needMaster = (-not (Test-Path "mix.wav")) -or ((Test-Path "mix_raw.wav") -and ((Get-Item "mix_raw.wav").LastWriteTimeUtc -gt (Get-Item "mix.wav").LastWriteTimeUtc))
if ($needMaster) {
  if (-not (Test-Path "mix_raw.wav")) { throw "Missing mix_raw.wav and mix.wav. Run mix.py first." }
  $prevEAP = $ErrorActionPreference
  $ErrorActionPreference = "Continue"
  $ebur = (ffmpeg -hide_banner -i mix_raw.wav -af "ebur128=framelog=verbose" -f null - 2>&1 | Out-String)
  $ErrorActionPreference = $prevEAP
  if ($LASTEXITCODE -ne 0) { throw "ffmpeg ebur128 failed" }
  $matches_ = [regex]::Matches($ebur, '(?m)^\s+I:\s+(-?\d+(?:\.\d+)?)\s+LUFS')
  if ($matches_.Count -eq 0) { throw "Failed to measure LUFS from mix_raw.wav" }
  $meas = [double]$matches_[$matches_.Count - 1].Groups[1].Value
  $gain = [math]::Round(-14.0 - $meas, 2)
  Write-Host "loudness=$meas LUFS -> linear gain=$gain dB + limiter -1 dBFS"
  ffmpeg -v error -y -i mix_raw.wav -af "volume=${gain}dB,alimiter=limit=-1dB:level=false" -ar 48000 -ac 2 mix.wav
  if ($LASTEXITCODE -ne 0) { throw "ffmpeg audio master failed" }
} else {
  Write-Host "audio: reusing pre-mastered mix.wav"
}

$encoded = $false
if ($env:VIDEO_ENCODER -ne "cpu") {
  $prevEAP = $ErrorActionPreference
  $ErrorActionPreference = "Continue"
  ffmpeg -v error -y -framerate 30 -i frames/f%04d.jpg -i mix.wav -map 0:v:0 -map 1:a:0 -c:v h264_nvenc -preset p5 -rc vbr -cq 17 -b:v 0 -pix_fmt yuv420p -c:a aac -b:a 256k -shortest -movflags +faststart $F 2>$null
  $nvCode = $LASTEXITCODE
  $ErrorActionPreference = $prevEAP
  if ($nvCode -eq 0) { $encoded = $true; Write-Host "video encoder: h264_nvenc (GPU)" }
}
if (-not $encoded) {
  Write-Host "video encoder: libx264 (CPU)"
  ffmpeg -v error -y -framerate 30 -i frames/f%04d.jpg -i mix.wav -map 0:v:0 -map 1:a:0 -c:v libx264 -preset slow -crf 16 -pix_fmt yuv420p -c:a aac -b:a 256k -shortest -movflags +faststart $F
  if ($LASTEXITCODE -ne 0) { throw "ffmpeg encode failed" }
}

ffprobe -v error -show_entries format=duration -show_entries stream=width,height,r_frame_rate -of compact $F

if (Test-Path "short_qa.py") {
  if (Test-Path "work\shots.json") {
    python short_qa.py $F out/qa_clean work/shots.json --cam
  } else {
    python short_qa.py $F out/qa_clean --cam
  }
} else {
  $dur = [double](ffprobe -v error -show_entries format=duration -of csv=p=0 $F)
  $rows = [math]::Max(1, [int][math]::Ceiling($dur * 2 / 10))
  $prevEAP = $ErrorActionPreference
  $ErrorActionPreference = "Continue"
  ffmpeg -hide_banner -i $F -vf "freezedetect=n=0.0005:d=0.4,blackdetect=d=0.05" -an -f null - 2>&1 | Select-String -Pattern "freeze_start|black_start"
  ffmpeg -hide_banner -i $F -af ebur128 -f null - 2>&1 | Select-String -Pattern "^\s+I:" | Select-Object -Last 1
  $ErrorActionPreference = $prevEAP
  ffmpeg -v error -y -i $F -vf "fps=2,scale=180:-1,tile=10x${rows}" -frames:v 1 out/qa_sheet.jpg
}
Write-Host "CLEAN_MASTER $F"
