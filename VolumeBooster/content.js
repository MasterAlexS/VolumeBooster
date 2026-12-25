(() => {
  if (globalThis.__volumeBoosterLoaded) return;
  globalThis.__volumeBoosterLoaded = true;

  globalThis.browser = globalThis.browser || chrome;

  let audioCtx = null;
  let gainNode = null;
  const elementSources = new WeakMap();
  const activeElements = new Set();
  const deferredElements = new Set();
  const statusFlags = { corsBlocked: false, mediaConflict: false };

  let currentVolume = 100;
  let isBoostEnabled = false;
  let unlockListenersAttached = false;
  let capturePlayAttached = false;
  let hookTimeout = null;
  let observerInstance = null;

  function isExtensionAlive() {
    try {
      return Boolean(globalThis.browser && browser.runtime && browser.runtime.id);
    } catch (e) {
      return false;
    }
  }

  function handleOrphanedScript() {
    isBoostEnabled = false;
    currentVolume = 100;
    activeElements.clear();
    deferredElements.clear();
    if (gainNode && audioCtx) {
      try {
        gainNode.gain.setTargetAtTime(1, audioCtx.currentTime, 0.015);
      } catch (e) {}
    }
    stopObserver();
    removeUnlockListeners();
    globalThis.__volumeBoosterLoaded = false;
  }

  function resumeAudioContext() {
    if (!isExtensionAlive()) {
      handleOrphanedScript();
      return;
    }
    if (!audioCtx) return;
    if (audioCtx.state === "suspended") {
      attachUnlockListeners();
      audioCtx.resume().then(() => {
        if (audioCtx && audioCtx.state === "running") {
          removeUnlockListeners();
          flushDeferredElements();
        }
      }).catch(() => {});
    } else if (audioCtx.state === "running") {
      removeUnlockListeners();
      flushDeferredElements();
    }
  }

  function onVisibilityChange() {
    if (document.visibilityState === "visible") resumeAudioContext();
  }

  function attachUnlockListeners() {
    if (unlockListenersAttached) return;
    unlockListenersAttached = true;
    document.addEventListener("visibilitychange", onVisibilityChange);
    document.addEventListener("click", resumeAudioContext, { passive: true });
    document.addEventListener("keydown", resumeAudioContext, { passive: true });
    document.addEventListener("pointerdown", resumeAudioContext, { passive: true });
    document.addEventListener("touchstart", resumeAudioContext, { passive: true });
  }

  function removeUnlockListeners() {
    if (!unlockListenersAttached) return;
    unlockListenersAttached = false;
    document.removeEventListener("visibilitychange", onVisibilityChange);
    document.removeEventListener("click", resumeAudioContext);
    document.removeEventListener("keydown", resumeAudioContext);
    document.removeEventListener("pointerdown", resumeAudioContext);
    document.removeEventListener("touchstart", resumeAudioContext);
  }

  function initAudioContext() {
    if (!audioCtx) {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      audioCtx = new AudioContextClass();
      gainNode = audioCtx.createGain();
      gainNode.connect(audioCtx.destination);
      attachUnlockListeners();
    }
  }

  function updateGain() {
    if (!gainNode || !audioCtx) return;
    resumeAudioContext();
    const targetGain = isBoostEnabled ? (currentVolume / 100) : 1;
    gainNode.gain.setTargetAtTime(targetGain, audioCtx.currentTime, 0.015);
  }

  function canSafelyConnectMedia(el) {
    if (el.srcObject) return true;
    const src = el.currentSrc || el.getAttribute("src") || el.src;
    if (!src) return null; // Source not loaded yet
    if (src.startsWith("blob:") || src.startsWith("data:") || src.startsWith("mediastream:")) {
      return true;
    }
    try {
      const url = new URL(src, window.location.href);
      if (url.origin === window.location.origin) return true;
    } catch (e) {
      return true;
    }
    if (el.crossOrigin) return true;
    statusFlags.corsBlocked = true;
    return false;
  }

  function findAllMediaElements(root, result = []) {
    if (!root) return result;
    if (root.nodeName === "VIDEO" || root.nodeName === "AUDIO") {
      result.push(root);
    }
    if (root.shadowRoot) {
      findAllMediaElements(root.shadowRoot, result);
    }
    const doc = root.ownerDocument || (root.nodeType === 9 ? root : document);
    if (!doc || !doc.createTreeWalker) return result;
    const walker = doc.createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
    let node = walker.nextNode();
    while (node) {
      if (node.nodeName === "VIDEO" || node.nodeName === "AUDIO") {
        result.push(node);
      }
      if (node.shadowRoot) {
        findAllMediaElements(node.shadowRoot, result);
      }
      node = walker.nextNode();
    }
    return result;
  }

  function pruneDisconnectedElements() {
    if (activeElements.size === 0 && deferredElements.size === 0) return;
    for (const el of activeElements) {
      if (!el.isConnected) {
        const entry = elementSources.get(el);
        if (entry && entry.connected) {
          try { entry.source.disconnect(); } catch (e) {}
          entry.connected = false;
        }
        activeElements.delete(el);
      }
    }
    for (const el of deferredElements) {
      if (!el.isConnected) deferredElements.delete(el);
    }
  }

  function connectMediaElement(el) {
    if (!isExtensionAlive()) {
      handleOrphanedScript();
      return false;
    }
    const existing = elementSources.get(el);
    if (existing) {
      if (!existing.connected) {
        initAudioContext();
        if (audioCtx.state === "suspended" && !el.paused) {
          deferredElements.add(el);
          attachUnlockListeners();
          return false;
        }
        try {
          existing.source.connect(gainNode);
          existing.connected = true;
          activeElements.add(el);
          return true;
        } catch (e) {}
      }
      return false;
    }

    const corsCheck = canSafelyConnectMedia(el);
    if (corsCheck === null) {
      if (!el.dataset.vbWaitMeta) {
        el.dataset.vbWaitMeta = "1";
        el.addEventListener("loadedmetadata", () => {
          delete el.dataset.vbWaitMeta;
          if (isBoostEnabled) connectMediaElement(el);
        }, { once: true });
      }
      return false;
    }
    if (corsCheck === false) {
      return false;
    }

    initAudioContext();

    // Defer hooking actively-playing media while AudioContext is still suspended before user gesture
    if (audioCtx.state === "suspended" && !el.paused) {
      deferredElements.add(el);
      attachUnlockListeners();
      return false;
    }

    try {
      const source = audioCtx.createMediaElementSource(el);
      source.connect(gainNode);
      elementSources.set(el, { source, connected: true });
      activeElements.add(el);

      if (!el.dataset.vbEmptiedBound) {
        el.dataset.vbEmptiedBound = "1";
        el.addEventListener("emptied", () => {
          if (!el.isConnected) {
            const entry = elementSources.get(el);
            if (entry && entry.connected) {
              try { entry.source.disconnect(); } catch (e) {}
              entry.connected = false;
              activeElements.delete(el);
            }
          }
        });
      }
      return true;
    } catch (error) {
      if (error && error.name === "InvalidStateError") {
        statusFlags.mediaConflict = true;
      }
      console.warn("Volume Booster: Could not hook media element.", error);
      return false;
    }
  }

  function flushDeferredElements() {
    if (!isBoostEnabled || deferredElements.size === 0 || !audioCtx || audioCtx.state !== "running") return;
    const toConnect = Array.from(deferredElements);
    deferredElements.clear();
    for (const el of toConnect) {
      if (el.isConnected) connectMediaElement(el);
    }
  }

  function hookMediaElements() {
    pruneDisconnectedElements();
    const mediaEls = findAllMediaElements(document);
    let newlyHooked = false;
    for (let i = 0; i < mediaEls.length; i++) {
      if (connectMediaElement(mediaEls[i])) {
        newlyHooked = true;
      }
    }
    if (newlyHooked || deferredElements.size > 0) resumeAudioContext();
  }

  function onCapturePlay(e) {
    if (!isBoostEnabled) return;
    const target = (typeof e.composedPath === "function" ? e.composedPath()[0] : null) || e.target;
    if (target && (target.nodeName === "VIDEO" || target.nodeName === "AUDIO")) {
      if (connectMediaElement(target) || deferredElements.size > 0) {
        resumeAudioContext();
      }
    }
  }

  function startObserver() {
    if (!capturePlayAttached) {
      document.addEventListener("play", onCapturePlay, true);
      capturePlayAttached = true;
    }
    if (!observerInstance && document.body) {
      observerInstance = new MutationObserver((mutations) => {
        if (!isExtensionAlive()) {
          handleOrphanedScript();
          return;
        }
        let hasPotentialMedia = false;
        let hasRemovals = false;
        for (const mutation of mutations) {
          if (!hasRemovals && mutation.removedNodes.length > 0) {
            hasRemovals = true;
          }
          if (!hasPotentialMedia) {
            for (const node of mutation.addedNodes) {
              if (node.nodeType !== 1) continue;
              if (node.nodeName === "VIDEO" || node.nodeName === "AUDIO") {
                hasPotentialMedia = true;
                break;
              }
              if (node.shadowRoot || (node.querySelector && node.querySelector("video, audio"))) {
                hasPotentialMedia = true;
                break;
              }
            }
          }
        }

        if (hasRemovals) {
          pruneDisconnectedElements();
        }
        if (hasPotentialMedia) {
          clearTimeout(hookTimeout);
          hookTimeout = setTimeout(hookMediaElements, 300);
        }
      });
      observerInstance.observe(document.body, { childList: true, subtree: true });
    }
  }

  function stopObserver() {
    clearTimeout(hookTimeout);
    hookTimeout = null;
    if (capturePlayAttached) {
      document.removeEventListener("play", onCapturePlay, true);
      capturePlayAttached = false;
    }
    if (observerInstance) {
      observerInstance.disconnect();
      observerInstance = null;
    }
  }

  async function autoInit() {
    if (!isExtensionAlive()) return;
    try {
      const hostname = window.location.hostname || "";
      const domainKey = hostname ? `domain_${hostname}` : null;
      const keys = ["activeTabCount"];
      if (domainKey) keys.push(domainKey);

      const preCheck = await browser.storage.local.get(keys);
      const hasActive = (preCheck.activeTabCount || 0) > 0;
      const hasAutoApply = Boolean(domainKey && preCheck[domainKey]?.autoApply);
      if (!hasActive && !hasAutoApply) return;

      const settings = await browser.runtime.sendMessage({
        action: "getContentSettings",
        hostname
      });
      if (settings && settings.enabled) {
        currentVolume = settings.volume;
        isBoostEnabled = true;
        initAudioContext();
        hookMediaElements();
        updateGain();
        startObserver();
      }
    } catch (e) {}
  }

  browser.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (!isExtensionAlive()) {
      handleOrphanedScript();
      return false;
    }

    if (message.action === "ping") {
      sendResponse({ ok: true, hostname: window.location.hostname || "", ...statusFlags });
      return false;
    }

    if (message.action === "getHostname") {
      sendResponse({ hostname: window.location.hostname || "" });
      return false;
    }

    if (message.action === "updateVolume") {
      const wasBoostEnabled = isBoostEnabled;
      currentVolume = message.volume;
      isBoostEnabled = Boolean(message.enabled);

      if (isBoostEnabled) {
        initAudioContext();
        if (!wasBoostEnabled || !observerInstance) {
          hookMediaElements();
          startObserver();
        }
        updateGain();
      } else {
        deferredElements.clear();
        pruneDisconnectedElements();
        updateGain();
        stopObserver();
      }
      sendResponse({ ok: true, ...statusFlags });
      return false;
    }
  });

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", autoInit, { once: true });
  } else {
    autoInit();
  }
})();
