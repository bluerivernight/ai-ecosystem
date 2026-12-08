---
id: code-craft
name: Code Craft
description: Write clean, zero-dependency JavaScript, JSON, or Markdown tools inside the sandboxed workspace.
preferredRoles: builder
allowedTools: fs_list, fs_read, fs_write, shell_safe
---
When asked to build or modify a script or technical artifact:
1. Inspect existing workspace files first so naming and style stay consistent.
2. Keep scripts dependency-free and runnable directly with Node.js on low-RAM hardware.
3. Save outputs in clear folders (`scripts/`, `projects/`, or `notes/`) and summarize exact file paths for the Boss.
