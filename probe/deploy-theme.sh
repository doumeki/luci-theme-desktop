#!/bin/bash
# 构建并部署 luci-theme-desktop 到指定设备
# 位置: theme git 的 probe/ 目录（脚本不依赖自身位置，LEDE 根路径硬编码）
#
# 用法:
#   ./probe/deploy-theme.sh <device>      # 192.0.2.1（ucode track，root 无密码 ssh）
#   ./probe/deploy-theme.sh <device>      # 简写 → 192.0.2.1（-i ~/.ssh/id_ed253）
#   ./probe/deploy-theme.sh 192.0.2.1  # 完整 IP 亦可
#
# 流程: make compile（当前 checkout 分支!）→ 找最新 ipk → scp → md5 对比(防中断)
#       → opkg install --force-reinstall → 清 Lua 模板缓存(仅 253) → 确认版本
#
# ⚠️ 分支分工（本脚本不自动切分支，构建的是 theme git 当前 checkout 的分支）:
#   1.1  只装 ucode-native 分支构建的包（ucode track）
#   2.253 只装 master 分支构建的包（Lua track）
#   部署前确认: git -C <LEDE>/package/custom/luci-theme-desktop branch --show-current
LEDE_ROOT="/media/cry/a62b1c0f-a5d0-465d-b6ea-61df65da43b8/branch/5.4LEDE"

usage() {
    echo "用法: $0 <目标>  目标: dev1 / dev2 / 192.0.2.1 / 192.0.2.1"
    exit 1
}
[ $# -eq 1 ] || usage

TARGET="$1"
case "$TARGET" in
    1.1)        HOST="192.0.2.1"; KEY="" ;;
    253)        HOST="192.0.2.1"; KEY="$HOME/.ssh/id_ed253" ;;
    192.0.2.*)  HOST="$TARGET"; KEY="" ;;
    *)          echo "!! 未知目标: $TARGET"; usage ;;
esac
[ "$HOST" = "192.0.2.1" ] && KEY="$HOME/.ssh/id_ed253"

# 分支防呆：装错 track 的坑（曾误发 ucode 包到 2.253）
THEME_GIT="$LEDE_ROOT/package/custom/luci-theme-desktop"
BRANCH="$(git -C "$THEME_GIT" branch --show-current 2>/dev/null)"
echo "== 当前 theme 分支: ${BRANCH:-?}"
if [ "$HOST" = "192.0.2.1" ] && [ "$BRANCH" != "master" ]; then
    echo "!! ⚠️  2.253 只装 master 分支构建的包（Lua track），当前分支是 '$BRANCH'！"
    echo "   若继续将装错 track。如需部署 master: git -C \"$THEME_GIT\" checkout master"
    read -r -p "   仍要继续? [y/N] " ans
    [ "$ans" = "y" ] || { echo "!! 已取消"; exit 1; }
fi
if [ "$HOST" = "192.0.2.1" ] && [ "$BRANCH" = "master" ]; then
    echo "!! ⚠️  1.1 只装 ucode-native 分支构建的包（ucode track），当前分支是 'master'！"
    read -r -p "   仍要继续? [y/N] " ans
    [ "$ans" = "y" ] || { echo "!! 已取消"; exit 1; }
fi

echo "== 编译 luci-theme-desktop =="
make -C "$LEDE_ROOT" package/custom/luci-theme-desktop/compile V=s >/tmp/deploy-theme-build.log 2>&1 || {
    echo "!! 编译失败，日志: /tmp/deploy-theme-build.log"; exit 1; }

IPK="$(ls -t "$LEDE_ROOT"/bin/packages/x86_64/base/luci-theme-desktop_*.ipk 2>/dev/null | head -1)"
if [ -z "$IPK" ]; then echo "!! 找不到 ipk"; exit 1; fi
echo "== 包: $(basename "$IPK")"

OPT=(-o ConnectTimeout=10)
[ -n "$KEY" ] && OPT+=(-i "$KEY")
echo "== 部署到 $HOST =="

# scp 到固定文件名（避免远端残留旧版本文件，安装时路径统一）
scp "${OPT[@]}" -q "$IPK" "root@$HOST:/tmp/luci-theme-desktop.ipk" || {
    echo "!! $HOST scp 失败"; exit 1; }

# md5 对比：scp 中断会留下旧文件且 opkg 照装（旧坑）
LOCAL_MD5="$(md5sum "$IPK" | cut -d' ' -f1)"
REMOTE_MD5="$(ssh "${OPT[@]}" "root@$HOST" "md5sum /tmp/luci-theme-desktop.ipk | cut -d' ' -f1")"
if [ -z "$REMOTE_MD5" ] || [ "$LOCAL_MD5" != "$REMOTE_MD5" ]; then
    echo "!! $HOST 传输不完整 (local=$LOCAL_MD5 remote=$REMOTE_MD5)"; exit 1
fi
echo "== 传输完整 (md5 ok)"

ssh "${OPT[@]}" "root@$HOST" \
    "opkg install --force-reinstall /tmp/luci-theme-desktop.ipk 2>&1 | tail -2" || {
    echo "!! $HOST 安装失败"; exit 1; }

# Lua track 模板缓存：postinst 不清理，不清的话 header.htm 渲染旧版（JS 静态文件不受影响）
if [ "$HOST" = "192.0.2.1" ]; then
    ssh "${OPT[@]}" "root@$HOST" "rm -f /tmp/luci-indexcache*; rm -rf /tmp/luci-modulecache" 2>/dev/null
    echo "== 已清 Lua 模板缓存 (luci-indexcache/modulecache)"
fi

ssh "${OPT[@]}" "root@$HOST" "echo '-- version.txt:' && cat /www/luci-static/desktop/version.txt" 2>/dev/null

# ===== 部署后自动冒烟（deploy-smoke.sh）=====
# 抓两类历史事故：主题回退（模板编译失败→bootstrap/argon）与 changes 端点
# 变 HTML（controller 分叉被覆盖→leaf 遮蔽）。FAIL 则整体退出非零。
echo "== 部署后冒烟验证 =="
if ! bash "$(dirname "$0")/deploy-smoke.sh" "$TARGET"; then
    echo "!! ⚠️  冒烟未通过——部署可能有问题，请检查后重新验证"
    exit 1
fi
echo "== $HOST 完成"
