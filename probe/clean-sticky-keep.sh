#!/bin/bash
# clean-sticky-keep.sh — 清理便笺 v3 残留与空槽，保留现有便笺内容（便1/便3）。
# 1) widgets/mobile_widgets: 删除所有 sticky-note 实例（布局缓存，syncSlots 会按
#    stickysync 重建）；2) stickysync: 删除"无任何笔记内容"的空槽条目。
# ⚠️ 会改桌面布局（便签回到默认位置）。备份: /tmp/desktop-bak-*
# 用法: ./probe/clean-sticky-keep.sh dev1|dev2
set -u
HOST=""; KEY=""
case "${1:-}" in
    1.1) HOST="192.0.2.1"; KEY="" ;;
    253) HOST="192.0.2.1"; KEY="$HOME/.ssh/id_ed253" ;;
    *) echo "用法: $0 dev1|dev2"; exit 2 ;;
esac
OPT=(-o ConnectTimeout=10)
[ -n "$KEY" ] && OPT+=(-i "$KEY")

ssh "${OPT[@]}" "root@$HOST" "uci export desktop > /tmp/desktop-bak-\$(date +%s).cfg 2>/dev/null; \
for SEC in widgets mobile_widgets; do
    uci get desktop.\$SEC.config > /tmp/cs.json 2>/dev/null || echo '{}' > /tmp/cs.json
    python3 - <<'PYEOF'
import json
d = json.load(open('/tmp/cs.json'))
if isinstance(d, dict):
    insts = d.get('instances')
    if isinstance(insts, list):
        d['instances'] = [v for v in insts if v.get('typeId') != 'sticky-note']
    elif isinstance(insts, dict):
        d['instances'] = {k: v for k, v in insts.items() if v.get('typeId') != 'sticky-note'}
json.dump(d, open('/tmp/cs.json', 'w'))
PYEOF
    uci set desktop.\$SEC.config=\"\$(cat /tmp/cs.json)\" 2>/dev/null
done
# stickysync 现在存 JSON 文件（/etc/luci-theme-desktop/stickysync.json）；
# 旧 UCI 数据（若有）先迁出来再统一处理。
cat /etc/luci-theme-desktop/stickysync.json 2>/dev/null > /tmp/sy.json || {
    uci get desktop.stickysync.config > /tmp/sy.json 2>/dev/null || echo '{}' > /tmp/sy.json
}
python3 - <<'PYEOF'
import json
d = json.load(open('/tmp/sy.json'))
if isinstance(d, dict):
    for k in list(d.keys()):
        e = d[k]
        # Simple model: one `content` per slot (legacy `notes` migrated).
        content = (e or {}).get('content')
        if content is None:
            notes = (e or {}).get('notes') or {}
            content = next((str(v) for v in notes.values() if str(v).strip()), '')
        if not str(content).strip():
            del d[k]          # 空槽（无内容）→ 删
json.dump(d, open('/tmp/sy.json', 'w'))
PYEOF
mkdir -p /etc/luci-theme-desktop
cat /tmp/sy.json > /etc/luci-theme-desktop/stickysync.json
uci delete desktop.stickysync 2>/dev/null
uci commit desktop
echo \"widgets sticky: \$(uci get desktop.widgets.config 2>/dev/null | grep -c sticky-note || true)\"
echo \"mobile sticky: \$(uci get desktop.mobile_widgets.config 2>/dev/null | grep -c sticky-note || true)\"
echo \"sync slots: \$(cat /etc/luci-theme-desktop/stickysync.json | python3 -c 'import json,sys; print(list(json.load(sys.stdin).keys()))' 2>/dev/null)\""
echo "== $HOST 便笺已清理（保留有内容的槽）"
