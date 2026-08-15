/* runtime-matrix.js — 双分支合并计划 阶段 0：平台行为矩阵 + 差异实锤
 *
 * 在双机（1.1=ucode runtime / 253=Lua runtime）上采集合并决策所需数据：
 *   1. cookie 名（登录后 document.cookie）
 *   2. uci_changes 端点输出契约（预期两端一致：{count,list:[]}——master 已内部规范化）
 *   3. uci:changes() 内部形状（253：CLI 注入非空变更 → lua 探测 dict；1.1：空变更记录）
 *   4. apply/revert 端点空变更行为（应两边幂等 ok）
 *   5. isUcode 检测法候选（SSH：dispatcher.context 字段 / uci 版本 / 目录特征）
 *   6. 已部署文件核实：controller 的 mobile_widgets 分支 / embedded.css 的
 *      cbi-progressbar（进度条样式）/ 主题登录页模板存在性
 *   7. mobile_widgets 保存行为：页面 session POST save → SSH uci get 对比（含清理）
 *
 * 铁律：SSH 命令 execFileSync 数组参数无 shell 解析——带管道/重定向/|| 的用
 *       sh -c 静态字符串包装；探针前后备份/清理 uci；1.1 是用户实机，
 *       mobile_widgets 无分支=零写入；253 验证后 uci delete 清理。
 *
 * 用法：
 *   node probe/runtime-matrix.js                    # 192.0.2.1 (ucode)
 *   PROBE_ROUTER=192.0.2.1 PROBE_SSH=192.0.2.1 \
 *     PROBE_SSH_KEY=~/.ssh/id_ed253 node probe/runtime-matrix.js   # 2.253 (Lua)
 */
'use strict';
const { execFileSync } = require('child_process');
const lib = require('./lib.js');
const { sleep, exec, nav, startGecko, newSession, login, finish } = lib;
const R = () => `http://${lib.ROUTER}`;

const SSH_HOST = process.env.PROBE_SSH || '192.0.2.1';
const SSH_KEY = process.env.PROBE_SSH_KEY || '';
const EMPTY = '__EMPTY__';
// ssh 命令 = 整条命令串作为【单个参数】（远程 shell 执行，管道/重定向/|| 均生效；
// 数组参数仅用于 ssh 自身选项——勿用 sh -c 拆命令，远程会把后续参数当独立命令）
function ssh(cmdStr) {
    const full = (SSH_KEY ? ['-i', SSH_KEY] : []).concat(['root@' + SSH_HOST, cmdStr]);
    try { return execFileSync('ssh', full, { encoding: 'utf8', timeout: 20000 }).trim(); }
    catch (e) { return 'SSH-ERR: ' + String(e.message).split('\n')[0]; }
}
const shl = (c) => ssh(c + ' 2>/dev/null || echo ' + EMPTY);

// 页面内同步 XHR（同源带 cookie）；POST 尽量带 CSRF token（取不到则空）
const pageGet = (s, url) => exec(s, `return (function(){
    try { var x = new XMLHttpRequest(); x.open('GET', ${JSON.stringify(url)}, false); x.send();
        return x.status + ' ' + x.responseText; } catch(e) { return 'XHR-ERR ' + e.message; }
})()`);
const pagePost = (s, url, body) => exec(s, `return (function(){
    try { var tok = (window.LuCI && LuCI.env && LuCI.env.token) || window.luci_token || '';
        var x = new XMLHttpRequest(); x.open('POST', ${JSON.stringify(url)}, false);
        x.setRequestHeader('Content-Type', 'application/x-www-form-urlencoded');
        x.send(${JSON.stringify(body || '')} + '&token=' + encodeURIComponent(tok));
        return x.status + ' ' + x.responseText; } catch(e) { return 'XHR-ERR ' + e.message; }
})()`);

(async () => {
    await startGecko();
    const s = await newSession();
    await login(s);
    await nav(s, `${R()}/cgi-bin/luci/`); await sleep(13000);

    console.log(`===== runtime matrix @ ${lib.ROUTER} =====`);

    // 1. cookie 名（HttpOnly 时 document.cookie 为空——cookie 名以登录注入/deploy-smoke 为准）
    const cookie = await exec(s, `return (function(){ return document.cookie; })()`);
    console.log('[cookie] ' + (cookie || '(empty — HttpOnly，注入名见登录逻辑)'));

    // 2. uci_changes 端点输出契约
    const ch = await pageGet(s, '/cgi-bin/luci/admin/desktop/uci_changes');
    console.log('[uci_changes endpoint] ' + ch);

    // 3. uci:changes() 内部形状
    //    253（Lua）：CLI 注入非空变更（全局 delta 页面可见）→ lua 探测 dict 形状 → 清理
    //    1.1（ucode）：CLI 注入对页面不可见（rpcd session 隔离），只记录空变更形状
    const is253 = lib.ROUTER === '192.0.2.1';
    if (is253) {
        // 两段式：先建 config 再 set（uci set 不能隐式创建 config）
        console.log('[ssh] inject probe change: ' + shl('uci set matrixprobe=matrixprobe && uci set matrixprobe.test=1'));
        console.log('[ssh] internal changes() shape: ' + shl("lua -e \"local u=require('luci.model.uci').cursor(); local c=u:changes(); local k=next(c); print(k and type(k) or 'empty')\""));
        console.log('[ssh] cleanup: ' + shl('uci delete matrixprobe && uci commit matrixprobe'));
    } else {
        console.log('[ssh] internal changes() shape (empty): ' + shl("lua -e \"local u=require('luci.model.uci').cursor(); local c=u:changes(); print(type(c))\""));
        console.log('[note] 1.1 CLI 注入对页面不可见（rpcd session 隔离），非空形状需页面保存——由端点契约（项2）替代');
    }

    // 4. apply/revert 空变更行为（幂等 ok 预期）
    console.log('[apply(empty)] ' + await pagePost(s, '/cgi-bin/luci/admin/desktop/changes/apply'));
    console.log('[revert(empty)] ' + await pagePost(s, '/cgi-bin/luci/admin/desktop/changes/revert'));

    // 5. isUcode 检测法候选
    console.log('[ssh] openwrt release: ' + ssh('cat /etc/openwrt_release | grep -E "VERSION|RELEASE"').replace(/\n/g, ' | '));
    console.log('[ssh] ucode theme dir: ' + shl('ls -d /usr/share/ucode/luci/template/themes/desktop'));
    console.log('[ssh] lua theme dir: ' + shl('ls -d /usr/lib/lua/luci/view/themes/desktop'));
    console.log('[ssh] dispatcher.context probe: ' + ssh('lua -e "local ok,d=pcall(require,\'luci.dispatcher\'); if not ok then print(\'require-fail\') else local c=d.context; print(\'context=\'..type(c)); if type(c)==\'table\' then print(\'request_path=\'..tostring(c.request_path)); print(\'request=\'..tostring(c.request)); print(\'path=\'..tostring(c.path)) end end"').replace(/\n/g, ' | '));

    // 6. 已部署文件核实（controller 用 find 定位——两 runtime 安装路径可能不同）
    const ctlPath = 'F=$(find /usr/lib/lua /usr/share/lua /usr/share/ucode -name desktop.lua -path "*controller*" 2>/dev/null | head -1); echo "$F"; [ -n "$F" ] && grep -c mobile_widgets "$F" || echo 0';
    console.log('[ssh] controller path + mobile_widgets count: ' + shl(ctlPath) + '  (0=缺失, >0=有分支)');
    console.log('[ssh] embedded.css cbi-progressbar count: ' + ssh('grep -c cbi-progressbar /www/luci-static/desktop/css/embedded.css 2>/dev/null || true') + '  (0=缺进度条样式)');
    console.log('[ssh] ucode sysauth.ut: ' + shl('ls -d /usr/share/ucode/luci/template/themes/desktop/sysauth.ut'));
    console.log('[ssh] lua sysauth.htm: ' + shl('ls -d /usr/lib/lua/luci/view/themes/desktop/sysauth.htm'));

    // 7. mobile_widgets 保存行为（config 值级对比；备份原值 → POST → 对比 → 恢复）
    const beforeCfg = shl('uci get desktop.mobile_widgets.config');
    console.log('[mw] before.config: ' + (beforeCfg === EMPTY ? '(empty)' : beforeCfg));
    const resp = await pagePost(s, '/cgi-bin/luci/admin/desktop/save',
        'section=mobile_widgets&data=' + encodeURIComponent(JSON.stringify({ probe: 'matrix' })));
    console.log('[mw] POST save → ' + resp);
    await sleep(1500);
    const afterCfg = shl('uci get desktop.mobile_widgets.config');
    const saved = afterCfg !== EMPTY && afterCfg.indexOf('SSH-ERR') === -1 && afterCfg.indexOf('probe') !== -1;
    console.log('[mw] after.config: ' + (afterCfg === EMPTY ? '(empty)' : afterCfg) + (saved ? '  → 保存生效（有分支）' : '  → 保存未生效（无分支）'));
    // 恢复（有原值 → 还原；无原值 → 删探针痕迹）
    if (saved) {
        if (beforeCfg !== EMPTY && beforeCfg.indexOf('SSH-ERR') === -1 && beforeCfg !== afterCfg) {
            // 单引号包裹 JSON（远程 shell 保留双引号）；失败则删除兜底
            const r = shl("uci set desktop.mobile_widgets.config='" + beforeCfg + "' && uci commit desktop");
            const v = shl('uci get desktop.mobile_widgets.config');
            console.log('[mw] restored: ' + (v === beforeCfg ? 'OK 原值还原' : 'FAIL(' + r + ') → ' + v));
            if (v !== beforeCfg) shl('uci delete desktop.mobile_widgets && uci commit desktop');
        } else {
            shl('uci delete desktop.mobile_widgets && uci commit desktop');
            console.log('[mw] cleaned (probe section removed)');
        }
    }

    console.log('===== matrix done =====');
    await wdDelete(s);
    await finish(s).catch(() => {});
})().catch(e => { console.error('FATAL: ' + e.message); process.exit(1); });

function wdDelete(s) {
    const http = require('http');
    return new Promise((res) => {
        const r = http.request({ host: '127.0.0.1', port: 4444, path: '/session/' + s, method: 'DELETE' }, x => { x.resume(); x.on('end', res); });
        r.on('error', res); r.setTimeout(5000, () => r.destroy()); r.end();
    });
}
