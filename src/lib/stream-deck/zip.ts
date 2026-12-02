import { crc32 } from "node:zlib";

/**
 * Minimal zip writer/reader, "stored" (no compression) entries only.
 *
 * A Stream Deck profile is a handful of small JSON files and PNGs, so
 * compression buys nothing and a dependency would be more code than this.
 */

export interface ZipEntry {
  /** Forward slashes; a trailing slash marks a directory. */
  name: string;
  data: Uint8Array;
}

const LOCAL_HEADER = 0x04034b50;
const CENTRAL_HEADER = 0x02014b50;
const END_OF_CENTRAL_DIR = 0x06054b50;
const UTF8_NAMES = 0x0800;
const DIRECTORY_ATTR = 0x10;

export function createStoredZip(entries: ZipEntry[]): Uint8Array {
  const chunks: Buffer[] = [];
  const central: Buffer[] = [];
  let offset = 0;

  for (const { name, data } of entries) {
    const nameBytes = Buffer.from(name, "utf8");
    const body = Buffer.from(data);
    const crc = body.length ? crc32(body) : 0;

    const local = Buffer.alloc(30);
    local.writeUInt32LE(LOCAL_HEADER, 0);
    local.writeUInt16LE(20, 4); // version needed
    local.writeUInt16LE(UTF8_NAMES, 6);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(body.length, 18);
    local.writeUInt32LE(body.length, 22);
    local.writeUInt16LE(nameBytes.length, 26);

    const header = Buffer.alloc(46);
    header.writeUInt32LE(CENTRAL_HEADER, 0);
    header.writeUInt16LE(20, 4); // version made by
    header.writeUInt16LE(20, 6); // version needed
    header.writeUInt16LE(UTF8_NAMES, 8);
    header.writeUInt32LE(crc, 16);
    header.writeUInt32LE(body.length, 20);
    header.writeUInt32LE(body.length, 24);
    header.writeUInt16LE(nameBytes.length, 28);
    header.writeUInt32LE(name.endsWith("/") ? DIRECTORY_ATTR : 0, 38);
    header.writeUInt32LE(offset, 42);

    chunks.push(local, nameBytes, body);
    central.push(header, nameBytes);
    offset += local.length + nameBytes.length + body.length;
  }

  const centralDir = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(END_OF_CENTRAL_DIR, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(centralDir.length, 12);
  end.writeUInt32LE(offset, 16);

  return new Uint8Array(Buffer.concat([...chunks, centralDir, end]));
}

/** Reads back what createStoredZip writes (tests and sanity checks). */
export function readStoredZip(zip: Uint8Array): ZipEntry[] {
  const buf = Buffer.from(zip);
  const endAt = buf.lastIndexOf(
    Buffer.from([0x50, 0x4b, 0x05, 0x06]), // END_OF_CENTRAL_DIR, little endian
  );
  if (endAt < 0) throw new Error("Not a zip file");
  const count = buf.readUInt16LE(endAt + 10);
  let at = buf.readUInt32LE(endAt + 16);

  const entries: ZipEntry[] = [];
  for (let i = 0; i < count; i++) {
    if (buf.readUInt32LE(at) !== CENTRAL_HEADER) throw new Error("Bad zip");
    if (buf.readUInt16LE(at + 10) !== 0) throw new Error("Compressed entry");
    const size = buf.readUInt32LE(at + 20);
    const nameLength = buf.readUInt16LE(at + 28);
    const extraLength = buf.readUInt16LE(at + 30);
    const commentLength = buf.readUInt16LE(at + 32);
    const localAt = buf.readUInt32LE(at + 42);
    const name = buf.toString("utf8", at + 46, at + 46 + nameLength);

    const localNameLength = buf.readUInt16LE(localAt + 26);
    const localExtraLength = buf.readUInt16LE(localAt + 28);
    const dataAt = localAt + 30 + localNameLength + localExtraLength;
    entries.push({
      name,
      data: new Uint8Array(buf.subarray(dataAt, dataAt + size)),
    });
    at += 46 + nameLength + extraLength + commentLength;
  }
  return entries;
}
