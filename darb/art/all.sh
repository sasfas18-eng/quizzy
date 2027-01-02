#!/bin/bash
# Makes every picture of the farm again (img/farm) and the table of what lies where (js/sprites.js). None of this is served with the page.
# It needs Python 3.11 with Blender as a module: pip install bpy==4.5.* numpy scipy pillow. On four processors it takes some hours; what
# is there already is left out, so it can be stopped and started again. Usage: bash art/all.sh [python]
cd "$(dirname "$0")" || exit 1; PY=${1:-python3}; mkdir -p raw/done
run() { local mark; mark="raw/done/$(echo "$*" | tr ' /' '__')"; [ -e "$mark" ] && return; nice -n 15 "$PY" "$@" > "$mark.log" 2>&1 && mv "$mark.log" "$mark"; echo "$*"; }
TREES="juniper almond orange olive pomegranate palm sidr acacia"; CROPS="khuzama flax pumpkin rose alfalfa wheat cabbage sorghum sunflower"
for L in day dusk night; do
  for g in dry wet yard grove; do run bake.py -- ground $L $g; done; run bake.py -- house $L -; run bake.py -- bits $L -
  for k in $TREES; do run bake.py -- tree $L $k; done; for k in $CROPS; do run bake.py -- crop $L $k; done
  run bake.py -- plate $L -; for k in $TREES; do run bake.py -- grow $L $k; done
done
run bake.py -- thumb day -; run mask.py; for p in gate gate-open oasis; do run places.py -- $p; done
"$PY" pack.py
