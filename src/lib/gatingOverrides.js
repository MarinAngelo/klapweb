/**
 * Agency feature switches of a customer branch — committed in its slicemachine.config.json
 * (branch-specific, protected on merges via .gitattributes `merge=ours`), so they apply in
 * production too:
 *
 *   "plan": "professional",
 *   "features": ["stundenabrechnung"],        // add-ons beyond the plan
 *   "featuresDisabled": ["newsletter"],       // plan features switched off
 *   "adminSectionsDisabled": ["kunden"]       // admin areas hidden
 *
 * Written by the agency editor (/agency/gating, local dev server only) and read by
 * scripts/build-customtypes.js and src/lib/server/features.ts (static import → build-time).
 *
 * The former gitignored gating.overrides.json only worked locally; entries still found there
 * are reported so they can be moved here.
 *
 * Plain JS: used by Node scripts and server routes.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { execSync } from 'node:child_process';
import { join } from 'node:path';

/** @typedef {{ enabled: string[]; disabled: string[]; admin_sections_disabled: string[] }} GatingOverrides */

const CONFIG = 'slicemachine.config.json';
const LEGACY_FILE = 'gating.overrides.json';

const list = (/** @type {unknown} */ value) =>
	Array.isArray(value) ? value.filter((v) => typeof v === 'string') : [];

/**
 * Switches from a slicemachine.config.json object (also used with a static import)
 * @param {any} config
 * @returns {GatingOverrides}
 */
export function overridesFromConfig(config) {
	return {
		enabled: list(config?.features),
		disabled: list(config?.featuresDisabled),
		admin_sections_disabled: list(config?.adminSectionsDisabled)
	};
}

/**
 * Branch features: code that exists only on this branch (e.g. klap-web-ch), defined in its
 * slicemachine.config.json — main and other branches never see them:
 *
 *   "branchFeatures": { "mietvertrag": { "label": "Mietvertrag", "env": ["…"] } },
 *   "features": ["mietvertrag"]               // switched on like any add-on
 *
 * @param {any} config
 * @returns {Record<string, { label: string; env?: string[] }>}
 */
export function branchFeatureDefs(config) {
	const raw = config?.branchFeatures;
	return raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
}

/**
 * gating.json + branch features of this branch (no plan → active only with switch, or on a plan
 * with «allFeatures»). IDs that exist in gating.json are ignored (core wins).
 * @param {any} gating
 * @param {any} config
 */
export function effectiveGating(gating, config) {
	const extra = Object.fromEntries(
		Object.entries(branchFeatureDefs(config))
			.filter(([id]) => !gating?.features?.[id])
			.map(([id, def]) => [
				id,
				{ label: def?.label || id, env: list(def?.env), plans: [], branch: true }
			])
	);
	return Object.keys(extra).length
		? { ...gating, features: { ...gating?.features, ...extra } }
		: gating;
}

/**
 * Does the plan chain include the feature? Plan with `"allFeatures": true` (klap-web-ch, the
 * agency's own site) has every feature, also exclusive ones without a plan.
 * @param {any} gating gating.json
 * @param {string[]} planChain plan + parent plans
 * @param {string} feature
 */
export function planIncludesFeature(gating, planChain, feature) {
	const def = gating?.features?.[feature];
	if (!def) return false;
	if (planChain.some((p) => gating.plans?.[p]?.allFeatures)) return true;
	return (def.plans ?? []).some((/** @type {string} */ p) => planChain.includes(p));
}

/**
 * Is a feature active on this branch? Plan (incl. parent plans) + add-ons − switched off.
 * Same rule as src/lib/server/features.ts.
 * @param {any} gating gating.json
 * @param {any} config slicemachine.config.json
 * @param {string} feature
 */
export function featureActive(gating, config, feature) {
	const def = gating?.features?.[feature];
	if (!def) return false;
	const { enabled, disabled } = overridesFromConfig(config);
	if (enabled.includes(feature)) return true;
	if (disabled.includes(feature)) return false;
	/** @type {string[]} */
	const chain = [];
	for (let plan = config?.plan || 'basis'; plan; plan = gating.plans?.[plan]?.extends)
		chain.push(plan);
	return planIncludesFeature(gating, chain, feature);
}

/**
 * Active features that create invoices (gate of the settings field «IBAN»)
 * @param {any} gating
 * @param {any} config
 * @returns {string[]}
 */
export function activeInvoicingFeatures(gating, config) {
	const gate = gating?.customTypes?.settings?.fields?.invoice_iban?.features ?? [];
	return gate.filter((/** @type {string} */ f) => featureActive(gating, config, f));
}

/** @param {string} root */
const readConfig = (root) => JSON.parse(readFileSync(join(root, CONFIG), 'utf-8'));

/**
 * Switches of this branch (slicemachine.config.json)
 * @param {string} [root]
 * @returns {GatingOverrides}
 */
export function readOverrides(root = process.cwd()) {
	const config = readConfig(root);
	warnLegacy(root, config);
	return overridesFromConfig(config);
}

/**
 * Saves the switches into slicemachine.config.json (empty lists are omitted)
 * @param {GatingOverrides} overrides
 * @param {string} [root]
 */
export function writeOverrides(overrides, root = process.cwd()) {
	const config = readConfig(root);
	delete config.features;
	delete config.featuresDisabled;
	delete config.adminSectionsDisabled;
	if (overrides.enabled.length) config.features = [...overrides.enabled].sort();
	if (overrides.disabled.length) config.featuresDisabled = [...overrides.disabled].sort();
	if (overrides.admin_sections_disabled.length) {
		config.adminSectionsDisabled = [...overrides.admin_sections_disabled].sort();
	}
	writeFileSync(join(root, CONFIG), JSON.stringify(config, null, '\t') + '\n');
}

/**
 * Saves the branch features into slicemachine.config.json (empty → key removed)
 * @param {Record<string, { label: string; env?: string[] }>} defs
 * @param {string} [root]
 */
export function writeBranchFeatures(defs, root = process.cwd()) {
	const config = readConfig(root);
	delete config.branchFeatures;
	if (Object.keys(defs).length) config.branchFeatures = defs;
	writeFileSync(join(root, CONFIG), JSON.stringify(config, null, '\t') + '\n');
}

/**
 * Switches of this repository still only in the old local file (not in slicemachine.config.json)
 * @param {string} [root]
 * @returns {string[]} e.g. ["+stundenabrechnung", "-newsletter"]
 */
export function legacyOverridesMissing(root = process.cwd()) {
	if (!existsSync(join(root, LEGACY_FILE))) return [];
	try {
		const config = readConfig(root);
		const legacy = JSON.parse(readFileSync(join(root, LEGACY_FILE), 'utf-8'))?.repos?.[
			config.repositoryName
		];
		const current = overridesFromConfig(config);
		return [
			...list(legacy?.enabled)
				.filter((f) => !current.enabled.includes(f))
				.map((f) => `+${f}`),
			...list(legacy?.disabled)
				.filter((f) => !current.disabled.includes(f))
				.map((f) => `-${f}`)
		];
	} catch {
		return [];
	}
}

/**
 * slicemachine.config.json has changes that are not committed (local git) → they do not apply
 * in production yet. false if git is not available (e.g. Netlify build).
 * @param {string} [root]
 */
export function configUncommitted(root = process.cwd()) {
	try {
		return (
			execSync(`git status --porcelain -- ${CONFIG}`, {
				cwd: root,
				stdio: ['ignore', 'pipe', 'ignore']
			})
				.toString()
				.trim() !== ''
		);
	} catch {
		return false;
	}
}

let warned = false;
/** Entries of this repository still in the old local file → hint to move them */
function warnLegacy(/** @type {string} */ root, /** @type {any} */ config) {
	if (warned) return;
	warned = true;
	const missing = legacyOverridesMissing(root);
	if (missing.length) {
		console.warn(
			`⚠ ${LEGACY_FILE} (nur lokal, wirkt nicht in Production) enthält für ${config.repositoryName}: ${missing.join(', ')} — im Agency-Editor (/agency/gating) neu speichern oder in ${CONFIG} unter "features"/"featuresDisabled" eintragen.`
		);
	}
}
