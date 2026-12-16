export interface MediaItem {
  id: string;
  collectionId: string;
  collectionName: string;
  kind: "image" | "audio" | "video";
  rel: string;
  fileName: string;
  name: string;
  ext: string;
  size: number;
  time: string;
  mtime: string;
  width: number | null;
  height: number | null;
  duration: number | null;
  artist: string | null;
  album: string | null;
  year: number | null;
  hasArt: boolean;
  hasLyrics: boolean;
  codec?: string | null;
  thumb?: string | null;
  art?: string | null;
}

export interface ArchiveRecord {
  id: string;
  code: number;
  title: string;
  en: string;
  department: string;
  category: string;
  date: string;
  lead: string;
  clearance: string;
  abstract: string;
  findings: string[];
  source: string;
  media: MediaItem;
  lane: number;
  row: number;
}

export interface LibraryInfo {
  name: string;
  rootName: string;
  counts: { collections: number; images: number; tracks: number; items: number; bytes: number };
  scannedAt: string;
}

export let records: ArchiveRecord[] = [];
export let archiveColumns: string[] = [];
export let categories: string[] = ["全部档案"];
export let libraryInfo: LibraryInfo = {
  name: "EFMD",
  rootName: "library",
  counts: { collections: 0, images: 0, tracks: 0, items: 0, bytes: 0 },
  scannedAt: "",
};

const pad2 = (n: number) => String(n).padStart(2, "0");
const pad3 = (n: number) => String(n).padStart(3, "0");
const fmtDate = (value: string) => {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "—";
  return `${d.getFullYear()}.${pad2(d.getMonth() + 1)}.${pad2(d.getDate())}`;
};
const fmtDateTime = (value: string) => {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "—";
  return `${fmtDate(value)} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
};
const fmtDuration = (seconds: number | null) => {
  if (!seconds || !Number.isFinite(seconds)) return "—";
  const s = Math.round(seconds);
  return `${Math.floor(s / 60)}:${pad2(s % 60)}`;
};
const fmtBytes = (bytes: number) => {
  if (bytes < 1024) return `${bytes} B`;
  const units = ["KB", "MB", "GB", "TB"];
  let value = bytes / 1024;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${value >= 100 ? Math.round(value) : value.toFixed(1)} ${units[unit]}`;
};

function buildRecord(item: MediaItem, lane: number, row: number, code: number): ArchiveRecord {
  const image = item.kind === "image";
  const video = item.kind === "video";
  const dimensions = item.width && item.height ? `${item.width} × ${item.height}` : "尺寸未知";
  const kindCn = image ? "图像" : video ? "视频" : "音乐";
  const kindEn = image ? "IMAGE FILE" : video ? "VIDEO FILE" : "AUDIO TRACK";
  const time = fmtDateTime(item.time);
  const fields = [
    `位置 / ${item.collectionName} / ${item.fileName}`,
    `时间 / ${time}`,
    `大小 / ${fmtBytes(item.size)}`,
    image ? `尺寸 / ${dimensions}` : `时长 / ${fmtDuration(item.duration)}`,
  ];
  if (video) {
    fields.push(`尺寸 / ${dimensions}`);
    fields.push(`帧 / 封面 · 中间帧 · 尾帧`);
    fields.push(`格式 / ${item.ext.replace(".", "").toUpperCase()}${item.codec ? " · " + item.codec : ""}`);
  }
  if (!image && !video) {
    fields.push(`作者 / ${item.artist || "未标注作者"}`);
    fields.push(`专辑 / ${item.album || "未标注专辑"}`);
    fields.push(`歌词 / ${item.hasLyrics ? "同名 LRC 可用" : "未找到同名 LRC"}`);
  }
  return {
    id: item.id,
    code,
    title: item.name,
    en: `${kindEn} / ${fmtDate(item.time)}`,
    department: kindCn,
    category: item.collectionName,
    date: time,
    lead: image ? dimensions : video ? dimensions : item.artist || "未标注作者",
    clearance: kindEn,
    abstract: image
      ? `位于「${item.collectionName}」的图像文件，拍摄或归档时间为 ${time}。原图 ${dimensions}，文件 ${item.fileName}。`
      : video
        ? `位于「${item.collectionName}」的视频文件，归档时间为 ${time}。${dimensions}，时长 ${fmtDuration(item.duration)}，文件 ${item.fileName}。卡面收录封面、中间帧与尾帧三个取样帧。`
        : `位于「${item.collectionName}」的音乐文件，时间为 ${time}。${item.artist ? `作者 ${item.artist}，` : ""}${item.album ? `专辑《${item.album}》` : "未标注专辑"}，时长 ${fmtDuration(item.duration)}。`,
    findings: fields,
    source: `/media/${item.id}`,
    media: item,
    lane,
    row,
  };
}

export async function loadMediaLibrary() {
  const response = await fetch("/api/library", { cache: "no-store" });
  if (!response.ok) throw new Error(`媒体库读取失败 (${response.status})`);
  const payload = await response.json();
  const collections = Array.isArray(payload.collections) ? payload.collections : [];
  libraryInfo = {
    name: payload.name || "EFMD",
    rootName: payload.rootName || "library",
    counts: payload.counts || { collections: 0, images: 0, tracks: 0, items: 0, bytes: 0 },
    scannedAt: payload.scannedAt || "",
  };
  archiveColumns = collections.map((c: { name: string }) => c.name);
  categories = ["全部档案", ...archiveColumns];
  const details = await Promise.all(
    collections.map(async (collection: { id: string }) => {
      const res = await fetch(`/api/collections/${encodeURIComponent(collection.id)}`, { cache: "no-store" });
      if (!res.ok) throw new Error(`文件夹读取失败 (${res.status})`);
      return (await res.json()).collection;
    }),
  );
  const next: ArchiveRecord[] = [];
  let code = 1;
  details.forEach((collection, lane) => {
    collection.items.forEach((raw: MediaItem, row: number) => {
      next.push(
        buildRecord(
          {
            ...raw,
            collectionId: collection.id,
            collectionName: collection.name,
          },
          lane,
          row,
          code++,
        ),
      );
    });
  });
  records = next;
}

export function columnFiles(lane: number) {
  return records
    .map((record, index) => ({ record, index }))
    .filter(({ record }) => record.lane === lane)
    .map(({ index }) => index);
}

export function fileLocation(index: number) {
  const record = records[index];
  const lane = record?.lane ?? 0;
  const row = 12 + (record?.row ?? 0);
  return { lane, row, slot: lane * 32 + row };
}

export function fileAtSlot(slot: number) {
  const lane = Math.floor(slot / 32);
  const row = (slot % 32) - 12;
  const index = records.findIndex((record) => record.lane === lane && record.row === row);
  return index >= 0 ? index : 0;
}

export function recordCode(index: number) {
  return pad3(records[index]?.code ?? index + 1);
}

export { fmtDate, fmtDateTime, fmtDuration, fmtBytes, pad3 };
