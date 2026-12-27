# go-cache-action

Keeps the Go module cache and build cache between runs of GitHub Actions, and keeps them small.

```yaml
permissions:
  contents: read
  actions: write # optional, see Permissions

steps:
  - uses: actions/checkout@v7
  - uses: actions/setup-go@v7
    with:
      go-version-file: go.mod
      cache: false
  - uses: getsphericon/go-cache-action@eaaeea2ee90117435ca6cf353cb9ba580124d3f1 # v0.1.0
  - run: go test ./...
```

It runs after the checkout and after Go is on `PATH`, whatever put it there. Its last step saves by
itself at the end of the job.

The legs of a matrix share the id of the job, so each needs a name of its own:

```yaml
strategy:
  matrix:
    shard: [1, 2, 3]
steps:
  # …
  - uses: getsphericon/go-cache-action@eaaeea2ee90117435ca6cf353cb9ba580124d3f1 # v0.1.0
    with:
      name: test-${{ matrix.shard }}
```

The first run of a job has no cache to start from and builds everything. On a large project it takes
two or three times as long as the next ones.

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

## How much time and room it saves

Measured in [sphericon](https://github.com/getsphericon/sphericon/pull/4041), a large Go project, on
`ubuntu-latest`, beside a composite of `actions/cache` that keeps the unpacked modules and one build
cache for all jobs:

|                       | Before        | With the action |
| --------------------- | ------------- | --------------- |
| Modules, packed       | 1232 MB       | 269 MB          |
| Build cache, lint job | 2364 MB       | 1482 MB         |
| Build cache, test job | 2364 MB       | 1302 MB         |
| Restore, lint job     | 75, 97, 127 s | 52, 29, 28 s    |
| Restore, test job     | 75, 73, 118 s | 39, 37, 50 s    |

The action ran with `save: always`. With `auto` a pull request also restores its own additions, so its
second restore takes somewhat longer than this.

## Inputs

| Input   | Default               | What it is                                                            |
| ------- | --------------------- | --------------------------------------------------------------------- |
| `name`  | the id of the job     | The name of the build cache. The legs of a matrix each need their own |
| `save`  | `auto`                | `auto`, `always` (on any ref) or `never`                              |
| `token` | `${{ github.token }}` | Deletes the replaced entries                                          |

With `auto` the caches are saved on the default branch, by `push`, `schedule` and `workflow_dispatch`,
and a pull request saves its own additions.

## Permissions

`contents: read` is enough to restore and save. `actions: write` lets the action delete the entries that
a newer one replaced; without it they stay until GitHub evicts them, which it does once the repository
reaches its limit or after a week without a reader. The same permission lets a job start and cancel
workflow runs, so give it to the jobs that save, not to the whole workflow. The token of a pull
request from a fork is read-only: there the action skips the deletion and says so in the log.

## Runners

It is made for runners that live for one job: before saving it deletes from the runner what the job
did not use.
