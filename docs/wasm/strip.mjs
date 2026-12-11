// Copies a WebAssembly module without its debug-only custom sections (`name`, `producers`).
//
//   node docs/wasm/strip.mjs target/wasm32-unknown-unknown/release/calipers_wasm.wasm docs/wasm/calipers.wasm
//
// Code, data, imports and exports are copied byte for byte; the result is validated by compiling it.
import fs from "node:fs";

const DROP = new Set(["name", "producers"]);

function leb(bytes, at) {
  let value = 0;
  let shift = 0;
  for (;;) {
    if (at >= bytes.length) throw new Error(`truncated LEB128 at byte ${at}`);
    const byte = bytes[at++];
    value += (byte & 0x7f) * 2 ** shift;
    shift += 7;
    if (!(byte & 0x80)) return [value, at];
  }
}

export function strip(bytes) {
  const magic = [0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00];
  if (bytes.length < 8 || magic.some((b, i) => bytes[i] !== b)) throw new Error("not a WebAssembly 1.0 module");
  const kept = [bytes.subarray(0, 8)];
  let at = 8;
  while (at < bytes.length) {
    const start = at;
    const id = bytes[at++];
    const [size, body] = leb(bytes, at);
    const end = body + size;
    if (end > bytes.length) throw new Error(`section ${id} at byte ${start} runs past the end`);
    let drop = false;
    if (id === 0) {
      const [length, name] = leb(bytes, body);
      drop = DROP.has(new TextDecoder().decode(bytes.subarray(name, name + length)));
    }
    if (!drop) kept.push(bytes.subarray(start, end));
    at = end;
  }
  return Buffer.concat(kept);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [input, output] = process.argv.slice(2);
  if (!input || !output) throw new Error("usage: node strip.mjs <input.wasm> <output.wasm>");
  const out = strip(fs.readFileSync(input));
  new WebAssembly.Module(out);
  fs.writeFileSync(output, out);
  console.log(`${output}: ${out.length} bytes`);
}
