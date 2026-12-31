#!/usr/bin/env bash
# Run on the machine that is already configured: packs env/*.env and the 9router
# data into one file. It holds API keys: copy it with scp, never commit it.
# Stops llm-router for a few seconds, so run it while no video is being made.
# Usage: bash scripts/deploy/export-secrets.sh [output.tgz]   (default ../abbott-secrets.tgz)
set -euo pipefail
export MSYS_NO_PATHCONV=1
cd "$(dirname "$0")/../.."

out="${1:-../abbott-secrets.tgz}"
compose=(docker compose -f docker/docker-compose.yml --env-file env/infra.env)

tmp="$(mktemp -d .seed.XXXXXX)"
trap 'rm -rf "$tmp"; "${compose[@]}" start llm-router >/dev/null 2>&1 || true' EXIT
mkdir "$tmp/env" "$tmp/router"

cp env/*.env "$tmp/env/"
"${compose[@]}" stop llm-router
"${compose[@]}" cp llm-router:/app/data/. "$tmp/router"
rm -rf "$tmp/router/logs"

(umask 077 && tar czf "$out" -C "$tmp" env router)
echo "Created $out"
