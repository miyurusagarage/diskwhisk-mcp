# Releasing

Four places carry a release: npm (`@diskwhisk/mcp`), a GitHub release (the Claude Desktop extension), the MCP Registry (`com.diskwhisk/disk-whisk`) and the Claude Code plugin (this repository's `main`).

## Once per machine

- `brew install mcp-publisher openssl@3`. macOS's own `openssl` can't read Ed25519 keys.
- `npm login`. Publishing needs the npm account's security key.
- The registry key at `~/.config/diskwhisk/mcp-registry-key.pem`. Its public half is served at `https://diskwhisk.com/.well-known/mcp-registry-auth` from the website repo. A new machine needs a copy of the same key.

## Each release

1. If the app's tools changed, copy their list into the launcher (it shows them on Macs without the app, and to directories like Glama that inspect servers on Linux). This also updates the plugin's copy: `node scripts/snapshot-tools.mjs /Applications/DiskWhisk.app`
2. Bump the version to the same number in `package.json`, `mcpb/manifest.json`, `plugins/disk-whisk/.claude-plugin/plugin.json` and `plugins/disk-whisk/package.json`. In `server.json`, bump the top `version` and both package `version` fields. If the launcher changed, copy it into the plugin, which runs its own copy rather than `npx` (the Claude directory wants plugin code in the plugin folder): `cp bin/diskwhisk-mcp.js plugins/disk-whisk/server/diskwhisk-mcp.mjs`. `npm test` fails until the copies match.
3. Test and publish to npm:

   ```sh
   DISKWHISK_TEST_APP=/Applications/DiskWhisk.app npm test
   npm publish --access public
   ```

4. Build the extension and attach it to a GitHub release:

   ```sh
   ./scripts/build-mcpb.sh
   gh release create vX.Y.Z dist/disk-whisk.mcpb --title "vX.Y.Z" --notes "…"
   ```

   Copy the printed `sha256` into `server.json` (`fileSha256`) and set the release URL as the mcpb `identifier`. Upload exactly the file the script printed the hash for: every build has a different hash.
5. Publish the registry entry (the login lasts minutes, so log in right before):

   ```sh
   MCP_PRIVATE_KEY="$(/opt/homebrew/opt/openssl@3/bin/openssl pkey -in ~/.config/diskwhisk/mcp-registry-key.pem -noout -text | sed -n '/priv:/,/pub:/p' | sed '1d;$d' | tr -d ' :\n')" mcp-publisher login http --domain diskwhisk.com
   mcp-publisher publish
   ```

6. Commit and push. Claude Code users get the plugin update from `main`, and the Claude directory picks up new commits there and scans them before they go live.

Check it:

```sh
claude plugin validate --strict ./plugins/disk-whisk
curl -sS "https://registry.modelcontextprotocol.io/v0.1/servers?search=com.diskwhisk/disk-whisk"
```
