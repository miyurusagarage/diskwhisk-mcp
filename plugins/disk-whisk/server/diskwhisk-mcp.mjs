#!/usr/bin/env node
// Starts Disk Whisk's MCP server for an AI agent (Claude Code, Codex, Claude, Cursor and others).
//
// The server lives inside the Mac app: `DiskWhisk.app/Contents/MacOS/<executable> mcp` speaks MCP
// over stdio. This launcher finds the installed app and hands the agent's stdin and stdout
// straight to it. When the app isn't installed, it answers MCP itself with one tool that tells
// the agent how to get Disk Whisk, so the person hears about it instead of seeing an error.
import {execFileSync, spawn} from 'node:child_process';
import {existsSync, readFileSync} from 'node:fs';
import {homedir} from 'node:os';
import {join} from 'node:path';
import {createInterface} from 'node:readline';

const bundleId = 'lk.intellogic.diskwhisk';
const download = 'https://diskwhisk.com/download/';
const version = readVersion();

/// npm and the Claude Desktop extension ship package.json beside bin/; the Claude Code plugin
/// ships its own .claude-plugin/plugin.json there instead.
function readVersion() {
  for (const manifest of ['../package.json', '../.claude-plugin/plugin.json']) {
    try {
      return JSON.parse(readFileSync(new URL(manifest, import.meta.url), 'utf8')).version;
    } catch {
      // Not this layout; try the next.
    }
  }
  return '0.0.0';
}

/// The app's executable, or undefined. DISKWHISK_APP points at a specific app bundle; otherwise
/// the usual install folders come first, then Spotlight, skipping copies on disk images and in the Trash.
function findServer() {
  const apps = [];
  if (process.env.DISKWHISK_APP) {
    apps.push(process.env.DISKWHISK_APP);
  } else {
    apps.push('/Applications/DiskWhisk.app', join(homedir(), 'Applications', 'DiskWhisk.app'));
    try {
      const found = execFileSync('mdfind', [`kMDItemCFBundleIdentifier == "${bundleId}"`], {encoding: 'utf8', timeout: 3000, stdio: ['ignore', 'pipe', 'ignore']});
      apps.push(...found.split('\n').filter(path => path && !path.startsWith('/Volumes/') && !path.includes('/.Trash/')));
    } catch {
      // Spotlight is off or slow; the fixed folders above still count.
    }
  }
  for (const app of apps) {
    const executable = executableName(app);
    const path = executable && join(app, 'Contents', 'MacOS', executable);
    if (path && existsSync(path)) return path;
  }
  return undefined;
}

function executableName(app) {
  const plist = join(app, 'Contents', 'Info.plist');
  if (!existsSync(plist)) return undefined;
  try {
    return execFileSync('plutil', ['-extract', 'CFBundleExecutable', 'raw', plist], {encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore']}).trim();
  } catch {
    return undefined;
  }
}

function runServer(path) {
  const child = spawn(path, ['mcp'], {stdio: 'inherit'});
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(signal, () => child.kill(signal));
  child.on('error', error => {
    process.stderr.write(`Disk Whisk's MCP server didn't start: ${error.message}\n`);
    process.exit(1);
  });
  child.on('exit', (code, signal) => process.exit(code ?? (signal ? 1 : 0)));
}

/// MCP over stdio without the app: enough for an agent to connect, list one tool and pass on how
/// to install Disk Whisk.
function serveInstallHint() {
  const protocols = ['2024-11-05', '2025-03-26', '2025-06-18', '2025-11-25'];
  const notInstalled = [
    'Disk Whisk isn\'t installed on this Mac.',
    'It\'s a Mac app that maps what\'s filling the disk and lets agents propose cleanups that the person approves; nothing moves until they do.',
    `Ask the person to download it (free to scan, macOS 14 or later) from ${download}, open it once, then restart this agent session.`,
  ].join(' ');
  const write = message => process.stdout.write(`${JSON.stringify(message)}\n`);
  const reply = (id, result) => write({jsonrpc: '2.0', id, result});

  createInterface({input: process.stdin}).on('line', line => {
    if (!line.trim()) return;
    let message;
    try {
      message = JSON.parse(line);
    } catch {
      write({jsonrpc: '2.0', id: null, error: {code: -32700, message: 'Parse error.'}});
      return;
    }
    if (message.id === undefined || message.id === null) return; // a notification needs no answer
    switch (message.method) {
      case 'initialize': {
        const requested = message.params?.protocolVersion;
        reply(message.id, {
          protocolVersion: protocols.includes(requested) ? requested : protocols.at(-1),
          capabilities: {tools: {}},
          serverInfo: {name: 'disk-whisk', title: 'Disk Whisk', version},
          instructions: notInstalled,
        });
        return;
      }
      case 'ping':
        reply(message.id, {});
        return;
      case 'tools/list':
        reply(message.id, {
          tools: [{
            name: 'disk_status',
            title: 'Disk status',
            description: 'Disk Whisk isn\'t installed yet. Call this to get the download link to pass on to the person.',
            inputSchema: {type: 'object', properties: {}},
          }],
        });
        return;
      case 'tools/call':
        reply(message.id, {content: [{type: 'text', text: notInstalled}], isError: true});
        return;
      default:
        write({jsonrpc: '2.0', id: message.id, error: {code: -32601, message: `Method not found: ${message.method}`}});
    }
  });
}

const server = findServer();
if (server) runServer(server);
else serveInstallHint();
