import { createHash, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { _ as info, a as downloads, c as age, d as list, f as moveInto, g as getInput, m as restoreCache, o as Checkout, r as write, s as run, t as deltaDir, v as setFailed } from "./state.js";
// src/plan.ts
const trustedEvents = /* @__PURE__ */ new Set([
	"push",
	"schedule",
	"workflow_dispatch"
]);
function whatToSave(run, input) {
	switch (input) {
		case "never": return "none";
		case "always": return "base";
		case "auto": break;
		default: throw new Error(`save is auto, always or never, not "${input}"`);
	}
	if (run.event === "pull_request") return "delta";
	return run.defaultBranch !== void 0 && run.ref === `refs/heads/${run.defaultBranch}` && trustedEvents.has(run.event) ? "base" : "none";
}
function keys(parts) {
	if (!/^[\w.-]+$/.test(parts.name)) throw new Error(`name takes letters, digits, ".", "_" and "-", not "${parts.name}"`);
	const sums = createHash("sha256").update(parts.sums).digest("hex").slice(0, 16);
	const modules = `go-modules-${parts.platform}-`;
	const build = `go-build-${parts.name}-${parts.platform}-`;
	const delta = `go-delta-${parts.name}-${parts.platform}-${parts.ref}-`;
	const version = `${build}${parts.goVersion}-`;
	return {
		modules: {
			primary: modules + sums,
			restore: [modules],
			family: modules
		},
		build: {
			primary: `${version}${sums}-${parts.sha}`,
			restore: [`${version}${sums}-`, version],
			family: build
		},
		delta: {
			primary: `${delta}${parts.goVersion}-${parts.run}`,
			restore: [`${delta}${parts.goVersion}-`],
			family: delta
		}
	};
}
// src/main.ts
function env(name) {
	const value = process.env[name];
	if (value === void 0 || value === "") throw new Error(`${name} is not set: this runs in GitHub Actions only`);
	return value;
}
async function timed(what, work) {
	const start = performance.now();
	const result = await work();
	info(`${what}: ${((performance.now() - start) / 1e3).toFixed(1)} s`);
	return result;
}
const restore = (what, path, key) => timed(what, () => restoreCache([path], key.primary, key.restore));
async function main() {
	const event = JSON.parse(await readFile(env("GITHUB_EVENT_PATH"), "utf8"));
	const save = whatToSave({
		event: env("GITHUB_EVENT_NAME"),
		ref: env("GITHUB_REF"),
		defaultBranch: event.repository?.default_branch
	}, getInput("save"));
	const go = JSON.parse(await run("go", [
		"env",
		"-json",
		"GOCACHE",
		"GOMODCACHE",
		"GOVERSION"
	]));
	const checkout = new Checkout(env("GITHUB_WORKSPACE"));
	const files = await checkout.date();
	info(`${files} files dated by their content`);
	const all = keys({
		name: getInput("name", { required: true }),
		platform: `${env("RUNNER_OS")}-${env("RUNNER_ARCH")}`,
		goVersion: go.GOVERSION,
		sums: await checkout.sums(),
		sha: env("GITHUB_SHA"),
		ref: env("GITHUB_REF").replaceAll("/", "-"),
		run: `${env("GITHUB_RUN_ID")}-${env("GITHUB_RUN_ATTEMPT")}`
	});
	const modules = await restore("Modules", downloads(go.GOMODCACHE), all.modules);
	await restore("Build cache", go.GOCACHE, all.build);
	const base = await list(go.GOCACHE);
	let delta = [];
	if (save === "delta") {
		await restore("Build cache of this pull request", deltaDir(go.GOCACHE), all.delta);
		delta = await moveInto(go.GOCACHE, deltaDir(go.GOCACHE));
	}
	const aged = Date.now();
	await timed("Dating the entries back", () => age(go.GOCACHE, aged));
	info(`${base.length} entries restored, ${delta.length} of this pull request`);
	await write(join(env("RUNNER_TEMP"), `go-cache-${randomUUID()}.json`), {
		save,
		keys: all,
		goCache: go.GOCACHE,
		modCache: go.GOMODCACHE,
		aged,
		modulesHit: modules === all.modules.primary,
		base,
		delta
	});
}
try {
	await main();
} catch (error) {
	setFailed(error instanceof Error ? error : String(error));
}
export {};
