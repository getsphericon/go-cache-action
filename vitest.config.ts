import { defineConfig } from 'vitest/config'

// Some tests compile with `go` and download a module.
export default defineConfig({ test: { testTimeout: 60_000 } })
