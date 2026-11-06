#!/usr/bin/env bash
set -euo pipefail
export DIGINEXT_TEST_CONFIG=/home/shehanp12/Projects/test/diginext/.env.test.local
: "${DIGINEXT_UNKNOWN_REPORT_DIRECTORY:?select a new absolute owned report directory}"
node --import tsx test/mutation/unknownCode.ts
