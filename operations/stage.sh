#!/bin/sh
set -eu
# Assemble an isolated Functions source tree without copying event data or secrets.
dest=$(mktemp -d)
mkdir "$dest/mobile" "$dest/operations"
cp operations/engine.cjs operations/handler.cjs operations/index.cjs "$dest/operations/"
cp bs28-core.js bs28-scoring.js "$dest/"
cp mobile/marshal-replay.js mobile/marshal-reservations.js "$dest/mobile/"
sed 's|"main":"index.cjs"|"main":"operations/index.cjs"|' operations/package.json > "$dest/package.json"
echo "$dest"
