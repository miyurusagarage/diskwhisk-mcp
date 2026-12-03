![Disk Whisk](.claude-plugin/icon.png)

# Disk Whisk for Claude

[Disk Whisk](https://diskwhisk.com) is an agent-ready Mac storage analyzer and cleaner by Intellogic. It explains what's filling your disk and allows agents to propose cleanup plans with deep insights. This plugin brings it to Claude Code. **Claude proposes. You approve in Disk Whisk. Nothing moves until you do.**

Needs the Disk Whisk app on macOS 14 or later: [download it](https://diskwhisk.com/download/) (free to scan) and open it once. Without the app, the plugin tells Claude where to get it.

## Install

```
/plugin install disk-whisk --marketplace miyurusagarage/diskwhisk-mcp
```

## What's inside

- **MCP server `disk-whisk`**: nine tools that read Disk Whisk's saved storage map, so answers are instant and never walk the disk.
- **Skill `free-up-mac-space`**: when you say your disk is full, Claude checks it with Disk Whisk, finds what's big, and proposes a cleanup for you to approve.

## Tools

| Tool | What it does |
|---|---|
| `disk_status` | Free space on each disk, and what's still in the Trash |
| `largest_items` | What takes space in a folder, largest first |
| `storage_changes` | What grew or shrank since a date, down to the folder |
| `measure_paths` | Size of up to 200 paths or a glob |
| `cleanup_suggestions` | Caches, logs, installers, build output, each labelled Safe or Review |
| `propose_cleanup` | Opens a review in Disk Whisk. You approve or decline it |
| `cleanup_status` | Where a proposed cleanup stands |
| `cleanup_receipts` | Past cleanups and what can still be restored |
| `restore_cleanup` | Puts a cleanup back from the Trash |

## Guardrails

- Claude can't delete anything. `propose_cleanup` only opens a review in the app.
- Approved items go to the Trash with a receipt, and can be restored.
- Claude is told never to remove files itself, even after you decline.

## What it runs, and what it sends

- `node server/diskwhisk-mcp.mjs`, a short readable launcher in this folder. It looks for Disk Whisk in `/Applications`, `~/Applications`, then Spotlight (`mdfind` by bundle id `lk.intellogic.diskwhisk`), reads the app's executable name with `plutil`, and starts the MCP server built into the app (`DiskWhisk.app/Contents/MacOS/… mcp`) on the same stdin and stdout.
- If the app isn't there, the launcher answers on its own: it lists the same nine tools, and any call returns the download link.
- The plugin makes no network requests and sends nothing anywhere. Tool answers come from data Disk Whisk keeps on your Mac, and your file list never leaves it. Set `DISKWHISK_APP` to use an app at another path.

## Links

[Setup for other agents](https://diskwhisk.com/mcp/) · [Support](https://diskwhisk.com/support/) · [Privacy](https://diskwhisk.com/privacy/) · [Terms](https://diskwhisk.com/terms/) · [Source](https://github.com/miyurusagarage/diskwhisk-mcp)

The launcher and skill are MIT licensed. The Disk Whisk app is proprietary.
