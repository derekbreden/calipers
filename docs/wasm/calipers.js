// The calipers question engine in the browser (or Node): an ES module with no dependencies.
//
//   import { Calipers } from "./calipers.js";
//   const cal = await Calipers.load();
//   const scene = cal.open(new Uint8Array(bytes));
//   scene.ask({ op: "gap", a: "motor", b: "cover" });
//
// The engine is calipers_wasm compiled for wasm32-unknown-unknown with a plain C ABI. A panic
// inside it traps the instance; this module then reports the panic as an error reply, starts a
// fresh instance, and reopens each scene from its bytes the next time it is used.

const encoder = new TextEncoder();
const decoder = new TextDecoder("utf-8", { fatal: true });

const now = () => (globalThis.performance ? globalThis.performance.now() : Date.now());

export class Calipers {
  #module;
  #exports;
  #generation = 0;

  constructor(module) {
    this.#module = module;
    this.#start();
  }

  /** Compiles the engine. `source` is a URL, a Response, bytes, or a WebAssembly.Module;
   *  by default calipers.wasm beside this file. */
  static async load(source = new URL("./calipers.wasm", import.meta.url)) {
    let module;
    if (source instanceof WebAssembly.Module) {
      module = source;
    } else if (source instanceof ArrayBuffer || ArrayBuffer.isView(source)) {
      module = await WebAssembly.compile(source);
    } else {
      const response = source instanceof Response ? source : await fetch(source);
      if (!response.ok) throw new Error(`calipers: cannot fetch ${response.url}: HTTP ${response.status}`);
      module = await WebAssembly.compile(await response.arrayBuffer());
    }
    return new Calipers(module);
  }

  #start() {
    this.#exports = new WebAssembly.Instance(this.#module, {}).exports;
    this.#generation += 1;
  }

  get generation() {
    return this.#generation;
  }

  /** Bytes copied into the engine's memory; the caller frees them. */
  #write(bytes) {
    const ptr = this.#exports.calipers_alloc(bytes.length) >>> 0;
    if (ptr === 0) throw new Error(`calipers: out of memory for ${bytes.length} bytes`);
    new Uint8Array(this.#exports.memory.buffer, ptr, bytes.length).set(bytes);
    return ptr;
  }

  /** The text a packed (pointer << 32 | length) reply names, freed after reading. */
  #take(packed) {
    if (packed === 0n) throw new Error("calipers: the engine ran out of memory for its reply");
    const ptr = Number(packed >> 32n);
    const len = Number(packed & 0xffffffffn);
    const text = decoder.decode(new Uint8Array(this.#exports.memory.buffer, ptr, len).slice());
    this.#exports.calipers_free(ptr, len);
    return text;
  }

  /** Runs `f` against the instance; a trap becomes an Error carrying the panic message, and
   *  the next call gets a fresh instance. */
  _call(f) {
    try {
      return f(this.#exports);
    } catch (error) {
      if (!(error instanceof WebAssembly.RuntimeError)) throw error;
      let message = "";
      try {
        message = this.#take(this.#exports.calipers_last_error());
      } catch {
        // The trapped instance could not report its message.
      }
      this.#start();
      throw new Error(message || `the engine trapped: ${error.message}`);
    }
  }

  _open(bytes) {
    return this._call((x) => {
      const ptr = this.#write(bytes);
      const handle = x.calipers_open(ptr, bytes.length) >>> 0;
      x.calipers_free(ptr, bytes.length);
      if (handle === 0) throw new Error(this.#take(x.calipers_last_error()) || "calipers: the scene did not open");
      return handle;
    });
  }

  _ask(handle, text) {
    const bytes = encoder.encode(text);
    return this._call((x) => {
      const ptr = this.#write(bytes);
      const packed = x.calipers_ask(handle, ptr, bytes.length);
      x.calipers_free(ptr, bytes.length);
      return JSON.parse(this.#take(packed));
    });
  }

  _info(handle) {
    return this._call((x) => JSON.parse(this.#take(x.calipers_info(handle))));
  }

  _close(handle) {
    this.#exports.calipers_close(handle);
  }

  /** Makes the engine panic on purpose and returns the message it reported. The next call
   *  runs on a fresh instance; open scenes reopen from their bytes. */
  checkPanic() {
    try {
      const reply = this._call((x) => JSON.parse(this.#take(x.calipers_check_panic())));
      return reply.ok ? "" : reply.error;
    } catch (error) {
      return error.message;
    }
  }

  /** Opens a flat scene file (.mesh, versions 2 and 3). Throws with the engine's message. */
  open(bytes) {
    if (!(bytes instanceof Uint8Array)) bytes = new Uint8Array(bytes);
    return new Scene(this, bytes.slice());
  }
}

export class Scene {
  #cal;
  #bytes;
  #handle = 0;
  #generation = 0;

  constructor(cal, bytes) {
    this.#cal = cal;
    this.#bytes = bytes;
    this.#handle = cal._open(bytes);
    this.#generation = cal.generation;
  }

  #live() {
    if (this.#bytes === null) throw new Error("calipers: this scene is closed");
    if (this.#generation !== this.#cal.generation) {
      this.#handle = this.#cal._open(this.#bytes);
      this.#generation = this.#cal.generation;
    }
    return this.#handle;
  }

  /** `{ digest, format, solids: [{name, triangles}], triangles, bounds }`. */
  info() {
    const reply = this.#cal._info(this.#live());
    if (!reply.ok) throw new Error(reply.error);
    return reply.result;
  }

  /** One question, as the command line's request object (`op` and its fields). Returns the
   *  command line's reply: `{ok: true, elapsed_ms, result}` or `{ok: false, elapsed_ms, error}`. */
  ask(question) {
    const text = typeof question === "string" ? question : JSON.stringify(question);
    const handle = this.#live();
    const started = now();
    let reply;
    try {
      reply = this.#cal._ask(handle, text);
    } catch (error) {
      reply = { ok: false, error: error.message };
    }
    const elapsed_ms = now() - started;
    return reply.ok
      ? { ok: true, elapsed_ms, result: reply.result }
      : { ok: false, elapsed_ms, error: reply.error };
  }

  close() {
    if (this.#bytes === null) return;
    if (this.#generation === this.#cal.generation) this.#cal._close(this.#handle);
    this.#bytes = null;
  }
}
