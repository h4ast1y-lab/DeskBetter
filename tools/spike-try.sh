#!/usr/bin/env bash
# Roda uma variante do teste do vidro por ~12 s e captura a região dos cartões.
# Uso: tools/spike-try.sh G2 C1 F1 saida.png
set -u
cd "$(dirname "$0")/.."
LOG=".superpowers/sdd/2026-12-04-vitral-v2/spike-$1-$2-$3.log"
SPIKE_GLASS=$1 SPIKE_CORNERS=$2 SPIKE_PIN=$3 npx electron spike/main.js > "$LOG" 2>&1 &
sleep 9
powershell -NoProfile -ExecutionPolicy Bypass -File tools/desk.ps1 -Out "$4" -X 700 -Y 220 -W 760 -H 560 -Scale 0.6
powershell -NoProfile -Command "Get-CimInstance Win32_Process -Filter \"name='electron.exe'\" | ? { \$_.CommandLine -match 'spike' } | % { Stop-Process -Id \$_.ProcessId -Force -ErrorAction SilentlyContinue }"
sleep 1
grep -E "tamanho|adotada|rror" "$LOG" | grep -v Security
