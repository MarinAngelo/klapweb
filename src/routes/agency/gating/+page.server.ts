import { error, fail, redirect } from '@sveltejs/kit';
import { env } from '$env/dynamic/private';
import { dev } from '$app/environment';
import { readFileSync, writeFileSync, existsSync, readdirSync } from 'fs';
import { execSync } from 'child_process';
import { join } from 'path';
import { agencyLogin, agencyLogout, isAgencyAuthenticated } from '$lib/server/agencyAuth';
import {
	configUncommitted,
	legacyOverridesMissing,
	branchFeatureDefs,
	effectiveGating,
	overridesFromConfig,
	planIncludesFeature,
	readOverrides,
	writeBranchFeatures,
	writeOverrides
} from '$lib/gatingOverrides.js';
// Bundled at build time: on Netlify only slicemachine.config.json is on disk (netlify.toml
// included_files), reading gating.json at runtime failed with status 500
import bundledGating from '../../../../gating.json';
import bundledConfig from '../../../../slicemachine.config.json';

export const prerender = false;

const ROOT = process.cwd();
const GATING_PATH = join(ROOT, 'gating.json');
const SM_CONFIG_PATH = join(ROOT, 'slicemachine.config.json');

function read(path: string) {
	return JSON.parse(readFileSync(path, 'utf-8'));
}

function write(path: string, data: unknown) {
	writeFileSync(path, JSON.stringify(data, null, '\t') + '\n');
}

export const load = ({ cookies, url }) => {
	if (!isAgencyAuthenticated(cookies)) {
		return { authenticated: false };
	}

	// Nur wenn authentifiziert: Daten laden — lokal frisch von der Festplatte (nach dem Speichern
	// aktuell), in Production der beim Build eingebundene Stand
	const coreGating: any = dev ? read(GATING_PATH) : bundledGating;
	const smConfig: any = dev ? read(SM_CONFIG_PATH) : bundledConfig;
	// + branch features of this branch (slicemachine.config.json «branchFeatures»)
	const gating: any = effectiveGating(coreGating, smConfig);
	const overrides = dev ? readOverrides(ROOT) : overridesFromConfig(bundledConfig);

	const currentPlan = smConfig.plan || 'basis';
	const activePlanChain = getActivePlanChain(currentPlan, gating.plans);
	const basePlanFeatures = getActiveFeatures(activePlanChain, gating);

	// Appliziere Overrides: entferne disabled, addiere enabled
	const enabledFeatures = (overrides.enabled ?? []).filter((f: string) => gating.features?.[f]);
	const disabledFeatures = overrides.disabled ?? [];
	const activeFeatures = [
		...new Set([
			...basePlanFeatures.filter((f) => !disabledFeatures.includes(f)),
			...enabledFeatures
		])
	];

	const adminSections = gating.admin_sections ?? {};
	const adminSectionsDisabled: string[] = overrides.admin_sections_disabled ?? [];

	// Prüfe ob für aktive Features benötigte Env-Vars gesetzt sind
	const missingEnv = activeFeatures
		.map((featureId) => {
			const def = gating.features?.[featureId];
			const required: string[] = def?.env ?? [];
			const missing = required.filter((name) => !env[name]);
			return { featureId, label: def?.label ?? featureId, missing };
		})
		.filter((entry) => entry.missing.length > 0);

	return {
		authenticated: true,
		plans: gating.plans,
		features: gating.features,
		currentPlan,
		basePlanFeatures,
		activeFeatures,
		overrideFeatures: enabledFeatures,
		adminSections,
		adminSectionsDisabled,
		missingEnv,
		// gating.json is committed → only editable on the local dev server
		canEditDefinition: dev,
		// Reminders: switches only apply in production after commit + deploy
		justSaved: url.searchParams.has('gespeichert'),
		configUncommitted: dev && configUncommitted(ROOT),
		legacyMissing: dev ? legacyOverridesMissing(ROOT) : [],
		gatingItems: collectGatingItems(gating),
		exclusiveBranches: dev ? exclusiveFeatureBranches(coreGating) : {},
		branchFeatures: branchFeatureDefs(smConfig)
	};
};

/**
 * Exclusive features (gating.json without plan): local branches that switch them on in their
 * slicemachine.config.json ("features"). Read via git, so other branches need no checkout.
 */
function exclusiveFeatureBranches(gating: any): Record<string, string[]> {
	const exclusive = Object.entries<any>(gating.features ?? {})
		.filter(([, def]) => !(def.plans ?? []).length)
		.map(([id]) => id);
	const result: Record<string, string[]> = Object.fromEntries(exclusive.map((id) => [id, []]));
	if (!exclusive.length) return result;
	try {
		const git = (args: string) =>
			execSync(`git ${args}`, { cwd: ROOT, stdio: ['ignore', 'pipe', 'ignore'] }).toString();
		const branches = git("for-each-ref --format='%(refname:short)' refs/heads")
			.split('\n')
			.map((b) => b.trim())
			.filter(Boolean);
		for (const branch of branches) {
			let config: any;
			try {
				config = JSON.parse(git(`show ${branch}:slicemachine.config.json`));
			} catch {
				continue;
			}
			for (const id of overridesFromConfig(config).enabled) result[id]?.push(branch);
		}
	} catch {
		// git not available → no list
	}
	return result;
}

type Gate = { feature?: string; plan?: string };
type GatingItem = {
	kind:
		| 'customType'
		| 'customTypeField'
		| 'slice'
		| 'variation'
		| 'field'
		| 'overlay'
		| 'adminSection';
	target: string;
	detail?: string;
	gate: Gate;
};

// Flattens gating.json (+ implicit tab overlays in customtypes/_features) into a list for the overview
function collectGatingItems(gating: any): GatingItem[] {
	const items: GatingItem[] = [];
	const gateOf = (def: any): Gate | null =>
		def?.feature ? { feature: def.feature } : def?.plan ? { plan: def.plan } : null;

	for (const [typeId, def] of Object.entries<any>(gating.customTypes ?? {})) {
		const gate = gateOf(def);
		if (gate) items.push({ kind: 'customType', target: typeId, gate });
		for (const [field, fieldDef] of Object.entries<any>(def.fields ?? {})) {
			const fieldGate = gateOf(fieldDef);
			if (fieldGate)
				items.push({ kind: 'customTypeField', target: typeId, detail: field, gate: fieldGate });
			// OR gate (e.g. invoice fields): listed under each feature
			for (const feature of (fieldDef.features ?? []) as string[]) {
				items.push({ kind: 'customTypeField', target: typeId, detail: field, gate: { feature } });
			}
		}
	}

	for (const [sliceName, def] of Object.entries<any>(gating.slices ?? {})) {
		const gate = gateOf(def);
		if (gate) items.push({ kind: 'slice', target: sliceName, gate });
		for (const [variation, varDef] of Object.entries<any>(def.variations ?? {})) {
			const varGate = gateOf(varDef);
			if (varGate)
				items.push({ kind: 'variation', target: sliceName, detail: variation, gate: varGate });
		}
		for (const [field, fieldDef] of Object.entries<any>(def.fields ?? {})) {
			const fieldGate = gateOf(fieldDef);
			if (fieldGate)
				items.push({ kind: 'field', target: sliceName, detail: field, gate: fieldGate });
		}
	}

	for (const [sectionId, def] of Object.entries<any>(gating.admin_sections ?? {})) {
		const target = def.label ?? sectionId;
		const gate = gateOf(def);
		if (gate) items.push({ kind: 'adminSection', target, gate });
		// OR gate: listed under each feature, marked as alternative
		const alternatives: string[] = def.features ?? [];
		for (const feature of alternatives) {
			const others = alternatives.filter((f) => f !== feature);
			items.push({
				kind: 'adminSection',
				target,
				detail: others.length ? `oder ${others.join(', ')}` : undefined,
				gate: { feature }
			});
		}
	}

	// Tab overlays: customtypes/_features/{feature}/{page|settings}.json — active with the feature
	const featuresDir = join(ROOT, 'customtypes/_features');
	if (existsSync(featuresDir)) {
		for (const feature of readdirSync(featuresDir)) {
			for (const type of ['page', 'settings']) {
				const overlayPath = join(featuresDir, feature, `${type}.json`);
				if (!existsSync(overlayPath)) continue;
				const overlay = read(overlayPath);
				const tabs = Object.keys(overlay).filter((key) => key !== '_meta');
				const sliceChoices: string[] = overlay._meta?.sliceChoices ?? [];
				const parts = [
					...tabs.map((tab) => `Tab ${tab}`),
					...(sliceChoices.length ? [`Slices: ${sliceChoices.join(', ')}`] : [])
				];
				items.push({
					kind: 'overlay',
					target: type,
					detail: parts.join(' · ') || undefined,
					gate: { feature }
				});
			}
		}
	}

	return items;
}

export const actions = {
	login: ({ request, cookies, getClientAddress }) =>
		agencyLogin(request, cookies, '/agency/gating', getClientAddress()),

	logout: ({ cookies }) => agencyLogout(cookies, '/agency/gating'),

	async save({ request, cookies }) {
		if (!isAgencyAuthenticated(cookies)) throw error(403, 'Nicht authentifiziert');
		// Writes the committed slicemachine.config.json → only on the local dev server
		if (!dev) throw error(403, 'Nur auf dem lokalen Dev-Server möglich');

		const data = await request.formData();
		const plan = data.get('plan') as string;
		const selectedOverrides = JSON.parse(data.get('overrides') as string);
		const sectionsDisabled = JSON.parse((data.get('admin_sections_disabled') as string) || '[]');

		// 1. Update plan in slicemachine.config.json (nur bei Änderung)
		const smConfig = read(SM_CONFIG_PATH);
		// gating.json + branch features of this branch
		const gating = effectiveGating(read(GATING_PATH), smConfig);
		const planChanged = smConfig.plan !== plan;
		if (planChanged) {
			smConfig.plan = plan;
			write(SM_CONFIG_PATH, smConfig);
		}

		// 2. Schalter des Branches in slicemachine.config.json (features / featuresDisabled / adminSectionsDisabled)
		const planChain = getActivePlanChain(plan, gating.plans);
		const planFeatures = getActiveFeatures(planChain, gating);
		const enabled = selectedOverrides.filter((f: string) => !planFeatures.includes(f));
		const disabled = planFeatures.filter((f: string) => !selectedOverrides.includes(f));

		const existingOverrides = readOverrides(ROOT);
		const overridesChanged =
			JSON.stringify([...(existingOverrides.enabled ?? [])].sort()) !==
				JSON.stringify([...enabled].sort()) ||
			JSON.stringify([...(existingOverrides.disabled ?? [])].sort()) !==
				JSON.stringify([...disabled].sort()) ||
			JSON.stringify([...(existingOverrides.admin_sections_disabled ?? [])].sort()) !==
				JSON.stringify([...sectionsDisabled].sort());

		// Committed with the branch → also valid in production (src/lib/gatingOverrides.js)
		writeOverrides({ enabled, disabled, admin_sections_disabled: sectionsDisabled }, ROOT);

		// 3. Run build-customtypes.js nur wenn sich etwas verändert hat
		if (!planChanged && !overridesChanged) {
			throw redirect(303, '/agency/gating?gespeichert');
		}
		try {
			execSync('node scripts/build-customtypes.js', { stdio: 'inherit', cwd: ROOT });
		} catch (e) {
			console.error('build-customtypes.js failed:', e);
			throw error(500, 'Fehler beim Generieren der Modelle');
		}

		throw redirect(303, '/agency/gating?gespeichert');
	},

	// Branch feature (code only on this branch): add or change in slicemachine.config.json
	async saveBranchFeature({ request, cookies }) {
		if (!isAgencyAuthenticated(cookies)) throw error(403, 'Nicht authentifiziert');
		if (!dev) throw error(403, 'Nur auf dem lokalen Dev-Server möglich');

		const data = await request.formData();
		const id = String(data.get('id') ?? '').trim();
		const label = String(data.get('label') ?? '').trim();
		const envVars = String(data.get('env') ?? '')
			.split(/[\s,]+/)
			.map((v) => v.trim())
			.filter(Boolean);
		if (!/^[a-z][a-z0-9_]*$/.test(id) || !label) {
			return fail(400, { branchError: 'ID (klein, a–z, 0–9, _) und Label angeben.' });
		}
		if (read(GATING_PATH).features?.[id]) {
			return fail(400, {
				branchError: 'Diese ID gibt es bereits als Kern-Feature in gating.json.'
			});
		}

		const defs = { ...branchFeatureDefs(read(SM_CONFIG_PATH)) };
		defs[id] = { label, ...(envVars.length && { env: envVars }) };
		writeBranchFeatures(defs, ROOT);
		throw redirect(303, '/agency/gating?gespeichert');
	},

	// Branch feature: remove definition and switch
	async removeBranchFeature({ request, cookies }) {
		if (!isAgencyAuthenticated(cookies)) throw error(403, 'Nicht authentifiziert');
		if (!dev) throw error(403, 'Nur auf dem lokalen Dev-Server möglich');

		const id = String((await request.formData()).get('id') ?? '');
		const defs = { ...branchFeatureDefs(read(SM_CONFIG_PATH)) };
		if (!defs[id]) throw redirect(303, '/agency/gating');
		delete defs[id];
		writeBranchFeatures(defs, ROOT);
		const overrides = readOverrides(ROOT);
		writeOverrides(
			{
				...overrides,
				enabled: overrides.enabled.filter((f) => f !== id),
				disabled: overrides.disabled.filter((f) => f !== id)
			},
			ROOT
		);
		throw redirect(303, '/agency/gating?gespeichert');
	},

	// Global plan definition: minimum plan per feature in gating.json (affects all branches)
	async savePlanDefinition({ request, cookies }) {
		if (!isAgencyAuthenticated(cookies)) {
			throw error(403, 'Nicht authentifiziert');
		}
		if (!dev) throw error(403, 'Nur auf dem lokalen Dev-Server möglich');

		const data = await request.formData();
		const featurePlans: Record<string, string> = JSON.parse(
			(data.get('feature_plans') as string) || '{}'
		);

		const gating = read(GATING_PATH);
		let changed = false;
		for (const [featureId, planKey] of Object.entries(featurePlans)) {
			const feature = gating.features?.[featureId];
			// '' = exclusive: in no plan, only on branches that switch it on ("features")
			if (!feature || (planKey !== '' && !gating.plans?.[planKey])) continue;
			const current: string[] = feature.plans ?? [];
			const next = planKey ? [planKey] : [];
			if (JSON.stringify(current) === JSON.stringify(next)) continue;
			feature.plans = next;
			changed = true;
		}

		if (!changed) throw redirect(303, '/agency/gating');

		write(GATING_PATH, gating);
		try {
			execSync('node scripts/build-customtypes.js', { stdio: 'inherit', cwd: ROOT });
		} catch (e) {
			console.error('build-customtypes.js failed:', e);
			throw error(500, 'Fehler beim Generieren der Modelle');
		}

		throw redirect(303, '/agency/gating');
	}
};

function getActivePlanChain(
	planKey: string,
	plans: Record<string, { extends?: string }>
): string[] {
	if (!planKey || !plans[planKey]) return planKey ? [planKey] : [];
	const parent = plans[planKey]?.extends;
	return [planKey, ...(parent ? getActivePlanChain(parent, plans) : [])];
}

function getActiveFeatures(planChain: string[], gating: any): string[] {
	return Object.keys(gating.features ?? {}).filter((id) =>
		planIncludesFeature(gating, planChain, id)
	);
}
