#!/bin/bash
# 切换 luci 主题并清缓存，目标解析与 deploy-theme.sh 一致。
# 用法:
#   ./theme-ctl.sh desktop          # 切到 desktop（默认 dev1 设备）
#   ./theme-ctl.sh argon 253        # 切到 argon（253 设备）
# 防止把主题切错设备导致 probe 抓出重复数据。
THEME="$1"; TARGET="${2:-1.1}"
case "$THEME" in
    desktop|argon) ;;
    *) echo "用法: $0 desktop|argon [dev1|dev2]"; exit 1 ;;
esac
case "$TARGET" in
    1.1)            HOST="192.0.2.1"; KEY="" ;;
    253|192.0.2.1) HOST="192.0.2.1"; KEY="$HOME/.ssh/id_ed253" ;;
    *) echo "未知目标: $TARGET"; exit 1 ;;
esac
OPT=(-o ConnectTimeout=10)
[ -n "$KEY" ] && OPT+=(-i "$KEY")
ssh "${OPT[@]}" "root@$HOST" "uci set luci.main.mediaurlbase=/luci-static/$THEME && uci commit luci && rm -rf /tmp/luci-modulecache /tmp/luci-indexcache && echo '== '$HOST': theme=$THEME, mediaurlbase=' \$(uci get luci.main.mediaurlbase)"
