import { _ as info, a as downloads, d as list, g as getInput, h as saveCache, i as complete, l as drop, m as restoreCache, n as read, o as Checkout, p as used, t as deltaDir, u as linkInto, y as warning } from "./state.js";
// src/entries.ts
async function deleteOlder(repository, family, saved, keep) {
	const url = `${repository.api}/repos/${repository.name}/actions/caches`;
	const headers = {
		accept: "application/vnd.github+json",
		authorization: `Bearer ${repository.token}`
	};
	const query = new URLSearchParams({
		key: family,
		ref: repository.ref,
		sort: "created_at",
		direction: "desc",
		per_page: "100"
	});
	const response = await fetch(`${url}?${query}`, { headers });
	if (!response.ok) throw new Error(`listing the entries answered ${response.status}`);
	const { actions_caches: entries } = await response.json();
	const old = entries.filter(({ key }) => key !== saved).slice(keep);
	for (const { id } of old) {
		const { ok, status } = await fetch(`${url}/${id}`, {
			method: "DELETE",
			headers
		});
		if (!ok && status !== 404) throw new Error(`deleting an entry answered ${status}`);
	}
	return old.length;
}
// src/post.ts
const keepBefore = 1;
async function save(path, key) {
	if (await saveCache([path], key.primary) === -1) return;
	try {
		const deleted = await deleteOlder({
			api: process.env["GITHUB_API_URL"] ?? "https://api.github.com",
			name: process.env["GITHUB_REPOSITORY"] ?? "",
			ref: process.env["GITHUB_REF"] ?? "",
			token: getInput("token")
		}, key.family, key.primary, keepBefore);
		info(`${key.primary} saved, ${deleted} older entries deleted`);
	} catch (error) {
		info(`${key.primary} saved, the older entries stay: ${String(error)}`);
	}
}
async function saveModules(state) {
	const { primary } = state.keys.modules;
	const path = downloads(state.modCache);
	if (state.modulesHit) return;
	if (await restoreCache([path], primary, [], { lookupOnly: true }) !== void 0) return;
	const checkout = new Checkout(process.env["GITHUB_WORKSPACE"] ?? process.cwd());
	await complete(state.modCache, await checkout.goMods());
	await save(path, state.keys.modules);
}
async function saveBase(state) {
	const base = new Set(state.base);
	const now = await used(state.goCache, state.aged);
	const built = now.filter((entry) => !base.has(entry)).length;
	info(`${now.length} entries used, ${built} of them built by this job`);
	if (built === 0) {
		info("Nothing new to save");
		return;
	}
	const keep = new Set(now);
	await drop(state.goCache, (await list(state.goCache)).filter((entry) => !keep.has(entry)));
	await save(state.goCache, state.keys.build);
}
async function saveDelta(state, failed) {
	const base = new Set(state.base);
	const before = new Set(state.delta.filter((entry) => !base.has(entry)));
	const now = new Set((await used(state.goCache, state.aged)).filter((entry) => !base.has(entry)));
	const fresh = [...now].filter((entry) => !before.has(entry)).length;
	const entries = [...failed ? now.union(before) : now];
	info(`${entries.length} entries beyond the restored cache, ${fresh} of them new`);
	if (fresh === 0) {
		info("Nothing new to save");
		return;
	}
	const dir = deltaDir(state.goCache);
	await linkInto(dir, state.goCache, entries);
	await save(dir, state.keys.delta);
}
async function post() {
	const state = await read();
	if (state === void 0 || state.save === "none") return;
	const failed = getInput("job-status") !== "success";
	if (state.save === "delta") {
		await saveDelta(state, failed);
		return;
	}
	if (failed) {
		info("The job failed: the caches stay as they were");
		return;
	}
	await saveModules(state);
	await saveBase(state);
}
process.on("uncaughtException", (error) => warning(error.message));
try {
	await post();
} catch (error) {
	warning(`The Go cache was not saved: ${error instanceof Error ? error.message : error}`);
}
process.exit(0);
export {};
