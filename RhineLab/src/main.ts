import { InspectionOverlay } from "./inspection-overlay";
import { DocumentDecryption } from "./document-decryption";
import "./document-decryption.css";
import "./decryption.css";
import { escapeHtml } from "./html";
import { normalizeQuality, qualityPresets, type QualityPreset, type RenderQuality } from "./render-quality";
import { qualityMarkup, syncQualityUI } from "./quality-settings";
import "@kitlangton/rolling-number/styles.css";
import "./style.css";
import "./quality-settings.css";
import { createRollingNumber, createRollingText } from "@kitlangton/rolling-number";
import { ArchiveScene } from "./scene";
import { ModelViewer } from "./model-viewer";
import { ContentTransition, SurfaceTransition } from "./ui-transitions";
import { BootSequence } from "./boot";
import { wrap, type ArchiveNavigation } from "./archive-loop";
import {
  records,
  categories,
  archiveColumns,
  columnFiles,
  fileLocation,
  loadMediaLibrary,
  libraryInfo,
  fmtDate,
  fmtDuration,
  fmtBytes,
  pad3,
} from "./data";
import { TerminalAudio } from "./audio";
import { SpectrumVisualizer } from "./visualizer";
import { audioSettingsMarkup } from "./audio-settings";

const $ = <T extends HTMLElement = HTMLElement>(selector: string) =>
  document.querySelector<T>(selector)!;
import { logo, brandHeading } from "./brand";

try {
  await loadMediaLibrary();
} catch (error) {
  const viewport = document.getElementById("viewport");
  if (viewport) {
    viewport.innerHTML = `<div class="v3-error"><p>// CONNECTION / 本地媒资库</p><h1>MEDIA LIBRARY OFFLINE</h1><p>无法读取本地媒体库。确认服务正在运行，然后刷新页面。</p><a href="/">返回列表版</a></div>`;
  }
  throw error;
}
if (!records.length) {
  const viewport = document.getElementById("viewport");
  if (viewport) {
    viewport.innerHTML = `<div class="v3-error"><p>// EMPTY LIBRARY / 本地媒资库</p><h1>NO MEDIA FILES</h1><p>媒体库里还没有一级文件夹。放入图像或音乐后重新扫描。</p><a href="/">返回列表版</a></div>`;
  }
  throw new Error("empty media library");
}

$("#stage").innerHTML = `
  <div id="three-scene" class="three-scene"></div>
  <div class="scene-atmosphere archive-atmosphere"></div>
  <div id="boot-background" class="boot-background"><svg viewBox="0 0 1920 1080" preserveAspectRatio="none"><g fill="none" stroke="#fff" stroke-width="3"><path d="M-210 705C-45 705 182 704 247 567C337 377 99 306 4 435S27 680 169 631C309 584 227 314 279 111S568-113 568-113"/><path d="M1560-80C1374 114 1671 168 1601 323S1371 367 1431 480S1692 666 1559 787S1329 886 1498 1130"/><circle cx="1450" cy="648" r="346"/><circle cx="1450" cy="648" r="348"/></g></svg></div>
  <header class="brand">${brandHeading}</header>
  <nav class="system-nav" aria-label="媒体导航">
    <button data-action="search"><span class="nav-glyph">⌕</span> MEDIA INDEX <span class="key">/</span></button>
    <button data-action="saved" aria-label="查看收藏媒体" title="收藏媒体">＋ SAVED <span id="saved-count">00</span></button>
    <button data-action="theme" aria-label="切换夜间模式" title="夜间模式"><span class="nav-glyph">◐</span> <span id="theme-label">DAY</span></button>
    <button data-action="settings" aria-label="系统设置" title="系统设置"><span class="settings-glyph">◷</span></button>
  </nav>
  <button id="skip" class="skip" data-action="skip">ENTER SYSTEM <span>↗</span></button>
  <section id="boot" class="boot" aria-label="系统启动">
    <div class="access-text">ACCESS</div>
    <div class="boot-logo">${logo}</div>
    <div class="auth-status"><span>▪</span> <span id="auth-message"></span><i></i></div>
    <div class="scan"><svg viewBox="0 0 1920 1080" aria-hidden="true"><g fill="none" stroke="#080a08" stroke-width="2" stroke-linecap="round"><path/><path stroke="#fff"/><path/><path/><path/><path/><circle class="orbit-dot" r="8" fill="#ed821b" stroke="none"/><circle class="orbit-dot" r="8" fill="#ed821b" stroke="none"/><circle class="scan-core" cx="960" cy="540" r="5" fill="#080a08" stroke="none"/></g></svg><span>PERMISSION AUTHORIZED</span></div>
    <div class="welcome"><div class="welcome-panel"></div><div class="welcome-heading">WELCOME TO</div><div class="welcome-company"><strong>RHINE LAB</strong><strong class="welcome-highlight" aria-hidden="true">RHINE LAB</strong></div><div class="welcome-database">MUSIC ARCHIVE</div><div class="welcome-logo">${logo}</div></div>
  </section>
  <div id="cinema-caption" class="cinema-caption"></div>
  <svg id="inspection-marks" viewBox="0 0 1920 1080" aria-hidden="true"><path id="inspection-lines"/><g id="inspection-corners"></g><circle id="inspection-point" r="1.8"/></svg>
  <div id="inspection-text" aria-hidden="true">ACCESS LEVEL:<strong>LOCAL NETWORK ONLY</strong></div>
  <section id="archive-ui" class="archive-ui" aria-label="媒体选择">
    <div class="archive-callout"><div class="eyebrow">LOCAL MEDIA ARCHIVE <span>／</span> <span id="archive-category">全部档案</span></div><button class="file-title" data-action="open">MEDIA No. <span id="selected-id"><span id="selected-code">001</span></span><span class="file-open">↗</span></button><div class="callout-rule"><i></i></div><div class="file-summary"><span id="selected-title">本地媒资库</span><span id="selected-clearance">MEDIA FILE</span></div><button class="read-file" data-action="open">OPEN MEDIA <span>→</span></button></div>
    <div id="hover-label" class="hover-label" hidden>No.<span id="hover-code">001</span> / <span id="hover-title"></span></div>
    <div class="archive-counter"><span class="tiny-label">ARCHIVE / SELECT</span><div><span id="selected-number">01</span><i>/</i><span class="count-total">12</span></div></div>
    <div class="archive-navigation"><button data-action="prev" aria-label="上一个媒体">↑</button><div id="file-ticks" class="file-ticks"></div><button data-action="next" aria-label="下一个媒体">↓</button></div>
    <div class="column-navigation"><button data-action="column-prev" aria-label="上一列">←</button><div><span id="column-number">COLUMN <span id="column-index">03</span> / <span id="column-total">05</span></span><strong id="column-name">全部档案</strong></div><button data-action="column-next" aria-label="下一列">→</button></div>
    <div class="archive-hint"><kbd>←</kbd> <kbd>→</kbd> 切换列 <span>／</span> <kbd>↑</kbd> <kbd>↓</kbd> 前后媒体 <span>／</span> <kbd>ENTER</kbd> 打开</div>
  </section>
  <section id="detail-ui" class="detail-ui" aria-label="媒体内容" hidden>
    <button class="back-button" data-action="back">← <span>返回专辑架</span><small>ESC</small></button>
    <div class="album-zone">
      <div class="album-zone-head"><span id="object-id">No.001</span><span id="album-zone-kind">ALBUM / 001</span></div>
      <div id="album-card" class="album-card"><i class="card-screw tl"></i><i class="card-screw tr"></i><i class="card-screw bl"></i><i class="card-screw br"></i><div id="album-card-inner" class="album-card-inner"></div></div>
      <div class="album-zone-foot">
        <button class="viewer-open" data-action="model-viewer">360° 查看档案模型 <span>↗</span></button>
        <a class="viewer-open list-link" href="/">LIST VIEW <span>↗</span></a>
        <span class="album-zone-stats" id="album-zone-stats">LOCAL COLLECTION</span>
      </div>
    </div>
    <article id="detail-content" class="detail-content"></article>
  </section>
  <div class="powered">POWERED BY <b>RHINE LAB</b><i></i></div>
  <footer class="system-footer"><span><i class="status-light"></i> SESSION AUTHORIZED</span><span>LOCAL SESSION <i>／</i> <span id="clock">00:00:00</span></span><button data-action="replay" title="重播启动流程">REINITIALIZE ↗</button></footer>
  <div id="video-stage" class="video-stage" hidden>
    <div class="video-window" id="video-window">
      <header class="video-head"><span id="video-title">VIDEO</span><button type="button" data-action="close-video">CLOSE <span>×</span></button></header>
      <div class="video-body"><video id="video-el" controls playsinline preload="metadata"></video></div>
    </div>
  </div>
  <div id="modal-root"></div><div id="toast" class="toast" role="status"></div>
  <div id="loading" class="loading"><div class="loading-mark">${logo}</div><span>CONNECTING TO LOCAL MEDIA ARCHIVE</span><i></i></div>
`;

const mobileFolders = [...new Map(records.map((r) => [r.media.collectionId, r.media])).values()]
  .map((media) => {
    const count = records.filter((r) => r.media.collectionId === media.collectionId).length;
    return `<a href="/folder/${encodeURIComponent(media.collectionId)}"><b>${escapeHtml(media.collectionName)}</b><span>${String(count).padStart(2, "0")} ITEMS ↗</span></a>`;
  })
  .join("");
const gate = document.createElement("div");
gate.className = "mobile-gate";
gate.innerHTML = `
  <p>// RHINE LAB / MUSIC ARCHIVE</p>
  <h1>请在横屏或桌面上打开三维档案终端</h1>
  <p class="mobile-gate-desc">三维阵列按 1920 × 1080 构图。手机上可以先用列表版浏览全部文件夹，或仍然打开终端并旋转屏幕。</p>
  <nav class="mobile-gate-folders" aria-label="全部文件夹">${mobileFolders}</nav>
  <div class="mobile-gate-actions">
    <a href="/">使用列表版</a>
    <button type="button" id="force-terminal">仍然打开终端</button>
  </div>`;
document.getElementById("viewport")!.append(gate);
const syncMobileGate = () => {
  const needsGate = innerWidth < 700 || (innerWidth < 900 && innerHeight > innerWidth);
  document.body.classList.toggle("v3-mobile", needsGate);
  if (!needsGate) document.body.classList.remove("force-terminal");
};
syncMobileGate();
window.addEventListener("resize", syncMobileGate);
gate.querySelector("#force-terminal")?.addEventListener("click", () => {
  document.body.classList.add("force-terminal");
});

$("#boot-background").insertAdjacentHTML(
  "beforeend",
  '<div class="boot-white"></div>',
);
const bootSequence = new BootSequence($("#stage"));

type Mode = "boot" | "archive" | "detail";
let mode: Mode = "boot",
  selected = Math.max(0, records.findIndex((r) => r.lane === Math.min(2, archiveColumns.length - 1))),
  bootStart = 0,
  lastStep = "",
  ready = false;
let modal: "search" | "saved" | "settings" | null = null,
  searchQuery = "",
  filter = "全部档案";
let activeTab = "overview";
let detailAudio: HTMLAudioElement | null = null;
let detailLyricLines: { time: number; text: string }[] = [];
let detailLyricIndex = -1;
let detailLyricToken = 0;
let detailLyricFound = false;
let videoOpen = false;
function posterUrl(id: string, frame: "cover" | "mid" | "tail", width = 1200) {
  return `/api/poster/${encodeURIComponent(id)}?frame=${frame}&w=${width}`;
}
function mediaFrameUrls(id: string) {
  return {
    cover: posterUrl(id, "cover", 1200),
    mid: posterUrl(id, "mid", 1200),
    tail: posterUrl(id, "tail", 1200),
  };
}
const reviewParams = new URLSearchParams(location.search);
let frozenTime =
  reviewParams.get("freeze") === "1"
    ? Number(reviewParams.get("time") ?? 0)
    : null;
if (reviewParams.get("review") === "1") {
  $("#stage").dataset.review = "true";
  window.addEventListener("message", (event) => {
    if (
      event.origin !== location.origin ||
      event.source !== window.parent ||
      event.data?.type !== "rhine-review-frame"
    )
      return;
    const t = Number(event.data.time);
    if (!Number.isFinite(t) || t < 0 || t >= 35) return;
    frozenTime = t;
    if (ready && mode !== "boot") setMode("boot");
  });
}
let toastTimer: ReturnType<typeof setTimeout>;
let previousFocus: HTMLElement | null = null;
const detailTransition = new SurfaceTransition($("#detail-ui"), undefined, 180, 180);
const tabTransition = new ContentTransition();
let modalTransition: SurfaceTransition | undefined;
let modalClosing = false;
let modalSiblings: { node: HTMLElement; inert: boolean }[] = [];
let pendingDetailFocus = false;
let bookmarkFeedback: Animation | undefined;
function readLocal<T>(key: string, fallback: T): T {
  try {
    return JSON.parse(localStorage.getItem(key) ?? "null") ?? fallback;
  } catch {
    return fallback;
  }
}
const saved = new Set<string>(readLocal<string[]>("rhine-saved", []));
const storedPrefs = readLocal<Partial<{ sound: boolean; music: boolean; soundVolume: number; musicVolume: number; reduced: boolean; quality: boolean; night: boolean; visualizer: boolean; rendering: RenderQuality }>>("rhine-settings", {});
const prefs = {
  sound: true,
  music: storedPrefs.music ?? false,
  soundVolume: .55,
  musicVolume: .5,
  reduced: matchMedia("(prefers-reduced-motion: reduce)").matches,
  quality: true,
  night: false,
  visualizer: true,
  vizStyle: "bars" as "bars" | "wave",
  vizSens: 1,
  ...storedPrefs,
  rendering: storedPrefs.rendering ? normalizeQuality(storedPrefs.rendering, storedPrefs.quality !== false) : { ...qualityPresets.performance },
};
const notesMap = new Map<string, { text: string; updatedAt: string }>();
const folderNotesMap = new Map<string, { text: string; updatedAt: string; name?: string }>();
async function loadNotes() {
  try {
    const res = await fetch("/api/notes", { cache: "no-store" });
    if (!res.ok) return;
    const data = await res.json();
    notesMap.clear();
    folderNotesMap.clear();
    Object.entries(data.notes || {}).forEach(([id, note]) => {
      notesMap.set(id, note as { text: string; updatedAt: string });
    });
    Object.entries(data.folders || {}).forEach(([id, note]) => {
      folderNotesMap.set(id, note as { text: string; updatedAt: string; name?: string });
    });
  } catch {}
}
function applyTheme() {
  const theme = prefs.night ? "night" : "light";
  document.documentElement.dataset.theme = theme;
  document.body.dataset.theme = theme;
  $("#stage").dataset.theme = theme;
  document.documentElement.style.colorScheme = prefs.night ? "dark" : "light";
  const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  if (meta) meta.content = prefs.night ? "#16181b" : "#e8e5e1";
  $("#theme-label").textContent = prefs.night ? "NIGHT" : "DAY";
  scene?.setTheme?.(prefs.night);
}
void loadNotes();
const rollingMotion = {
  duration: 460,
  motionBlur: true,
  animated: !prefs.reduced,
};
const numberOptions = {
  ...rollingMotion,
  locales: "en-US",
  format: { minimumIntegerDigits: 2, useGrouping: false },
};
const fileCounter = createRollingNumber($("#selected-number"), {
  ...numberOptions,
  value: 1,
});
const columnCounter = createRollingNumber($("#column-index"), {
  ...numberOptions,
  value: 3,
});
const codeOptions = {
  ...numberOptions,
  format: { minimumIntegerDigits: 3, useGrouping: false },
  value: 1,
};
const textOptions = {
  ...rollingMotion,
  transition: "direct" as const,
  stagger: "none" as const,
};
const selectionTitle = createRollingText($("#selected-title"), {
  ...textOptions,
  text: $("#selected-title").textContent ?? "",
});
const columnTitle = createRollingText($("#column-name"), {
  ...textOptions,
  text: $("#column-name").textContent ?? "",
});
const hoverTitle = createRollingText($("#hover-title"), { ...textOptions, text: "" });
const categoryTitle = createRollingText($("#archive-category"), {
  ...textOptions,
  text: $("#archive-category").textContent ?? "",
});
const clearanceTitle = createRollingText($("#selected-clearance"), {
  ...textOptions,
  text: $("#selected-clearance").textContent ?? "",
});
const rollingTitles = [selectionTitle, columnTitle, hoverTitle, categoryTitle, clearanceTitle];
const selectedCode = createRollingNumber($("#selected-code"), codeOptions);
const hoverCode = createRollingNumber($("#hover-code"), codeOptions);
const audio = new TerminalAudio();
const spectrum = new SpectrumVisualizer();
audio.configure(prefs);
let audioPreview = false, audioPreviewRequest = 0;
let scene: ArchiveScene;
let viewer: ModelViewer | undefined;
const accessLog: { id: string; time: string }[] = [];
const columnMemory = archiveColumns.map((_, lane) => columnFiles(lane)[0]);
function recordAccess() {
  accessLog.unshift({
    id: records[selected].id,
    time: new Date().toLocaleTimeString("en-GB"),
  });
}
function saveAudioPrefs() {
  try {
    localStorage.setItem("rhine-settings", JSON.stringify(prefs));
  } catch {}
  audio.configure(prefs);
}
function savePrefs() {
  saveAudioPrefs();
  if (prefs.reduced) {
    rollingTitles.forEach(title => title.finish());
    detailTransition.finish();
    modalTransition?.finish();
    tabTransition.cancel();
    bookmarkFeedback?.cancel();
  }
  scene?.setReduced(prefs.reduced);
  scene?.setQuality(prefs.rendering);
  viewer?.setQuality(prefs.rendering);
  syncQualityUI(prefs.rendering);
  updateQualitySummary();
  fileCounter.update({ animated: !prefs.reduced && mode === "archive" });
  rollingTitles.forEach(title => title.update({ animated: !prefs.reduced && mode === "archive" }));
  columnCounter.update({ animated: !prefs.reduced && mode === "archive" });
  selectedCode.update({ animated: !prefs.reduced && mode === "archive" });
  hoverCode.update({ animated: !prefs.reduced && mode === "archive" });
  $("#stage").classList.toggle("reduce-motion", prefs.reduced);
}
function fit() {
  const scale = Math.min(innerWidth / 1920, innerHeight / 1080);
  $("#stage").style.transform = `translate(-50%, -50%) scale(${scale})`;
  $("#viewport").style.setProperty("--scale", String(scale));
  scene?.resize();
  viewer?.resize();
  updateQualitySummary();
}
window.addEventListener("resize", fit);
fit();
$("#file-ticks").innerHTML = columnFiles(fileLocation(selected).lane)
  .map(
    (index) => `<button data-select="${index}"></button>`,
  )
  .join("");
let fileTicks = [...$("#file-ticks").querySelectorAll<HTMLButtonElement>("button")];

function setMode(next: Mode) {
  const previousMode = mode;
  if (next !== "detail" && videoOpen) closeVideo();
  if (next !== "detail" && detailAudio) {
    detailAudio.pause();
  }
  rollingTitles.forEach(title => title.update({ animated: !prefs.reduced && next === "archive" }));
  if (next !== "archive") {
    rollingTitles.forEach(title => title.finish());
    hoverCode.finish();
    $("#hover-label").hidden = true;
  }
  if (next === "detail" && mode !== "detail") recordAccess();
  mode = next;
  audio.setScene(next);
  if (next !== "boot" && audioPreview) {
    audioPreview = false;
    audioPreviewRequest++;
    audio.configure(prefs);
  }
  $("#stage").dataset.mode = next;
  $("#boot").inert = next !== "boot";
  $("#boot").setAttribute("aria-hidden", String(next !== "boot"));
  $("#archive-ui").inert = next !== "archive" || Boolean(modal);
  $("#archive-ui").setAttribute("aria-hidden", String(next !== "archive"));
  $(".system-nav").inert = next === "boot" || Boolean(modal);
  $(".system-footer").inert = next === "boot" || Boolean(modal);
  if (next === "detail") {
    if (previousMode !== "detail") detailTransition.show(prefs.reduced);
  } else if (previousMode === "detail" || (next === "boot" && !$("#detail-ui").hidden)) {
    pendingDetailFocus = false;
    tabTransition.cancel();
    detailTransition.hide(prefs.reduced || next === "boot");
    if (!modal && next === "archive") $(".read-file").focus({ preventScroll: true });
  }
  $("#detail-ui").inert = next !== "detail" || Boolean(modal);
  scene?.setMode(next === "boot" ? "hidden" : next);
  if (next !== "boot") {
    bootSequence.reset();
    $(".file-title").firstChild!.textContent = "MEDIA No. ";
    $("#stage").dataset.boot = "done";
    $("#cinema-caption").textContent = "";
  }
  if (next === "detail" && previousMode !== "detail") {
    renderDetail();
    pendingDetailFocus = true;
  }
}
function select(index: number, navigation?: ArchiveNavigation) {
  if (!records.length) return;
  if (index < 0 || index >= records.length) return;
  selected = index;
  columnMemory[fileLocation(selected).lane] = selected;
  if (mode === "detail") setMode("archive");
  activeTab = "overview";
  scene?.select(selected, navigation);
  updateSelection(navigation);
  const columnMove = navigation && "axis" in navigation && navigation.axis === "lane";
  audio.play(columnMove ? "column" : "tick", columnMove ? navigation.direction * .45 : 0);
}
function stepFile(direction: number) {
  const files = columnFiles(fileLocation(selected).lane);
  if (!files.length) return;
  if (files.length < 2) return;
  select(
    files[(files.indexOf(selected) + direction + files.length) % files.length],
    { axis: "row", direction },
  );
}
function stepColumn(direction: number) {
  const lane = fileLocation(selected).lane;
  const next = wrap(lane + direction, archiveColumns.length);
  select(columnMemory[next], { axis: "lane", direction });
}
function updateSelection(navigation?: ArchiveNavigation) {
  const r = records[selected];
  const { lane } = fileLocation(selected);
  const files = columnFiles(lane);
  selectionTitle.update({ text: r.title, animated: !prefs.reduced && mode === "archive" });
  clearanceTitle.update({ text: r.clearance, animated: !prefs.reduced && mode === "archive" });
  categoryTitle.update({ text: r.category, animated: !prefs.reduced && mode === "archive" });
  const direction =
    navigation && "axis" in navigation
      ? navigation.direction > 0
        ? "up"
        : "down"
      : "auto";
  selectedCode.update({
    value: r.code,
    animated: !prefs.reduced && mode === "archive",
    direction,
  });
  fileCounter.update({
    value: files.indexOf(selected) + 1,
    animated: !prefs.reduced && mode === "archive",
    direction:
      navigation && "axis" in navigation && navigation.axis === "row"
        ? direction
        : "auto",
  });
  $(".count-total").textContent = String(files.length).padStart(2, "0");
  columnCounter.update({
    value: lane + 1,
    animated: !prefs.reduced && mode === "archive",
    direction:
      navigation && "axis" in navigation && navigation.axis === "lane"
        ? direction
        : "auto",
  });
  columnTitle.update({ text: archiveColumns[lane], animated: !prefs.reduced && mode === "archive" });
  const columnTotal = document.getElementById("column-total");
  if (columnTotal) columnTotal.textContent = String(archiveColumns.length).padStart(2, "0");
  $<HTMLButtonElement>('[data-action="column-prev"]').disabled = false;
  $<HTMLButtonElement>('[data-action="column-next"]').disabled = false;
  if (fileTicks.length !== files.length) {
    $("#file-ticks").innerHTML = files.map(() => "<button></button>").join("");
    fileTicks = [...$("#file-ticks").querySelectorAll<HTMLButtonElement>("button")];
  }
  fileTicks.forEach((button, slot) => {
    const index = files[slot];
    const record = index === undefined ? undefined : records[index];
    if (!record) {
      button.hidden = true;
      return;
    }
    button.hidden = false;
    button.dataset.select = String(index);
    button.setAttribute("aria-label", `选择媒体 No.${record.code} ${record.title}`);
    button.title = `No.${String(record.code).padStart(3, "0")} · ${record.title}`;
    button.classList.toggle("selected", index === selected);
    button.setAttribute("aria-pressed", String(index === selected));
  });
  $("#saved-count").textContent = String(saved.size).padStart(2, "0");
}
function replayBoot(forcePreview = false) {
  if (!ready) return;
  closeModal(() => replayBootAfterModal(forcePreview));
}
function replayBootAfterModal(forcePreview: boolean) {
  bootStart = performance.now() / 1000 - 1.76;
  frozenTime = null;
  lastStep = "";
  setMode(prefs.reduced && !forcePreview ? "archive" : "boot");
  audio.restartBoot();
  scene.select(0);
  selected = 0;
  updateSelection();
  if (!forcePreview) audio.play("ui-tick");
}
function openFile() {
  if (!ready) return;
  closeModal(() => {
    setMode("detail");
    audio.play("open");
  });
}
function toggleSaved() {
  const id = records[selected].id;
  if (saved.has(id)) saved.delete(id);
  else saved.add(id);
  try {
    localStorage.setItem("rhine-saved", JSON.stringify([...saved]));
  } catch {}
  $("#saved-count").textContent = String(saved.size).padStart(2, "0");
  const button = $<HTMLButtonElement>('[data-action="bookmark"]');
  const added = saved.has(id);
  button.firstChild!.textContent = added ? "− REMOVE FROM SAVED" : "＋ SAVE MEDIA";
  button.querySelector("span")!.textContent = added ? "已收藏" : "收藏媒体";
  button.setAttribute("aria-pressed", String(added));
  bookmarkFeedback?.cancel();
  if (!prefs.reduced) bookmarkFeedback = button.animate(
    [{ backgroundColor: "#67634c" }, { backgroundColor: "#252820" }],
    { duration: 220, easing: "ease-out" },
  );
  audio.play("confirm");
  notify(saved.has(id) ? "媒体已加入收藏" : "已取消收藏");
}
function siblingTracks(m: (typeof records)[number]["media"]) {
  return records
    .map((record, index) => ({ record, index }))
    .filter(({ record }) => record.media.kind === "audio" && record.media.collectionId === m.collectionId);
}
function renderAlbumCard() {
  const r = records[selected];
  const m = r.media;
  const image = m.kind === "image";
  const video = m.kind === "video";
  const inner = $("#album-card-inner");
  $("#album-card").classList.toggle("is-image", image);
  $("#album-card").classList.toggle("is-video", video);
  if (video) {
    const frames = mediaFrameUrls(m.id);
    inner.innerHTML = `<figure class="card-photo"><img src="${frames.cover}" alt="${escapeHtml(m.name)}" loading="lazy" onerror="this.remove()" /><figcaption class="card-label-vertical">${escapeHtml(m.collectionName)}</figcaption><button type="button" class="card-play" data-action="play-video"><span>▶</span> 播放视频 <i>PLAY ↗</i></button></figure>`;
  } else if (image) {
    inner.innerHTML = `<figure class="card-photo"><img src="/api/thumb/${encodeURIComponent(m.id)}?w=1200" alt="${escapeHtml(m.name)}" loading="lazy" /><figcaption class="card-label-vertical">${escapeHtml(m.collectionName)}</figcaption></figure>`;
  } else if (m.art) {
    inner.innerHTML = `<figure class="card-photo"><img src="${m.art}" alt="${escapeHtml(m.album || m.name)}" loading="lazy" /><figcaption class="card-label-vertical">${escapeHtml(m.artist || m.collectionName)}</figcaption></figure>`;
  } else {
    inner.innerHTML = `<figure class="card-placeholder"><div class="card-cd"><span>待上架 / NO ART</span></div><figcaption class="card-label-vertical">${escapeHtml(m.artist || m.collectionName)}</figcaption><span class="card-placeholder-title">${escapeHtml(m.album || m.collectionName)}<small>${escapeHtml(m.artist || "未标注作者")}</small></span></figure>`;
  }
}
function renderDetail() {
  tabTransition.cancel();
  if (detailAudio) {
    detailAudio.pause();
    detailAudio = null;
  }
  detailLyricLines = [];
  detailLyricIndex = -1;
  detailLyricFound = false;
  spectrum.detach();
  const token = ++detailLyricToken;
  const r = records[selected];
  const m = r.media;
  const image = m.kind === "image";
  const video = m.kind === "video";
  const mediaUrl = `/media/${encodeURIComponent(m.id)}`;
  $("#object-id").textContent = `No.${pad3(r.code)}`;
  $("#album-zone-kind").textContent = `${image ? "IMAGE" : video ? "VIDEO" : "ALBUM"} / ${pad3(r.code)}`;
  $("#album-zone-stats").textContent = `LOCAL COLLECTION · ${libraryInfo.counts.collections} FOLDERS · ${libraryInfo.counts.items} ITEMS`;
  renderAlbumCard();
  const tracks = image ? [] : siblingTracks(m);
  const metaAudio = `
    <div><dt>RELEASE / 发行年份</dt><dd>${m.year ? escapeHtml(String(m.year)) : "—"}</dd></div>
    <div><dt>ARTIST / 歌手</dt><dd>${escapeHtml(m.artist || "未标注作者")}</dd></div>
    <div><dt>GENRE / 归档</dt><dd>${escapeHtml(r.category)}</dd></div>
    <div><dt>VOLUMES / 曲目</dt><dd>${tracks.length} 首 · 1 FOLDER</dd></div>
    <div><dt>FORMAT / 文件格式</dt><dd>${escapeHtml(m.ext.toUpperCase())}</dd></div>
    <div><dt>RESOLUTION / 大小</dt><dd>${escapeHtml(fmtBytes(m.size))}${m.hasLyrics ? " · LRC 可用" : ""}</dd></div>
    <div><dt>ALBUM / 专辑</dt><dd>${escapeHtml(m.album || "未标注专辑")}</dd></div>
    <div><dt>DURATION / 时长</dt><dd>${escapeHtml(fmtDuration(m.duration))}</dd></div>`;
  const metaVideo = `
    <div><dt>FORMAT / 格式</dt><dd>${escapeHtml(m.ext.replace(".", "").toUpperCase())}${m.codec ? " · " + escapeHtml(m.codec) : ""}</dd></div>
    <div><dt>DIMENSIONS / 尺寸</dt><dd>${escapeHtml(m.width && m.height ? `${m.width} × ${m.height}` : "尺寸未知")}</dd></div>
    <div><dt>SIZE / 大小</dt><dd>${escapeHtml(fmtBytes(m.size))}</dd></div>
    <div><dt>DURATION / 时长</dt><dd>${escapeHtml(fmtDuration(m.duration))}</dd></div>
    <div><dt>TIME / 归档时间</dt><dd>${escapeHtml(r.date)}</dd></div>
    <div><dt>FOLDER / 文件夹</dt><dd>${escapeHtml(r.category)}</dd></div>
    <div><dt>NOTE / 笔记</dt><dd>${notesMap.has(r.id) ? "已记录" : "—"}</dd></div>`;
  const metaImage = `
    <div><dt>FORMAT / 文件格式</dt><dd>${escapeHtml(m.ext.toUpperCase())}</dd></div>
    <div><dt>DIMENSIONS / 尺寸</dt><dd>${escapeHtml(m.width && m.height ? `${m.width} × ${m.height}` : "尺寸未知")}</dd></div>
    <div><dt>SIZE / 文件大小</dt><dd>${escapeHtml(fmtBytes(m.size))}</dd></div>
    <div><dt>TIME / 归档时间</dt><dd>${escapeHtml(r.date)}</dd></div>
    <div><dt>FOLDER / 文件夹</dt><dd>${escapeHtml(r.category)}</dd></div>
    <div><dt>NOTE / 笔记</dt><dd>${notesMap.has(r.id) ? "已记录" : "—"}</dd></div>`;
  const tabs = video
    ? `<button id="tab-info" class="active" role="tab" aria-controls="tab-panel" aria-selected="true" data-tab="info">01 <span>信息</span></button>
       <button id="tab-notes" role="tab" aria-controls="tab-panel" aria-selected="false" data-tab="notes">02 <span>笔记</span></button>
       <button id="tab-history" role="tab" aria-controls="tab-panel" aria-selected="false" data-tab="history">03 <span>访问日志</span></button>`
    : image
    ? `<button id="tab-overview" class="active" role="tab" aria-controls="tab-panel" aria-selected="true" data-tab="overview">01 <span>图像信息</span></button>
       <button id="tab-notes" role="tab" aria-controls="tab-panel" aria-selected="false" data-tab="notes">02 <span>笔记</span></button>
       <button id="tab-history" role="tab" aria-controls="tab-panel" aria-selected="false" data-tab="history">03 <span>访问日志</span></button>`
    : `<button id="tab-overview" class="active" role="tab" aria-controls="tab-panel" aria-selected="true" data-tab="overview">01 <span>歌单</span></button>
       <button id="tab-intro" role="tab" aria-controls="tab-panel" aria-selected="false" data-tab="intro">02 <span>专辑介绍</span></button>
       <button id="tab-lyrics" role="tab" aria-controls="tab-panel" aria-selected="false" data-tab="lyrics">03 <span>歌词</span></button>
       <button id="tab-notes" role="tab" aria-controls="tab-panel" aria-selected="false" data-tab="notes">04 <span>笔记</span></button>
       <button id="tab-history" role="tab" aria-controls="tab-panel" aria-selected="false" data-tab="history">05 <span>访问日志</span></button>`;
  $("#detail-content").innerHTML = `
  <div class="detail-kicker"><span>${image ? "IMAGE" : video ? "VIDEO" : "ALBUM"} ${pad3(r.code)}</span><span>${escapeHtml(r.category)}</span></div>
  <h2>${escapeHtml(image ? r.title : m.album || r.title)}</h2>
  <div class="detail-title-cn">${escapeHtml(image || video ? m.fileName : m.artist || r.title)}<span>${image ? escapeHtml(r.date) : video ? `${escapeHtml(fmtDuration(m.duration))} · ${escapeHtml(m.width && m.height ? `${m.width} × ${m.height}` : "尺寸未知")}` : escapeHtml(r.title)}</span></div>
  <div class="detail-rule"></div>
  <dl class="metadata">${video ? metaVideo : image ? metaImage : metaAudio}</dl>
  ${
    video
      ? `<div class="detail-player is-video"><button type="button" class="dp-play" data-action="play-video" aria-label="播放视频"><svg viewBox="0 0 24 24"><path d="M7 4v16l13-8z"/></svg></button><span class="video-bar-title">${escapeHtml(m.name)} <i>· ${escapeHtml(fmtDuration(m.duration))}</i></span><span class="video-bar-hint">点击播放</span></div>`
      : image
      ? ""
      : `<div class="detail-viz-wrap" ${prefs.visualizer ? "" : "hidden"}><div class="detail-viz-head"><span class="panel-label">SPECTRUM / 频谱</span><span class="detail-viz-state" id="viz-state">LIVE</span></div><canvas id="detail-viz" class="detail-viz" aria-hidden="true"></canvas></div>
        <div class="detail-player">
          <button type="button" id="dp-play" class="dp-play" aria-label="播放"><svg class="dp-icon-play" viewBox="0 0 24 24"><path d="M7 4v16l13-8z"/></svg><svg class="dp-icon-pause" viewBox="0 0 24 24"><path d="M6 4h4v16H6zM14 4h4v16h-4z"/></svg></button>
          <time id="dp-cur">0:00</time>
          <input id="dp-seek" type="range" min="0" max="1000" step="1" value="0" aria-label="播放进度" />
          <time id="dp-dur">${escapeHtml(fmtDuration(m.duration))}</time>
          <audio id="detail-audio" preload="metadata" src="${mediaUrl}"></audio>
        </div>`
  }
  <div class="detail-tabs" role="tablist">${tabs}<i class="tab-indicator" aria-hidden="true"></i></div>
  <div id="tab-panel" class="tab-panel" role="tabpanel"></div>
  <div class="detail-actions">
    ${video ? `<button class="solid-button play-solid" data-action="play-video">▶ 播放视频<span>PLAY</span></button>` : ""}
    <button class="solid-button" data-action="bookmark">${saved.has(r.id) ? "− REMOVE FROM SAVED" : "＋ SAVE MEDIA"}<span>${saved.has(r.id) ? "已收藏" : "收藏媒体"}</span></button>
    <a class="export-button" href="${mediaUrl}" target="_blank" rel="noopener" aria-label="打开原文件">OPEN FILE <span>↗</span></a>
    <a class="export-button" href="/folder/${encodeURIComponent(m.collectionId)}" aria-label="在列表中打开文件夹">FOLDER <span>↗</span></a>
  </div>
  <div class="detail-footnote"><span>${image ? "LOCAL IMAGE" : video ? "LOCAL VIDEO" : "LOCAL AUDIO"}${notesMap.has(r.id) ? " · 含笔记" : ""}${folderNotesMap.has(m.collectionId) ? " · 文件夹有笔记" : ""}</span><span>${pad3(r.code)} / ${pad3(records.length)}</span></div>`;
  $("#detail-content").setAttribute("tabindex", "-1");
  $("#detail-content").scrollTop = 0;
  $('[data-action="bookmark"]').setAttribute("aria-pressed", String(saved.has(r.id)));
  documentDecryption.reset($("#detail-content"), true);
  activeTab = video ? "info" : "overview";
  if (!image && !video) {
    const audioEl = document.getElementById("detail-audio") as HTMLAudioElement | null;
    detailAudio = audioEl;
    wireDetailPlayer(audioEl);
    void loadDetailLyrics(r, token);
  }
  setTab(video ? "info" : "overview", false);
}
function wireDetailPlayer(audioEl: HTMLAudioElement | null) {
  if (!audioEl) return;
  const canvas = document.getElementById("detail-viz") as HTMLCanvasElement | null;
  if (canvas) {
    spectrum.attach(audioEl);
    spectrum.style = prefs.vizStyle;
    spectrum.sensitivity = prefs.vizSens;
    spectrum.setCanvas(canvas, prefs.visualizer);
  }
  const play = document.getElementById("dp-play") as HTMLButtonElement | null;
  const seek = document.getElementById("dp-seek") as HTMLInputElement | null;
  const cur = document.getElementById("dp-cur");
  const dur = document.getElementById("dp-dur");
  const fmt = (v: number) => {
    if (!Number.isFinite(v)) return "0:00";
    const s = Math.max(0, Math.floor(v));
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
  };
  const syncPlayIcon = () => play?.classList.toggle("playing", !audioEl.paused);
  play?.addEventListener("click", () => {
    if (audioEl.paused) void audioEl.play().catch(() => {});
    else audioEl.pause();
  });
  audioEl.addEventListener("play", () => {
    syncPlayIcon();
    if (prefs.visualizer) {
      spectrum.resume();
      spectrum.start();
    }
  });
  audioEl.addEventListener("pause", () => {
    syncPlayIcon();
    spectrum.stop();
  });
  audioEl.addEventListener("timeupdate", () => {
    if (cur) cur.textContent = fmt(audioEl.currentTime);
    if (seek && Number.isFinite(audioEl.duration) && audioEl.duration > 0) {
      seek.value = String(Math.round((audioEl.currentTime / audioEl.duration) * 1000));
    }
    syncDetailLyrics(audioEl.currentTime);
  });
  audioEl.addEventListener("durationchange", () => {
    if (dur) dur.textContent = fmt(audioEl.duration);
  });
  seek?.addEventListener("input", () => {
    if (Number.isFinite(audioEl.duration) && audioEl.duration > 0) {
      audioEl.currentTime = (Number(seek.value) / 1000) * audioEl.duration;
    }
  });
}
function openVideo() {
  const r = records[selected];
  const m = r.media;
  if (m.kind !== "video" || videoOpen) return;
  videoOpen = true;
  $("#video-stage").hidden = false;
  $("#stage").classList.add("video-open");
  scene.straighten();
  const videoEl = $("#video-el") as HTMLVideoElement;
  videoEl.src = `/media/${encodeURIComponent(m.id)}`;
  videoEl.currentTime = 0;
  $("#video-title").textContent = m.name;
  const frames = mediaFrameUrls(m.id);
  (["cover", "mid", "tail"] as const).forEach((frame) => {
    const img = document.querySelector<HTMLImageElement>(`[data-vframe="${frame}"]`);
    if (img) img.src = frames[frame];
  });
  const win = $("#video-window");
  win.style.width = "1180px";
  win.style.height = "780px";
  const stageEl = $("#video-stage");
  if (prefs.reduced) stageEl.classList.add("open");
  else requestAnimationFrame(() => stageEl.classList.add("open"));
  void videoEl.play().catch(() => {});
  audio.play("page-open");
}
function closeVideo() {
  if (!videoOpen) return;
  const videoEl = $("#video-el") as HTMLVideoElement;
  videoEl.pause();
  const stageEl = $("#video-stage");
  const finish = () => {
    videoOpen = false;
    stageEl.hidden = true;
    stageEl.classList.remove("open");
    $("#stage").classList.remove("video-open");
    videoEl.removeAttribute("src");
    videoEl.load();
    audio.play("page-close");
  };
  stageEl.classList.remove("open");
  window.setTimeout(finish, prefs.reduced ? 0 : 340);
}
function switchTrack(index: number) {
  if (index === selected || !records[index]) return;
  selected = index;
  columnMemory[fileLocation(selected).lane] = selected;
  scene?.select(selected);
  updateSelection();
  renderDetail();
  audio.play("tick");
  void detailAudio?.play().catch(() => {});
}
function folderNoteBlock() {
  const r = records[selected];
  const note = folderNotesMap.get(r.media.collectionId);
  if (!note?.text) return "";
  return `<div class="folder-note-block"><div class="panel-label">FOLDER NOTE / 文件夹笔记 · ${escapeHtml(r.media.collectionName)}</div><p>${escapeHtml(note.text)}</p></div>`;
}
function mediaOverview() {
  const r = records[selected];
  const m = r.media;
  if (m.kind === "image") {
    return `<div class="panel-label">IMAGE INFO / 图像信息</div><ol class="research-notes">${r.findings.map((f, i) => `<li><span>${String(i + 1).padStart(2, "0")}</span>${escapeHtml(f)}</li>`).join("")}</ol><p>${escapeHtml(r.abstract)}</p>${folderNoteBlock()}`;
  }
  const tracks = siblingTracks(m);
  return `<div class="panel-label">TRACKS / 歌单 · ${tracks.length} 首 · 点击切换播放</div><ol class="track-list">${tracks
    .map(
      ({ record, index }, i) =>
        `<li><button type="button" class="track-row${index === selected ? " active" : ""}" data-track="${index}"><span class="track-no">${String(i + 1).padStart(2, "0")}</span><span class="track-name">${escapeHtml(record.title)}<small>${escapeHtml(record.media.artist || "未标注作者")}</small></span><span class="track-ext">${escapeHtml(record.media.ext.toUpperCase())}</span><span class="track-dur">${escapeHtml(fmtDuration(record.media.duration))}</span></button></li>`,
    )
    .join("")}</ol>`;
}
function mediaInfo() {
  const r = records[selected];
  return `<div class="panel-label">VIDEO INFO / 文件信息</div><ol class="research-notes">${r.findings.map((f, i) => `<li><span>${String(i + 1).padStart(2, "0")}</span>${escapeHtml(f)}</li>`).join("")}</ol><p>${escapeHtml(r.abstract)}</p>${folderNoteBlock()}`;
}
function mediaIntro() {
  const r = records[selected];
  return `<div class="panel-label">ALBUM INTRO / 专辑介绍</div><p>${escapeHtml(r.abstract)}</p><ol class="research-notes">${r.findings.map((f, i) => `<li><span>${String(i + 1).padStart(2, "0")}</span>${escapeHtml(f)}</li>`).join("")}</ol>${folderNoteBlock()}`;
}
function mediaHistory() {
  const r = records[selected];
  const rows = accessLog
    .filter((entry) => entry.id === r.id)
    .slice(0, 6)
    .map((entry) => `<div class="log-row"><span>${entry.time}</span><span>LOCAL SESSION</span><b>READ AUTHORIZED</b></div>`)
    .join("");
  return `<div class="panel-label">ACCESS LOG / 本次访问</div>${rows || '<p class="log-note">本次会话还没有读取记录。</p>'}<p class="log-note">本次会话已通过身份验证。媒体内容以当前终端可访问范围展示。</p>`;
}
function mediaNotes() {
  const r = records[selected];
  const note = notesMap.get(r.id);
  const stamp = note?.updatedAt ? new Date(note.updatedAt) : null;
  const stampText = stamp && !Number.isNaN(stamp.getTime()) ? stamp.toLocaleString("zh-CN", { hour12: false }) : "";
  return `<div class="panel-label">NOTES / 笔记 · 同步到本机服务</div>
    <textarea id="note-editor" class="note-editor" rows="5" placeholder="给这个媒体写点笔记，比如来源、听感、要整理的标签…">${escapeHtml(note?.text || "")}</textarea>
    <div class="note-foot"><span id="note-state">${stampText ? `上次保存 ${escapeHtml(stampText)}` : "还没有笔记"}</span><button type="button" class="note-save" data-action="save-note">保存笔记</button></div>`;
}
let noteSaveTimer: ReturnType<typeof setTimeout>;
async function saveNote() {
  const editor = document.getElementById("note-editor") as HTMLTextAreaElement | null;
  if (!editor) return;
  const r = records[selected];
  const text = editor.value.trim();
  const state = document.getElementById("note-state");
  try {
    const res = await fetch(`/api/notes/${encodeURIComponent(r.id)}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text }),
    });
    if (!res.ok) throw new Error(String(res.status));
    const data = await res.json();
    if (text) notesMap.set(r.id, { text, updatedAt: data.updatedAt || new Date().toISOString() });
    else notesMap.delete(r.id);
    if (state) state.textContent = text ? "已保存 · " + new Date().toLocaleTimeString("zh-CN", { hour12: false }) : "已清空";
    notify(text ? "笔记已保存" : "笔记已清空");
  } catch {
    if (state) state.textContent = "保存失败，请稍后重试";
    notify("笔记保存失败");
  }
}
function parseLrc(raw: string) {
  const lines: { time: number; text: string }[] = [];
  let offset = 0;
  String(raw)
    .split(/\r?\n/)
    .forEach((original) => {
      const line = original.trim();
      if (!line) return;
      const meta = line.match(/^\[(ti|ar|al|by|offset):(.*?)\]$/i);
      if (meta) {
        if (meta[1].toLowerCase() === "offset") {
          const value = Number(meta[2]);
          if (Number.isFinite(value)) offset = value / 1000;
        }
        return;
      }
      const stamps = [...line.matchAll(/\[(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\]/g)];
      if (!stamps.length) return;
      const text = line.replace(/\[[^\]]*\]/g, "").trim();
      if (!text) return;
      for (const stamp of stamps) {
        const frac = stamp[3] ? Number(`0.${stamp[3].padEnd(3, "0").slice(0, 3)}`) : 0;
        lines.push({ time: Number(stamp[1]) * 60 + Number(stamp[2]) + frac + offset, text });
      }
    });
  return lines.sort((a, b) => a.time - b.time);
}
async function loadDetailLyrics(r: (typeof records)[number], token: number) {
  try {
    const response = await fetch(`/api/lyrics/${encodeURIComponent(r.id)}`, { cache: "no-store" });
    if (!response.ok) throw new Error("lyrics");
    const data = await response.json();
    if (token !== detailLyricToken) return;
    detailLyricFound = Boolean(data.found && data.raw);
    detailLyricLines = data.raw ? parseLrc(data.raw) : [];
    if (activeTab === "lyrics") renderLyricsPanel();
  } catch {
    if (token !== detailLyricToken) return;
    detailLyricFound = false;
    detailLyricLines = [];
    if (activeTab === "lyrics") renderLyricsPanel();
  }
}
function renderLyricsPanel() {
  const r = records[selected];
  if (!detailLyricFound || !detailLyricLines.length) {
    const base = r.media.fileName.replace(/\.[^.]+$/, "");
    $("#tab-panel").innerHTML = `<div class="panel-label">LYRICS / 歌词</div><div class="empty-results"><span>∅</span><strong>未找到同名歌词</strong><p>把 <code>${escapeHtml(base)}.lrc</code> 放在音乐文件同一目录，下一次打开就会显示。</p></div>`;
    return;
  }
  $("#tab-panel").innerHTML = `<div class="panel-label">LYRICS / 歌词 · 点击一行跳转</div><div class="detail-lyrics">${detailLyricLines.map((line, index) => `<button type="button" class="detail-lyric-line" data-lyric-index="${index}" data-lyric-time="${line.time}">${escapeHtml(line.text)}</button>`).join("")}</div>`;
  syncDetailLyrics(detailAudio?.currentTime || 0, true);
  const lines = $("#tab-panel").querySelectorAll<HTMLButtonElement>(".detail-lyric-line");
  lines.forEach((line) => {
    line.addEventListener("click", () => {
      if (!detailAudio) return;
      detailAudio.currentTime = Number(line.dataset.lyricTime || 0);
      void detailAudio.play().catch(() => {});
    });
  });
}
function syncDetailLyrics(time: number, force = false) {
  if (!detailLyricLines.length) return;
  let index = -1;
  for (let i = 0; i < detailLyricLines.length; i++) {
    if (detailLyricLines[i].time <= time + 0.12) index = i;
    else break;
  }
  if (!force && index === detailLyricIndex) return;
  detailLyricIndex = index;
  const panel = document.getElementById("tab-panel");
  if (!panel) return;
  panel.querySelectorAll<HTMLElement>(".detail-lyric-line").forEach((line, i) => {
    line.classList.toggle("active", i === index);
  });
  const active = panel.querySelector<HTMLElement>(".detail-lyric-line.active");
  const lyricsBox = active?.closest<HTMLElement>(".detail-lyrics");
  if (active && lyricsBox) {
    const activeTop = active.getBoundingClientRect().top - lyricsBox.getBoundingClientRect().top + lyricsBox.scrollTop;
    lyricsBox.scrollTo({
      top: Math.max(0, activeTop - lyricsBox.clientHeight * 0.38),
      behavior: prefs.reduced ? "auto" : "smooth",
    });
  }
}
function setTab(tab: string, sound = true) {
  if (sound && tab === activeTab) return;
  const r = records[selected];
  if ((tab === "lyrics" || tab === "intro") && r.media.kind !== "audio") tab = "overview";
  activeTab = tab;
  document.querySelectorAll("[data-tab]").forEach((b) => {
    const active = (b as HTMLElement).dataset.tab === tab;
    b.classList.toggle("active", active);
    b.setAttribute("aria-selected", String(active));
    b.setAttribute("tabindex", active ? "0" : "-1");
  });
  const tabButton = document.querySelector<HTMLButtonElement>(`[data-tab="${tab}"]`);
  const indicator = $(".tab-indicator");
  if (tabButton && indicator) {
    indicator.style.transition = sound ? "" : "none";
    indicator.style.transform = `translateX(${tabButton.offsetLeft}px) scaleX(${tabButton.offsetWidth})`;
    $("#tab-panel").setAttribute("aria-labelledby", tabButton.id);
  }
  $("#tab-panel").innerHTML =
    tab === "overview"
      ? mediaOverview()
      : tab === "info"
          ? mediaInfo()
          : tab === "intro"
            ? mediaIntro()
            : tab === "notes"
              ? mediaNotes()
              : tab === "history"
                ? mediaHistory()
                : "";
  if (tab === "lyrics") renderLyricsPanel();
  $("#tab-panel").scrollTop = 0;
  if (tab === "notes") {
    const editor = document.getElementById("note-editor") as HTMLTextAreaElement | null;
    editor?.addEventListener("input", () => {
      clearTimeout(noteSaveTimer);
      noteSaveTimer = setTimeout(() => void saveNote(), 1200);
    });
  }
  documentDecryption.refresh();
  // Keep the tab body inside the scrollable detail column when the column is taller than the stage.
  if (tab === "lyrics" || tab === "notes" || tab === "history" || tab === "info") {
    const content = document.querySelector<HTMLElement>(".detail-content");
    const tabs = document.querySelector<HTMLElement>(".detail-tabs");
    if (content && tabs) {
      const delta = tabs.getBoundingClientRect().top - content.getBoundingClientRect().top;
      const target = Math.max(0, content.scrollTop + delta - 18);
      if (Math.abs(content.scrollTop - target) > 8)
        content.scrollTo({ top: target, behavior: prefs.reduced ? "auto" : "smooth" });
    }
  }
  if (sound) {
    tabTransition.reveal($("#tab-panel"), prefs.reduced);
    audio.play("ui-tick");
  }
}
function notify(message: string) {
  clearTimeout(toastTimer);
  $("#toast").textContent = message;
  $("#toast").classList.add("visible");
  toastTimer = setTimeout(() => $("#toast").classList.remove("visible"), 2600);
}

function openModal(kind: NonNullable<typeof modal>) {
  if (!ready) return;
  if (!modal) {
    previousFocus = document.activeElement as HTMLElement;
    modalSiblings = [...$("#stage").children]
      .filter((node): node is HTMLElement => node instanceof HTMLElement && node.id !== "modal-root")
      .map((node) => ({ node, inert: node.inert }));
    modalSiblings.forEach(({ node }) => (node.inert = true));
  }
  modalClosing = false;
  modal = kind;
  searchQuery = "";
  filter = "全部档案";
  audio.play("page-open");
  renderModal();
}
function closeModal(afterClose?: () => void) {
  if (!modal) {
    afterClose?.();
    return;
  }
  if (modalClosing) return;
  modalClosing = true;
  audio.play("page-close");
  modalTransition!.hide(prefs.reduced, () => {
    modal = null;
    modalClosing = false;
    $("#modal-root").replaceChildren();
    modalTransition = undefined;
    modalSiblings.forEach(({ node, inert }) => (node.inert = inert));
    modalSiblings = [];
    $("#archive-ui").inert = mode !== "archive";
    $("#detail-ui").inert = mode !== "detail";
    previousFocus?.focus({ preventScroll: true });
    afterClose?.();
  });
}
function renderModal() {
  if (!modal) return;
  modalTransition?.dispose();
  $("#modal-root").innerHTML =
    `<div class="modal-backdrop"><section class="terminal-modal ${modal === "settings" ? "settings-modal" : ""}" role="dialog" aria-modal="true" aria-label="${modal === "settings" ? "系统设置" : modal === "saved" ? "收藏媒体" : "媒体检索"}"><div class="modal-top"><span>RHINE LAB / ${modal === "settings" ? "SYSTEM PREFERENCES" : "ARCHIVE DIRECTORY"}</span><button data-action="close-modal" aria-label="关闭窗口">CLOSE <span>×</span></button></div>${modal === "settings" ? settingsMarkup() : `<h2>${modal === "saved" ? "SAVED MEDIA" : "MEDIA INDEX"}<small>${modal === "saved" ? "收藏媒体" : "本地媒体检索"}</small></h2><div class="search-field"><span>⌕</span><input id="archive-search" type="search" autocomplete="off" placeholder="输入文件名、曲名、作者或文件夹" aria-label="检索媒体"/><span class="key">ESC</span></div><div class="category-filters">${categories.map((c, i) => `<button data-filter="${escapeHtml(c)}" class="${i === 0 ? "active" : ""}">${escapeHtml(c)}</button>`).join("")}</div><div class="result-header"><span>ITEM / 媒体</span><span>FOLDER / 文件夹</span><span>ACCESS</span></div><div id="search-results" class="search-results"></div><div class="modal-bottom"><span id="result-count"></span><span>LOCAL MEDIA ARCHIVE <i>●</i> CONNECTED</span></div>`}</section></div>`;
  const backdrop = $(".modal-backdrop");
  backdrop.hidden = true;
  modalTransition = new SurfaceTransition(backdrop, $(".terminal-modal"));
  modalTransition.show(prefs.reduced);
  if (modal === "settings") updateQualitySummary();
  if (modal !== "settings") {
    renderResults();
    requestAnimationFrame(() => {
      if (backdrop.isConnected && !modalClosing) $("#archive-search").focus();
    });
  } else
    requestAnimationFrame(() => {
      if (backdrop.isConnected && !modalClosing) $('[data-action="close-modal"]').focus();
    });
  $("#modal-root")
    .querySelector(".modal-backdrop")
    ?.addEventListener("click", (e) => {
      if (e.target === e.currentTarget) closeModal();
    });
}
function renderResults() {
  const query = searchQuery.toLowerCase();
  const results = records
    .map((r, i) => ({ r, i }))
    .filter(
      ({ r }) =>
        (modal !== "saved" || saved.has(r.id)) &&
        (filter === "全部档案" || r.category === filter) &&
        `${r.code} ${r.title} ${r.category} ${r.department} ${r.media.fileName} ${r.media.artist || ""} ${r.media.album || ""}`
          .toLowerCase()
          .includes(query),
    );
  $("#search-results").innerHTML = results.length
    ? results
        .map(
          ({ r, i }) =>
            `<button class="result-row" data-result="${i}"><span class="result-name"><b>${pad3(r.code)}</b><span>${escapeHtml(r.title)}<small>${escapeHtml(r.category)} / ${escapeHtml(r.media.fileName)}</small></span>${saved.has(r.id) ? "<i>＋</i>" : ""}</span><span>${escapeHtml(r.department)}</span><span>OPEN <i>↗</i></span></button>`,
        )
        .join("")
    : `<div class="empty-results"><span>∅</span><strong>${modal === "saved" && !searchQuery ? "尚无收藏媒体" : "没有匹配的媒体"}</strong><p>${modal === "saved" && !searchQuery ? "打开媒体后，选择 SAVE MEDIA 将其保存在此处。" : "尝试其他文件名、曲名、作者，或切换文件夹。"}</p><button data-action="reset-search">${modal === "saved" ? "查看全部媒体 →" : "重置检索 →"}</button></div>`;
  $("#result-count").textContent =
    `${String(results.length).padStart(2, "0")} ITEMS FOUND`;
}
function updateQualitySummary() {
  const summary = document.querySelector("#quality-summary");
  if (!summary || !scene) return;
  const canvas = scene.renderer.domElement;
  const metrics = JSON.parse(canvas.parentElement?.dataset.renderQuality ?? "{}");
  summary.textContent = `实际渲染 ${canvas.width} × ${canvas.height} · ${prefs.rendering.antialias === "smaa" ? "SMAA" : "原始抗锯齿"} · 纹理 ${metrics.anisotropy ?? 1}×${metrics.limited ? " · 已达到缓冲上限" : ""}`;
}
function settingsMarkup() {
  return `<h2>SYSTEM SETTINGS<small>终端偏好设置</small></h2><p class="settings-intro">LOCAL SESSION <span>·</span> SESSION AUTHORIZED</p><div class="settings-list">${audioSettingsMarkup(prefs)}<label><div><strong>AUDIO VISUALIZER</strong><span>音频详情页显示实时频谱，可随时关闭</span></div><input type="checkbox" data-pref="visualizer" ${prefs.visualizer ? "checked" : ""}/><i class="toggle"></i></label>
        <div class="setting-row"><div><strong>SPECTRUM STYLE</strong><span>柱条或示波器波形</span></div><div class="seg"><button type="button" data-vizmode="bars" class="${prefs.vizStyle === "bars" ? "active" : ""}">柱条</button><button type="button" data-vizmode="wave" class="${prefs.vizStyle === "wave" ? "active" : ""}">波形</button></div></div>
        <label><div><strong>SENSITIVITY</strong><span>频谱灵敏度 ${prefs.vizSens.toFixed(1)}×</span></div><input type="range" min="0.4" max="2.4" step="0.1" value="${prefs.vizSens}" data-vizsens /><i></i></label><label><div><strong>REDUCED MOTION</strong><span>减少镜头移动和过渡动效</span></div><input type="checkbox" data-pref="reduced" ${prefs.reduced ? "checked" : ""}/><i class="toggle"></i></label></div>${qualityMarkup(prefs.rendering)}<div class="settings-shortcuts"><span>KEYBOARD CONTROLS</span><p><kbd>←</kbd><kbd>→</kbd> 切列 <kbd>↑</kbd><kbd>↓</kbd> 选档 <kbd>ENTER</kbd> 打开 <kbd>/</kbd> 检索 <kbd>ESC</kbd> 返回</p></div><div class="settings-bottom"><button data-action="fullscreen">FULLSCREEN <span>↗</span></button><button data-action="restart">REINITIALIZE SYSTEM <span>↻</span></button></div><div class="modal-bottom"><span>ARCHIVE OS / 3.0 · 使用 MiSans 字体（小米） <a href="/rhinelab/fonts/MiSans-license.pdf" target="_blank" rel="noopener">字体许可</a></span><span>POWERED BY RHINE LAB</span></div>`;
}

document.addEventListener("input", (e) => {
  const slider = e.target as HTMLInputElement;
  if (slider.dataset.quality) {
    const output = document.querySelector<HTMLOutputElement>(`[data-quality-output="${slider.dataset.quality}"]`);
    if (output) output.value = `${slider.value}%`;
  }
  const volume = e.target as HTMLInputElement;
  if (volume.dataset.volume === "musicVolume" || volume.dataset.volume === "soundVolume") {
    prefs[volume.dataset.volume] = Number(volume.value) / 100;
    volume.closest("label")?.querySelector("output")?.replaceChildren(`${volume.value}%`);
    saveAudioPrefs();
  }
  if ((e.target as HTMLElement).id === "archive-search") {
    searchQuery = (e.target as HTMLInputElement).value;
    renderResults();
  }
});
document.addEventListener("change", (e) => {
  const el = e.target as HTMLInputElement;
  if (el.id === "quality-preset" && Object.hasOwn(qualityPresets, el.value)) {
    prefs.rendering = { ...qualityPresets[el.value as QualityPreset] };
    savePrefs();
  } else if (el.dataset.quality) {
    const key = el.dataset.quality as keyof RenderQuality;
    prefs.rendering = normalizeQuality({ ...prefs.rendering, [key]: key === "antialias" ? el.value : Number(el.value) });
    savePrefs();
  }
  if (el.dataset.pref) {
    const key = el.dataset.pref;
    if (key === "sound" || key === "music" || key === "reduced" || key === "quality" || key === "visualizer") prefs[key] = el.checked;
    if (key === "visualizer") {
      const canvas = document.getElementById("detail-viz") as HTMLCanvasElement | null;
      const wrap = canvas?.closest(".detail-viz-wrap") as HTMLElement | null;
      if (wrap) wrap.hidden = !el.checked;
      if (canvas) spectrum.setCanvas(canvas, el.checked);
    }
    if (key === "sound" || key === "music") saveAudioPrefs(); else savePrefs();
    audio.play("confirm");
  }
});
document.addEventListener("click", (e) => {
  const modeBtn = (e.target as Element).closest<HTMLElement>("[data-vizmode]");
  if (modeBtn) {
    prefs.vizStyle = modeBtn.dataset.vizmode === "wave" ? "wave" : "bars";
    spectrum.style = prefs.vizStyle;
    document.querySelectorAll("[data-vizmode]").forEach((b) => b.classList.toggle("active", b === modeBtn));
    const canvas = document.getElementById("detail-viz") as HTMLCanvasElement | null;
    if (canvas && prefs.visualizer) {
      spectrum.setCanvas(canvas, true);
      spectrum.start();
    }
    savePrefs();
    audio.play("confirm");
    return;
  }
});
document.addEventListener("input", (e) => {
  const el = e.target as HTMLInputElement;
  if (!el || el.dataset?.vizsens === undefined) return;
  prefs.vizSens = Math.max(0.4, Math.min(2.4, Number(el.value) || 1));
  spectrum.sensitivity = prefs.vizSens;
  const label = el.closest("label")?.querySelector("span");
  if (label) label.textContent = `频谱灵敏度 ${prefs.vizSens.toFixed(1)}×`;
  savePrefs();
});
document.addEventListener("click", (e) => {
  if (modalClosing) return;
  const el = (e.target as Element).closest<HTMLElement>("button");
  if (!el) return;
  if (el.dataset.select) {
    select(Number(el.dataset.select));
    return;
  }
  if (el.dataset.track) {
    switchTrack(Number(el.dataset.track));
    return;
  }
  if (el.dataset.result) {
    const index = Number(el.dataset.result);
    closeModal(() => {
      select(index);
      openFile();
    });
    return;
  }
  if (el.dataset.filter) {
    filter = el.dataset.filter;
    document
      .querySelectorAll("[data-filter]")
      .forEach((b) =>
        b.classList.toggle(
          "active",
          (b as HTMLElement).dataset.filter === filter,
        ),
      );
    renderResults();
    return;
  }
  if (el.dataset.tab) {
    setTab(el.dataset.tab);
    return;
  }
  const action = el.dataset.action;
  if (action === "sound-preview") audio.play("confirm");
  if (action === "skip") {
    setMode("archive");
    audio.play("confirm");
  }
  if (action === "prev") stepFile(-1);
  if (action === "next") stepFile(1);
  if (action === "column-prev") stepColumn(-1);
  if (action === "column-next") stepColumn(1);
  if (action === "open") openFile();
  if (action === "model-viewer" && mode === "detail") {
    viewer ??= new ModelViewer($("#stage"), () => { audio.setScene(mode); audio.play("page-close"); }, (sound) => audio.play(sound === "tick" ? "ui-tick" : sound));
    audio.setScene("viewer");
    viewer.setQuality(prefs.rendering);
    scene.finishDecryption();
    viewer.open(
      records[selected].id,
      records[selected].title,
      () => scene.createAssemblyModel(),
      prefs.reduced,
    );
    audio.play("page-open");
  }
  if (action === "back") {
    setMode("archive");
    audio.play("back");
  }
  if (action === "search" || action === "saved" || action === "settings")
    openModal(action);
  if (action === "close-modal") closeModal();
  if (action === "bookmark") toggleSaved();
  if (action === "play-video" && mode === "detail") openVideo();
  if (action === "close-video") closeVideo();
  if (action === "save-note") {
    clearTimeout(noteSaveTimer);
    void saveNote();
  }
  if (action === "theme") {
    prefs.night = !prefs.night;
    saveAudioPrefs();
    applyTheme();
    audio.play("confirm");
    notify(prefs.night ? "夜间模式已开启" : "已切换回日间模式");
  }
  if (action === "reset-search") {
    modal = "search";
    searchQuery = "";
    filter = "全部档案";
    renderModal();
  }
  if (action === "replay" || action === "restart") {
    replayBoot();
  }
  if (action === "fullscreen") {
    if (document.fullscreenElement) void document.exitFullscreen();
    else
      void document.documentElement
        .requestFullscreen()
        .catch(() => notify("请使用浏览器的全屏快捷键 F11"));
  }
});
document.addEventListener("keydown", (e) => {
  if (viewer?.isOpen) return;
  if (videoOpen) {
    if (e.key === "Escape") closeVideo();
    return;
  }
  if (modalClosing) {
    e.preventDefault();
    return;
  }
  const typing = e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement;
  if (e.key === "Escape") {
    if (modal) closeModal();
    else if (mode === "detail" || (mode === "boot" && ready)) { const sound = mode === "detail" ? "back" : "ui-tick"; setMode("archive"); audio.play(sound); }
    return;
  }
  if (modal && e.key === "Tab") {
    const focusables = [
      ...$("#modal-root").querySelectorAll<HTMLElement>(
        'button,input:not(:disabled),select:not(:disabled),summary,[tabindex="0"]',
      ),
    ];
    const visible = focusables.filter(el => el.getClientRects().length > 0);
    const first = visible[0],
      last = visible.at(-1);
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last?.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first?.focus();
    }
    return;
  }
  if (typing || modal || !ready) return;
  if (
    (e.target as HTMLElement).dataset.tab &&
    ["ArrowLeft", "ArrowRight"].includes(e.key)
  ) {
    e.preventDefault();
    const tabs = [...document.querySelectorAll<HTMLElement>("[data-tab]")].map((b) => b.dataset.tab!);
    const current = Math.max(0, tabs.indexOf(activeTab));
    setTab(tabs[(current + (e.key === "ArrowRight" ? 1 : tabs.length - 1)) % tabs.length]);
    $<HTMLButtonElement>(`[data-tab="${activeTab}"]`).focus();
    return;
  }
  if (e.key === "/") {
    e.preventDefault();
    if (mode === "boot") setMode("archive");
    openModal("search");
  }
  if (e.key === "ArrowLeft" && mode !== "boot") {
    e.preventDefault();
    stepColumn(-1);
  }
  if (e.key === "ArrowRight" && mode !== "boot") {
    e.preventDefault();
    stepColumn(1);
  }
  if (["ArrowUp", "ArrowDown"].includes(e.key) && mode !== "boot") {
    e.preventDefault();
    stepFile(e.key === "ArrowUp" ? -1 : 1);
  }
  if (
    e.key === "Enter" &&
    (document.activeElement === document.body ||
      document.activeElement?.id === "detail-content" ||
      ["prev", "next", "column-prev", "column-next"].includes(
        (document.activeElement as HTMLElement)?.dataset.action ?? "",
      ) ||
      (document.activeElement as HTMLElement)?.dataset.select)
  ) {
    e.preventDefault();
    if (mode === "boot") setMode("archive");
    else if (mode === "archive") openFile();
  }
});

const ease = (t: number) => {
  t = Math.max(0, Math.min(1, t));
  return t * t * (3 - 2 * t);
};
function bootFrame(t: number) {
  audio.updateBoot(t, frozenTime !== null);
  const motion = bootSequence.update(t);
  let step: string = motion.step;
  let caption =
    motion.step === "auth"
      ? t < 9.52
        ? "身份信息确认：LOCAL SESSION"
        : t < 11.84
          ? "请求已接收"
          : "开始处理"
      : motion.step === "scan"
        ? "权限验证通过"
        : motion.step === "welcome"
          ? "欢迎访问本地媒体档案"
          : "";
  if (t >= 22) {
    step = "array";
    caption = "选择媒体";
  }
  if (t >= 25.68) {
    step = "select";
    caption = "编号：No.001";
  }
  if (t >= 28.3) {
    step = "inspect";
    caption = t >= 29.3 ? "保密级别：商业区" : "编号：No.001";
  }
  if (step !== lastStep) {
    $("#stage").dataset.boot = step;
    lastStep = step;
  }
  $("#cinema-caption").textContent = caption;
  $(".file-title").firstChild!.textContent =
    step === "array"
      ? "SELECTING FILES...".slice(0, Math.max(0, Math.floor((t - 21.94) * 18)))
      : "MEDIA No. ";
  $("#stage").style.setProperty(
    "--entry-opacity",
    String(ease((t - 21.9) / 0.13)),
  );
  $(".callout-rule").style.transform = `scaleX(${ease((t - 22.08) / 0.9)})`;
  const reveal = ease((t - 22) / 0.4),
    lift = ease((t - 26) / 1.8),
    zoom = 0.55 * ease((t - 27.3) / 1.65) + 0.45 * ease((t - 29.0) / 5.0);
  if (t >= 35) {
    setMode("detail");
    return undefined;
  }
  return { reveal, lift, zoom, time: t };
}

const inspectionOverlay = new InspectionOverlay();
const documentDecryption = new DocumentDecryption();

let lastTime = 0,
  frameCount = 0,
  frameStart = performance.now(),
  fps = 0;
function frame(ms: number) {
  const time = ms / 1000;
  const cinema =
    mode === "boot" && ready
      ? bootFrame(frozenTime ?? time - bootStart)
      : undefined;
  if (!viewer?.isOpen) scene?.update(time, cinema);
  viewer?.update(time);
  if (scene && mode === "detail") {
    documentDecryption.update(time, scene.decryptionFrame, prefs.reduced);
    $("#detail-content").style.opacity = String(scene.detailVisibility);
    $("#detail-content").style.transform =
      `translateY(${(1 - scene.detailVisibility) * 18}px)`;
    $("#detail-content").inert = scene.detailVisibility < 0.1;
    if (pendingDetailFocus && scene.detailVisibility >= 0.1 && !modal && !viewer?.isOpen) {
      $("#detail-content").focus({ preventScroll: true });
      pendingDetailFocus = false;
    }
  }
  $("#stage").style.setProperty("--detail-shade", String(mode === "boot" ? 0 : scene?.detailVisibility ?? 0));
  if (scene) inspectionOverlay.render(scene.decryptionFrame,
    (x, y) => scene.projectCard(x, y), Boolean(cinema));
  if (Math.floor(time) !== lastTime) {
    lastTime = Math.floor(time);
    $("#clock").textContent = new Date().toLocaleTimeString("en-GB");
  }
  frameCount++;
  if (ms - frameStart > 1000) {
    fps = (frameCount * 1000) / (ms - frameStart);
    frameStart = ms;
    frameCount = 0;
    $("#three-scene").dataset.fps = String(Math.round(fps));
    $("#three-scene").dataset.renderStats = JSON.stringify(scene?.getStats());
  }
  requestAnimationFrame(frame);
}
async function start() {
  try {
    scene = new ArchiveScene($("#three-scene"));
    await Promise.all([
      scene.load(),
      document.fonts.load("400 20px MiSans"),
      document.fonts.load("700 20px MiSans"),
    ]);
    scene.select(selected);
    scene.onSelect = (i, cell) => {
      if (mode === "boot" || !records[i]) return;
      select(i, cell ? { cell } : undefined);
    };
    scene.onHover = (i) => {
      const label = $("#hover-label");
      if (i === null) {
        label.hidden = true;
        hoverCode.finish();
        hoverTitle.finish();
        return;
      }
      const hoveredRecord = records[i];
      if (!hoveredRecord) {
        label.hidden = true;
        return;
      }
      const animated = !prefs.reduced && mode === "archive";
      hoverCode.update({
        value: hoveredRecord.code,
        animated: !label.hidden && animated,
      });
      hoverTitle.update({ text: hoveredRecord.title, animated: !label.hidden && animated });
      label.hidden = false;
      // Prepare the first visible value so the next hover can animate immediately.
      hoverCode.update({ animated });
      hoverTitle.update({ animated });
    };
    savePrefs();
    applyTheme();
    ready = true;
    bootStart = performance.now() / 1000;
    setMode("boot");
    select(selected);
    $("#loading").classList.add("loaded");
    setTimeout(() => $("#loading").remove(), 600);
    const params = new URLSearchParams(location.search);
    bootStart -= params.has("time") ? Number(params.get("time")) : 1.76;
    if (!params.has("time")) bootStart += 0.6;
    if (params.get("scene") === "archive") setMode("archive");
    else if (params.get("scene") === "detail") setMode("detail");
    else if (params.get("scene") === "boot" && params.has("time")) {
      // deterministic review mode keeps the full opening
    } else if (prefs.reduced && !params.has("time")) setMode("archive");
    // The opening plays in full; ENTER SYSTEM, ESC or REINITIALIZE interrupt it.
    requestAnimationFrame(frame);
  } catch (error) {
    console.error(error);
    $("#loading").innerHTML =
      '<div class="error-state"><strong>CONNECTION INTERRUPTED</strong><p>三维媒体资源未能载入。请确认浏览器已启用硬件加速，然后重新连接。</p><button onclick="location.reload()">RECONNECT →</button></div>';
  }
}
updateSelection();
void start();
// Deterministic review controls: the running application, never a video surrogate.
Object.assign(window, {
  rhine: {
    // The review button supplies a real user activation. Preferences stay local to this preview.
    playBootPreview: async (music = false) => {
      if (!ready || !navigator.userActivation.isActive) return false;
      const request = ++audioPreviewRequest;
      audioPreview = true;
      audio.configure({ ...prefs, sound: true, music });
      const unlocked = await audio.unlock();
      if (request !== audioPreviewRequest) return false;
      if (!unlocked) {
        audioPreview = false;
        audio.configure(prefs);
        return false;
      }
      replayBoot(true);
      return true;
    },
    seek: (t: number) => {
      setMode("boot");
      bootStart = performance.now() / 1000 - t;
      lastStep = "";
    },
    archive: () => setMode("archive"),
    detail: () => openFile(),
    select: (i: number) => select(i),
    stats: () => ({
      ...scene?.getStats(),
      fps: Math.round(fps),
      mode,
      ready,
      bootTime: mode === "boot" ? (frozenTime ?? performance.now() / 1000 - bootStart) + 5 : null,
      selected: records[selected].id,
      saved: [...saved],
      audio: audio.stats(),
    }),
  },
});
if (import.meta.hot) import.meta.hot.dispose(() => audio.dispose());
