(() => {
  const HISTORY_KEY = "kare_recent_links_v1";
  const MAX_HISTORY = 5;

  const state = {
    media: null,
    mode: "video",
    selectedQuality: "best",
    container: "mp4",
    compatH264: false,
    eventSource: null,
    activeJobId: null,
    ffmpegAvailable: true,
  };

  // Elements
  const el = {
    statusBadge: document.getElementById("server-status"),
    statusText: document.getElementById("server-status-text"),
    form: document.getElementById("analyze-form"),
    urlInput: document.getElementById("url-input"),
    platformBadge: document.getElementById("platform-badge"),
    detectedHint: document.getElementById("detected-hint"),
    pasteBtn: document.getElementById("paste-btn"),
    clearBtn: document.getElementById("clear-btn"),
    analyzeBtn: document.getElementById("analyze-btn"),
    errorBanner: document.getElementById("error-banner"),
    errorText: document.getElementById("error-text"),
    errorClose: document.getElementById("error-close"),
    capabilities: document.getElementById("capabilities-strip"),
    skeleton: document.getElementById("loading-skeleton"),
    resultCard: document.getElementById("result-card"),
    thumb: document.getElementById("media-thumb"),
    thumbFallback: document.getElementById("thumb-fallback"),
    platformTag: document.getElementById("media-platform-tag"),
    duration: document.getElementById("media-duration"),
    maxBadge: document.getElementById("media-max-badge"),
    hdrBadge: document.getElementById("media-hdr-badge"),
    title: document.getElementById("media-title"),
    meta: document.getElementById("media-meta"),
    controlsPanel: document.getElementById("controls-panel"),
    modeBtns: Array.from(document.querySelectorAll(".seg-btn")),
    containerPicker: document.getElementById("container-picker"),
    containerBtns: Array.from(document.querySelectorAll(".mini-seg-btn")),
    qualityLabel: document.getElementById("quality-section-label"),
    qualityOptions: document.getElementById("quality-options"),
    sizeEst: document.getElementById("selected-size-est"),
    compatRow: document.getElementById("compat-row"),
    compatCheckbox: document.getElementById("compat-h264"),
    downloadBtn: document.getElementById("download-btn"),
    downloadBtnText: document.getElementById("download-btn-text"),
    progressPanel: document.getElementById("progress-panel"),
    progressDot: document.getElementById("progress-dot"),
    progressStage: document.getElementById("progress-stage"),
    progressPercent: document.getElementById("progress-percent"),
    progressWrap: document.getElementById("progress-bar-wrap"),
    progressFill: document.getElementById("progress-fill"),
    progressBytes: document.getElementById("progress-bytes"),
    progressSpeed: document.getElementById("progress-speed"),
    doneActions: document.getElementById("progress-done-actions"),
    saveAgainLink: document.getElementById("save-again-link"),
    saveAgainText: document.getElementById("save-again-text"),
    backToOptionsBtn: document.getElementById("back-to-options-btn"),
    newLinkBtn: document.getElementById("new-link-btn"),
    historySection: document.getElementById("history-section"),
    historyList: document.getElementById("history-list"),
    clearHistoryBtn: document.getElementById("clear-history-btn"),
  };

  const PLATFORM_LABELS = {
    youtube: "YouTube",
    instagram: "Instagram",
    tiktok: "TikTok",
  };

  const PLATFORM_ICONS = {
    default: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>`,
    youtube: `<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><path d="M21.8 8.001a2.75 2.75 0 0 0-1.94-1.947C18.15 5.6 12 5.6 12 5.6s-6.15 0-7.86.454A2.75 2.75 0 0 0 2.2 8.001 28.9 28.9 0 0 0 1.75 12a28.9 28.9 0 0 0 .45 3.999 2.75 2.75 0 0 0 1.94 1.947c1.71.454 7.86.454 7.86.454s6.15 0 7.86-.454a2.75 2.75 0 0 0 1.94-1.947c.3-.1.45-2.61.45-3.999s-.15-2.62-.45-3.999zM10 15V9l5.2 3L10 15z"/></svg>`,
    instagram: `<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2.5" y="2.5" width="19" height="19" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.5" cy="6.5" r="1" fill="currentColor" stroke="none"/></svg>`,
    tiktok: `<svg width="17" height="17" viewBox="0 0 24 24" fill="currentColor"><path d="M16.6 5.82A4.28 4.28 0 0 1 15.54 3h-3.09v12.4a2.59 2.59 0 1 1-1.82-2.47V9.77a5.68 5.68 0 1 0 4.91 5.63V8.96a7.33 7.33 0 0 0 4.28 1.37V7.24a4.28 4.28 0 0 1-3.22-1.42z"/></svg>`,
  };

  function detectPlatform(url) {
    try {
      const parsed = new URL(url.trim());
      if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
      const host = parsed.hostname.toLowerCase();
      if (host === "youtu.be" || host === "youtube.com" || host.endsWith(".youtube.com") || host.endsWith(".youtube-nocookie.com")) {
        return "youtube";
      }
      if (host === "instagram.com" || host.endsWith(".instagram.com")) return "instagram";
      if (host === "tiktok.com" || host.endsWith(".tiktok.com")) return "tiktok";
      return null;
    } catch {
      return null;
    }
  }

  function updatePlatformUI() {
    const val = el.urlInput.value.trim();
    el.clearBtn.hidden = val.length === 0;
    const plat = val ? detectPlatform(val) : null;

    el.platformBadge.className = "url-platform" + (plat ? ` ${plat}` : "");
    el.platformBadge.innerHTML = PLATFORM_ICONS[plat || "default"];

    if (plat) {
      el.detectedHint.textContent = `${PLATFORM_LABELS[plat]} bağlantısı algılandı`;
      el.detectedHint.classList.add("active");
    } else if (val.length > 8) {
      el.detectedHint.textContent = "Yalnızca YouTube, Instagram veya TikTok bağlantısı yapıştırın";
      el.detectedHint.classList.remove("active");
    } else {
      el.detectedHint.textContent = "Desteklenen: YouTube Shorts, Reels, TikTok ve standart videolar";
      el.detectedHint.classList.remove("active");
    }
  }

  function formatBytes(bytes) {
    if (!bytes || bytes <= 0) return "";
    const units = ["B", "KB", "MB", "GB"];
    let i = 0;
    let num = bytes;
    while (num >= 1024 && i < units.length - 1) {
      num /= 1024;
      i++;
    }
    return `${num.toFixed(i >= 2 ? 1 : 0)} ${units[i]}`;
  }

  function formatDuration(sec) {
    if (!sec || sec <= 0) return "";
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    const s = Math.floor(sec % 60);
    if (h > 0) {
      return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
    }
    return `${m}:${String(s).padStart(2, "0")}`;
  }

  function formatViews(views) {
    if (typeof views !== "number" || views <= 0) return "";
    return `${new Intl.NumberFormat("tr-TR", { notation: "compact", maximumFractionDigits: 1 }).format(views)} görüntüleme`;
  }

  function formatEta(sec) {
    if (sec == null || sec < 0) return "";
    if (sec < 60) return `~${sec} sn kaldı`;
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `~${m} dk ${s} sn kaldı`;
  }

  function showError(msg) {
    el.errorText.textContent = msg;
    el.errorBanner.hidden = false;
  }

  function clearError() {
    el.errorBanner.hidden = true;
    el.errorText.textContent = "";
  }

  function setAnalyzing(loading) {
    el.analyzeBtn.disabled = loading;
    el.analyzeBtn.classList.toggle("loading", loading);
    el.analyzeBtn.querySelector(".btn-label").textContent = loading ? "İnceleniyor" : "İncele";
    if (loading) {
      el.skeleton.hidden = false;
      el.resultCard.hidden = true;
      el.capabilities.hidden = true;
    } else {
      el.skeleton.hidden = true;
    }
  }

  function closeStream() {
    if (state.eventSource) {
      state.eventSource.close();
      state.eventSource = null;
    }
  }

  async function checkHealth() {
    try {
      const res = await fetch("/api/health");
      if (!res.ok) throw new Error("health failed");
      const data = await res.json();
      state.ffmpegAvailable = Boolean(data.ffmpeg);
      el.statusBadge.classList.add(data.ffmpeg ? "ok" : "warn");
      el.statusText.textContent = data.ffmpeg ? "Hazır · FFmpeg aktif" : "FFmpeg bulunamadı";
      el.statusBadge.title = `yt-dlp ${data.yt_dlp_version}`;
    } catch {
      el.statusBadge.classList.add("warn");
      el.statusText.textContent = "Sunucu çevrimdışı";
    }
  }

  function loadHistory() {
    try {
      const raw = localStorage.getItem(HISTORY_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  function saveToHistory(media) {
    const items = loadHistory().filter((item) => item.url !== media.url);
    items.unshift({
      url: media.url,
      platform: media.platform,
      title: media.title,
      maxLabel: media.max_label || "En Yüksek",
    });
    const trimmed = items.slice(0, MAX_HISTORY);
    try {
      localStorage.setItem(HISTORY_KEY, JSON.stringify(trimmed));
    } catch {
      // ignore storage errors
    }
    renderHistory();
  }

  function renderHistory() {
    const items = loadHistory();
    if (!items.length) {
      el.historySection.hidden = true;
      return;
    }
    el.historySection.hidden = false;
    el.historyList.innerHTML = "";
    items.forEach((item) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "history-item";
      const left = document.createElement("div");
      left.className = "history-item-left";

      const plat = document.createElement("span");
      plat.className = "history-plat";
      plat.textContent = PLATFORM_LABELS[item.platform] || item.platform;

      const name = document.createElement("span");
      name.className = "history-name";
      name.textContent = item.title;

      left.appendChild(plat);
      left.appendChild(name);

      const res = document.createElement("span");
      res.className = "history-res";
      res.textContent = item.maxLabel;

      btn.appendChild(left);
      btn.appendChild(res);

      btn.addEventListener("click", () => {
        el.urlInput.value = item.url;
        updatePlatformUI();
        analyzeUrl(item.url);
      });
      el.historyList.appendChild(btn);
    });
  }

  function renderQualityOptions() {
    const media = state.media;
    if (!media) return;

    const isVideo = state.mode === "video";
    el.containerPicker.hidden = !isVideo;
    el.compatRow.hidden = !isVideo || !state.ffmpegAvailable;
    el.qualityLabel.textContent = isVideo ? "Video kalitesi" : "Ses formatı ve kalitesi";

    el.qualityOptions.innerHTML = "";
    let options = [];

    if (isVideo) {
      const bestMetaParts = [media.max_label || "En Yüksek"];
      if (media.max_fps && media.max_fps >= 50) bestMetaParts.push(`${media.max_fps}fps`);
      if (media.max_filesize) bestMetaParts.push(`~${formatBytes(media.max_filesize)}`);

      options.push({
        id: "best",
        title: "En Yüksek Kalite",
        badge: "ÖNERİLEN",
        sub: bestMetaParts.join(" · "),
        filesize: media.max_filesize || null,
        recommended: true,
      });

      (media.video_options || []).forEach((opt) => {
        const subParts = [];
        if (opt.fps && opt.fps >= 50) subParts.push(`${opt.fps}fps`);
        if (opt.hdr) subParts.push("HDR");
        if (opt.codec) subParts.push(opt.codec);
        if (opt.filesize) subParts.push(`~${formatBytes(opt.filesize)}`);
        options.push({
          id: opt.id,
          title: opt.label,
          badge: opt.hdr ? "HDR" : null,
          sub: subParts.join(" · ") || "Otomatik ses ile",
          filesize: opt.filesize || null,
          recommended: false,
        });
      });
    } else {
      (media.audio_options || []).forEach((opt, idx) => {
        options.push({
          id: opt.id,
          title: opt.label,
          badge: idx === 0 ? "ÖNERİLEN" : null,
          sub: opt.description,
          filesize: null,
          ext: opt.ext,
          recommended: idx === 0,
        });
      });
    }

    if (!options.some((o) => o.id === state.selectedQuality)) {
      state.selectedQuality = options[0]?.id || "best";
    }

    options.forEach((opt) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "quality-option" +
        (opt.recommended ? " recommended" : "") +
        (opt.id === state.selectedQuality ? " selected" : "");
      btn.setAttribute("role", "radio");
      btn.setAttribute("aria-checked", opt.id === state.selectedQuality ? "true" : "false");

      const top = document.createElement("div");
      top.className = "q-top";
      const title = document.createElement("span");
      title.className = "q-title";
      title.textContent = opt.title;
      top.appendChild(title);

      if (opt.badge) {
        const badge = document.createElement("span");
        badge.className = "q-badge";
        badge.textContent = opt.badge;
        top.appendChild(badge);
      }

      const sub = document.createElement("span");
      sub.className = "q-sub";
      sub.textContent = opt.sub;

      btn.appendChild(top);
      btn.appendChild(sub);

      btn.addEventListener("click", () => {
        state.selectedQuality = opt.id;
        renderQualityOptions();
      });

      el.qualityOptions.appendChild(btn);
    });

    const chosen = options.find((o) => o.id === state.selectedQuality) || options[0];
    if (chosen?.filesize) {
      el.sizeEst.textContent = `Tahmini boyut: ~${formatBytes(chosen.filesize)}`;
    } else {
      el.sizeEst.textContent = "";
    }

    if (isVideo) {
      const extLabel = state.container.toUpperCase();
      const qLabel = chosen?.id === "best" ? (media.max_label || "En Yüksek") : (chosen?.title || "");
      el.downloadBtnText.textContent = `İndir · ${qLabel} (${extLabel})`;
    } else {
      el.downloadBtnText.textContent = `Sesi İndir · ${chosen?.title || "En Yüksek"}`;
    }
  }

  function renderMedia(media) {
    state.media = media;
    state.mode = "video";
    state.selectedQuality = "best";

    el.modeBtns.forEach((b) => {
      const active = b.dataset.mode === "video";
      b.classList.toggle("active", active);
      b.setAttribute("aria-selected", active ? "true" : "false");
    });

    el.platformTag.textContent = PLATFORM_LABELS[media.platform] || media.platform;
    el.maxBadge.textContent = `En Yüksek: ${media.max_label || "Otomatik"}`;
    el.hdrBadge.hidden = !media.max_hdr;
    el.title.textContent = media.title;

    const metaParts = [];
    if (media.uploader) metaParts.push(media.uploader);
    const views = formatViews(media.view_count);
    if (views) metaParts.push(views);
    el.meta.textContent = metaParts.join(" · ");

    const dur = formatDuration(media.duration);
    if (dur) {
      el.duration.textContent = dur;
      el.duration.hidden = false;
    } else {
      el.duration.hidden = true;
    }

    if (media.thumbnail) {
      el.thumbFallback.hidden = true;
      el.thumb.hidden = false;
      el.thumb.src = media.thumbnail;
      el.thumb.alt = media.title;
      el.thumb.onerror = () => {
        el.thumb.hidden = true;
        el.thumbFallback.hidden = false;
      };
    } else {
      el.thumb.hidden = true;
      el.thumbFallback.hidden = false;
    }

    el.controlsPanel.hidden = false;
    el.progressPanel.hidden = true;
    el.doneActions.hidden = true;
    el.capabilities.hidden = true;
    el.resultCard.hidden = false;

    renderQualityOptions();
    saveToHistory(media);
  }

  async function readJsonSafe(res) {
    const contentType = res.headers.get("content-type") || "";
    if (!contentType.includes("application/json")) {
      return null;
    }
    try {
      return await res.json();
    } catch {
      return null;
    }
  }

  async function analyzeUrl(rawUrl) {
    clearError();
    closeStream();
    const url = rawUrl.trim();
    if (!url) {
      showError("Lütfen bir YouTube, Instagram veya TikTok bağlantısı yapıştırın.");
      el.urlInput.focus();
      return;
    }
    if (!detectPlatform(url)) {
      showError("Yalnızca YouTube, Instagram ve TikTok bağlantıları desteklenir.");
      el.urlInput.focus();
      return;
    }

    setAnalyzing(true);
    try {
      const res = await fetch("/api/info", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url }),
      });
      const data = await readJsonSafe(res);
      if (!res.ok || !data) {
        const fallback =
          res.status === 403
            ? "Sunucu isteği engelledi (HTTP 403). Bağlantıyı doğrudan kendi cihazınızda çalıştırarak deneyin."
            : "Video incelenirken bir hata oluştu. Lütfen tekrar deneyin.";
        throw new Error(data?.detail || fallback);
      }
      renderMedia(data);
    } catch (err) {
      el.capabilities.hidden = false;
      el.resultCard.hidden = true;
      showError(err.message || "Bağlantı incelenemedi. Lütfen tekrar deneyin.");
    } finally {
      setAnalyzing(false);
    }
  }

  function resetProgressUI() {
    el.progressDot.classList.remove("done");
    el.progressFill.classList.remove("done");
    el.progressFill.style.width = "0%";
    el.progressWrap.setAttribute("aria-valuenow", "0");
    el.progressPercent.textContent = "0%";
    el.progressStage.textContent = "Başlatılıyor…";
    el.progressBytes.textContent = "Bağlantı kuruluyor";
    el.progressSpeed.textContent = "";
    el.doneActions.hidden = true;
  }

  function triggerBrowserDownload(url, filename) {
    const a = document.createElement("a");
    a.href = url;
    if (filename) a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
  }

  async function startDownload() {
    if (!state.media) return;
    clearError();
    closeStream();

    el.controlsPanel.hidden = true;
    el.progressPanel.hidden = false;
    resetProgressUI();

    try {
      const res = await fetch("/api/download", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          url: state.media.url,
          mode: state.mode,
          quality: state.selectedQuality,
          container: state.container,
          compat_h264: state.compatH264,
        }),
      });
      const data = await readJsonSafe(res);
      if (!res.ok || !data?.job_id) {
        const fallback =
          res.status === 403
            ? "Sunucu isteği engelledi (HTTP 403)."
            : "İndirme başlatılamadı. Lütfen tekrar deneyin.";
        throw new Error(data?.detail || fallback);
      }
      state.activeJobId = data.job_id;
      listenProgress(data.job_id);
    } catch (err) {
      el.progressPanel.hidden = true;
      el.controlsPanel.hidden = false;
      showError(err.message || "İndirme başlatılırken bir hata oluştu.");
    }
  }

  function listenProgress(jobId) {
    const es = new EventSource(`/api/progress/${jobId}`);
    state.eventSource = es;

    es.onmessage = (event) => {
      let info;
      try {
        info = JSON.parse(event.data);
      } catch {
        return;
      }

      const pct = Math.max(0, Math.min(100, Number(info.percent || 0)));
      el.progressFill.style.width = `${pct}%`;
      el.progressWrap.setAttribute("aria-valuenow", String(Math.round(pct)));
      el.progressPercent.textContent = `${Math.round(pct)}%`;
      el.progressStage.textContent = info.stage || "İşleniyor";

      if (info.status === "downloading") {
        const dl = formatBytes(info.downloaded_bytes);
        const tot = formatBytes(info.total_bytes);
        el.progressBytes.textContent = tot ? `${dl} / ${tot}` : (dl || "İndiriliyor…");
        const speedParts = [];
        if (info.speed) speedParts.push(`${formatBytes(info.speed)}/sn`);
        const eta = formatEta(info.eta);
        if (eta) speedParts.push(eta);
        el.progressSpeed.textContent = speedParts.join(" · ");
      } else if (info.status === "processing") {
        el.progressBytes.textContent = "FFmpeg ile işleniyor";
        el.progressSpeed.textContent = "";
      } else if (info.status === "ready") {
        closeStream();
        el.progressDot.classList.add("done");
        el.progressFill.classList.add("done");
        el.progressStage.textContent = "İndirme hazır";
        el.progressPercent.textContent = "100%";
        el.progressBytes.textContent = info.filename || "Dosya oluşturuldu";
        el.progressSpeed.textContent = formatBytes(info.filesize);

        const fileUrl = `/api/file/${jobId}`;
        el.saveAgainLink.href = fileUrl;
        el.saveAgainLink.download = info.filename || "";
        el.saveAgainText.textContent = info.filesize
          ? `Tekrar İndir (${formatBytes(info.filesize)})`
          : "Dosyayı Tekrar İndir";
        el.doneActions.hidden = false;

        triggerBrowserDownload(fileUrl, info.filename);
      } else if (info.status === "error") {
        closeStream();
        el.progressPanel.hidden = true;
        el.controlsPanel.hidden = false;
        showError(info.error || "İndirme sırasında bir hata oluştu.");
      }
    };

    es.onerror = () => {
      const finished = !el.doneActions.hidden;
      closeStream();
      if (!finished) {
        el.progressPanel.hidden = true;
        el.controlsPanel.hidden = false;
        showError("Sunucuyla ilerleme bağlantısı kesildi. Lütfen tekrar deneyin.");
      }
    };
  }

  // Events
  el.urlInput.addEventListener("input", updatePlatformUI);

  el.clearBtn.addEventListener("click", () => {
    el.urlInput.value = "";
    updatePlatformUI();
    clearError();
    el.urlInput.focus();
  });

  el.pasteBtn.addEventListener("click", async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text) {
        el.urlInput.value = text.trim();
        updatePlatformUI();
        clearError();
        if (detectPlatform(text.trim())) {
          analyzeUrl(text.trim());
        }
      }
    } catch {
      el.urlInput.focus();
      showError("Pano izni verilemedi. Bağlantıyı Ctrl+V (veya ⌘V) ile yapıştırabilirsiniz.");
    }
  });

  el.form.addEventListener("submit", (e) => {
    e.preventDefault();
    analyzeUrl(el.urlInput.value);
  });

  el.errorClose.addEventListener("click", clearError);

  el.modeBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      const newMode = btn.dataset.mode;
      if (newMode === state.mode) return;
      state.mode = newMode;
      state.selectedQuality = newMode === "video" ? "best" : (state.media?.audio_options?.[0]?.id || "m4a-best");
      el.modeBtns.forEach((b) => {
        const active = b === btn;
        b.classList.toggle("active", active);
        b.setAttribute("aria-selected", active ? "true" : "false");
      });
      renderQualityOptions();
    });
  });

  el.containerBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      state.container = btn.dataset.container;
      el.containerBtns.forEach((b) => {
        const active = b === btn;
        b.classList.toggle("active", active);
        b.setAttribute("aria-checked", active ? "true" : "false");
      });
      renderQualityOptions();
    });
  });

  el.compatCheckbox.addEventListener("change", () => {
    state.compatH264 = el.compatCheckbox.checked;
  });

  el.downloadBtn.addEventListener("click", startDownload);

  el.backToOptionsBtn.addEventListener("click", () => {
    closeStream();
    el.progressPanel.hidden = true;
    el.controlsPanel.hidden = false;
  });

  el.newLinkBtn.addEventListener("click", () => {
    closeStream();
    state.media = null;
    el.urlInput.value = "";
    updatePlatformUI();
    clearError();
    el.resultCard.hidden = true;
    el.capabilities.hidden = false;
    el.urlInput.focus();
  });

  el.clearHistoryBtn.addEventListener("click", () => {
    localStorage.removeItem(HISTORY_KEY);
    renderHistory();
  });

  function handleIncomingShare() {
    const params = new URLSearchParams(window.location.search);
    const raw = params.get("url") || params.get("text") || "";
    if (!raw) return;
    const match = raw.match(/https?:\/\/[^\s]+/i);
    const sharedUrl = match ? match[0].trim() : raw.trim();
    if (sharedUrl) {
      window.history.replaceState({}, document.title, window.location.pathname);
      el.urlInput.value = sharedUrl;
      updatePlatformUI();
      if (detectPlatform(sharedUrl)) {
        analyzeUrl(sharedUrl);
      }
    }
  }

  function applyMobileHints() {
    const isIOS =
      /iPad|iPhone|iPod/.test(navigator.userAgent) ||
      (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    if (isIOS) {
      const note = document.querySelector(".compat-note");
      if (note) {
        note.textContent = "iPhone/iPad Fotoğraflar uygulamasına sorunsuz kaydetmek için önerilir";
      }
    }
  }

  function registerServiceWorker() {
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => {
        // Ignore registration errors on non-HTTPS LAN origins.
      });
    }
  }

  // Init
  updatePlatformUI();
  renderHistory();
  applyMobileHints();
  checkHealth();
  handleIncomingShare();
  registerServiceWorker();
})();
