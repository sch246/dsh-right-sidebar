#!/usr/bin/env bash
# Inspect the official sidebar target; this repository contributes no runtime Bundle.
set -euo pipefail

CHECKOUT="${DSH_CHECKOUT:?set DSH_CHECKOUT to the selected Harness checkout}"
MODE="${1:---check}"
if [ "$MODE" != "--check" ] && [ "$MODE" != "--install" ]; then
  echo "usage: bash scripts/setup.sh [--check|--install]" >&2
  exit 2
fi
if [ ! -f "$CHECKOUT/packages/client/ui-sidebar-right/package.json" ] || ! git -C "$CHECKOUT" rev-parse --is-inside-work-tree >/dev/null 2>&1; then
  echo "setup: the selected checkout does not expose the official sidebar; reconstruct from STATE before installation" >&2
  exit 1
fi
if [ "$MODE" = "--install" ]; then
  echo "setup: this package is an intent and migration archive, not an installable sidebar Bundle" >&2
  echo "setup: use the official Host sidebar enhancement and migrate consumers to ctx.sidebarRight; no files or profiles were changed" >&2
  exit 1
fi
git -C "$CHECKOUT" rev-parse HEAD
echo "setup: official sidebar found; inspect its workspace persistence, navigation API and consumer adapters before activation"
echo "setup: inspection only; historical patches and runtime are never installed by this entry"
