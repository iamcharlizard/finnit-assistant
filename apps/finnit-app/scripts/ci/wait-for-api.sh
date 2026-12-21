#!/usr/bin/env bash
# Waits until the production API runs this commit's API: the last commit up
# to $PUSHED_SHA (default HEAD) that touched the API, or a later deploy that
# contains it. GET /health reports the image's commit (GIT_SHA).
# Needs EXPO_PUBLIC_GRAPHQL_URL (run it through `eas env:exec production`)
# and the git history (actions/checkout with fetch-depth: 0).
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
sha="${PUSHED_SHA:-$(git rev-parse HEAD)}"
# Same paths as the `on.push.paths` of .github/workflows/deploy-api.yml.
target=$(git log -1 --format=%H "$sha" -- \
  apps/api packages/database packages/rules packages/typescript-config \
  pnpm-lock.yaml .dockerignore .github/workflows/deploy-api.yml)
if [ -z "$target" ]; then
  echo "No API commit up to $sha: nothing to wait for."
  exit 0
fi
graphql="${EXPO_PUBLIC_GRAPHQL_URL:?EXPO_PUBLIC_GRAPHQL_URL is not set in EAS's production environment}"
api="${graphql%/}"
api="${api%/graphql}"
echo "Waiting for $api/health to report $target (the last API commit up to $sha)."
deadline=$((SECONDS + ${WAIT_MINUTES:-30} * 60))
while true; do
  body=$(curl -fsS --max-time 10 "$api/health" 2>/dev/null || true)
  deployed=$(printf '%s' "$body" | sed -nE 's/.*"commit":"([^"]*)".*/\1/p')
  if [ "$deployed" = "$target" ]; then
    echo "Production runs $deployed."
    exit 0
  fi
  # A newer deploy that already contains the target is good too.
  if [ -n "$deployed" ] && [ "$deployed" != "unknown" ]; then
    git cat-file -e "$deployed^{commit}" 2>/dev/null \
      || git fetch --quiet origin "$deployed" 2>/dev/null || true
    if git merge-base --is-ancestor "$target" "$deployed" 2>/dev/null; then
      echo "Production runs $deployed, which includes $target."
      exit 0
    fi
  fi
  if [ "$SECONDS" -ge "$deadline" ]; then
    echo "Production still reports '${deployed:-no answer}'; expected $target."
    echo "Check the Deploy API workflow, then re-run this one."
    exit 1
  fi
  echo "Production reports '${deployed:-no answer}'; checking again in 30 s."
  sleep 30
done
