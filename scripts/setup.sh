#!/usr/bin/env bash
# Register the built native enhancement through a normal plugin transaction.
set -euo pipefail
source "$(dirname "${BASH_SOURCE[0]}")/profile.sh"
MODE="${1:---check}"
case "$MODE" in
  --check)
    run_plugin why @dsh-external/dsh-right-sidebar
    run_dsh --profile "$PROFILE" --dump-config
    ;;
  --install)
    DSH_CHECKOUT="$CHECKOUT" bash "$REPO_DIR/scripts/build.sh"
    run_plugin add "$PACKAGE_DIR"
    run_plugin why @dsh-external/dsh-right-sidebar
    run_dsh --profile "$PROFILE" --dump-config
    ;;
  *) echo 'usage: bash scripts/setup.sh [--check|--install]' >&2; exit 2 ;;
esac
