#!/usr/bin/env node
// Copies the tool list from Disk Whisk's built-in MCP server into the launcher, so an agent (or a
// directory that inspects servers, like Glama) sees the real tools even on a Mac without the app.
//
//   node scripts/snapshot-tools.mjs /Applications/DiskWhisk.app
//   node scripts/snapshot-tools.mjs path/to/MacMopNative      (a bare build of the app's binary)
//
// Rewrites the list between the BEGIN/END TOOLS lines in bin/diskwhisk-mcp.js and copies the
// launcher into the Claude Code plugin. Run it whenever the app's tools change, before a release.
import {execFileSync, spawn} from 'node:child_process';
import {copyFileSync, existsSync, readFileSync, statSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const launcher = join(root, 'bin', 'diskwhisk-mcp.js');
const pluginCopy = join(root, 'plugins', 'disk-whisk', 'server', 'diskwhisk-mcp.mjs');

function executable(target) {
  if (!target || !existsSync(target)) throw new Error('Pass the path to DiskWhisk.app or to its executable.');
  if (!statSync(target).isDirectory()) return target;
  const name = execFileSync('plutil', ['-extract', 'CFBundleExecutable', 'raw', join(target, 'Contents', 'Info.plist')], {encoding: 'utf8'}).trim();
  return join(target, 'Contents', 'MacOS', name);
}

function listTools(path) {
  return new Promise((resolve, reject) => {
    const child = spawn(path, ['mcp'], {stdio: ['pipe', 'pipe', 'ignore']});
    let out = '';
    const timer = setTimeout(() => { child.kill(); reject(new Error('The app did not answer tools/list within 15 seconds.')); }, 15000);
    child.stdout.on('data', chunk => {
      out += chunk;
      for (const line of out.split('\n')) {
        if (!line.trim()) continue;
        let message;
        try { message = JSON.parse(line); } catch { continue; }
        if (message.id === 2) {
          clearTimeout(timer);
          child.kill();
          if (message.error) reject(new Error(message.error.message));
          else resolve(message.result.tools);
        }
      }
    });
    child.on('error', reject);
    const send = message => child.stdin.write(`${JSON.stringify(message)}\n`);
    send({jsonrpc: '2.0', id: 1, method: 'initialize', params: {protocolVersion: '2025-06-18', capabilities: {}, clientInfo: {name: 'snapshot-tools', version: '1'}}});
    send({jsonrpc: '2.0', method: 'notifications/initialized'});
    send({jsonrpc: '2.0', id: 2, method: 'tools/list'});
  });
}

const tools = await listTools(executable(process.argv[2]));
const source = readFileSync(launcher, 'utf8');
const pattern = /(\/\/ BEGIN TOOLS[^\n]*\n)[\s\S]*?(\n\/\/ END TOOLS)/;
if (!pattern.test(source)) throw new Error('bin/diskwhisk-mcp.js has no BEGIN TOOLS / END TOOLS lines.');
writeFileSync(launcher, source.replace(pattern, `$1const appTools = ${JSON.stringify(tools, null, 2)};$2`));
copyFileSync(launcher, pluginCopy);
console.log(`Wrote ${tools.length} tools: ${tools.map(tool => tool.name).join(', ')}`);
