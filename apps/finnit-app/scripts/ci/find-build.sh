#!/usr/bin/env bash
# Prints the id of an iOS build of PROFILE (testflight | production) with
# the current native fingerprint (not errored or canceled), or nothing.
# Writes the fingerprint to $GITHUB_OUTPUT as `fingerprint` when set.
# Run in apps/finnit-app with APP_VARIANT=production.
set -euo pipefail
profile="${1:?usage: find-build.sh <build profile>}"
hash=$(eas fingerprint:generate -p ios -e "$profile" --json --non-interactive \
  | node -e 'let s="";process.stdin.on("data",(d)=>(s+=d)).on("end",()=>process.stdout.write(JSON.parse(s).hash??""))')
if [ -z "$hash" ]; then
  echo "Could not compute the fingerprint." >&2
  exit 1
fi
echo "Fingerprint ($profile): $hash" >&2
if [ -n "${GITHUB_OUTPUT:-}" ]; then echo "fingerprint=$hash" >> "$GITHUB_OUTPUT"; fi
eas build:list -p ios -e "$profile" --fingerprint-hash "$hash" --limit 10 --json --non-interactive \
  | node -e 'let s="";process.stdin.on("data",(d)=>(s+=d)).on("end",()=>{const ok=(JSON.parse(s)||[]).find((b)=>!["ERRORED","CANCELED","errored","canceled"].includes(b.status));process.stdout.write(ok?.id??"")})'
