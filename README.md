# luci-theme-desktop

A desktop-operating-system style theme for LuCI (OpenWrt web interface):
a persistent desktop shell — taskbar, start menu, draggable window
manager, desktop widgets — with every LuCI page loaded inside an iframe
window (`?embed=1` toggles shell vs. content rendering).

Works on **both LuCI runtimes** from a single package:
- **ucode** runtime (OpenWrt 25.x, ImmortalWrt 25.12) — `.ut` templates
- **Lua** runtime (OpenWrt 24.10 and earlier) — `.htm` templates

## Features

- Desktop shell: taskbar (start menu, window buttons, tray, clock,
  auto-refresh toggle), draggable/resizable windows, desktop shortcuts
- Built-in widgets: clock, sticky notes (7-color pages, JSON-backed),
  system info, net traffic
- Session-level auto-refresh control; per-notice notification
  suppression
- Theme settings: colors, dark mode, fonts, wallpaper (gradient /
  online), mobile-specific layout
- Installable terminal shortcut: ttyd + luci-app-ttyd can be installed
  from the desktop when missing
- Chinese + English UI

## Requirements

- LuCI (OpenWrt 24.10+ recommended; tested on official OpenWrt 25.12.5,
  ImmortalWrt 25.12, OpenWrt 24.10)
- `luci-lua-runtime` is pulled in automatically by the package
  dependencies (the theme controller is Lua-based)

## Install

Build with the OpenWrt SDK, or use prebuilt ipk/apk in a release:

```sh
opkg install luci-theme-desktop_*.ipk     # opkg firmware
apk add --allow-untrusted luci-theme-desktop_*.apk   # apk firmware
uci set luci.main.mediaurlbase=/luci-static/desktop
uci commit luci
```

The post-install hook registers the theme, seeds the default desktop
settings, and writes the version file.

## Usage

Open your router's LuCI — you land on the desktop. The start menu
(lower-left) lists LuCI applications; clicking one opens it in a window.
Right-click desktop icons for context actions.

## Development

See `tests/README.md` for the three test levels:
- **L1** — headless-browser unit tests, runs in CI on every push/PR
  (`node tests/run-headless.js`, needs Node + Firefox + geckodriver)
- **L2** — Lua runtime layer tests, needs an OpenWrt device (optional)
- **L3** — device deployment/smoke probes, machine-specific via
  `probe/.local-env` (optional)

## License

Apache-2.0
