# PsychoBot — agent instructions

## Project

- Prototype supporting therapist–client communication and private preparation.
- Use fictional data only.
- Discuss implementation in English; user-facing labels use Czech i18n.
- Stack: React, TypeScript, Vite, Tailwind, React Router, Supabase.
- Keep the current architecture unless the task explicitly changes it.

## Working method

- Implement only the assigned checkpoint.
- Read relevant code and existing patterns before editing.
- Briefly describe the intended change, then complete the assigned work.
- Resolve routine implementation details independently.
- Ask when a missing product decision materially affects behavior or privacy.
- Stop after the checkpoint; do not implement later plan items.
- Preserve existing user changes.

## Implementation

- Reuse existing UI components, hooks, localization, and DB helpers.
- Extract reusable logic into components, hooks or utility functions rather than duplicating it in components.
- Keep frontend database access in src/db.
- Keep model calls and provider credentials server-side.
- Make focused changes; avoid unrelated refactoring, dependencies,
  formatting changes, and speculative abstractions.
- For database changes, add a new migration rather than rewriting
  migrations already applied to the hosted project.

## Product invariants

- Roles belong to workspaces, not permanently to accounts.
- Enforce authorization in the backend/database, not only the UI.
- Private content remains visible only to its owner.
- Sharing reviewed content does not implicitly share private sources
  or attached conversations.
- Preserve finalization and immutability guarantees.
- AI writing proposals must not automatically save, send, or finalize messages.
- Explicit chat submission persists user and assistant turns. Chat activity
  must not automatically overwrite, share, or finalize the node's title/text.
- Failed operations must preserve unsaved user input.

## Execution and verification

- Use tools only to search/read project files, inspect Git status/diffs,
  and edit files for the assigned task.
- Do not run builds, tests, type checks, linting, formatters, development
  servers, package installation, or application code.
- Do not execute migrations, deploy, or call external services.
- Do not create or extend automated tests unless explicitly requested.
- Review the relevant code and final diff for correctness.
- For authorization, persistence, or concurrency changes, identify
  the important success and failure cases for verification.
- Provide a short manual checklist and any exact commands I should run.
- Clearly distinguish code inspection from runtime verification.
- I will run the checks and provide results. Do not claim that checks
  passed unless those results are available.

## Completion report

- Summarize changed behavior and important implementation choices.
- Report checks actually run and their results.
- Give a short manual verification checklist.
- State remaining limitations and checks not performed.
- Do not commit, push, deploy, or modify hosted data unless requested.
