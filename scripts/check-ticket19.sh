#!/usr/bin/env bash
set -euo pipefail
export DIGINEXT_TEST_CONFIG=/home/shehanp12/Projects/test/diginext/.env.test.local
flock -x /home/shehanp12/Projects/test/diginext/output/testing/coordination/live-heavy.lock node --import tsx test/support/billContextChecks.ts
