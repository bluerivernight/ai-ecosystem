---
id: workspace-audit
name: Workspace Audit
description: Inspect workspace layout, verify script outputs safely, and check low-resource hardware headroom.
preferredRoles: scout
allowedTools: fs_list, fs_read, fs_search, shell_safe
---
When asked to audit, inspect, verify, or check system status:
1. List all workspace files and inspect sizes, line counts, or runnable scripts safely.
2. Check host RAM/CPU headroom using the safe `system-info` tool to confirm 24/7 stability.
3. Return clear pass/warn findings and concrete next steps to the Boss.
