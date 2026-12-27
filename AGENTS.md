# AGENTS.md

A GitHub Action that restores, trims and saves the Go module and build caches.

- `dist/` is what GitHub runs, so it is committed. `mise run build` writes it: run it after any
  change of `src/` or of a dependency. CI fails when the two differ.
- `mise run test` runs the checks. The tests run the real `go` and `git` in temporary directories. The
  `save` and `restore` jobs of `ci.yml` run the action itself, against GitHub's cache.
- `src/main.ts` runs where the action stands in the job, `src/post.ts` at its end. A cache that cannot
  be saved is a warning, never a failed job.
- A commit follows Conventional Commits.
