#!/bin/sh
set -eu

if command -v gitleaks >/dev/null 2>&1; then
  exec gitleaks git --redact .
fi
exec go run github.com/zricethezav/gitleaks/v8@v8.24.3 git --redact .
