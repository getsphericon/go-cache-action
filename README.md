# go-cache-action

Keeps the Go module cache and build cache between runs of GitHub Actions, and keeps them small.

```yaml
permissions:
  contents: read
  actions: write # optional: deletes the entries a newer one replaces

steps:
  - uses: actions/checkout@v7
  - uses: actions/setup-go@v7
    with:
      go-version-file: go.mod
      cache: false
  - uses: getsphericon/go-cache-action@<commit>
  - run: go test ./...
```

It runs after the checkout and after Go is on `PATH`, whatever put it there. Its last step saves by
itself at the end of the job.

## What it does

- **Saves what the job used.** An entry of the build cache that the job did not read or write is
  dropped before the cache is saved, so it does not grow from run to run.
- **Saves only news.** A job that built nothing saves nothing.
- **Caches the archives of the modules, not their unpacked copy.** Go unpacks a module when a build
  first needs it.
- **Falls back to the last build cache.** After a change of `go.sum` a job starts from the newest
  cache of the same Go version, not from an empty one.
- **Lets `go test` reuse results.** Go does so only while the files a test opened keep their
  modification time, and a checkout gives them a new one. The action dates every tracked file by its content.
- **Remembers a pull request.** What a job built beyond the default branch's cache is saved for the
  next run of the same pull request. GitHub gives it to no other one.
- **Deletes what it replaced**, given `actions: write`: one entry before the newest stays.

## Inputs

| Input   | Default              | What it is                                                              |
| ------- | -------------------- | ----------------------------------------------------------------------- |
| `name`  | the id of the job    | The name of the build cache. The legs of a matrix each need their own   |
| `save`  | `auto`               | `auto`, `always` (on any ref) or `never`                                |
| `token` | `${{ github.token }}` | Deletes the replaced entries                                            |

With `auto` the caches are saved on the default branch, by `push`, `schedule` and `workflow_dispatch`,
and a pull request saves its own additions.

It is made for runners that live for one job: before saving it deletes from the runner what the job
did not use.
