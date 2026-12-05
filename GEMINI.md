---
description: Workspace rules for learn_table — always push code changes to GitHub and protect sensitive files.
---

# Project Workspace Rules (`learn_table`)

1. **Always Push Latest Code to GitHub After Changes:**
   - Every time code or project files in this workspace are modified (and verified with tests/build), stage, commit, and push the latest changes to the `main` branch of `https://github.com/preawrungprai-png/learn_table.git`.
   - When frontend/application code changes, rebuild (`npm.cmd run build`) and update the `gh-pages` branch so `https://preawrungprai-png.github.io/learn_table/` stays up to date.
   - Read the GitHub Personal Access Token dynamically from `github.md` at push time without printing the token or saving credentials into `.git/config`.

2. **Never Commit Sensitive Files:**
   - Never stage, commit, or push `github.md`, `firebase.md`, or `.env*` files. Verify `git status --short` before committing.

3. **Windows PowerShell Tooling:**
   - Use `npm.cmd` and `npx.cmd` instead of `npm` / `npx` in Windows PowerShell.
