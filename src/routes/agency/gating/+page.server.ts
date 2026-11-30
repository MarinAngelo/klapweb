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
	overridesFromConfig,
	readOverrides,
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
	const gating: any = dev ? read(GATING_PATH) : bundledGating;
	const smConfig: any = dev ? read(SM_CONFIG_PATH) : bundledConfig;
	const overrides = dev ? readOverrides(ROOT) : overridesFromConfig(bundledConfig);

	const currentPlan = smConfig.plan || 'basis';
	const activePlanChain = getActivePlanChain(currentPlan, gating.plans);
	const basePlanFeatures = getActiveFeatures(activePlanChain, gating.features);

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
		exclusiveBranches: dev ? exclusiveFeatureBranches(gating) : {}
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
	login: ({ request, cookies }) => agencyLogin(request, cookies, '/agency/gating'),

	logout: ({ cookies }) => agencyLogout(cookies, '/agency/gating'),

	async save({ request, cookies }) {
		if (!isAgencyAuthenticated(cookies)) throw error(403, 'Nicht authentifiziert');
		// Writes the committed slicemachine.config.json → only on the local dev server
		if (!dev) throw error(403, 'Nur auf dem lokalen Dev-Server möglich');

		const data = await request.formData();
		const plan = data.get('plan') as string;
		const selectedOverrides = JSON.parse(data.get('overrides') as string);
		const sectionsDisabled = JSON.parse((data.get('admin_sections_disabled') as string) || '[]');

		// Load gating.json
		const gating = read(GATING_PATH);

		// 1. Update plan in slicemachine.config.json (nur bei Änderung)
		const smConfig = read(SM_CONFIG_PATH);
		const planChanged = smConfig.plan !== plan;
		if (planChanged) {
			smConfig.plan = plan;
			write(SM_CONFIG_PATH, smConfig);
		}

		// 2. Schalter des Branches in slicemachine.config.json (features / featuresDisabled / adminSectionsDisabled)
		const planChain = getActivePlanChain(plan, gating.plans);
		const planFeatures = getActiveFeatures(planChain, gating.features);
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

function getActiveFeatures(
	planChain: string[],
	features: Record<string, { plans?: string[] }>
): string[] {
	return Object.entries(features ?? {})
		.filter(([, def]) => (def.plans ?? []).some((p) => planChain.includes(p)))
		.map(([id]) => id);
}
