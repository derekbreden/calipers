# calipers

Geometry instruments for coding agents: measure, look at, point into and check any CAD export.

**[Read the landing page](https://derekbreden.github.io/calipers/)** for what each instrument does, with real output.

An agent reasoning from a screenshot guesses. An agent with calipers asks:

```sh
calipers -s bracket.step gap motor cover        # how far apart, in mm, and where
calipers -s bracket.step overlap limit_switch base_plate   # intersection volume in mm³
calipers -s bracket.step move carriage --by -12.5 0 0      # what would it hit
calipers -s bracket.step render look.png --highlight motor --xray '*'
calipers check                                  # every rule in calipers.rules.toml, exit 0 only if all ran and passed
calipers mcp                                    # the same questions as MCP tools
```

Every reply names the SHA-256 of the file it measured.

## What is here

| Path | What it is |
| --- | --- |
| `crates/scene` | The one scene type every instrument reads: named solids as flat triangle arrays, millimetres, +Z up |
| `crates/io` | Readers for the flat scene file, GLB/glTF, STL, 3MF, OBJ and STEP; writers for the scene file and GLB. See [`FORMATS.md`](crates/io/FORMATS.md) |
| `crates/query` | The questions: where, around, features, gap, overlap, move, section, ray |
| `crates/render` | The headless GPU renderer: labelled frames, x-ray, sections. See [`LOOK.md`](crates/render/LOOK.md) |
| `crates/pick` | The pick grammar: text a person copies from a 3D view and an agent reads as exact geometry. See [`GRAMMAR.md`](crates/pick/GRAMMAR.md) |
| `crates/cli` | The `calipers` binary: command line, resident daemon, MCP server, rules. See [`COMMANDS.md`](crates/cli/COMMANDS.md) |
| `crates/wasm` | The question engine compiled for the browser |
| `viewer/` | `<calipers-viewer>`, a web component that shows a scene and lets a person point |
| `step/` | The STEP reader (OpenCascade compiled to WebAssembly, run by Node) |
| `examples/` | A ten-part bracket made in CadQuery with designed numbers, and two real printed parts |

## Build

Rust 1.89 or newer, CMake and a C++17 compiler.

```sh
cargo build --release
cargo test --release
```

## Where it comes from

calipers was lifted out of the repository that designs the [Home Soda Machine](https://homesodamachine.com), where agents used these instruments daily on a 737-solid assembly.

## License

[MIT](LICENSE)
