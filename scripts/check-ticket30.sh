#!/usr/bin/env bash
set -euo pipefail
export DIGINEXT_TEST_CONFIG=/home/shehanp12/Projects/test/diginext/.env.test.local
export TZ=Europe/Stockholm
lease=/home/shehanp12/Projects/test/diginext/output/testing/coordination/live-heavy.lock
# Static parent stays unlocked. Each child owns setup through its own cleanup.
flock -x "$lease" bash -euo pipefail -c '
  node --import tsx test/support/checkEnvironment.ts
  timeout 180 npm run typecheck
'
flock -x "$lease" bash -euo pipefail -c '
  node --import tsx test/support/checkEnvironment.ts
  check_output=$(mktemp -d /tmp/diginext30-desktop-XXXXXX)
  trap '\''rm -r -- "$check_output"'\'' EXIT
  timeout 180 node_modules/.bin/electron-vite build --mode test --outDir "$check_output/out"
'
flock -x "$lease" bash -euo pipefail -c '
  node --import tsx test/support/checkEnvironment.ts
  check_output=$(mktemp -d /tmp/diginext30-service-XXXXXX)
  trap '\''rm -r -- "$check_output"'\'' EXIT
  timeout 180 node_modules/.bin/vite build --config service.vite.config.ts --outDir "$check_output/out"
'
for check in test:parse test:sample test:env; do
  flock -x "$lease" bash -euo pipefail -c '
    node --import tsx test/support/checkEnvironment.ts
    timeout 180 npm run "$1"
  ' _ "$check"
done
