---
name: free-up-mac-space
description: Find what's filling a Mac's disk and free up space safely with Disk Whisk. Use when the user says their Mac disk or storage is full or almost full, asks what is taking up space, why storage keeps growing, what System Data or purgeable space is, or wants to clear caches, logs, Docker or VM images, Xcode DerivedData, node_modules, build folders, AI models or other large files on macOS.
---

# Free up space on a Mac with Disk Whisk

Disk Whisk keeps a map of the disk, a cleanup scan and storage history, so its `disk-whisk` tools answer instantly and never walk the disk. Anything that moves files opens a review in the Disk Whisk app, and the person approves it there.

## Steps

1. Call `disk_status`. If it says Disk Whisk isn't installed, tell the person and share the download link it gives (https://diskwhisk.com/download/, free to scan) and stop. Offer read-only `du` checks only if they'd rather not install it.
2. Find what's big: `largest_items` for a folder, `storage_changes` for what grew and when, `measure_paths` to size specific paths. Prefer these to `du` and `find`.
3. Get candidates: `cleanup_suggestions`. Each has an id and a safety label. Lead with items labelled Safe. Explain Review items before suggesting them.
4. Propose: `propose_cleanup` with suggestion ids or paths and a short, specific reason (for example "Build output untouched for a month"). Tell the person a review is waiting in Disk Whisk.
5. Follow up: `cleanup_status` with `wait_seconds` until it's approved or declined. Report what moved and how much space it freed.

## Rules

- Never delete, move or `rm` files yourself, including after a declined or pending proposal. Every cleanup goes through `propose_cleanup`.
- Approved items go to the Trash with a receipt. `disk_status` says how much the Trash still holds. Only the person can empty it; set `free_space_now: true` to ask them.
- To undo a cleanup, use `cleanup_receipts` and then `restore_cleanup`.
- Leave System Data, snapshots and anything macOS manages to macOS unless Disk Whisk labels it Safe.
