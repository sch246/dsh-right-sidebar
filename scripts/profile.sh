#!/usr/bin/env bash
# Use the selected supported CLI with an explicit Home and profile.
set -euo pipefail
REPO_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PACKAGE_DIR="$REPO_DIR/packages/dsh-right-sidebar"
PROFILE="${DSH_PROFILE:?set DSH_PROFILE to the selected profile}"
PROFILE_HOME="${DSH_HOME:?set DSH_HOME to the selected Home}"
CHECKOUT="${DSH_CHECKOUT:?set DSH_CHECKOUT to the selected Harness checkout}"
if [[ "$CHECKOUT" != /* || "$PROFILE_HOME" != /* || "$PROFILE" == *'/'* || -z "$PROFILE" ]]; then
  echo 'profile: DSH_CHECKOUT and DSH_HOME must be absolute; DSH_PROFILE must be a profile name' >&2
  exit 1
fi
if [ ! -f "$CHECKOUT/apps/cli/src/bin.ts" ]; then
  echo "profile: supported CLI source is missing from $CHECKOUT" >&2
  exit 1
fi
run_dsh() {
  (cd "$CHECKOUT" && DSH_HOME="$PROFILE_HOME" node --import tsx/esm apps/cli/src/bin.ts "$@")
}
run_plugin() { run_dsh plugin --profile "$PROFILE" "$@"; }
