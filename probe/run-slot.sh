#!/bin/bash
# run-slot.sh <label> <target> [--geometry]
#
# One slot, end to end: deploy the current HEAD, run L4 twice (cold is recorded,
# only the warm run is a verdict), then the L3 wide scan and the profile gate.
# Optional --geometry adds the same-page reference diff on the table pages.
#
#   probe/run-slot.sh dev1 1.1
#   probe/run-slot.sh d253 253
#   probe/run-slot.sh istoreos <ip> --geometry
#
# Output: /tmp/compat-hot/<label>/report.json, /tmp/compat-scan/<label>/report.json
set -u
LABEL="${1:?usage: run-slot.sh <label> <target> [--geometry]}"
TARGET="${2:?usage: run-slot.sh <label> <target> [--geometry]}"
GEO=0; [ "${3:-}" = "--geometry" ] && GEO=1

cd "$(dirname "$0")/.." || exit 1
[ -f probe/.local-env ] && . probe/.local-env

case "$TARGET" in
    1.1) HOST="${ROUTER_1:?ROUTER_1 is not set in probe/.local-env}" ;;
    253) HOST="${ROUTER_2:?ROUTER_2 is not set in probe/.local-env}" ;;
    *)   HOST="$TARGET" ;;
esac
export PROBE_ROUTER="$HOST"
export PROBE_SSH="$HOST"

echo "== slot $LABEL @ $HOST $(date '+%F %T') =="
ssh -o BatchMode=yes -o ConnectTimeout=8 "root@$HOST" 'head -2 /etc/openwrt_release' 2>/dev/null || {
    echo "!! $HOST unreachable"; exit 1; }
[ "$TARGET" = "1.1" ] && unset PROBE_SSH   # dev1: empty-password curl login

echo "--- deploy ---"
./probe/deploy-theme.sh "$TARGET" 2>&1 | tail -6 || exit 1

echo "--- L4 cold (recorded, not a verdict) ---"
node probe/compat-hot.js --label "${LABEL}-cold" 2>&1 | grep -E '^\[summary\]' || true

echo "--- L4 warm ---"
node probe/compat-hot.js --label "$LABEL" 2>&1 | grep -E '^\[hot\]|^\[summary\]'
L4=$?

echo "--- L3 ---"
node probe/compat-scan.js --label "$LABEL" 2>&1 | grep -E '^\[summary\]|^\[geometry\]|^\[profile\]|^\[menu\]'
L3=$?

echo "--- profile gate ---"
node probe/fingerprint.js 2>&1 | grep -E '^\[gate\]|^\[fingerprint\]'

if [ "$GEO" = 1 ]; then
    echo "--- geometry (table pages) ---"
    GEOM_PAGES=admin/status/processes,admin/status/overview,admin/network/network,admin/network/dhcp,admin/network/firewall,admin/status/routes,admin/system/package-manager \
        node tests/theme-geometry.js 2>&1 | grep -E '^(PASS|FAIL|SKIP)|^  (FAIL|NOTE)'
fi

echo "== done $LABEL: L4=$L4 L3=$L3 =="
