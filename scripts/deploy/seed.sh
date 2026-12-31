#!/usr/bin/env bash
# Run on a new server after `git clone`: restores env/*.env and the 9router data
# from export-secrets.sh, then builds and starts the whole stack.
# Templates, skills, rules and reference images come with the repo (work_space).
# Usage: bash scripts/deploy/seed.sh <abbott-secrets.tgz> [--force]
set -euo pipefail
export MSYS_NO_PATHCONV=1

usage='usage: seed.sh <abbott-secrets.tgz> [--force]'
src="${1:?$usage}"
force="${2:-}"
[ -f "$src" ] || { echo "Not found: $src" >&2; exit 1; }
src="$(cd "$(dirname "$src")" && pwd)/$(basename "$src")"
cd "$(dirname "$0")/../.."

if compgen -G 'env/*.env' >/dev/null && [ "$force" != "--force" ]; then
  echo "env/*.env already exist. Add --force to overwrite them and the 9router data." >&2
  exit 1
fi

tmp="$(mktemp -d .seed.XXXXXX)"
trap 'rm -rf "$tmp"' EXIT
tar xzf "$src" -C "$tmp"
if [ ! -f "$tmp/env/infra.env" ] || [ ! -f "$tmp/router/db/data.sqlite" ]; then
  echo "This file was not made by export-secrets.sh" >&2
  exit 1
fi

cp "$tmp"/env/*.env env/
chmod 600 env/*.env

compose=(docker compose -f docker/docker-compose.yml --env-file env/infra.env)
"${compose[@]}" build
"${compose[@]}" stop llm-router
"${compose[@]}" run --rm --no-deps -T \
  -v "$(pwd -W 2>/dev/null || pwd)/$tmp/router:/seed:ro" \
  --entrypoint sh llm-router -c 'rm -rf /app/data/* && cp -a /seed/. /app/data/'

# The api container runs as uid 1000 and must be able to save templates from Admin.
workspace=source/apps/agent-service/work_space
if [ "$(uname -s)" = "Linux" ] && [ "$(stat -c %u "$workspace")" != "1000" ]; then
  if [ "$(id -u)" = "0" ]; then chown -R 1000:1000 "$workspace"; else sudo chown -R 1000:1000 "$workspace"; fi
fi

"${compose[@]}" up -d
"${compose[@]}" ps
