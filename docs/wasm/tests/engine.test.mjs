// The browser build of the question engine, run in Node against the bracket example.
// Designed numbers are the constants in examples/bracket/bracket.py.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { Calipers } from "../calipers.js";

const here = (path) => fileURLToPath(new URL(path, import.meta.url));
const WASM = fs.readFileSync(here("../calipers.wasm"));
const BRACKET = fs.readFileSync(here("../../../examples/bracket/bracket.mesh"));
const TUBE_COLLAR = fs.readFileSync(here("../../../examples/scenes/tube-collar.mesh"));

// Tessellation chord tolerance of the example (MESH_TOL).
const TOL = 0.01;

// bracket.py constants.
const PLATE_T = 6.0;
const FOOT_X1 = 60.0;
const UPRIGHT_T = 5.0;
const FOOT_TOP = PLATE_T + 5.0;
const MOTOR_Z0 = 12.5;
const MOTOR_CZ = MOTOR_Z0 + 42.3 / 2;
const PILOT_HOLE_D = 22.0;
const CLEARANCE_MOTOR_COVER = 2.0;
const CLEARANCE_MOTOR_FOOT = 1.5;
const CLEARANCE_CARRIAGE_PLATE = 1.0;
const INTERFERENCE_SWITCH_PLATE = 40.0;
const CARRIAGE_TRAVEL_MINUS_X = 12.0;
const CARRIAGE = { x0: 72, x1: 82, y0: 25, y1: 55, z0: 7, z1: 20 };
const SWITCH = { x0: 80, y0: 5, size: 10, sink: 0.4 };

const NATIVE = here("../../../target/release/calipers");

const cal = await Calipers.load(WASM);
const bracket = cal.open(BRACKET);
const timings = [];
const asked = [];

function ask(question) {
  const reply = bracket.ask(question);
  assert.equal(reply.ok, true, `${JSON.stringify(question)}: ${reply.error}`);
  assert.equal(typeof reply.elapsed_ms, "number");
  asked.push([question, reply.result]);
  timings.push(`${JSON.stringify(question)}  ${reply.elapsed_ms.toFixed(2)} ms`);
  assert.equal(reply.result.digest, bracket.info().digest);
  return reply.result.data;
}

const near = (got, want, what) => assert.ok(Math.abs(got - want) <= TOL, `${what}: got ${got}, designed ${want}`);

test("info names the ten parts", () => {
  const info = bracket.info();
  assert.equal(info.digest, createHash("sha256").update(BRACKET).digest("hex"));
  assert.deepEqual(
    info.solids.map((s) => s.name),
    ["base_plate", "bracket", "motor", "cover", "carriage", "limit_switch", "screw_1", "screw_2", "screw_3", "screw_4"],
  );
  assert.ok(info.solids.every((s) => s.triangles > 0));
  assert.equal(info.triangles, info.solids.reduce((n, s) => n + s.triangles, 0));
  near(info.bounds[0][2], 0, "scene floor");
  near(info.bounds[1][0], 120, "plate length");
  near(info.bounds[1][1], 80, "plate width");
});

test("gap: motor to cover is 2.00 mm", () => {
  const { gap } = ask({ op: "gap", a: "motor", b: "cover" });
  near(gap.surface_distance_mm, CLEARANCE_MOTOR_COVER, "surface distance");
  near(gap.clearance_mm, CLEARANCE_MOTOR_COVER, "clearance");
  assert.equal(gap.intersection_volume_mm3, 0);
  near(gap.point_b[2] - gap.point_a[2], CLEARANCE_MOTOR_COVER, "closest points");
});

test("gap: carriage to base plate is 1.00 mm", () => {
  const { gap } = ask({ op: "gap", a: "carriage", b: "base_plate" });
  near(gap.clearance_mm, CLEARANCE_CARRIAGE_PLATE, "clearance");
  near(gap.point_a[2], CARRIAGE.z0, "carriage underside");
  near(gap.point_b[2], PLATE_T, "plate top");
});

test("ray: motor underside to bracket foot is 1.50 mm", () => {
  const { closest } = ask({ op: "ray", part: "bracket", origin: [35, 40, MOTOR_Z0], direction: [0, 0, -1] });
  assert.equal(closest.part.name, "bracket");
  near(closest.hit.distance_mm, CLEARANCE_MOTOR_FOOT, "ray distance");
  near(closest.hit.point[2], FOOT_TOP, "foot top");
});

test("ray: carriage free travel along -X is 12.00 mm", () => {
  const { closest } = ask({ op: "ray", origin: [CARRIAGE.x0, 40, 15], direction: [-1, 0, 0] });
  assert.equal(closest.part.name, "bracket");
  near(closest.hit.distance_mm, CARRIAGE_TRAVEL_MINUS_X, "ray distance");
  near(closest.hit.normal[0], 1, "upright face normal");
});

test("ray: the pilot hole is 22.00 mm across", () => {
  const x = FOOT_X1 - UPRIGHT_T / 2;
  const up = ask({ op: "ray", part: "bracket", origin: [x, 40, MOTOR_CZ], direction: [0, 0, 1] }).closest;
  const down = ask({ op: "ray", part: "bracket", origin: [x, 40, MOTOR_CZ], direction: [0, 0, -1] }).closest;
  near(up.hit.distance_mm + down.hit.distance_mm, PILOT_HOLE_D, "hole diameter");
});

test("overlap: limit switch is sunk 40 mm³ into the base plate", () => {
  const data = ask({ op: "overlap", a: "limit_switch", b: "base_plate" });
  assert.deepEqual(data.unknown, []);
  near(data.volume_mm3, INTERFERENCE_SWITCH_PLATE, "overlap volume");
  const none = ask({ op: "overlap", a: "motor", b: "cover" });
  assert.equal(none.volume_mm3, 0);
});

test("move: the carriage travels 12.00 mm along -X and no further", () => {
  const free = ask({ op: "move", part: "carriage", by: [-CARRIAGE_TRAVEL_MINUS_X, 0, 0], against: "bracket" });
  assert.equal(free.complete, true);
  assert.deepEqual(free.overlaps, []);
  const extra = 0.5;
  const hit = ask({ op: "move", part: "carriage", by: [-CARRIAGE_TRAVEL_MINUS_X - extra, 0, 0], against: "bracket" });
  assert.equal(hit.overlaps.length, 1);
  assert.equal(hit.overlaps[0].part.name, "bracket");
  const swept = extra * (CARRIAGE.y1 - CARRIAGE.y0) * (CARRIAGE.z1 - CARRIAGE.z0);
  near(hit.overlaps[0].volume_mm3, swept, "overlap after overtravel");
  const everything = ask({ op: "move", part: "carriage", by: [-CARRIAGE_TRAVEL_MINUS_X - extra, 0, 0] });
  assert.deepEqual(everything.overlaps.map((o) => o.part.name), ["bracket"]);
});

test("section: the sunk switch crosses the plate as a 10 x 10 mm square", () => {
  const z = PLATE_T - SWITCH.sink / 2;
  const { section } = ask({ op: "section", part: "limit_switch", normal: [0, 0, 1], offset: z });
  assert.ok(section.segments.length >= 4);
  let length = 0;
  for (const { points } of section.segments) {
    const [p, q] = points;
    for (const r of [p, q]) {
      near(r[2], z, "plane height");
      assert.ok(r[0] >= SWITCH.x0 - TOL && r[0] <= SWITCH.x0 + SWITCH.size + TOL, `x ${r[0]}`);
      assert.ok(r[1] >= SWITCH.y0 - TOL && r[1] <= SWITCH.y0 + SWITCH.size + TOL, `y ${r[1]}`);
    }
    length += Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]);
  }
  near(length, 4 * SWITCH.size, "perimeter");
});

test("questions the engine refuses come back as error replies", () => {
  const unknownPart = bracket.ask({ op: "gap", a: "motor", b: "no_such_part" });
  assert.equal(unknownPart.ok, false);
  assert.match(unknownPart.error, /no solid matches "no_such_part"/);
  assert.equal(typeof unknownPart.elapsed_ms, "number");
  const unknownOp = bracket.ask({ op: "weigh", part: "motor" });
  assert.equal(unknownOp.ok, false);
  assert.match(unknownOp.error, /unknown variant `weigh`/);
  const notJson = bracket.ask("{op: gap");
  assert.equal(notJson.ok, false);
  assert.match(notJson.error, /the question/);
  const ambiguous = bracket.ask({ op: "gap", a: "screw", b: "motor" });
  assert.equal(ambiguous.ok, false);
  assert.match(ambiguous.error, /matches 4 solids/);
});

test("tube-collar opens and answers", () => {
  const scene = cal.open(TUBE_COLLAR);
  const info = scene.info();
  assert.deepEqual(info.solids.map((s) => s.name), ["tube-collar-water", "tube-collar-water-word"]);
  assert.deepEqual(info.solids.map((s) => s.triangles), [2652, 1860]);
  const reply = scene.ask({ op: "where" });
  assert.equal(reply.ok, true, reply.error);
  assert.equal(reply.result.data.scene_triangles, 4512);
  assert.equal(reply.result.digest, info.digest);
  assert.notEqual(info.digest, bracket.info().digest);
  scene.close();
  assert.throws(() => scene.info(), /closed/);
});

test("a truncated file throws with a message, and the engine survives", () => {
  assert.throws(() => cal.open(BRACKET.subarray(0, 2)), /shorter than its 4-byte length/);
  assert.throws(() => cal.open(BRACKET.subarray(0, 1000)), /truncated header/);
  assert.throws(() => cal.open(BRACKET.subarray(0, BRACKET.length - 100)), /past the end of the data/);
  assert.throws(() => cal.open(new Uint8Array([8, 0, 0, 0, 1, 2, 3, 4, 5, 6, 7, 8])), /header is not JSON/);
  const header = (json) => {
    const text = Buffer.from(json.padEnd(Math.ceil(json.length / 4) * 4, " "));
    const size = Buffer.alloc(4);
    size.writeUInt32LE(text.length);
    return Buffer.concat([size, text]);
  };
  assert.throws(() => cal.open(header('{"v":4,"instances":[]}')), /version 4 \(a shared scene\)/);
  assert.throws(() => cal.open(header('{"v":9,"meshes":[]}')), /unsupported version 9/);
  assert.throws(() => cal.open(header('{"v":3,"meshes":[]}')), /holds no solids/);
  const again = cal.open(BRACKET);
  const reply = again.ask({ op: "gap", a: "motor", b: "cover" });
  assert.equal(reply.ok, true);
  near(reply.result.data.gap.clearance_mm, CLEARANCE_MOTOR_COVER, "clearance after a failed open");
  again.close();
});

test("a panic is reported and the engine recovers with scenes intact", () => {
  const generation = cal.generation;
  assert.match(cal.checkPanic(), /the engine panicked: calipers_check_panic was called/);
  assert.equal(cal.generation, generation + 1);
  const reply = bracket.ask({ op: "overlap", a: "limit_switch", b: "base_plate" });
  assert.equal(reply.ok, true, reply.error);
  near(reply.result.data.volume_mm3, INTERFERENCE_SWITCH_PLATE, "overlap after recovery");
});

// The command line's flags for a request object.
function argv(q) {
  const v = (name, xs) => [`--${name}`, ...xs.map(String)];
  switch (q.op) {
    case "gap":
    case "overlap":
      return [q.op, q.a, q.b];
    case "ray":
      return ["ray", ...(q.part ? ["--part", q.part] : []), ...v("origin", q.origin), ...v("direction", q.direction)];
    case "move":
      return ["move", q.part, ...v("by", q.by), ...(q.against ? ["--against", q.against] : [])];
    case "section":
      return ["section", q.part, ...v("normal", q.normal), "--offset", String(q.offset)];
  }
  throw new Error(`no command line form for ${q.op}`);
}

test("every answer above matches the native command line", { skip: !fs.existsSync(NATIVE) && "target/release/calipers is not built" }, () => {
  assert.ok(asked.length >= 10);
  const scene = here("../../../examples/bracket/bracket.mesh");
  for (const [question, result] of asked) {
    const out = execFileSync(NATIVE, ["--no-daemon", "-s", scene, ...argv(question)], { encoding: "utf8" });
    const native = JSON.parse(out);
    assert.equal(native.ok, true, out);
    assert.equal(native.result.digest, result.digest);
    assert.deepEqual(result.data, native.result.data, JSON.stringify(question));
  }
});

test("timings", () => {
  console.log(timings.join("\n"));
});
