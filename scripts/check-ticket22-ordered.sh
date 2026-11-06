#!/usr/bin/env bash
set -euo pipefail
[[ "${DIGINEXT_TEST_CONFIG:-}" == /home/shehanp12/Projects/test/diginext/.env.test.local ]] || { echo 'Select the approved absolute disposable test config.'; exit 1; }
run_check() {
  echo "Queued Ticket22 $1"
  flock -x /home/shehanp12/Projects/test/diginext/output/testing/coordination/live-heavy.lock bash -euo pipefail -c '
    echo "Acquired Ticket22 $1"
    node --import tsx test/support/checkEnvironment.ts
    check_output=$(mktemp -d /tmp/diginext22-checks-XXXXXX)
    trap '\''rm -r -- "$check_output"'\'' EXIT
    task=$1; shift
    case "$task" in
      desktop) timeout 180 node_modules/.bin/electron-vite build --mode test --outDir "$check_output/desktop" ;;
      phone) timeout 120 node --import tsx test/support/kitReviewPhoneBundle.ts "$check_output/phone" ;;
      service) timeout 120 node_modules/.bin/vite build --config service.vite.config.ts --outDir "$check_output/service" ;;
      *) timeout "$@" ;;
    esac
    echo "Completed Ticket22 $task"
  ' bash "$@"
}
run_check typecheck 180 npm run typecheck
run_check desktop
run_check service
run_check phone
run_check parser 120 npm run test:parse
run_check sample 120 npm run test:sample
run_check environment 180 npm run test:env
