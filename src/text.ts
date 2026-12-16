import { display, mono, monoBold, type Face } from "./glyphs.js";
import * as han from "./glyphs-han.js";

// Text as vector outlines. The PNG rasterizer has no system fonts, so a <text>
// element silently disappears whenever the host lacks the expected font file.
// Outlines carry their own shapes: same result in a browser, in resvg, on a
// Worker, and on a machine with no fonts at all.
const join = (a: Face, b: Face): Face => ({ g: { ...a.g, ...b.g }, k: a.k });
export const FACES = { display: join(display, han.display), mono: join(mono, han.mono), monoBold: join(monoBold, han.monoBold) };
export type FaceName = keyof typeof FACES;

export interface TextOptions {
  face?: FaceName;
  size: number;
  fill: string;
  anchor?: "start" | "middle" | "end";
  track?: number; // letter spacing in em
  opacity?: number;
  fit?: number; // shrink to stay within this width
}

const FALLBACK = "?";

function glyphsOf(face: Face, s: string): string[] {
  return [...s].map((ch) => (face.g[ch] ? ch : FALLBACK));
}

export function textWidth(s: string, o: Pick<TextOptions, "face" | "size" | "track">): number {
  const f = FACES[o.face ?? "mono"];
  const chars = glyphsOf(f, s);
  let w = 0;
  chars.forEach((ch, i) => {
    w += f.g[ch][0];
    if (i < chars.length - 1) w += (f.k[ch + chars[i + 1]] ?? 0) + (o.track ?? 0) * 1000;
  });
  return (w * o.size) / 1000;
}

// Largest size up to `max` at which `s` fits `width`.
export function fitSize(s: string, max: number, width: number, o: Pick<TextOptions, "face" | "track"> = {}): number {
  const w = textWidth(s, { ...o, size: max });
  return w <= width ? max : (max * width) / w;
}

export function escapeXml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

// Draw `s` with its baseline at y. Emits one <path> per call.
export function text(x: number, y: number, s: string, o: TextOptions): string {
  if (o.fit) o = { ...o, size: fitSize(s, o.size, o.fit, o) };
  const f = FACES[o.face ?? "mono"];
  const k = o.size / 1000;
  const width = textWidth(s, o);
  let cx = o.anchor === "end" ? x - width : o.anchor === "middle" ? x - width / 2 : x;
  const chars = glyphsOf(f, s);
  let d = "";
  chars.forEach((ch, i) => {
    const [adv, path] = f.g[ch];
    let horizontal = true;
    d += path.replace(/-?\d+/g, (n) => {
      const v = Number(n) * k + (horizontal ? cx : y);
      horizontal = !horizontal;
      return String(Math.round(v * 100) / 100);
    });
    cx += (adv + (f.k[ch + chars[i + 1]] ?? 0) + (o.track ?? 0) * 1000) * k;
  });
  return `<path aria-label="${escapeXml(s)}" fill="${o.fill}"${o.opacity === undefined ? "" : ` opacity="${o.opacity}"`} d="${d}"/>`;
}

// Sample a string's outline on a grid: true where a cell centre is inside the
// letterforms. `rows` is the cap height in cells.
export function textMask(s: string, rows: number, faceName: FaceName = "display"): boolean[][] {
  const f = FACES[faceName];
  const cell = 687 / rows; // Archivo cap height, in glyph units
  const segs: [number, number, number, number][] = [];
  let cx = 0;
  const chars = glyphsOf(f, s);
  chars.forEach((ch, i) => {
    let px = 0, py = 0, sx = 0, sy = 0;
    const line = (x: number, y: number) => {
      segs.push([px, py, x, y]);
      px = x;
      py = y;
    };
    for (const m of f.g[ch][1].matchAll(/([MLQZ])([^MLQZ]*)/g)) {
      const n = (m[2].match(/-?\d+/g) ?? []).map(Number);
      if (m[1] === "M") [px, py, sx, sy] = [n[0] + cx, n[1], n[0] + cx, n[1]];
      else if (m[1] === "L") line(n[0] + cx, n[1]);
      else if (m[1] === "Z") line(sx, sy);
      else {
        const [x0, y0] = [px, py];
        for (let t = 0.25; t <= 1; t += 0.25) {
          const u = 1 - t;
          line(u * u * x0 + 2 * u * t * (n[0] + cx) + t * t * (n[2] + cx), u * u * y0 + 2 * u * t * n[1] + t * t * n[3]);
        }
      }
    }
    cx += f.g[ch][0] + (f.k[ch + chars[i + 1]] ?? 0);
  });
  const cols = Math.ceil(cx / cell);
  const out: boolean[][] = [];
  for (let r = 0; r < rows; r++) {
    const y = -687 + (r + 0.5) * cell;
    const row: boolean[] = [];
    for (let c = 0; c < cols; c++) {
      const x = (c + 0.5) * cell;
      let winding = 0;
      for (const [x1, y1, x2, y2] of segs) {
        if (y1 <= y === y2 <= y) continue;
        if (x1 + ((y - y1) / (y2 - y1)) * (x2 - x1) > x) winding += y2 > y1 ? 1 : -1;
      }
      row.push(winding !== 0);
    }
    out.push(row);
  }
  return out;
}
