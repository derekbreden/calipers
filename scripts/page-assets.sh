#!/bin/sh
# Regenerates every picture and captured reply the landing page shows.
#
#   scripts/page-assets.sh [MACHINE_CHECKOUT]
#
# Needs target/release/calipers (cargo build --release) and Node with step/ installed
# (cd step && npm install). MACHINE_CHECKOUT is a checkout of
# https://github.com/derekbreden/homesodamachine with its built scenes; without it the
# pictures and replies of the 737-solid machine and the faucet are left as they are.
root=$(cd "$(dirname "$0")/.." && pwd)
cal="$root/target/release/calipers"
out="$root/docs/assets"
replies="$out/replies"
machine_root=${1:-}
mkdir -p "$replies"

[ -x "$cal" ] || { echo "page-assets: build target/release/calipers first" >&2; exit 2; }

# ask NAME ARGS...: one question, answered in this process, reply kept as JSON.
ask() {
  name=$1; shift
  "$cal" --no-daemon "$@" > "$replies/$name.json" 2> "$replies/$name.err"
  code=$?
  [ -s "$replies/$name.err" ] || rm -f "$replies/$name.err"
  echo "$code $name"
}

# picture NAME ARGS...: one PNG drawn in this process, then a JPEG beside it for the page.
picture() {
  name=$1; shift
  "$cal" --no-daemon "$@" > "$replies/$name.render.json" 2>&1 || { echo "FAILED $name"; return 1; }
  if command -v sips > /dev/null 2>&1; then
    sips -s format jpeg -s formatOptions 86 "$out/$name.png" --out "$out/$name.jpg" > /dev/null 2>&1 && rm -f "$out/$name.png"
  fi
  echo "0 $name"
}

cd "$root/examples/bracket" || exit 2

# Measure: the bracket's designed numbers.
ask bracket-info info
ask bracket-gap-motor-cover gap motor cover
ask bracket-gap-carriage-base_plate gap carriage base_plate
ask bracket-overlap-limit_switch-base_plate overlap limit_switch base_plate
ask bracket-move-clear move carriage --by -11.9 0 0
ask bracket-move-hit move carriage --by -12.5 0 0
ask bracket-around-carriage around carriage --within 15
ask bracket-where-motor where motor
ask bracket-ray-down ray --origin 35 40 200 --direction 0 0 -1
ask bracket-section-motor section motor --normal 1 0 0 --offset 35

# Any CAD: the same question on each export of the same assembly.
ask anycad-mesh -s bracket.mesh gap motor cover
ask anycad-step -s bracket.step gap motor cover
ask anycad-3mf -s bracket.3mf gap motor cover
ask anycad-glb-as-written -s bracket.glb gap motor cover
ask anycad-glb-mm -s bracket.glb --units mm gap motor cover
ask anycad-stl -s stl/motor.stl where
for f in bracket.mesh bracket.step bracket.3mf; do
  ask "anycad-info-$(echo "$f" | tr . -)" -s "$f" info
done
ask anycad-info-bracket-glb -s bracket.glb --units mm info

# Check: the rules beside the sample.
"$cal" --no-daemon check --text > "$replies/bracket-check.txt" 2>&1; echo "$? bracket-check (text)"
"$cal" --no-daemon check --pictures "$out/check" > "$replies/bracket-check.json" 2>&1; echo "$? bracket-check (json, pictures)"
if command -v sips > /dev/null 2>&1; then
  for png in "$out"/check/*.png; do
    sips -s format jpeg -s formatOptions 86 "$png" --out "${png%.png}.jpg" > /dev/null 2>&1 && rm -f "$png"
  done
fi

# Look: the bracket.
picture bracket-look render "$out/bracket-look.png" --look
picture bracket-xray render "$out/bracket-xray.png" --size 1200x900 --highlight motor --xray '*'
picture bracket-section render "$out/bracket-section.png" --size 1200x900 --section 0,40,0:0,-1,0 --cam 0.6,-1,0.5
picture bracket-near render "$out/bracket-near.png" --near carriage --within 15

# Point: the tube collar.
cd "$root" || exit 2
cat > "$replies/bore.request.json" <<'EOF'
{"file": "examples/scenes/tube-collar.mesh", "picks": [
  {"kind": "solid", "name": "tube-collar-water"},
  {"kind": "cylinder", "r": 3.34, "axis": [0, 15, 0], "dir": [0, 1, 0], "label": "bore"},
  {"kind": "view", "az": 200, "el": 20}
]}
EOF
"$cal" pick compose "$replies/bore.request.json" > "$replies/bore.pick.txt" 2>&1; echo "$? pick compose"
"$cal" --no-daemon -s examples/scenes/tube-collar.mesh pick read "$replies/bore.pick.txt" > "$replies/bore.read.txt" 2>&1; echo "$? pick read"
"$cal" pick link "$replies/bore.pick.txt" --base https://derekbreden.github.io/calipers/viewer/demo.html > "$replies/bore.link.txt" 2>&1; echo "$? pick link"

# The machine and the faucet, when a checkout is given.
if [ -n "$machine_root" ]; then
  m="$machine_root/hardware/manifold-layout/enclosure-assembly.step.mesh"
  f="$machine_root/hardware/faucet-layout/faucet-assembly.step.mesh"
  ask machine-info -s "$m" info
  ask machine-gap -s "$m" gap compressor/1 condenser+fan
  ask machine-where -s "$m" where tee-y-a
  ask machine-overlap -s "$m" overlap '#6' '#7'
  ask machine-section -s "$m" section tee-y-a --normal 0 0 1 --offset 250
  ask faucet-info -s "$f" info
  ask faucet-where -s "$f" where shell
  picture machine-xray -s "$m" render "$out/machine-xray.png" --size 1600x1200 --highlight 'compressor*' --xray '*'
  picture machine-section -s "$m" render "$out/machine-section.png" --size 1600x1200 --section 0,240,180:1,0,0
  picture machine -s "$m" render "$out/machine.png" --size 1600x1200
  cat > "$replies/faucet.rules.toml" <<EOF
scene = "$f"

[[rule]]
name = "no part cuts into another by more than 1 mm³"
overlap = ["*", "*"]
max = 1.0
EOF
  "$cal" --no-daemon check "$replies/faucet.rules.toml" --text > "$replies/faucet-check.txt" 2>&1; echo "$? faucet-check"
  rm -f "$replies/faucet.rules.toml"

  # Timings through the resident process: first picture, the same again, a section, a question twice.
  tmp=$(mktemp -d)
  elapsed() { "$cal" "$@" 2> /dev/null | sed -n 's/.*"elapsed_ms": *\([0-9.]*\).*/\1/p' | head -1; }
  "$cal" stop > /dev/null 2>&1
  {
    echo "first picture ms: $(elapsed -s "$m" render "$tmp/a.png" --size 1600x1200 --highlight 'compressor*' --xray '*')"
    echo "same picture again ms: $(elapsed -s "$m" render "$tmp/b.png" --size 1600x1200 --highlight 'compressor*' --xray '*')"
    echo "section ms: $(elapsed -s "$m" render "$tmp/c.png" --size 1600x1200 --section 0,240,180:1,0,0)"
    "$cal" stop > /dev/null 2>&1
    echo "first gap ms: $(elapsed -s "$m" gap compressor/1 condenser+fan)"
    echo "same gap again ms: $(elapsed -s "$m" gap compressor/1 condenser+fan)"
  } > "$replies/machine-timings.txt"
  "$cal" stop > /dev/null 2>&1
  rm -rf "$tmp"
  cat "$replies/machine-timings.txt"
fi

# Replies name files as they were given. Keep the page's copies free of this machine's paths.
rm -f "$replies"/*.render.json
for file in "$replies"/*; do
  [ -f "$file" ] || continue
  if [ -n "$machine_root" ]; then
    sed -i.bak -e "s|$machine_root/||g" "$file"
  fi
  sed -i.bak -e "s|$root/||g" "$file"
  rm -f "$file.bak"
done
