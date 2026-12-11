# calipers in the browser

The same question engine as the `calipers` command line (`calipers-query`), compiled to
WebAssembly so a web page can measure a scene in the visitor's browser. Every answer is the
command line's answer: the same JSON, number for number.

```js
import { Calipers } from "./calipers.js";

const cal = await Calipers.load();                 // fetches calipers.wasm beside calipers.js
const bytes = await (await fetch("bracket.mesh")).arrayBuffer();
const scene = cal.open(new Uint8Array(bytes));     // throws with the engine's message on failure

scene.info();      // { digest, format, solids: [{name, triangles}], triangles, bounds, ... }
scene.ask({ op: "gap", a: "motor", b: "cover" });
// { ok: true, elapsed_ms: 3.4, result: { digest, format, units, frame, data: { gap: { clearance_mm: 2.0, ... } } } }
scene.ask({ op: "overlap", a: "limit_switch", b: "base_plate" });
scene.ask({ op: "move", part: "carriage", by: [-12, 0, 0], against: "bracket" });
scene.ask({ op: "section", part: "limit_switch", normal: [0, 0, 1], offset: 5.8 });
scene.ask({ op: "ray", origin: [72, 40, 15], direction: [-1, 0, 0] });
scene.close();
```

`ask` takes the request object the command line's `request` command and socket read: `op` is
one of `where`, `around`, `features`, `gap`, `overlap`, `move`, `section`, `ray`, with the
same fields. A question the engine refuses (an unknown part, a name that matches several
solids, a malformed request) comes back as `{ ok: false, elapsed_ms, error }`; it does not
throw. `elapsed_ms` is measured around the call with `performance.now()`.

`Calipers.load(source)` also takes a URL, a `Response`, the module's bytes, or a compiled
`WebAssembly.Module`. In Node, pass the bytes: `Calipers.load(fs.readFileSync("calipers.wasm"))`.

## What it can do in a browser

- Read flat scene files (`.mesh`, versions 2 and 3), the format `calipers convert` writes.
  The digest in every reply is the SHA-256 of the file's bytes, as on the command line.
- Answer every measuring question: gaps and closest points, solid clearance, overlap volume,
  trial moves, sections and rays, on named solids and on `body::feature` selectors.
- Keep several scenes open at once. Collision meshes and closed solids are built on the first
  question that needs them and kept until `close()`.

## What it cannot do

- Other formats. STEP, glTF, STL, 3MF and OBJ are read by the command line; convert them first
  with `calipers -s scene.step convert scene.mesh`. Version 4 shared scenes name mesh assets kept
  in separate files, which a page cannot look up; flatten them with `calipers convert` too.
- Rendering and pointing (`look`, `pick`). Draw the scene with your own WebGL code if the page
  needs a picture.
- Threads. The boolean engine runs on one thread, inside the call. A question blocks the
  thread it is asked on; ask from a Web Worker to keep a page responsive on large scenes.
- Memory: the engine lives in one WebAssembly memory that grows as it works and is returned
  only when the `Calipers` instance is dropped. The ten-part bracket (11,076 triangles) takes
  about 2 MiB once open and 10 MiB after every solid has been built for questions. The
  ceiling is the browser's 4 GiB WebAssembly limit, and usually less on phones.

## Failures

`open` throws an `Error` with the engine's message for a file it cannot read, for example
`scene file: truncated header: it states 1728 bytes but the file holds 996`, and the engine
stays usable. A panic inside the engine stops that call (WebAssembly in the browser cannot
unwind); `calipers.js` reports it as an error reply carrying the panic message, starts a fresh
engine, and reopens each open scene from its bytes on its next question. `cal.checkPanic()`
panics on purpose to exercise this.

## Sizes

| file | raw | gzip -9 | brotli |
| --- | --- | --- | --- |
| `calipers.wasm` | 2,563,288 bytes | 652,193 bytes | 464,536 bytes |
| `calipers.js` | 6.2 KB | | |

## The C ABI

`calipers.wasm` imports nothing and exports `memory` and these functions. Text crosses the
boundary as UTF-8 in linear memory; a function returning `u64` packs a buffer as
`pointer << 32 | length`, which the caller frees with `calipers_free(pointer, length)`.

| export | what it does |
| --- | --- |
| `calipers_alloc(len) -> ptr` | a buffer for the caller to fill; 0 when memory is exhausted |
| `calipers_free(ptr, len)` | frees a buffer from `calipers_alloc` or a packed reply |
| `calipers_open(ptr, len) -> u32` | decodes and prepares a `.mesh` file; the handle, or 0 with the reason in `calipers_last_error` |
| `calipers_close(handle)` | forgets a scene |
| `calipers_ask(handle, ptr, len) -> u64` | `{"ok":true,"result":…}` or `{"ok":false,"error":"…"}` |
| `calipers_info(handle) -> u64` | the same envelope around the scene's digest, solids and bounds |
| `calipers_last_error() -> u64` | the latest error or panic message |
| `calipers_check_panic() -> u64` | panics on purpose |

## Building

From the repository root, with the `wasm32-unknown-unknown` target installed (no
`wasm-bindgen` needed):

```sh
RUSTFLAGS="--remap-path-prefix=$HOME=~" cargo build --release --target wasm32-unknown-unknown -p calipers-wasm
node docs/wasm/strip.mjs target/wasm32-unknown-unknown/release/calipers_wasm.wasm docs/wasm/calipers.wasm
node --test docs/wasm/tests/
```

The path remap keeps the build machine's home directory out of the panic locations compiled
into the module. `strip.mjs` drops the debug-only `name` and `producers` sections (about 1 MB) and keeps the
code byte for byte. The tests open `examples/bracket/bracket.mesh` and check each answer
against the designed numbers in `examples/bracket/bracket.py`; when `target/release/calipers`
is built they also check that the command line gives the same JSON for every question.
