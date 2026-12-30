#!/bin/sh
# art/build.sh rocks          full-quality bake
# EVEREST_DRAFT=1 art/build.sh rocks   quick iteration
cd "$(dirname "$0")/.."
/Applications/Blender.app/Contents/MacOS/Blender -b -P "art/$1.py" 2>&1 | grep -E "mesh |baked|tris|Error|error|Traceback|line " 
