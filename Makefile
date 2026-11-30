# LuCI Desktop Theme
# Copyright 2026 DMKLIGHT
#
# Licensed under the Apache License v2.0
# http://www.apache.org/licenses/LICENSE-2.0

include $(TOPDIR)/rules.mk

THEME_NAME:=desktop
THEME_TITLE:=Desktop

PKG_NAME:=luci-theme-$(THEME_NAME)
PKG_VERSION:=0.1.0
# 125 = merged branch (Lua track + ucode track unified, 2026-08-15)
<<<<<<< HEAD
PKG_RELEASE:=506
=======
PKG_RELEASE:=500
>>>>>>> parent of 69c2c6e (feat(mobile): move table action buttons to their own row (504))

include $(INCLUDE_DIR)/package.mk

# Server-side translation tooling: po2lmo is built by the luci-base host
# toolchain. It may live in the host staging dir (installed there) or in
# the hostpkg build dir (built in place); resolve it, or degrade silently.
PO2LMO_BIN := $(firstword $(wildcard $(STAGING_DIR_HOST)/bin/po2lmo $(TOPDIR)/build_dir/hostpkg/*/po2lmo))

define Package/luci-theme-$(THEME_NAME)
  SECTION:=luci
  CATEGORY:=LuCI
  SUBMENU:=4. Themes
  # luci-base: templates/controller run inside LuCI (stock official
  # OpenWrt firmware ships NO LuCI 鈥?pull the core in).
  # luci-lua-runtime: the theme controller (desktop.lua) is Lua 鈥?on
  # ucode-only LuCI (official OpenWrt 25.x) it is NOT loaded without the
  # Lua compat layer (changes/* 403/HTML 鈫?smoke FAIL). Present in both
  # 24.10 (opkg) and 25.12 (apk) feeds; ImmortalWrt carries it too.
  DEPENDS:=+libc +curl +luci-base +luci-lua-runtime
  TITLE:=Desktop Theme - iframe shell
  URL:=https://github.com/doumeki/luci-theme-desktop
  PKGARCH:=all
endef

# stickysync.json holds user sticky-note data 鈥?never overwrite on
# upgrade (opkg keeps the existing file when a conffile changed).
define Package/luci-theme-$(THEME_NAME)/conffiles
/etc/luci-theme-desktop/stickysync.json
endef

define Build/Configure
endef

define Build/Compile
	# Compile the zh po into an .lmo so t() in controller-rendered pages
	# (changes viewer / standalone pages) translates for sessions whose
	# language resolves to zh-cn. English simply falls back to the msgid.
	# Skipped (untranslated msgids) if po2lmo is somehow unavailable.
	if [ -x "$(PO2LMO_BIN)" ]; then \
		$(PO2LMO_BIN) ./po/zh_Hans/$(PKG_NAME).po \
			$(PKG_BUILD_DIR)/$(PKG_NAME).zh-cn.lmo >/dev/null 2>&1; \
	fi
endef

define Package/luci-theme-$(THEME_NAME)/install
	$(INSTALL_DIR) $(1)/etc/uci-defaults
	$(INSTALL_BIN) ./files/30_luci-theme-$(THEME_NAME) $(1)/etc/uci-defaults/luci-theme-$(THEME_NAME)
	$(INSTALL_DIR) $(1)/www/luci-static/$(THEME_NAME)
	$(CP) -a ./files/htdocs/* $(1)/www/luci-static/$(THEME_NAME)/ 2>/dev/null || true
	# version.txt is part of the package DATA (not postinst) so it also
	# exists in images with the theme baked in 鈥?image builds run postinst
	# with IPKG_INSTROOT set and the write would be skipped, leaving the
	# start menu's version fetch with a 404 ("Not found").
	# No trailing newline: ucode has no string trim(), templates read the
	# version via sprintf() and a newline would corrupt the ?v= URLs
	# (the Lua track's template copes either way 鈥?one write serves both).
	printf "0.1.0-$(PKG_RELEASE)" > $(1)/www/luci-static/$(THEME_NAME)/version.txt
	$(INSTALL_DIR) $(1)/usr/share/ucode/luci/template/themes/$(THEME_NAME)
	$(CP) -a ./files/usr/share/ucode/luci/template/themes/$(THEME_NAME)/* $(1)/usr/share/ucode/luci/template/themes/$(THEME_NAME)/ 2>/dev/null || true
	$(INSTALL_DIR) $(1)/usr/lib/lua/luci/view/themes/$(THEME_NAME)
	$(CP) -a ./files/templates/*.htm $(1)/usr/lib/lua/luci/view/themes/$(THEME_NAME)/ 2>/dev/null || true
	$(INSTALL_DIR) $(1)/usr/lib/lua/luci/controller
	$(CP) -a ./files/controller/* $(1)/usr/lib/lua/luci/controller/ 2>/dev/null || true
	$(INSTALL_DIR) $(1)/usr/lib/lua/luci/desktop
	$(CP) -a ./files/root/usr/lib/lua/luci/desktop/* $(1)/usr/lib/lua/luci/desktop/ 2>/dev/null || true
	# Server-side translations (zh-cn; other languages fall back to the
	# English msgids). Same canonical dir the other luci packages use.
	$(INSTALL_DIR) $(1)/usr/lib/lua/luci/i18n
	$(INSTALL_DATA) $(PKG_BUILD_DIR)/$(PKG_NAME).zh-cn.lmo $(1)/usr/lib/lua/luci/i18n/$(PKG_NAME).zh-cn.lmo
	$(INSTALL_DIR) $(1)/usr/libexec/desktop
	$(INSTALL_BIN) ./files/libexec/online_wallpaper $(1)/usr/libexec/desktop/online_wallpaper
	# Shared sticky-note store: a plain JSON file (NOT UCI). Sticky notes
	# write on every keystroke; UCI would rewrite the whole desktop config
	# and fight quoting. File writes are atomic (tmp+rename) and cheap.
	# NOTE: no INSTALL_DATA here 鈥?the file is created by the controller on
	# first write. Installing an empty file would clobber user data on
	# every upgrade (opkg keeps conffiles, but only once the package's own
	# installed md5 is known; a data file owned by the runtime is safer).
	$(INSTALL_DIR) $(1)/etc/luci-theme-desktop
endef

define Package/luci-theme-$(THEME_NAME)/postinst
#!/bin/sh
if [ -z "$${IPKG_INSTROOT}" ]; then
	# version.txt is shipped as package data (see install rule) 鈥?the
	# postinst must not write it: image builds run postinst with
	# IPKG_INSTROOT set and the guard below would skip the write, leaving
	# baked-in installs without the file (start menu shows "Not found").
	if [ -f /etc/uci-defaults/luci-theme-$(THEME_NAME) ]; then
		( . /etc/uci-defaults/luci-theme-$(THEME_NAME) ) && \
		rm -f /etc/uci-defaults/luci-theme-$(THEME_NAME)
	fi
	rm -rf /tmp/luci-indexcache /tmp/luci-modulecache
	# Lua templates are cached in the uhttpd process (luci.template
	# memory cache) 鈥?restart to pick up updated theme templates.
	/etc/init.d/uhttpd restart 2>/dev/null || true
fi
exit 0
endef

$(eval $(call BuildPackage,luci-theme-$(THEME_NAME)))
