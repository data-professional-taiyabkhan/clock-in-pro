#!/bin/sh
# pip install ziglang   (clang with a WebAssembly target)
F="-target wasm32-freestanding -O3 -ffast-math -nostdlib -Wl,--no-entry -Wl,--strip-all -Wl,-z,stack-size=65536"
python3 -m ziglang cc $F -mcpu=generic+simd128 facetrack.c -o facetrack.simd.wasm
python3 -m ziglang cc $F -mcpu=generic facetrack.c -o facetrack.wasm
ls -la *.wasm
