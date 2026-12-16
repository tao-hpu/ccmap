import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

// SVG to PNG through @resvg/resvg-wasm, an optional dependency. Cards carry
// their text as outlines, so no font files are involved.
let mod: Promise<any> | null = null;

function load(): Promise<any> {
  mod ??= (async () => {
    const spec = "@resvg/resvg-wasm"; // non-literal: an optional package must not break tsc
    const m: any = await import(spec);
    await m.initWasm(readFileSync(createRequire(import.meta.url).resolve(`${spec}/index_bg.wasm`)));
    return m;
  })();
  return mod;
}

export async function svgToPng(svg: string, width: number): Promise<Uint8Array> {
  const { Resvg } = await load();
  const r = new Resvg(svg, { fitTo: { mode: "width", value: width }, font: { loadSystemFonts: false } });
  try {
    const image = r.render();
    const png = image.asPng();
    image.free();
    return png;
  } finally {
    r.free();
  }
}
