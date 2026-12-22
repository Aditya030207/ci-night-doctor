#!/bin/bash
set -euo pipefail
umask 077

root=$(mktemp -d "$RUNNER_TEMP/night-doctor-tools.XXXXXXXX")
downloads=$(mktemp -d "$RUNNER_TEMP/night-doctor-downloads.XXXXXXXX")
trap 'rm -rf -- "$downloads"' EXIT
mkdir -p "$root/bin" "$root/tirion" "$root/models"

fetch() {
  local url=$1 digest=$2 filename=${1##*/}
  curl --fail --silent --show-error --location --retry 2 --max-time 420 --output "$downloads/$filename" "$url"
  printf '%s  %s\n' "$digest" "$downloads/$filename" | sha256sum --check --status
}

sudo apt-get update -qq
sudo apt-get install -y -qq bubblewrap zstd
tirion=tirion-x86_64-unknown-linux-musl.tar.gz
ollama=ollama-linux-amd64.tar.zst
fetch "https://github.com/tirioncode/tirion/releases/download/v0.5.0.983/$tirion" 1f6485f557e6669a2d766d57c0500490cc8fe2ecbd40a606ba7b7773d5b0529e
tar -xzf "$downloads/$tirion" -C "$root/tirion"
install -m 0755 "$(find "$root/tirion" -type f -name tirion -print -quit)" "$root/bin/tirion"
fetch "https://github.com/ollama/ollama/releases/download/v0.40.24/$ollama" 0c19ca9dd31b1c942442ddbe2eb901a9961ee55d127e3d0828f34cb4beef2245
tar --zstd -xf "$downloads/$ollama" -C "$root"
export PATH="$root/bin:$PATH"
tirion doctor --linux-sandbox

export OLLAMA_HOST=127.0.0.1:11434 OLLAMA_MODELS="$root/models"
export OLLAMA_CONTEXT_LENGTH=32768 OLLAMA_NO_CLOUD=1 OLLAMA_KEEP_ALIVE=20m OLLAMA_NUM_PARALLEL=1 OLLAMA_MAX_LOADED_MODELS=1
nohup ollama serve > "$root/ollama.log" 2>&1 < /dev/null &
server=$!
for attempt in $(seq 1 30); do
  if curl -fsS --max-time 2 http://127.0.0.1:11434/api/tags >/dev/null 2>&1; then break; fi
  kill -0 "$server"
  sleep 1
done
curl -fsS --max-time 3 http://127.0.0.1:11434/api/tags >/dev/null
ollama pull qwen3.5:4b
if [[ "${NIGHT_DOCTOR_REPAIR_MODEL:-qwen3.5:4b}" == qwen3.5:9b-q4_K_M ]]; then
  ollama pull qwen3.5:9b-q4_K_M
fi
curl -fsS --max-time 120 -H 'Content-Type: application/json' \
  --data '{"model":"qwen3.5:4b","stream":false,"options":{"num_ctx":32768}}' \
  http://127.0.0.1:11434/api/generate >/dev/null
printf '%s\n' "$root/bin" >> "$GITHUB_PATH"
printf 'TIRION_BIN=%s\n' "$root/bin/tirion" >> "$GITHUB_ENV"
