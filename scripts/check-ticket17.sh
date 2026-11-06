#!/usr/bin/env bash
set -euo pipefail
# Static parent stays unlocked; this one heavy child owns setup through cleanup.
export DIGINEXT_TEST_CONFIG=/home/shehanp12/Projects/test/diginext/.env.test.local
flock -x /home/shehanp12/Projects/test/diginext/output/testing/coordination/live-heavy.lock bash -euo pipefail -c '
  node --import tsx test/support/checkEnvironment.ts
  check_output=$(mktemp -d /tmp/diginext17-checks-XXXXXX)
  trap '\''rm -r -- "$check_output"'\'' EXIT
  timeout 180 npm run typecheck
  timeout 180 node_modules/.bin/electron-vite build --mode test --outDir "$check_output/desktop"
  timeout 120 node_modules/.bin/vite build --config service.vite.config.ts --outDir "$check_output/service"
  timeout 120 npm run test:parse
  timeout 120 npm run test:sample
  timeout 180 npm run test:env
'
