globalThis.browser = globalThis.browser || chrome;

document.addEventListener("DOMContentLoaded", async () => {
  const masterToggle = document.getElementById("masterToggle");
  const limitToggle = document.getElementById("limitToggle");
  const volumeSlider = document.getElementById("volumeSlider");
  const volumeValue = document.getElementById("volumeValue");
  const applyLastBtn = document.getElementById("applyLastBtn");
  const activeTabInfo = document.getElementById("activeTabInfo");
  const themeToggle = document.getElementById("themeToggle");
  const lastVolText = document.getElementById("lastVolText");
  const langSelect = document.getElementById("langSelect");
  const syncDomainBtn = document.getElementById("syncDomainBtn");
  const autoApplyToggle = document.getElementById("autoApplyToggle");
  const autoApplyRow = document.getElementById("autoApplyRow");
  const clearSitesBtn = document.getElementById("clearSitesBtn");
  const statusBanner = document.getElementById("statusBanner");
  const statusBannerText = document.getElementById("statusBannerText");
  const statusBannerBtn = document.getElementById("statusBannerBtn");
  const presetChips = document.querySelectorAll(".preset-chip");

  const RTL_LANGS = new Set(["ar", "he", "fa"]);

  const availableLangs = {
    "auto": "🌐 Auto (Browser)", "en": "🇬🇧 English", "ro": "🇷🇴 Română", "es": "🇪🇸 Español", "fr": "🇫🇷 Français",
    "de": "🇩🇪 Deutsch", "it": "🇮🇹 Italiano", "pt_BR": "🇧🇷 Português", "ru": "🇷🇺 Русский", "zh_CN": "🇨🇳 中文",
    "zh_TW": "🇹🇼 繁體中文", "ja": "🇯🇵 日本語", "ko": "🇰🇷 한국어", "ar": "🇸🇦 العربية", "hi": "🇮🇳 हिन्दी", "tr": "🇹🇷 Türkçe",
    "nl": "🇳🇱 Nederlands", "pl": "🇵🇱 Polski", "sv": "🇸🇪 Svenska", "fi": "🇫🇮 Suomi", "da": "🇩🇰 Dansk",
    "no": "🇳🇴 Norsk", "el": "🇬🇷 Ελληνικά", "cs": "🇨🇿 Čeština", "hu": "🇭🇺 Magyar", "bg": "🇧🇬 Български",
    "uk": "🇺🇦 Українська", "hr": "🇭🇷 Hrvatski", "sk": "🇸🇰 Slovenčina", "sl": "🇸🇮 Slovenščina", "sr": "🇷🇸 Српски",
    "id": "🇮🇩 Bahasa Indonesia", "ms": "🇲🇾 Bahasa Melayu", "th": "🇹🇭 ไทย", "vi": "🇻🇳 Tiếng Việt", "he": "🇮🇱 עברית",
    "fa": "🇮🇷 فارسی", "ca": "🇦🇩 Català", "et": "🇪🇪 Eesti", "lt": "🇱🇹 Lietuvių", "lv": "🇱🇻 Latviešu",
    "sw": "🇰🇪 Kiswahili", "am": "🇪🇹 አማርኛ", "bn": "🇧🇩 বাংলা", "fil": "🇵🇭 Filipino", "gu": "🇮🇳 ગુજરાતી",
    "kn": "🇮🇳 ಕನ್ನಡ", "ml": "🇮🇳 മലയാളം", "mr": "🇮🇳 मराठी", "ta": "🇮🇳 தமிழ்", "te": "🇮🇳 తెలుగు"
  };

  const fragment = document.createDocumentFragment();
  for (const [code, name] of Object.entries(availableLangs)) {
    const opt = document.createElement("option");
    opt.value = code;
    opt.textContent = name;
    fragment.appendChild(opt);
  }
  langSelect.appendChild(fragment);

  const [storageData, tabs] = await Promise.all([
    browser.storage.local.get(["themePreference", "languagePreference"]),
    browser.tabs.query({ active: true, currentWindow: true })
  ]);

  let isLightMode = storageData.themePreference === "light";
  let langPref = storageData.languagePreference || "auto";

  langSelect.value = langPref;
  if (isLightMode) document.body.classList.add("light-mode");

  let customMessages = null;
  const i18nElements = document.querySelectorAll("[data-i18n]");
  const i18nTitleElements = document.querySelectorAll("[data-i18n-title]");
  const i18nAriaElements = document.querySelectorAll("[data-i18n-aria]");

  function updateDirection(lang) {
    let effective = lang;
    if (lang === "auto") {
      try {
        effective = (browser.i18n.getUILanguage() || "en").split(/[-_]/)[0].toLowerCase();
      } catch (e) {
        effective = "en";
      }
    }
    const baseLang = effective.split(/[-_]/)[0].toLowerCase();
    document.documentElement.lang = effective;
    document.documentElement.dir = RTL_LANGS.has(baseLang) ? "rtl" : "ltr";
  }

  async function loadTranslations(lang) {
    if (lang === "auto") {
      customMessages = null;
      return;
    }
    try {
      const url = browser.runtime.getURL(`_locales/${lang}/messages.json`);
      const response = await fetch(url);
      customMessages = await response.json();
    } catch (e) {
      console.error("Failed to load language:", lang, e);
      customMessages = null;
    }
  }

  function getMessage(key) {
    if (customMessages && customMessages[key] && customMessages[key].message) {
      return customMessages[key].message;
    }
    return globalThis.browser.i18n.getMessage(key);
  }

  let activeBanner = null;

  function applyTranslations() {
    updateDirection(langPref);
    i18nElements.forEach(el => {
      const msg = getMessage(el.getAttribute("data-i18n"));
      if (msg) el.textContent = msg;
    });
    i18nTitleElements.forEach(el => {
      const msg = getMessage(el.getAttribute("data-i18n-title"));
      if (msg) el.title = msg;
    });
    i18nAriaElements.forEach(el => {
      const msg = getMessage(el.getAttribute("data-i18n-aria"));
      if (msg) el.setAttribute("aria-label", msg);
    });
    presetChips.forEach(chip => {
      const prefix = getMessage("quickPresetAria") || "Set volume to";
      chip.setAttribute("aria-label", `${prefix} ${chip.dataset.vol}%`);
    });
    if (activeBanner) {
      statusBannerText.textContent = getMessage(activeBanner.textKey) || activeBanner.textFallback;
      if (activeBanner.btnKey) {
        statusBannerBtn.textContent = getMessage(activeBanner.btnKey) || activeBanner.btnFallback;
      }
    }
  }

  await loadTranslations(langPref);
  applyTranslations();

  const currentTab = tabs[0];
  let tabId = null;
  let tabKey = null;
  let domainKey = null;
  let currentHostname = "";
  let domainVolume = null;
  let domainExtremeMode = false;
  let autoApplyEnabled = false;
  let lastActiveVolume = 150;
  let isTabInjectable = false;
  let contentReady = false;

  if (currentTab) {
    tabId = currentTab.id;
    tabKey = "tab_" + tabId;
    if (currentTab.url) {
      try {
        const urlObj = new URL(currentTab.url);
        isTabInjectable = urlObj.protocol === "http:" || urlObj.protocol === "https:" || urlObj.protocol === "file:";
        if (urlObj.hostname) {
          currentHostname = urlObj.hostname;
          domainKey = "domain_" + currentHostname;
        }
      } catch (e) {}
    }
  }

  function showStatusBanner(textKey, textFallback, btnKey = null, btnFallback = null, onClick = null) {
    activeBanner = { textKey, textFallback, btnKey, btnFallback, onClick };
    statusBannerText.textContent = getMessage(textKey) || textFallback;
    if (btnKey && onClick) {
      statusBannerBtn.textContent = getMessage(btnKey) || btnFallback;
      statusBannerBtn.style.display = "inline-block";
      statusBannerBtn.onclick = onClick;
    } else {
      statusBannerBtn.style.display = "none";
      statusBannerBtn.onclick = null;
    }
    statusBanner.style.display = "flex";
  }

  function hideStatusBanner() {
    activeBanner = null;
    statusBanner.style.display = "none";
  }

  function checkContentStatusFlags(res) {
    if (!res) return;
    if (res.mediaConflict) {
      showStatusBanner(
        "bannerConflict",
        "Another audio extension is already controlling this media.",
        "bannerReloadBtn",
        "Reload",
        async () => { await browser.tabs.reload(tabId).catch(() => {}); window.close(); }
      );
    } else if (res.corsBlocked) {
      showStatusBanner("bannerCors", "Audio on this page is blocked by CORS restrictions.");
    } else {
      hideStatusBanner();
    }
  }

  function applyPingResponse(res) {
    if (!currentHostname && res.hostname) {
      currentHostname = res.hostname;
      domainKey = "domain_" + currentHostname;
    }
    checkContentStatusFlags(res);
  }

  async function ensureContentInjected() {
    if (!tabId || (currentTab && currentTab.url && !isTabInjectable)) {
      if (currentTab) {
        showStatusBanner("bannerRestricted", "Audio control is unavailable on browser system pages.");
      }
      return false;
    }
    try {
      const res = await browser.tabs.sendMessage(tabId, { action: "ping" }, { frameId: 0 });
      if (res && res.ok) {
        applyPingResponse(res);
        return true;
      }
    } catch (e) {}

    if (browser.scripting && browser.scripting.executeScript) {
      try {
        await browser.scripting.executeScript({
          target: { tabId, allFrames: true },
          files: ["content.js"]
        });
        const res = await browser.tabs.sendMessage(tabId, { action: "ping" }, { frameId: 0 });
        if (res && res.ok) {
          applyPingResponse(res);
          return true;
        }
      } catch (e) {}
    }

    if (!currentTab.url) {
      showStatusBanner("bannerRestricted", "Audio control is unavailable on browser system pages.");
    } else {
      showStatusBanner(
        "bannerReload",
        "Reload this tab to activate audio control.",
        "bannerReloadBtn",
        "Reload",
        async () => { await browser.tabs.reload(tabId).catch(() => {}); window.close(); }
      );
    }
    return false;
  }

  function updateTabInfoDisplay() {
    if (!currentTab) {
      activeTabInfo.textContent = getMessage("errorNoTab") || "Error: No active tab found";
      return;
    }
    const activeOnMsg = getMessage("activeOn") || "Active on: ";
    const activeCurrentMsg = getMessage("activeCurrent") || "Active on: current page";
    if (currentHostname) {
      activeTabInfo.textContent = activeOnMsg + currentHostname.replace(/^www\./, "");
    } else {
      activeTabInfo.textContent = activeCurrentMsg;
    }
  }

  contentReady = await ensureContentInjected();
  updateTabInfoDisplay();

  let tabState = { enabled: false, volume: 100, extremeMode: false };

  if (tabKey) {
    const keysToGet = [tabKey];
    if (domainKey) keysToGet.push(domainKey);

    const tabAndDomainData = await browser.storage.local.get(keysToGet);
    if (tabAndDomainData[tabKey]) {
      const savedTab = tabAndDomainData[tabKey];
      if (!savedTab.hostname || !currentHostname || savedTab.hostname === currentHostname) {
        tabState = { ...tabState, ...savedTab };
        if (tabState.volume !== 100) lastActiveVolume = tabState.volume;
      }
    }
    if (domainKey && tabAndDomainData[domainKey]) {
      const dData = tabAndDomainData[domainKey];
      autoApplyEnabled = Boolean(dData.autoApply);
      if (typeof dData.volume === "number" && dData.volume !== 100) {
        domainVolume = dData.volume;
        domainExtremeMode = Boolean(dData.extremeMode);
        if (tabState.volume === 100) lastActiveVolume = dData.volume;
      }
    }
  }

  masterToggle.checked = Boolean(tabState.enabled);
  limitToggle.checked = Boolean(tabState.extremeMode);
  volumeSlider.max = tabState.extremeMode ? "1000" : "600";
  volumeSlider.value = tabState.volume;
  autoApplyToggle.checked = autoApplyEnabled;
  let lastSavedEnabled = Boolean(tabState.enabled);

  if (!domainKey) {
    syncDomainBtn.style.display = "none";
    autoApplyRow.style.display = "none";
  }

  function setControlsDisabled(disabled) {
    masterToggle.disabled = disabled;
    limitToggle.disabled = disabled;
    volumeSlider.disabled = disabled;
    applyLastBtn.disabled = disabled || domainVolume === null;
    syncDomainBtn.disabled = disabled;
    autoApplyToggle.disabled = disabled;
    presetChips.forEach(c => { c.disabled = disabled; });
  }

  if (!contentReady) {
    setControlsDisabled(true);
  }

  function updateUIText(val = null) {
    const currentVal = val !== null ? val : parseInt(volumeSlider.value, 10);
    volumeValue.textContent = currentVal + "%";

    let hue;
    if (currentVal <= 100) {
      hue = 150;
    } else if (currentVal <= 600) {
      hue = 150 - ((currentVal - 100) / 500) * 90;
    } else {
      hue = 60 - ((currentVal - 600) / 400) * 60;
    }

    const lightness = isLightMode ? 35 : 50;
    const dynamicColor = `hsl(${hue}, 100%, ${lightness}%)`;
    volumeValue.style.color = dynamicColor;
    volumeValue.style.textShadow = `0 0 12px hsla(${hue}, 100%, ${lightness}%, 0.4)`;
    document.documentElement.style.setProperty("--dynamic-accent", dynamicColor);

    presetChips.forEach(chip => {
      const isActive = parseInt(chip.dataset.vol, 10) === currentVal;
      chip.classList.toggle("active", isActive);
      chip.setAttribute("aria-pressed", isActive ? "true" : "false");
    });

    if (lastVolText) {
      lastVolText.textContent = (domainVolume !== null ? domainVolume : 100) + "%";
    }
    if (contentReady) {
      applyLastBtn.disabled = domainVolume === null;
    }
  }

  updateUIText();

  langSelect.addEventListener("change", async () => {
    langPref = langSelect.value;
    await browser.storage.local.set({ languagePreference: langPref });
    await loadTranslations(langPref);
    applyTranslations();
    updateTabInfoDisplay();
  });

  let debounceSaveTimer = null;
  let pendingCommitDomain = false;

  async function saveState(commitDomain = true) {
    clearTimeout(debounceSaveTimer);
    debounceSaveTimer = null;
    pendingCommitDomain = false;
    if (!tabKey) return;
    const currentVol = parseInt(volumeSlider.value, 10);
    const isEnabled = masterToggle.checked;
    const isExtreme = limitToggle.checked;
    const hostname = currentHostname;

    if (currentVol !== 100) lastActiveVolume = currentVol;

    tabState = { enabled: isEnabled, volume: currentVol, extremeMode: isExtreme, hostname };
    const dataToSave = { [tabKey]: tabState };

    if (commitDomain && domainKey) {
      if (currentVol !== 100) {
        domainVolume = currentVol;
        domainExtremeMode = isExtreme;
        dataToSave[domainKey] = {
          volume: currentVol,
          extremeMode: isExtreme,
          autoApply: autoApplyToggle.checked
        };
      } else if (autoApplyToggle.checked) {
        dataToSave[domainKey] = {
          volume: domainVolume !== null ? domainVolume : 100,
          extremeMode: domainExtremeMode,
          autoApply: true
        };
      }
    }

    await browser.storage.local.set(dataToSave);
    updateUIText(currentVol);

    if (tabId) {
      browser.tabs.sendMessage(tabId, {
        action: "updateVolume",
        volume: currentVol,
        enabled: isEnabled
      }).then(checkContentStatusFlags).catch(() => {});

      const shouldRecompute = isEnabled !== lastSavedEnabled;
      lastSavedEnabled = isEnabled;

      browser.runtime.sendMessage({
        action: "updateBadge",
        tabId: tabId,
        volume: currentVol,
        enabled: isEnabled,
        recompute: shouldRecompute
      }).catch(() => {});
    }
  }

  function scheduleTabSave(commitDomain = false) {
    pendingCommitDomain = pendingCommitDomain || commitDomain;
    clearTimeout(debounceSaveTimer);
    debounceSaveTimer = setTimeout(() => {
      const shouldCommit = pendingCommitDomain;
      debounceSaveTimer = null;
      pendingCommitDomain = false;
      saveState(shouldCommit).catch(() => {});
    }, commitDomain ? 200 : 150);
  }

  let syncBtnTimeout = null;
  if (syncDomainBtn) {
    syncDomainBtn.addEventListener("click", async () => {
      if (!currentHostname) return;
      const currentVol = parseInt(volumeSlider.value, 10);
      const isEnabled = masterToggle.checked;
      await saveState(true);
      await browser.runtime.sendMessage({
        action: "syncDomainTabs",
        domain: currentHostname,
        state: { enabled: isEnabled, volume: currentVol, extremeMode: limitToggle.checked }
      }).catch(() => {});

      clearTimeout(syncBtnTimeout);
      syncDomainBtn.textContent = getMessage("syncSuccess") || "\u2713 Synced!";
      syncBtnTimeout = setTimeout(() => {
        syncDomainBtn.textContent = getMessage("syncTabsText") || "Sync All Tabs";
      }, 1500);
    });
  }

  autoApplyToggle.addEventListener("change", async () => {
    if (!domainKey) return;
    autoApplyEnabled = autoApplyToggle.checked;
    const currentVol = parseInt(volumeSlider.value, 10);
    const volToStore = currentVol !== 100 ? currentVol : (domainVolume !== null ? domainVolume : 100);
    const extToStore = currentVol !== 100 ? limitToggle.checked : domainExtremeMode;
    if (volToStore !== 100) {
      domainVolume = volToStore;
      domainExtremeMode = extToStore;
    }
    await browser.storage.local.set({
      [domainKey]: {
        volume: volToStore,
        extremeMode: extToStore,
        autoApply: autoApplyEnabled
      }
    });
    updateUIText();
  });

  let clearConfirmTimer = null;
  let clearPending = false;
  clearSitesBtn.addEventListener("click", async () => {
    if (!clearPending) {
      clearPending = true;
      clearSitesBtn.textContent = getMessage("clearSitesConfirm") || "Clear?";
      clearTimeout(clearConfirmTimer);
      clearConfirmTimer = setTimeout(() => {
        clearPending = false;
        clearSitesBtn.textContent = "🗑️";
      }, 3000);
      return;
    }

    clearPending = false;
    clearTimeout(clearConfirmTimer);
    await browser.runtime.sendMessage({ action: "clearSavedDomains" }).catch(() => {});
    domainVolume = null;
    domainExtremeMode = false;
    autoApplyEnabled = false;
    autoApplyToggle.checked = false;
    updateUIText();
    clearSitesBtn.textContent = getMessage("clearSitesDone") || "✓";
    clearConfirmTimer = setTimeout(() => {
      clearSitesBtn.textContent = "🗑️";
    }, 1500);
  });

  themeToggle.addEventListener("click", () => {
    isLightMode = !isLightMode;
    document.body.classList.toggle("light-mode", isLightMode);
    browser.storage.local.set({ themePreference: isLightMode ? "light" : "dark" }).catch(() => {});
    updateUIText();
  });

  let rafId = null;
  function scheduleLiveUpdate(commitDomain = false) {
    const currentVol = parseInt(volumeSlider.value, 10);
    updateUIText(currentVol);
    scheduleTabSave(commitDomain);

    if (rafId) return;
    rafId = requestAnimationFrame(() => {
      rafId = null;
      if (!tabId) return;
      const vol = parseInt(volumeSlider.value, 10);
      const enabled = masterToggle.checked;

      browser.runtime.sendMessage({
        action: "updateBadge",
        tabId: tabId,
        volume: vol,
        enabled: enabled
      }).catch(() => {});

      browser.tabs.sendMessage(tabId, {
        action: "updateVolume",
        volume: vol,
        enabled: enabled
      }).then(checkContentStatusFlags).catch(() => {});
    });
  }

  volumeSlider.addEventListener("input", () => {
    const currentVol = parseInt(volumeSlider.value, 10);
    masterToggle.checked = (currentVol !== 100);
    scheduleLiveUpdate(false);
  });

  volumeSlider.addEventListener("change", () => {
    saveState(true);
  });

  volumeSlider.addEventListener("dblclick", () => {
    if (volumeSlider.disabled) return;
    volumeSlider.value = "100";
    masterToggle.checked = false;
    saveState(false);
  });

  volumeSlider.addEventListener("wheel", (e) => {
    if (volumeSlider.disabled) return;
    e.preventDefault();
    const step = parseInt(volumeSlider.step, 10) || 10;
    const min = parseInt(volumeSlider.min, 10) || 0;
    const max = parseInt(volumeSlider.max, 10) || 600;
    const delta = e.deltaY < 0 ? step : -step;
    const parsed = parseInt(volumeSlider.value, 10);
    const cur = Number.isFinite(parsed) ? parsed : 100;
    const nextVal = Math.min(max, Math.max(min, cur + delta));
    if (nextVal === cur) return;
    volumeSlider.value = String(nextVal);
    masterToggle.checked = (nextVal !== 100);
    scheduleLiveUpdate(true);
  }, { passive: false });

  window.addEventListener("pagehide", () => {
    if (debounceSaveTimer) {
      saveState(pendingCommitDomain).catch(() => {});
    }
  });

  presetChips.forEach(chip => {
    chip.addEventListener("click", () => {
      const targetVol = parseInt(chip.dataset.vol, 10);
      volumeSlider.value = String(targetVol);
      masterToggle.checked = (targetVol !== 100);
      saveState(targetVol !== 100);
    });
  });

  masterToggle.addEventListener("change", () => {
    const currentVol = parseInt(volumeSlider.value, 10);
    if (masterToggle.checked && currentVol === 100) {
      const restore = lastActiveVolume !== 100 ? lastActiveVolume : 150;
      if (restore > 600) {
        limitToggle.checked = true;
        volumeSlider.max = "1000";
      }
      volumeSlider.value = String(restore);
    }
    saveState(false);
  });

  limitToggle.addEventListener("change", () => {
    const isExtreme = limitToggle.checked;
    volumeSlider.max = isExtreme ? "1000" : "600";
    if (!isExtreme && parseInt(volumeSlider.value, 10) > 600) {
      volumeSlider.value = "600";
    }
    saveState(true);
  });

  applyLastBtn.addEventListener("click", () => {
    if (domainVolume === null) return;
    if (domainExtremeMode || domainVolume > 600) {
      limitToggle.checked = true;
      volumeSlider.max = "1000";
    } else {
      limitToggle.checked = false;
      volumeSlider.max = "600";
    }
    volumeSlider.value = String(domainVolume);
    masterToggle.checked = (domainVolume !== 100);
    saveState(true);
  });
});
