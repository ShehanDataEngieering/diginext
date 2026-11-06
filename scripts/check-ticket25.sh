#!/usr/bin/env bash
set -euo pipefail
export DIGINEXT_TEST_CONFIG=/home/shehanp12/Projects/test/diginext/.env.test.local
node --import tsx test/support/phoneChecks.ts
