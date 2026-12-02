import "server-only";

import { readFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";

import type { ButtonArt } from "./profile";

/**
 * Key images for the Stream Deck profile, 144 × 144 PNG.
 * Shapes only, no text: the key title is drawn by Stream Deck itself, and the
 * server image has no fonts to render text with.
 */

const SIZE = 144;
const BACKGROUND = "#16181c";
const FOLDER_BACKGROUND = "#2a1d0c";
const FOLDER_ACCENT = "#e08a1e";
const SAFE_NAME = /^[a-z0-9][a-z0-9._-]*$/i;

const cache = new Map<string, Promise<Uint8Array>>();

async function itemIcon(imagePath: string, size: number) {
  if (!SAFE_NAME.test(imagePath)) return null;
  for (const folder of ["full", "medium"]) {
    const file = path.join(
      process.cwd(),
      "public",
      "items",
      folder,
      `${imagePath}.webp`,
    );
    try {
      return await sharp(await readFile(file))
        .resize(size, size, {
          fit: "contain",
          background: { r: 0, g: 0, b: 0, alpha: 0 },
        })
        .png()
        .toBuffer();
    } catch {
      // try the next size, then give up
    }
  }
  return null;
}

function svg(body: string) {
  return Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${SIZE}" height="${SIZE}">${body}</svg>`,
  );
}

async function render(art: ButtonArt): Promise<Uint8Array> {
  if (art.kind === "more") {
    const dots = [44, 72, 100]
      .map((cx) => `<circle cx="${cx}" cy="62" r="9" fill="#d4d4d8"/>`)
      .join("");
    return sharp(
      svg(
        `<rect width="${SIZE}" height="${SIZE}" fill="${BACKGROUND}"/>${dots}`,
      ),
    )
      .png()
      .toBuffer();
  }

  if (art.kind === "folder") {
    // A folder tab across the top and an orange frame, so folders read as
    // folders next to filter keys at a glance.
    const frame = svg(
      `<rect width="${SIZE}" height="${SIZE}" fill="${FOLDER_BACKGROUND}"/>` +
        `<path d="M10 22 h40 l10 10 h74 v4 H10 Z" fill="${FOLDER_ACCENT}"/>` +
        `<rect x="10" y="32" width="124" height="102" rx="8" fill="none" stroke="${FOLDER_ACCENT}" stroke-width="6"/>`,
    );
    const icon = art.imagePath ? await itemIcon(art.imagePath, 72) : null;
    return sharp(frame)
      .composite(icon ? [{ input: icon, top: 44, left: 36 }] : [])
      .png()
      .toBuffer();
  }

  const icon = await itemIcon(art.imagePath, 100);
  return sharp({
    create: { width: SIZE, height: SIZE, channels: 4, background: BACKGROUND },
  })
    .composite(icon ? [{ input: icon, top: 8, left: 22 }] : [])
    .png()
    .toBuffer();
}

export function renderButton(art: ButtonArt): Promise<Uint8Array> {
  const key = JSON.stringify(art);
  let png = cache.get(key);
  if (!png) {
    png = render(art);
    cache.set(key, png);
    png.catch(() => cache.delete(key));
  }
  return png;
}
