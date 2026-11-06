#!/usr/bin/env bash
set -euo pipefail
[[ "${DIGINEXT_TEST_CONFIG:-}" == /home/shehanp12/Projects/test/diginext/.env.test.local ]] || { echo 'Select the approved absolute disposable test config.'; exit 1; }
run_check() {
  echo "Queued Ticket 21 check: $1 at $(date -u +%FT%TZ)"
  flock -x /home/shehanp12/Projects/test/diginext/output/testing/coordination/live-heavy.lock bash -euo pipefail -c '
    echo "Acquired Ticket 21 check: $1 at $(date -u +%FT%TZ)"
    node --import tsx test/support/checkEnvironment.ts
    check_output=$(mktemp -d /tmp/diginext21-checks-XXXXXX)
    trap '\''rm -r -- "$check_output"'\'' EXIT
    task=$1; shift
    case "$task" in
      desktop) timeout 180 node_modules/.bin/electron-vite build --mode test --outDir "$check_output/desktop" ;;
      service) timeout 120 node_modules/.bin/vite build --config service.vite.config.ts --outDir "$check_output/service" ;;
      *) timeout "$@" ;;
    esac
    echo "Completed Ticket 21 check: $task at $(date -u +%FT%TZ)"
  ' bash "$@"
}
run_check typecheck 180 npm run typecheck
run_check desktop
run_check service
run_check parser 120 npm run test:parse
run_check sample 120 npm run test:sample
run_check environment 180 npm run test:env
