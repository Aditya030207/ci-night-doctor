#!/bin/sh
set -eu

if [ "$(uname -s)" != Darwin ]; then
  echo 'Use npm run shift on a host that will stay awake.' >&2
  exit 1
fi

if ! /usr/bin/pmset -g batt | /usr/bin/grep -q "'AC Power'"; then
  echo 'Connect the Mac to AC power before starting the shift.' >&2
  exit 1
fi

if /usr/sbin/ioreg -r -k AppleClamshellState -d 4 | /usr/bin/grep -q '"AppleClamshellState" = Yes'; then
  echo 'Open the Mac lid before starting the shift.' >&2
  exit 1
fi

exec /usr/bin/caffeinate -is node scripts/shift.mjs "$@"
