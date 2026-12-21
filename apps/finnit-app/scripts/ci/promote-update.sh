#!/usr/bin/env bash
# Republishes the latest `testflight` iOS update for runtime $1 (the
# fingerprint) to channel `production`: the same bundle testers have.
set -euo pipefail
runtime="${1:?usage: promote-update.sh <runtime version>}"
group=$(eas update:list --branch testflight --platform ios --runtime-version "$runtime" \
    --limit 1 --json --non-interactive \
  | node -e 'let s="";process.stdin.on("data",(d)=>(s+=d)).on("end",()=>{const g=JSON.parse(s).currentPage?.[0]?.group;process.stdout.write(g??"")})')
if [ -z "$group" ]; then
  echo "No testflight update for runtime $runtime: the store build already has the testers' code."
  exit 0
fi
echo "Republishing update group $group to channel production."
eas update:republish --group "$group" --destination-channel production --platform ios \
  --message "Promoted from testflight ($group)" --non-interactive
