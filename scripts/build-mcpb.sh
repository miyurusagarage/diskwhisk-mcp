#!/usr/bin/env bash
# Builds dist/disk-whisk.mcpb, the Claude Desktop extension: the same launcher the npm package
# runs, with mcpb/manifest.json and the icon. Prints the SHA-256 that server.json's mcpb entry needs.
set -euo pipefail
cd "$(dirname "$0")/.."

version="$(node -p "require('./package.json').version")"
manifest_version="$(node -p "require('./mcpb/manifest.json').version")"
if [[ "$version" != "$manifest_version" ]]; then
  echo "package.json is $version but mcpb/manifest.json is $manifest_version; bump both." >&2
  exit 1
fi

rm -rf build/mcpb && mkdir -p build/mcpb/server dist
cp mcpb/manifest.json mcpb/icon.png build/mcpb/
cp bin/diskwhisk-mcp.js build/mcpb/server/index.js
# The launcher is an ES module and reads its version from ../package.json.
printf '{"name":"disk-whisk","version":"%s","type":"module","private":true}\n' "$version" > build/mcpb/package.json

mcpb=(npx -y @anthropic-ai/mcpb@2.1.2)
"${mcpb[@]}" validate build/mcpb/manifest.json
"${mcpb[@]}" pack build/mcpb dist/disk-whisk.mcpb
echo "sha256 $(shasum -a 256 dist/disk-whisk.mcpb | cut -d' ' -f1)"
