import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {test} from 'node:test';
import {fileURLToPath} from 'node:url';

const launcher = fileURLToPath(new URL('../bin/diskwhisk-mcp.js', import.meta.url));
// A real Disk Whisk build to test against, e.g. DISKWHISK_TEST_APP=/Applications/DiskWhisk.app npm test
const realApp = process.env.DISKWHISK_TEST_APP;

/// Sends JSON-RPC lines to the launcher, closes stdin, and returns every line it wrote back.
function exchange(app, messages) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [launcher], {env: {...process.env, DISKWHISK_APP: app}});
    let out = '';
    child.stdout.on('data', chunk => { out += chunk; });
    child.on('error', reject);
    child.on('close', () => resolve(out.split('\n').filter(Boolean).map(line => JSON.parse(line))));
    for (const message of messages) child.stdin.write(`${JSON.stringify(message)}\n`);
    child.stdin.end();
  });
}

const initialize = {jsonrpc: '2.0', id: 1, method: 'initialize', params: {protocolVersion: '2025-06-18', capabilities: {}, clientInfo: {name: 'test', version: '1'}}};
const initialized = {jsonrpc: '2.0', method: 'notifications/initialized'};

test('without the app, it lists the app\'s tools and every call points to the download', async () => {
  const replies = await exchange('/nonexistent/DiskWhisk.app', [
    initialize, initialized,
    {jsonrpc: '2.0', id: 2, method: 'tools/list'},
    {jsonrpc: '2.0', id: 3, method: 'tools/call', params: {name: 'disk_status', arguments: {}}},
    {jsonrpc: '2.0', id: 4, method: 'resources/list'},
  ]);
  assert.equal(replies.length, 4, 'the notification gets no reply');
  assert.equal(replies[0].result.protocolVersion, '2025-06-18');
  assert.equal(replies[0].result.serverInfo.name, 'disk-whisk');
  const names = replies[1].result.tools.map(tool => tool.name);
  assert.ok(names.length >= 9 && names.includes('disk_status') && names.includes('propose_cleanup'), `listed ${names.join(', ')}`);
  for (const tool of replies[1].result.tools) assert.ok(tool.description && tool.inputSchema, `${tool.name} is complete`);
  assert.match(replies[2].result.content[0].text, /https:\/\/diskwhisk\.com\/download\//);
  assert.equal(replies[2].result.isError, true);
  assert.equal(replies[3].error.code, -32601);
});

test('with the app, it runs the app\'s executable with `mcp` on the same stdio', async () => {
  const app = join(mkdtempSync(join(tmpdir(), 'dw-mcp-')), 'DiskWhisk.app');
  mkdirSync(join(app, 'Contents', 'MacOS'), {recursive: true});
  writeFileSync(join(app, 'Contents', 'Info.plist'), `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict><key>CFBundleExecutable</key><string>Stand-in</string></dict></plist>`);
  const executable = join(app, 'Contents', 'MacOS', 'Stand-in');
  // Echoes each request's id with the arguments it was started with.
  writeFileSync(executable, `#!${process.execPath}
require('readline').createInterface({input: process.stdin}).on('line', line => {
  process.stdout.write(JSON.stringify({jsonrpc: '2.0', id: JSON.parse(line).id, result: {argv: process.argv.slice(2)}}) + '\\n');
});`);
  chmodSync(executable, 0o755);
  const replies = await exchange(app, [initialize]);
  assert.deepEqual(replies, [{jsonrpc: '2.0', id: 1, result: {argv: ['mcp']}}]);
});

test('with a real Disk Whisk, its server answers through the launcher', {skip: !(realApp && existsSync(realApp)) && 'set DISKWHISK_TEST_APP to a DiskWhisk.app'}, async () => {
  const replies = await exchange(realApp, [initialize, initialized, {jsonrpc: '2.0', id: 2, method: 'tools/list'}]);
  assert.equal(replies[0].result.serverInfo.name.toLowerCase().replace(/\s/g, '-'), 'disk-whisk');
  const tools = replies[1].result.tools.map(tool => tool.name);
  for (const name of ['disk_status', 'largest_items', 'cleanup_suggestions', 'propose_cleanup']) assert.ok(tools.includes(name), `${name} is listed`);
});

test('the Claude Code plugin ships the same launcher', () => {
  const pluginCopy = new URL('../plugins/disk-whisk/server/diskwhisk-mcp.mjs', import.meta.url);
  assert.equal(readFileSync(pluginCopy, 'utf8'), readFileSync(launcher, 'utf8'),
    'Run: cp bin/diskwhisk-mcp.js plugins/disk-whisk/server/diskwhisk-mcp.mjs');
});

test('the plugin\'s package.json carries the plugin\'s version', () => {
  const read = path => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8')).version;
  assert.equal(read('../plugins/disk-whisk/package.json'), read('../plugins/disk-whisk/.claude-plugin/plugin.json'));
});
