import { PhotoExifData } from '../types/passport';

function readAscii(view: DataView, offset: number, length: number): string {
  let out = '';
  const end = Math.min(view.byteLength, offset + length);
  for (let i = offset; i < end; i++) {
    const code = view.getUint8(i);
    if (code === 0) break;
    if (code >= 32 && code <= 126) {
      out += String.fromCharCode(code);
    }
  }
  return out.trim();
}

function parseExifDateString(raw: string): { formatted: string; ageDays: number | null; withinSixMonths: boolean | null } {
  // Standard EXIF format: "YYYY:MM:DD HH:MM:SS"
  const match = raw.match(/^(\d{4}):(\d{2}):(\d{2})(?:\s+(\d{2}):(\d{2}):(\d{2}))?/);
  if (!match) {
    return { formatted: raw, ageDays: null, withinSixMonths: null };
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = Number(match[4] ?? 0);
  const minute = Number(match[5] ?? 0);

  if (year < 1990 || month < 1 || month > 12 || day < 1 || day > 31) {
    return { formatted: raw, ageDays: null, withinSixMonths: null };
  }

  const d = new Date(year, month - 1, day, hour, minute);
  if (Number.isNaN(d.getTime())) {
    return { formatted: raw, ageDays: null, withinSixMonths: null };
  }

  const mm = String(month).padStart(2, '0');
  const dd = String(day).padStart(2, '0');
  const hh = String(hour).padStart(2, '0');
  const min = String(minute).padStart(2, '0');
  const formatted = match[4] ? `${year}-${mm}-${dd} ${hh}:${min}` : `${year}-${mm}-${dd}`;

  const diffMs = Date.now() - d.getTime();
  const ageDays = Math.max(0, Math.floor(diffMs / (1000 * 60 * 60 * 24)));
  const withinSixMonths = diffMs >= -86400000 && ageDays <= 183;

  return { formatted, ageDays, withinSixMonths };
}

function orientationLabel(val: number): string {
  switch (val) {
    case 1:
      return 'Normal (Horizontal)';
    case 2:
      return 'Mirrored Horizontal';
    case 3:
      return 'Rotated 180°';
    case 4:
      return 'Mirrored Vertical';
    case 5:
      return 'Mirrored + 90° CCW';
    case 6:
      return 'Rotated 90° CW';
    case 7:
      return 'Mirrored + 90° CW';
    case 8:
      return 'Rotated 270° CW';
    default:
      return `Code ${val}`;
  }
}

interface ParsedTiffTags {
  make?: string;
  model?: string;
  software?: string;
  orientation?: number;
  dateTimeOriginal?: string;
  createDate?: string;
  modifyDate?: string;
  exposureTime?: number;
  fNumber?: number;
  iso?: number;
  focalLength?: number;
}

function parseTiffBlock(view: DataView, tiffStart: number): ParsedTiffTags | null {
  if (tiffStart + 8 > view.byteLength) return null;
  const endianMarker = view.getUint16(tiffStart, false);
  let littleEndian = false;
  if (endianMarker === 0x4949) littleEndian = true;
  else if (endianMarker === 0x4d4d) littleEndian = false;
  else return null;

  const magic = view.getUint16(tiffStart + 2, littleEndian);
  if (magic !== 42) return null;

  const ifd0Rel = view.getUint32(tiffStart + 4, littleEndian);
  const result: ParsedTiffTags = {};

  const readTagValue = (type: number, count: number, valueOffsetPos: number): unknown => {
    const typeSizes: Record<number, number> = {
      1: 1, // BYTE
      2: 1, // ASCII
      3: 2, // SHORT
      4: 4, // LONG
      5: 8, // RATIONAL
      7: 1, // UNDEFINED
      9: 4, // SLONG
      10: 8, // SRATIONAL
    };
    const unitSize = typeSizes[type] ?? 0;
    if (!unitSize || count === 0) return null;

    const totalBytes = unitSize * count;
    const dataOffset =
      totalBytes <= 4
        ? valueOffsetPos
        : tiffStart + view.getUint32(valueOffsetPos, littleEndian);

    if (dataOffset < 0 || dataOffset + totalBytes > view.byteLength) return null;

    if (type === 2) {
      return readAscii(view, dataOffset, count);
    }
    if (type === 3) {
      return view.getUint16(dataOffset, littleEndian);
    }
    if (type === 4) {
      return view.getUint32(dataOffset, littleEndian);
    }
    if (type === 5) {
      const num = view.getUint32(dataOffset, littleEndian);
      const den = view.getUint32(dataOffset + 4, littleEndian);
      return den !== 0 ? num / den : null;
    }
    if (type === 10) {
      const num = view.getInt32(dataOffset, littleEndian);
      const den = view.getInt32(dataOffset + 4, littleEndian);
      return den !== 0 ? num / den : null;
    }
    return null;
  };

  let exifIfdRel: number | null = null;

  const scanIfd = (ifdRel: number, isExifSub: boolean) => {
    const ifdStart = tiffStart + ifdRel;
    if (ifdStart + 2 > view.byteLength) return;
    const entries = view.getUint16(ifdStart, littleEndian);
    const safeEntries = Math.min(entries, 120);

    for (let i = 0; i < safeEntries; i++) {
      const entryPos = ifdStart + 2 + i * 12;
      if (entryPos + 12 > view.byteLength) break;
      const tag = view.getUint16(entryPos, littleEndian);
      const type = view.getUint16(entryPos + 2, littleEndian);
      const count = view.getUint32(entryPos + 4, littleEndian);
      const valueOffsetPos = entryPos + 8;

      if (!isExifSub) {
        if (tag === 0x010f) {
          const val = readTagValue(type, count, valueOffsetPos);
          if (typeof val === 'string' && val) result.make = val;
        } else if (tag === 0x0110) {
          const val = readTagValue(type, count, valueOffsetPos);
          if (typeof val === 'string' && val) result.model = val;
        } else if (tag === 0x0112) {
          const val = readTagValue(type, count, valueOffsetPos);
          if (typeof val === 'number') result.orientation = val;
        } else if (tag === 0x0131) {
          const val = readTagValue(type, count, valueOffsetPos);
          if (typeof val === 'string' && val) result.software = val;
        } else if (tag === 0x0132) {
          const val = readTagValue(type, count, valueOffsetPos);
          if (typeof val === 'string' && val) result.modifyDate = val;
        } else if (tag === 0x8769) {
          const ptr = readTagValue(type, count, valueOffsetPos);
          if (typeof ptr === 'number' && ptr > 0) exifIfdRel = ptr;
        }
      } else {
        if (tag === 0x9003) {
          const val = readTagValue(type, count, valueOffsetPos);
          if (typeof val === 'string' && val) result.dateTimeOriginal = val;
        } else if (tag === 0x9004) {
          const val = readTagValue(type, count, valueOffsetPos);
          if (typeof val === 'string' && val) result.createDate = val;
        } else if (tag === 0x829a) {
          const val = readTagValue(type, count, valueOffsetPos);
          if (typeof val === 'number' && val > 0) result.exposureTime = val;
        } else if (tag === 0x829d) {
          const val = readTagValue(type, count, valueOffsetPos);
          if (typeof val === 'number' && val > 0) result.fNumber = val;
        } else if (tag === 0x8827) {
          const val = readTagValue(type, count, valueOffsetPos);
          if (typeof val === 'number' && val > 0) result.iso = val;
        } else if (tag === 0x920a) {
          const val = readTagValue(type, count, valueOffsetPos);
          if (typeof val === 'number' && val > 0) result.focalLength = val;
        }
      }
    }
  };

  scanIfd(ifd0Rel, false);
  if (exifIfdRel !== null) {
    scanIfd(exifIfdRel, true);
  }

  return result;
}

function findExifTiffOffset(buffer: ArrayBuffer): { view: DataView; tiffStart: number } | null {
  const view = new DataView(buffer);
  if (view.byteLength < 12) return null;

  // 1. Check JPEG SOI (0xFFD8)
  if (view.getUint16(0, false) === 0xffd8) {
    let offset = 2;
    while (offset + 4 <= view.byteLength) {
      const marker = view.getUint16(offset, false);
      if ((marker & 0xff00) !== 0xff00) break;
      if (marker === 0xffda || marker === 0xffd9) break; // SOS or EOI

      const segLen = view.getUint16(offset + 2, false);
      if (segLen < 2 || offset + 2 + segLen > view.byteLength) break;

      // APP1 Exif header: "Exif\0\0"
      if (
        marker === 0xffe1 &&
        segLen >= 8 &&
        view.getUint32(offset + 4, false) === 0x45786966 &&
        view.getUint16(offset + 8, false) === 0x0000
      ) {
        return { view, tiffStart: offset + 10 };
      }
      offset += 2 + segLen;
    }
  }

  // 2. Check PNG signature + eXIf chunk
  if (
    view.getUint32(0, false) === 0x89504e47 &&
    view.getUint32(4, false) === 0x0d0a1a0a
  ) {
    let offset = 8;
    while (offset + 12 <= view.byteLength) {
      const chunkLen = view.getUint32(offset, false);
      const chunkType = view.getUint32(offset + 4, false);
      if (chunkType === 0x65584966 && offset + 8 + chunkLen <= view.byteLength) {
        // "eXIf" chunk directly holds TIFF header
        return { view, tiffStart: offset + 8 };
      }
      if (chunkType === 0x49454e44) break; // IEND
      offset += 12 + chunkLen;
    }
  }

  // 3. Check WebP RIFF + EXIF chunk
  if (
    view.getUint32(0, false) === 0x52494646 &&
    view.getUint32(8, false) === 0x57454250
  ) {
    let offset = 12;
    while (offset + 8 <= view.byteLength) {
      const chunkId = view.getUint32(offset, false);
      const chunkSize = view.getUint32(offset + 4, true);
      if (chunkId === 0x45584946 && offset + 8 + chunkSize <= view.byteLength) {
        const startsWithExif =
          chunkSize >= 6 &&
          view.getUint32(offset + 8, false) === 0x45786966 &&
          view.getUint16(offset + 12, false) === 0x0000;
        return { view, tiffStart: offset + (startsWithExif ? 14 : 8) };
      }
      offset += 8 + chunkSize + (chunkSize % 2);
    }
  }

  return null;
}

export function extractExifFromArrayBuffer(
  buffer: ArrayBuffer,
  meta?: { fileName?: string; fileSizeKb?: number; mimeType?: string; sourceType?: 'upload' | 'camera' | 'sample' }
): PhotoExifData {
  const base: PhotoExifData = {
    hasExif: false,
    sourceType: meta?.sourceType ?? 'upload',
    fileName: meta?.fileName,
    fileSizeKb: meta?.fileSizeKb,
    mimeType: meta?.mimeType,
  };

  try {
    const found = findExifTiffOffset(buffer);
    if (!found) return base;
    const tags = parseTiffBlock(found.view, found.tiffStart);
    if (!tags) return base;

    const make = tags.make?.trim();
    const model = tags.model?.trim();
    let combinedCamera: string | undefined;
    if (make && model) {
      combinedCamera = model.toLowerCase().startsWith(make.toLowerCase())
        ? model
        : `${make} ${model}`;
    } else {
      combinedCamera = model || make;
    }

    const rawDate = tags.dateTimeOriginal || tags.createDate || tags.modifyDate;
    const parsedDate = rawDate ? parseExifDateString(rawDate) : null;

    const exposureParts: string[] = [];
    if (tags.fNumber) {
      exposureParts.push(`f/${Number(tags.fNumber.toFixed(1))}`);
    }
    if (tags.exposureTime) {
      if (tags.exposureTime < 1) {
        exposureParts.push(`1/${Math.round(1 / tags.exposureTime)}s`);
      } else {
        exposureParts.push(`${Number(tags.exposureTime.toFixed(2))}s`);
      }
    }
    if (tags.iso) {
      exposureParts.push(`ISO ${tags.iso}`);
    }
    if (tags.focalLength) {
      exposureParts.push(`${Math.round(tags.focalLength)}mm`);
    }

    const hasAny = Boolean(
      combinedCamera ||
        rawDate ||
        tags.software ||
        tags.orientation ||
        exposureParts.length > 0
    );

    return {
      ...base,
      hasExif: hasAny,
      cameraMake: make,
      cameraModel: combinedCamera,
      dateTakenRaw: rawDate,
      dateTakenFormatted: parsedDate?.formatted,
      ageDays: parsedDate?.ageDays ?? null,
      withinSixMonths: parsedDate?.withinSixMonths ?? null,
      software: tags.software,
      orientation: tags.orientation ? orientationLabel(tags.orientation) : undefined,
      exposureSummary: exposureParts.length > 0 ? exposureParts.join(' · ') : undefined,
    };
  } catch {
    return base;
  }
}

export async function extractExifFromFile(file: File): Promise<PhotoExifData> {
  const buffer = await file.arrayBuffer();
  return extractExifFromArrayBuffer(buffer, {
    fileName: file.name,
    fileSizeKb: Math.max(1, Math.round(file.size / 1024)),
    mimeType: file.type,
    sourceType: 'upload',
  });
}

export async function extractExifFromUrl(
  url: string,
  sourceType: 'camera' | 'sample'
): Promise<PhotoExifData> {
  if (sourceType === 'camera') {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    const hh = String(now.getHours()).padStart(2, '0');
    const mm = String(now.getMinutes()).padStart(2, '0');
    return {
      hasExif: true,
      sourceType: 'camera',
      cameraModel: 'Browser Webcam Capture',
      dateTakenFormatted: `${y}-${m}-${d} ${hh}:${mm}`,
      ageDays: 0,
      withinSixMonths: true,
      mimeType: 'image/jpeg',
    };
  }

  try {
    const res = await fetch(url);
    const buffer = await res.arrayBuffer();
    const fileName = url.split('/').pop()?.split('?')[0];
    return extractExifFromArrayBuffer(buffer, {
      fileName,
      fileSizeKb: Math.max(1, Math.round(buffer.byteLength / 1024)),
      mimeType: res.headers.get('content-type') || 'image/jpeg',
      sourceType: 'sample',
    });
  } catch {
    return {
      hasExif: false,
      sourceType,
    };
  }
}
