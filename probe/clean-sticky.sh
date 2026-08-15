#!/bin/bash
# clean-sticky.sh — 清理便笺相关测试污染（恢复干净状态）
# 删除 stickysync 共享存储 + widgets/mobile_widgets 里的 sticky-note 实例。
# ⚠️ 会删除所有便笺内容（备份: 先 uci export desktop > /tmp/desktop-bak-*）
#
# 引号教训：JSON 经 ssh 传递必须走文件（uci set config="$(cat /tmp/f)"），
# 直接拼参数会被远程 shell 拆坏引号（曾导致过滤从未生效、污染累积）。
#
# 用法: ./probe/clean-sticky.sh dev1|dev2
set -u
HOST=""; KEY=""
case "${1:-}" in
    1.1) HOST="192.0.2.1"; KEY="" ;;
    253) HOST="192.0.2.1"; KEY="$HOME/.ssh/id_ed253" ;;
    *) echo "用法: $0 dev1|dev2"; exit 2 ;;
esac
OPT=(-o ConnectTimeout=10)
[ -n "$KEY" ] && OPT+=(-i "$KEY")

for SEC in widgets mobile_widgets; do
    ssh "${OPT[@]}" "root@$HOST" "uci get desktop.$SEC.config > /tmp/cs.json 2>/dev/null; python3 - <<'PYEOF'
import json
try:
    d = json.load(open('/tmp/cs.json'))
except Exception:
    raise SystemExit(0)
if 'instances' in d and isinstance(d['instances'], dict):
    d['instances'] = {k: v for k, v in d['instances'].items() if v.get('typeId') != 'sticky-note'}
elif 'instances' in d and isinstance(d['instances'], list):
    d['instances'] = [v for v in d['instances'] if v.get('typeId') != 'sticky-note']
json.dump(d, open('/tmp/cs.json', 'w'))
PYEOF
uci set desktop.$SEC.config=\"\$(cat /tmp/cs.json)\" 2>/dev/null; true" >/dev/null 2>&1
done
ssh "${OPT[@]}" "root@$HOST" "uci delete desktop.stickysync 2>/dev/null; uci commit desktop; \
  rm -f /etc/luci-theme-desktop/stickysync.json /etc/luci-theme-desktop/stickysync.json.tmp; \
  echo \"widgets sticky: \$(uci get desktop.widgets.config 2>/dev/null | grep -c sticky-note || true)\"; \
  echo \"mobile sticky: \$(uci get desktop.mobile_widgets.config 2>/dev/null | grep -c sticky-note || true)\"; \
  echo \"sync file: \$(cat /etc/luci-theme-desktop/stickysync.json 2>/dev/null || echo none)\""
echo "== $HOST 便笺数据已清理"
