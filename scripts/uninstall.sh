#!/usr/bin/env bash
# Remove only the package through a normal plugin transaction, preserving Host code and data.
set -euo pipefail
source "$(dirname "${BASH_SOURCE[0]}")/profile.sh"
MODE="${1:---check}"
case "$MODE" in
  --check) run_plugin why @dsh-external/dsh-right-sidebar ;;
  --remove)
    node "$REPO_DIR/scripts/check-consumers.mjs" "$PROFILE_HOME/profiles/$PROFILE"
    run_plugin remove @dsh-external/dsh-right-sidebar
    run_dsh --profile "$PROFILE" --dump-config
    ;;
  *) echo 'usage: bash scripts/uninstall.sh [--check|--remove]' >&2; exit 2 ;;
esac
