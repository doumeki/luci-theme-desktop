-- Desktop Theme API controller
module("luci.controller.desktop", package.seeall)

function index()
    local page = entry({"admin", "desktop"}, firstchild(), "Desktop", 99)
    page.hidden = true


    local widget_api = entry({"admin", "desktop", "save_widgets"}, call("action_save_widgets"))
    widget_api.leaf = true
    widget_api.sysauth = false

    local pins_api = entry({"admin", "desktop", "save_pins"}, call("action_save_pins"))
    pins_api.leaf = true
    pins_api.sysauth = false

    local theme_api = entry({"admin", "desktop", "save_theme"}, call("action_save_theme"))
    theme_api.leaf = true
    theme_api.sysauth = false

    local hidden_api = entry({"admin", "desktop", "save_hidden"}, call("action_save_hidden"))
    hidden_api.leaf = true
    hidden_api.sysauth = false

    local wallpaper_api = entry({"admin", "desktop", "random_wallpaper"}, call("action_random_wallpaper"))
    wallpaper_api.leaf = true
    wallpaper_api.sysauth = false

    local wp_list = entry({"admin", "desktop", "list_wallpapers"}, call("action_list_wallpapers"))
    wp_list.leaf = true
    wp_list.sysauth = false

    local wp_upload = entry({"admin", "desktop", "upload_wallpaper"}, call("action_upload_wallpaper"))
    wp_upload.leaf = true
    wp_upload.sysauth = false

    local wp_delete = entry({"admin", "desktop", "delete_wallpaper"}, call("action_delete_wallpaper"))
    wp_delete.leaf = true
    wp_delete.sysauth = false
end

function action_save_widgets()
    local json = luci.http.formvalue("data") or "{}"
    local uci = require("luci.model.uci").cursor()
    if not uci:get("desktop", "widgets") then
        uci:set("desktop", "widgets", "widgets")
    end
    uci:set("desktop", "widgets", "config", json)
    uci:commit("desktop")
    luci.http.prepare_content("application/json")
    luci.http.write('{"ok":true}')
end

function action_save_pins()
    local json = luci.http.formvalue("data") or "[]"
    local uci = require("luci.model.uci").cursor()
    if not uci:get("desktop", "pins") then
        uci:set("desktop", "pins", "pins")
    end
    uci:set("desktop", "pins", "items", json)
    uci:commit("desktop")
    luci.http.prepare_content("application/json")
    luci.http.write('{"ok":true}')
end

function action_save_hidden()
    local json = luci.http.formvalue("data") or "[]"
    local uci = require("luci.model.uci").cursor()
    if not uci:get("desktop", "hidden") then
        uci:set("desktop", "hidden", "hidden")
    end
    uci:set("desktop", "hidden", "items", json)
    uci:commit("desktop")
    luci.http.prepare_content("application/json")
    luci.http.write('{"ok":true}')
end

function action_random_wallpaper()
    local ok, result = pcall(function()
        local mode  = luci.http.formvalue("mode") or "builtin"
        local force = luci.http.formvalue("force") or ""
        local fs    = require "nixio.fs"
        local url = "/luci-static/desktop/img/bg1.jpg"

        if mode == "builtin" then
            local bg_dir = "/www/luci-static/desktop/background/"
            local imgs = {}
            local iter = fs.glob(bg_dir .. "*")
            if iter then
                while true do
                    local f = iter()
                    if not f then break end
                    local bn = fs.basename(f)
                    if bn then
                        local ext = bn:match("%.([%w]+)$")
                        if ext and (ext == "jpg" or ext == "jpeg" or ext == "png" or ext == "gif" or ext == "webp") then
                            imgs[#imgs + 1] = "/luci-static/desktop/background/" .. bn
                        end
                    end
                end
            end
            if #imgs > 0 then
                -- Use /dev/urandom bytes directly as index (bypasses math.randomseed issues)
                local idx = nil
                local f = io.open("/dev/urandom","rb")
                if f then
                    local b1, b2 = string.byte(f:read(2), 1, 2)
                    f:close()
                    if b1 and b2 then
                        idx = ((b1 * 256 + b2) % #imgs) + 1
                    end
                end
                if not idx then
                    math.randomseed(os.time())
                    math.random(); math.random(); math.random()
                    idx = math.random(#imgs)
                end
                url = imgs[idx]
            end
        elseif mode == "bing" or mode == "picsum" then
            if force == "1" then
                -- Bypass cache: remove stale cache file, then force re-fetch
                os.execute("rm -f /var/run/desktop_" .. mode .. ".url 2>/dev/null")
                os.execute("rm -f /var/run/desktop_" .. mode .. ".ts 2>/dev/null")
            end
            local f = io.popen("/usr/libexec/desktop/online_wallpaper " .. mode)
            if f then
                local picurl = f:read("*a"):gsub("%s+","")
                f:close()
                if picurl ~= "" then url = picurl end
            end
        end

        return url
    end)

    local url
    if ok then
        url = result
    else
        url = "/luci-static/desktop/img/bg1.jpg"
    end

    luci.http.prepare_content("application/json")
    luci.http.write('{"url":"' .. url .. '"}')
end

function action_list_wallpapers()
    local fs   = require "nixio.fs"
    local bg_dir = "/www/luci-static/desktop/background/"
    local files = {}

    pcall(function()
        local iter = fs.glob(bg_dir .. "*")
        if iter then
            while true do
                local f = iter()
                if not f then break end
                local name = fs.basename(f)
                if name then
                    local ext = name:match("%.([%w]+)$")
                    if ext and (ext == "jpg" or ext == "jpeg" or ext == "png" or ext == "gif" or ext == "webp") then
                        local stat = fs.stat(f)
                        files[#files + 1] = {
                            name = name,
                            size = stat and stat.size or 0,
                            url = "/luci-static/desktop/background/" .. name
                        }
                    end
                end
            end
        end
    end)
    table.sort(files, function(a, b) return a.name < b.name end)
    local r = '{"files":['
    for i, f in ipairs(files) do
        if i > 1 then r = r .. ',' end
        r = r .. '{"name":"' .. f.name .. '","size":' .. f.size .. ',"url":"' .. f.url .. '"}'
    end
    r = r .. ']}'
    luci.http.prepare_content("application/json")
    luci.http.write(r)
end

function action_upload_wallpaper()
    local bg_dir = "/www/luci-static/desktop/background/"
    local file_name = nil
    local file_data = {}

    luci.http.setfilehandler(function(meta, chunk, eof)
        if meta and meta.file then
            file_name = meta.file:gsub("[\\/]",""):gsub("[^%w%.%-_]", "_"):gsub("%.%.+","."):gsub("^%.","")
            if file_name == "" then file_name = "upload.jpg" end
        end
        if chunk then
            table.insert(file_data, chunk)
        end
        if eof then
            local name = file_name or "upload.jpg"
            local raw = table.concat(file_data)
            if #raw > 0 then
                local fp = io.open(bg_dir .. name, "wb")
                if fp then fp:write(raw); fp:close() end
            end
        end
    end)

    -- Trigger parsing by reading the form (LuCI auto-parses on formvalue call)
    luci.http.formvalue("file")

    luci.http.prepare_content("application/json")
    if file_name then
        luci.http.write('{"ok":true,"msg":"' .. file_name .. '"}')
    else
        luci.http.write('{"ok":false,"msg":"No file"}')
    end
end

function action_delete_wallpaper()
    local fs = require "nixio.fs"
    local name = luci.http.formvalue("name") or ""
    -- Only allow deleting from background dir, no path traversal
    name = name:gsub("[\\/]","")
    if name ~= "" then
        local fp = "/www/luci-static/desktop/background/" .. name
        if fs.access(fp) then
            os.remove(fp)
        end
    end
    luci.http.prepare_content("application/json")
    luci.http.write('{"ok":true}')
end

function action_save_theme()
    local uci = require("luci.model.uci").cursor()
    local keys = {
        "titlebar_color", "titlebar_inactive_color", "titlebar_opacity",
        "taskbar_color", "taskbar_opacity", "taskbar_btn_color",
        "startmenu_color", "startmenu_opacity", "startmenu_sel_color",
        "app_dark_mode", "app_primary_color", "app_primary_color_dark",
        "icon_font_size", "icon_font_color", "icon_font_shadow",
        "menu_font_size", "menu_font_color", "content_zoom",
        "desktop_color1", "desktop_color2",
        "bg_glow_x", "bg_glow_y", "bg_spread", "bg_angle",
        "menu_hover_mode", "auto_refresh",
        "desktop_wallpaper", "login_wallpaper"
    }
    for _, k in ipairs(keys) do
        local v = luci.http.formvalue(k)
        if v and v ~= "" then
            uci:set("desktop", "settings", k, v)
        end
    end
    uci:commit("desktop")
    luci.http.prepare_content("application/json")
    luci.http.write('{"ok":true}')
end

