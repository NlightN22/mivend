---
name: screenshot-stack
description: Use before taking UI screenshots for an audit or a release (manager portal, storefront, ui-kit), before starting any e2e stack for screenshots, and when the e2e lock queue is long. Defines who boots the stack, why a boot takes 30-60 minutes, and how sessions share one stack.
---

# Screenshot stack

Screenshots for the audit (ru and en, light and dark, desktop and 390 px) need a running portal. That is an e2e stack
(`apps/server/src/__tests__/e2e-stack/run.ts`): own database, server on `:3020`, storefront `:5193`, manager `:5194`.
It runs under one host lock, `/tmp/mivend-e2e.lock`; one stack at a time.

## Default: mock-only mode (seconds, no server, no database, no lock)

Most shots need no real data: the scripts answer the Admin and Shop API in the browser (`page.route`). Run them with

    make shots-mock TREE=<worktree> SCRIPT="<script.mjs> ..." [SHOT_ONLY=<label substrings>] [OUT_DIR=<dir>]

It starts only the manager and storefront Vite servers of the tree on free 127.0.0.1 ports (the dev host stays closed),
refreshes the tree's generated types, runs each script with `MOCK_ONLY=1` and stops what it started. Scripts import (path in `MOCK_API_HELPER`, the helper of the checkout that runs make, so any tree can be shot)
`infrastructure/scripts/mock-shots/mock-api.mjs` (`assertTarget`, `allPermissions`, `installMockApi`): the session
(`ActiveAdministrator` with every right of the tree, or a subset to show a restricted role) is mocked, so there is no login;
an operation nobody mocked answers with a GraphQL error and is listed in the index, so a missing mock is visible.
The first run on a host warms the Vite dependency cache (about a minute); later runs take seconds.

Use a seeded e2e stack (below) only for shots that need real server behaviour. Real data views use the integration
contour in env mode (read-only for the script), which may be seeded for this purpose (`docs/environments.md`).

## Why a boot takes 30-60 minutes

The stack clones a seeded template database. The template is named by a hash of the server, plugins, shared and
fixture sources plus the date (`template.ts`, `templateName`). A worktree whose server code differs from the last
build has a different hash and builds and seeds its own template from scratch (about 35 minutes under host load),
and `sweepTemplates` drops the other trees' templates. Five branches with five code states are five full builds
in a row, one after another on the lock. This, not the screenshots, is the wait.

## Who boots the stack

- **The release owner boots ONE stack from the candidate package tree** (all signed branches cherry-picked into one
  worktree) and announces it: tree, ports, output root, who is next. One boot, one template build.
- **Feature sessions do not boot a stack for screenshots.** They send the release owner the script path and its
  env/args, then run it against the announced stack, one after another, never in parallel.
- A session may boot its own stack only for a check that cannot run on the package tree (a branch that is not in the
  package). It says so in advance, and the run is short and limited to the groups or shots it needs.

## Rules

- Scripts that mock the admin API (`SHOT_ONLY=<label substrings>` for a subset) need no seeded data: prefer them,
  and run them on whichever stack is up.
- The holder of the lock is named when asked: pid, worktree, age. A holder older than 30 minutes is asked what it
  is waiting for. Nobody kills another session's pid (check `/proc/<pid>/cwd`).
- Output goes to `/tmp/claude-0/ui-shots/out-<name>/` with an `index.md` (failures, overflow, console errors). The
  author looks at every image itself, fixes script defects (an open "More" sheet over the card on mobile, a blank
  page after a timeout) and retakes only the failed shots, then sends the files to the audit.
- Things that need an external service (approvals, the client's "my terms" after approval) cannot be shown on a
  private stack: say so in the report, the audit records it as a limit.
- Full e2e is a night run, never in the day (`docs/testing-strategy.md`, "E2E groups"). Do not queue it behind
  screenshots.
- A needed git-ignored `apps/server/.env.central` must exist in the tree used for the stack.
- Stop what you started and tell the release owner when the lock is free.
