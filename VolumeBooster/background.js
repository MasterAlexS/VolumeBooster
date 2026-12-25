globalThis.browser = globalThis.browser || chrome;

async function recomputeCounters() {
  const allData = await browser.storage.local.get(null);
  let activeTabCount = 0;

  for (const [key, val] of Object.entries(allData)) {
    if (key.startsWith("tab_") && val && val.enabled) {
      activeTabCount++;
    }
  }

  await browser.storage.local.set({ activeTabCount });
}

browser.runtime.onStartup.addListener(async () => {
  const allData = await browser.storage.local.get(null);
  const keysToRemove = Object.keys(allData).filter(key => key.startsWith("tab_") || key === "autoApplyDomainCount");
  if (keysToRemove.length > 0) {
    await browser.storage.local.remove(keysToRemove);
  }
  await recomputeCounters();
});

browser.runtime.onInstalled.addListener(() => {
  browser.storage.local.remove("autoApplyDomainCount").catch(() => {});
  recomputeCounters().catch(() => {});
});

browser.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.action === "updateBadge") {
    updateTabBadge(message.tabId, message.enabled, message.volume);
    if (message.recompute === true) {
      recomputeCounters().catch(() => {});
    }
  }
  else if (message.action === "getContentSettings") {
    handleGetContentSettings(message, sender).then(sendResponse).catch(() => {
      sendResponse({ enabled: false, volume: 100 });
    });
    return true;
  }
  else if (message.action === "syncDomainTabs") {
    handleSyncDomainTabs(message).then(sendResponse).catch(() => sendResponse({ syncedCount: 0 }));
    return true;
  }
  else if (message.action === "clearSavedDomains") {
    handleClearSavedDomains().then(sendResponse).catch(() => sendResponse({ cleared: 0 }));
    return true;
  }
});

async function handleGetContentSettings(message, sender) {
  if (!sender.tab || typeof sender.tab.id !== "number") {
    return { enabled: false, volume: 100 };
  }

  const tabId = sender.tab.id;
  const tabKey = `tab_${tabId}`;
  const hostname = typeof message.hostname === "string" && message.hostname ? message.hostname : "";
  const domainKey = hostname ? `domain_${hostname}` : null;

  const keysToGet = domainKey ? [tabKey, domainKey] : [tabKey];
  const res = await browser.storage.local.get(keysToGet);
  let tabState = res[tabKey];
  const domainData = domainKey ? res[domainKey] : null;

  if (sender.frameId === 0) {
    // Domain change auto-reset in top frame
    if (tabState && hostname && tabState.hostname && tabState.hostname !== hostname) {
      if (domainData && domainData.autoApply && domainData.volume !== 100) {
        tabState = {
          enabled: true,
          volume: domainData.volume,
          extremeMode: Boolean(domainData.extremeMode),
          hostname
        };
        await browser.storage.local.set({ [tabKey]: tabState });
        updateTabBadge(tabId, true, tabState.volume);
        await recomputeCounters();
        browser.tabs.sendMessage(tabId, { action: "updateVolume", enabled: true, volume: tabState.volume }).catch(() => {});
        return { enabled: true, volume: tabState.volume };
      } else {
        await browser.storage.local.remove(tabKey);
        updateTabBadge(tabId, false, 100);
        await recomputeCounters();
        browser.tabs.sendMessage(tabId, { action: "updateVolume", enabled: false, volume: 100 }).catch(() => {});
        return { enabled: false, volume: 100 };
      }
    }

    // Fresh tab auto-apply when no tab state exists yet
    if (!tabState && domainData && domainData.autoApply && domainData.volume !== 100) {
      tabState = {
        enabled: true,
        volume: domainData.volume,
        extremeMode: Boolean(domainData.extremeMode),
        hostname
      };
      await browser.storage.local.set({ [tabKey]: tabState });
      updateTabBadge(tabId, true, tabState.volume);
      await recomputeCounters();
      browser.tabs.sendMessage(tabId, { action: "updateVolume", enabled: true, volume: tabState.volume }).catch(() => {});
      return { enabled: true, volume: tabState.volume };
    }
  }

  if (tabState) {
    if (sender.frameId === 0) {
      updateTabBadge(tabId, tabState.enabled, tabState.volume);
    }
    return {
      enabled: Boolean(tabState.enabled),
      volume: typeof tabState.volume === "number" ? tabState.volume : 100
    };
  }

  return { enabled: false, volume: 100 };
}

async function handleSyncDomainTabs(message) {
  const targetDomain = message.domain;
  const state = message.state || { enabled: false, volume: 100, extremeMode: false };
  if (!targetDomain) return { syncedCount: 0 };

  const domainKey = `domain_${targetDomain}`;
  const existingRes = await browser.storage.local.get(domainKey);
  const existingAutoApply = Boolean(existingRes[domainKey]?.autoApply);

  const tabs = await browser.tabs.query({});
  const hostChecks = await Promise.all(
    tabs.map(async (tab) => {
      if (tab.discarded || typeof tab.id !== "number") return null;
      try {
        const res = await browser.tabs.sendMessage(tab.id, { action: "getHostname" }, { frameId: 0 });
        if (res && res.hostname === targetDomain) return tab.id;
      } catch (e) {}
      return null;
    })
  );

  const matchingTabIds = hostChecks.filter(id => id !== null);
  const storageUpdates = {};

  if (state.volume !== 100) {
    storageUpdates[domainKey] = {
      volume: state.volume,
      extremeMode: Boolean(state.extremeMode),
      autoApply: existingAutoApply
    };
  }

  const tabStateToSave = {
    enabled: Boolean(state.enabled),
    volume: state.volume,
    extremeMode: Boolean(state.extremeMode),
    hostname: targetDomain
  };

  for (const id of matchingTabIds) {
    storageUpdates[`tab_${id}`] = tabStateToSave;
    updateTabBadge(id, tabStateToSave.enabled, tabStateToSave.volume);
    browser.tabs.sendMessage(id, {
      action: "updateVolume",
      volume: tabStateToSave.volume,
      enabled: tabStateToSave.enabled
    }).catch(() => {});
  }

  if (Object.keys(storageUpdates).length > 0) {
    await browser.storage.local.set(storageUpdates);
  }
  await recomputeCounters();
  return { syncedCount: matchingTabIds.length };
}

async function handleClearSavedDomains() {
  const allData = await browser.storage.local.get(null);
  const domainKeys = Object.keys(allData).filter(k => k.startsWith("domain_"));
  if (domainKeys.length > 0) {
    await browser.storage.local.remove(domainKeys);
  }
  return { cleared: domainKeys.length };
}

function updateTabBadge(tabId, enabled, volume) {
  if (typeof tabId !== "number") return;

  if (enabled) {
    if (volume === 0) {
      browser.action.setBadgeText({ text: "M", tabId }).catch(() => {});
      browser.action.setBadgeBackgroundColor({ color: "#666666", tabId }).catch(() => {});
      try {
        if (browser.action.setBadgeTextColor) {
          browser.action.setBadgeTextColor({ color: "#ffffff", tabId }).catch(() => {});
        }
      } catch (e) {}
      return;
    }

    const text = volume >= 1000 ? "1K" : volume.toString();
    browser.action.setBadgeText({ text, tabId }).catch(() => {});

    let r, g;
    if (volume <= 100) {
      r = 0; g = 255;
    } else if (volume <= 600) {
      r = Math.round(((volume - 100) / 500) * 255);
      g = 255;
    } else {
      r = 255;
      g = Math.round(255 - ((volume - 600) / 400) * 255);
    }

    browser.action.setBadgeBackgroundColor({ color: [r, g, 0, 255], tabId }).catch(() => {});
    try {
      if (browser.action.setBadgeTextColor) {
        const textColor = g < 110 ? "#ffffff" : "#000000";
        browser.action.setBadgeTextColor({ color: textColor, tabId }).catch(() => {});
      }
    } catch (e) {}
  } else {
    browser.action.setBadgeText({ text: "", tabId }).catch(() => {});
  }
}

browser.tabs.onRemoved.addListener(async (tabId) => {
  await browser.storage.local.remove(`tab_${tabId}`);
  await recomputeCounters();
});
