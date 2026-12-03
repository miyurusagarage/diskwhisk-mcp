#!/usr/bin/env node
// Starts Disk Whisk's MCP server for an AI agent (Claude Code, Codex, Claude, Cursor and others).
//
// The server lives inside the Mac app: `DiskWhisk.app/Contents/MacOS/<executable> mcp` speaks MCP
// over stdio. This launcher finds the installed app and hands the agent's stdin and stdout
// straight to it. When the app isn't installed, it answers MCP itself: it lists the app's real
// tools, and any call answers with how to get Disk Whisk, so the person hears about it instead of
// seeing an error.
import {execFileSync, spawn} from 'node:child_process';
import {existsSync, readFileSync} from 'node:fs';
import {homedir} from 'node:os';
import {join} from 'node:path';
import {createInterface} from 'node:readline';

const bundleId = 'lk.intellogic.diskwhisk';
const download = 'https://diskwhisk.com/download/';
// npm, the Claude Desktop extension and the Claude Code plugin each ship a package.json one folder up.
const {version} = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));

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

/// The app's tools, as its server lists them. Without the app, the launcher lists these so an
/// agent knows what it gets once Disk Whisk is installed.
// BEGIN TOOLS (scripts/snapshot-tools.mjs writes this list from the app; don't edit by hand)
const appTools = [
  {
    "annotations": {
      "destructiveHint": false,
      "idempotentHint": true,
      "openWorldHint": false,
      "readOnlyHint": true,
      "title": "Disk status"
    },
    "description": "Connected disks with free space now, what Disk Whisk's cleanups still hold in the Trash and the free space after emptying it, a forecast of when each runs low (Disk Runway), drive health and how fresh Disk Whisk's data is. Start here.",
    "inputSchema": {
      "additionalProperties": false,
      "properties": {},
      "required": [],
      "type": "object"
    },
    "name": "disk_status",
    "title": "Disk status"
  },
  {
    "annotations": {
      "destructiveHint": false,
      "idempotentHint": true,
      "openWorldHint": false,
      "readOnlyHint": true,
      "title": "Largest items"
    },
    "description": "What takes space inside a folder, largest first, from Disk Whisk's saved storage map. Much faster than du. Defaults to the startup disk's top level.",
    "inputSchema": {
      "additionalProperties": false,
      "properties": {
        "limit": {
          "default": 20,
          "maximum": 100,
          "minimum": 1,
          "type": "integer"
        },
        "path": {
          "description": "Absolute folder path, e.g. /Users/me/Library. Defaults to /.",
          "type": "string"
        }
      },
      "required": [],
      "type": "object"
    },
    "name": "largest_items",
    "title": "Largest items"
  },
  {
    "annotations": {
      "destructiveHint": false,
      "idempotentHint": true,
      "openWorldHint": false,
      "readOnlyHint": true,
      "title": "Storage changes"
    },
    "description": "What grew or shrank since a point in time: used space, storage areas and the folders behind the change, from Disk Whisk's storage history. Pass path to see what grew inside one folder, a few levels deep; for a Cargo target folder it also splits the builds in use from old copies.",
    "inputSchema": {
      "additionalProperties": false,
      "properties": {
        "limit": {
          "default": 20,
          "maximum": 100,
          "minimum": 1,
          "type": "integer"
        },
        "path": {
          "description": "Absolute folder path to look inside, e.g. /Users/me/Repos/app/target.",
          "type": "string"
        },
        "since": {
          "description": "24h, 7d, 2w, 3m, or a date such as 2026-11-01. Defaults to 7d.",
          "type": "string"
        },
        "volume": {
          "description": "Disk name from disk_status. Defaults to the startup disk.",
          "type": "string"
        }
      },
      "required": [],
      "type": "object"
    },
    "name": "storage_changes",
    "title": "Storage changes"
  },
  {
    "annotations": {
      "destructiveHint": false,
      "idempotentHint": true,
      "openWorldHint": false,
      "readOnlyHint": true,
      "title": "Measure paths"
    },
    "description": "Size on disk of up to 200 paths, or of what a pattern matches (e.g. /Users/me/Repos/*/target/debug/incremental), counting each hard-linked file once in the total. Reads only. Patterns are for measuring; propose_cleanup takes exact paths or suggestion ids.",
    "inputSchema": {
      "additionalProperties": false,
      "properties": {
        "limit": {
          "default": 50,
          "description": "How many items to list, largest first.",
          "maximum": 200,
          "minimum": 1,
          "type": "integer"
        },
        "paths": {
          "description": "Absolute paths.",
          "items": {
            "type": "string"
          },
          "maxItems": 200,
          "type": "array"
        },
        "pattern": {
          "description": "An absolute glob pattern with *, ? and {a,b}.",
          "type": "string"
        }
      },
      "required": [],
      "type": "object"
    },
    "name": "measure_paths",
    "title": "Measure paths"
  },
  {
    "annotations": {
      "destructiveHint": false,
      "idempotentHint": true,
      "openWorldHint": false,
      "readOnlyHint": true,
      "title": "Cleanup suggestions"
    },
    "description": "Items Disk Whisk found that can go to Trash: caches, logs, old installers, app leftovers, developer build files (including just the old copies inside a Cargo target folder, old Gradle versions and Rust toolchains) and large personal files. Each has an id for propose_cleanup, a safety label (safe or review) and what removing it means. A cache a project used in the last 30 days is review, with the project in used_by.",
    "inputSchema": {
      "additionalProperties": false,
      "properties": {
        "category": {
          "enum": [
            "caches",
            "logs",
            "installers",
            "trash",
            "leftovers",
            "largeFiles",
            "developer"
          ],
          "type": "string"
        },
        "goal_gb": {
          "description": "Pick just enough items to free this much, safe ones first.",
          "minimum": 0,
          "type": "number"
        },
        "limit": {
          "default": 40,
          "maximum": 200,
          "minimum": 1,
          "type": "integer"
        },
        "min_size_mb": {
          "minimum": 0,
          "type": "number"
        },
        "refresh": {
          "default": false,
          "description": "Ask Disk Whisk to scan again first (opens it in the background; reads only).",
          "type": "boolean"
        },
        "safety": {
          "default": "all",
          "enum": [
            "safe",
            "review",
            "all"
          ],
          "type": "string"
        },
        "volume": {
          "description": "Disk name from disk_status. Defaults to the startup disk.",
          "type": "string"
        }
      },
      "required": [],
      "type": "object"
    },
    "name": "cleanup_suggestions",
    "title": "Cleanup suggestions"
  },
  {
    "annotations": {
      "destructiveHint": false,
      "idempotentHint": true,
      "openWorldHint": false,
      "readOnlyHint": true,
      "title": "Cleanup receipts"
    },
    "description": "Recent cleanups: what moved to Trash, when, and what can still be restored.",
    "inputSchema": {
      "additionalProperties": false,
      "properties": {
        "limit": {
          "default": 10,
          "maximum": 50,
          "minimum": 1,
          "type": "integer"
        }
      },
      "required": [],
      "type": "object"
    },
    "name": "cleanup_receipts",
    "title": "Cleanup receipts"
  },
  {
    "annotations": {
      "destructiveHint": false,
      "idempotentHint": false,
      "openWorldHint": false,
      "readOnlyHint": false,
      "title": "Propose cleanup"
    },
    "description": "Open a cleanup review in Disk Whisk. Name what to clean by suggestion id from cleanup_suggestions (such as a build folder's old copies) or by exact path, at most 200 in all, all on one disk, or give free_up_gb and Disk Whisk picks Safe items to reach it, as its Make Room does. Nothing moves until the person approves it there; approved items go to the Trash and can be restored, and take space until the Trash is emptied. If another review is open, this one is queued (up to 5 per agent) and opens by itself when it's its turn. Returns a proposal_id to follow with cleanup_status.",
    "inputSchema": {
      "additionalProperties": false,
      "properties": {
        "free_space_now": {
          "default": false,
          "description": "Ask the person to delete these for good right after they move, so the space comes back at once. The review shows your request with the option off; only the person can turn it on.",
          "type": "boolean"
        },
        "free_up_gb": {
          "description": "Gigabytes to free on the disk Disk Whisk shows. Disk Whisk adds Safe items, fewest first, on top of any you name; Review items are left to the person.",
          "maximum": 250,
          "minimum": 1,
          "type": "integer"
        },
        "paths": {
          "description": "Exact absolute paths of files or folders. No patterns.",
          "items": {
            "type": "string"
          },
          "maxItems": 200,
          "type": "array"
        },
        "reason": {
          "description": "Shown to the person in the review, e.g. 'Free 20 GB so the Xcode build can finish'.",
          "maxLength": 300,
          "minLength": 3,
          "type": "string"
        },
        "suggestions": {
          "description": "Suggestion ids from cleanup_suggestions, e.g. old-build-copies:/Users/me/Repos/app/target.",
          "items": {
            "type": "string"
          },
          "maxItems": 200,
          "type": "array"
        }
      },
      "required": [
        "reason"
      ],
      "type": "object"
    },
    "name": "propose_cleanup",
    "title": "Propose cleanup"
  },
  {
    "annotations": {
      "destructiveHint": false,
      "idempotentHint": true,
      "openWorldHint": false,
      "readOnlyHint": true,
      "title": "Cleanup status"
    },
    "description": "Where a proposed cleanup stands: queued (with its place and the review ahead), scanning, awaiting_review, moving, completed (with what moved, its receipt_id and free space now and after emptying the Trash), declined, rejected, failed, expired (Disk Whisk quit before the review) or interrupted (Disk Whisk stopped while moving; check cleanup_receipts). Pass wait_seconds to wait for the next change instead of polling.",
    "inputSchema": {
      "additionalProperties": false,
      "properties": {
        "proposal_id": {
          "type": "string"
        },
        "wait_seconds": {
          "default": 0,
          "description": "Wait up to this long, returning as soon as the proposal changes.",
          "maximum": 120,
          "minimum": 0,
          "type": "integer"
        }
      },
      "required": [
        "proposal_id"
      ],
      "type": "object"
    },
    "name": "cleanup_status",
    "title": "Cleanup status"
  },
  {
    "annotations": {
      "destructiveHint": false,
      "idempotentHint": true,
      "openWorldHint": false,
      "readOnlyHint": false,
      "title": "Restore cleanup"
    },
    "description": "Put items from a cleanup back where they were, from the Trash. Restores the whole cleanup, or one item when path is given. Items the person deleted for good can't be restored.",
    "inputSchema": {
      "additionalProperties": false,
      "properties": {
        "path": {
          "description": "Original path of one item to restore.",
          "type": "string"
        },
        "receipt_id": {
          "description": "From cleanup_receipts or cleanup_status.",
          "type": "string"
        }
      },
      "required": [
        "receipt_id"
      ],
      "type": "object"
    },
    "name": "restore_cleanup",
    "title": "Restore cleanup"
  }
];
// END TOOLS

/// MCP over stdio without the app: enough for an agent to connect, see the tools and pass on how
/// to install Disk Whisk.
function serveInstallHint() {
  const protocols = ['2024-11-05', '2025-03-26', '2025-06-18', '2025-11-25'];
  const notInstalled = [
    'Disk Whisk isn\'t installed on this Mac.',
    'Disk Whisk is an agent-ready Mac storage analyzer and cleaner by Intellogic. It explains what\'s filling the disk and lets agents propose cleanup plans, which the person approves in the app; nothing moves until they do.',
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
        reply(message.id, {tools: appTools});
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
