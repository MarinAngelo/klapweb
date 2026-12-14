<script lang="ts">
	import LoginCard from '$lib/components/auth/LoginCard.svelte';
	import AdminHeader from '$lib/components/admin/AdminHeader.svelte';
	import RememberMe from '$lib/components/auth/RememberMe.svelte';
	import CancelLogin from '$lib/components/auth/CancelLogin.svelte';
	import type { ActionData, PageData } from './$types';
	import { _ } from '$lib/stores/i18n';

	export let data: PageData;
	export let form: ActionData;

	type FeatureDef = { label: string; plans?: string[]; env?: string[]; branch?: boolean };
	type PlanDef = { label: string; extends?: string; allFeatures?: boolean };
	const featureDefs: Record<string, FeatureDef> = data.authenticated
		? ((data.features ?? {}) as Record<string, FeatureDef>)
		: {};
	const planDefs: Record<string, PlanDef> = data.authenticated
		? ((data.plans ?? {}) as Record<string, PlanDef>)
		: {};

	// Global plan definition (gating.json): minimum plan per feature
	const initialFeaturePlans: Record<string, string> = Object.fromEntries(
		Object.entries(featureDefs).map(([id, def]) => [id, def.plans?.[0] ?? ''])
	);
	let featurePlans: Record<string, string> = { ...initialFeaturePlans };
	$: changedFeaturePlans = Object.fromEntries(
		Object.entries(featurePlans).filter(([id, plan]) => plan !== initialFeaturePlans[id])
	);
	$: definitionChanged = Object.keys(changedFeaturePlans).length > 0;

	function getFeaturePlanList(featureId: string): string[] {
		return featureDefs[featureId]?.plans ?? [];
	}

	// Branch feature: code only on this branch (slicemachine.config.json «branchFeatures»)
	const isBranchFeature = (featureId: string) => !!featureDefs[featureId]?.branch;
	// Exclusive feature: core, but in no plan (gating.json), only on branches that switch it on
	const isExclusive = (featureId: string) =>
		!isBranchFeature(featureId) && getFeaturePlanList(featureId).length === 0;
	$: branchError = (form as { branchError?: string } | null)?.branchError ?? '';
	const branchFeatureList = Object.entries(
		(data.authenticated ? (data.branchFeatures ?? {}) : {}) as Record<
			string,
			{ label: string; env?: string[] }
		>
	).map(([id, def]) => ({ id, label: def.label, env: def.env ?? [] }));
	const exclusiveBranches: Record<string, string[]> = data.authenticated
		? ((data.exclusiveBranches ?? {}) as Record<string, string[]>)
		: {};
	$: exclusiveTitle = (featureId: string) =>
		`${$_('Eingeschaltet auf')}: ${exclusiveBranches[featureId]?.join(', ') || $_('keinem Branch')}`;

	// Overview of the whole gating.json
	type ItemKind =
		| 'customType'
		| 'customTypeField'
		| 'slice'
		| 'variation'
		| 'field'
		| 'overlay'
		| 'adminSection';
	type GatingItem = {
		kind: ItemKind;
		target: string;
		detail?: string;
		gate: { feature?: string; plan?: string };
	};
	const gatingItems: GatingItem[] = data.authenticated
		? ((data.gatingItems ?? []) as GatingItem[])
		: [];
	const kindOrder: ItemKind[] = [
		'customType',
		'customTypeField',
		'overlay',
		'slice',
		'variation',
		'field',
		'adminSection'
	];
	const kindLabels: Record<ItemKind, string> = {
		customType: 'Custom Types',
		customTypeField: 'Custom-Type-Felder',
		overlay: 'Tab-Overlays',
		slice: 'Slices',
		variation: 'Slice-Variationen',
		field: 'Slice-Felder',
		adminSection: 'Admin-Bereiche'
	};
	const planOrder = Object.keys(planDefs);

	function groupByKind(items: GatingItem[]) {
		return kindOrder
			.map((kind) => ({ kind, items: items.filter((item) => item.kind === kind) }))
			.filter((group) => group.items.length > 0);
	}

	function minPlanIndex(featureId: string): number {
		const indices = (featureDefs[featureId]?.plans ?? []).map((p) => planOrder.indexOf(p));
		return indices.length ? Math.min(...indices.map((i) => (i < 0 ? 999 : i))) : 999;
	}

	const featureOverview = Object.keys(featureDefs)
		.sort((a, b) => minPlanIndex(a) - minPlanIndex(b))
		.map((id) => ({
			id,
			label: featureDefs[id].label,
			plans: (featureDefs[id].plans ?? []).map((p) => planDefs[p]?.label ?? p),
			env: featureDefs[id].env ?? [],
			groups: groupByKind(gatingItems.filter((item) => item.gate.feature === id))
		}));

	const planOverview = planOrder
		.map((id) => ({
			id,
			label: planDefs[id].label,
			groups: groupByKind(gatingItems.filter((item) => item.gate.plan === id))
		}))
		.filter((plan) => plan.groups.length > 0);

	// Gates referencing a feature/plan that does not exist in gating.json (typos)
	const unknownGateItems = gatingItems.filter(
		(item) =>
			(item.gate.feature && !featureDefs[item.gate.feature]) ||
			(item.gate.plan && !planDefs[item.gate.plan])
	);

	let selectedPlan = data.authenticated ? data.currentPlan : '';
	let selectedFeatures: string[] = data.authenticated ? [...data.activeFeatures] : [];
	let disabledSections: string[] = data.authenticated
		? [...(data.adminSectionsDisabled ?? [])]
		: [];
	let passwordInput = '';
	// Error key returned by the login action (translated in the template)
	$: loginError = (form as { error?: string } | null)?.error ?? '';
	let showEnvWarning = data.authenticated && (data.missingEnv?.length ?? 0) > 0;

	function getMissingEnv(featureId: string): string[] {
		if (!data.authenticated) return [];
		return data.missingEnv?.find((e) => e.featureId === featureId)?.missing ?? [];
	}

	function getPlans() {
		if (!data.authenticated) return [];
		return Object.entries(data.plans ?? {}).map(([id, plan]: [string, any]) => ({
			id,
			label: plan.label
		}));
	}

	function getPlanChain(planKey: string): string[] {
		const chain: string[] = [];
		let key: string | undefined = planKey;
		while (key && !chain.includes(key)) {
			chain.push(key);
			key = planDefs[key]?.extends;
		}
		return chain;
	}

	// Features included in the currently selected (not yet saved) plan
	$: selectedPlanChain = getPlanChain(selectedPlan);
	// Same rule as planIncludesFeature() (gatingOverrides.js, server only): plan with
	// «allFeatures» (klap-web-ch) has every feature, also exclusive ones
	$: planHasAll = selectedPlanChain.some((p) => planDefs[p]?.allFeatures);
	$: planFeatures = Object.entries(featureDefs)
		.filter(([, def]) => planHasAll || (def.plans ?? []).some((p) => selectedPlanChain.includes(p)))
		.map(([id]) => id);

	$: allFeatures = Object.entries(featureDefs).map(([id, feature]) => ({
		id,
		label: feature.label,
		inPlan: planFeatures.includes(id)
	}));

	function toggleFeature(featureId: string) {
		if (selectedFeatures.includes(featureId)) {
			selectedFeatures = selectedFeatures.filter((f) => f !== featureId);
		} else {
			selectedFeatures = [...selectedFeatures, featureId];
		}
	}

	function toggleSection(id: string) {
		if (disabledSections.includes(id)) {
			disabledSections = disabledSections.filter((s) => s !== id);
		} else {
			disabledSections = [...disabledSections, id];
		}
	}

	type AdminSectionDef = { label: string; plan?: string; feature?: string; features?: string[] };
	const adminSectionDefs: Record<string, AdminSectionDef> = data.authenticated
		? ((data.adminSections ?? {}) as Record<string, AdminSectionDef>)
		: {};

	// Plan/feature gate from gating.json, evaluated against the current (unsaved) selection
	$: adminSectionList = Object.entries(adminSectionDefs).map(([id, def]) => ({
		id,
		label: def.label,
		gateLabel: [
			def.plan ? `${$_('ab')} ${planDefs[def.plan]?.label ?? def.plan}` : '',
			def.feature ? (featureDefs[def.feature]?.label ?? def.feature) : '',
			(def.features ?? []).map((f) => featureDefs[f]?.label ?? f).join(` ${$_('oder')} `)
		]
			.filter(Boolean)
			.join(' + '),
		gateActive:
			(!def.plan || selectedPlanChain.includes(def.plan)) &&
			(!def.feature || selectedFeatures.includes(def.feature)) &&
			(!def.features?.length || def.features.some((f) => selectedFeatures.includes(f)))
	}));

	function handleSave(e: Event) {
		const form = e.currentTarget as HTMLFormElement;
		const overridesInput = form.querySelector('input[name="overrides"]') as HTMLInputElement;
		if (overridesInput) {
			overridesInput.value = JSON.stringify(selectedFeatures);
		}
		const sectionsInput = form.querySelector(
			'input[name="admin_sections_disabled"]'
		) as HTMLInputElement;
		if (sectionsInput) {
			sectionsInput.value = JSON.stringify(disabledSections);
		}
	}
</script>

<svelte:head><title>{$_('Agency Gating Editor')}</title></svelte:head>

{#if !data.authenticated}
	<!-- Login in the look of the site (same as /admin) -->
	<LoginCard title={$_('Agency Gating Editor')} action="?/login">
		<p class="m-0 text-sm">{$_('Bitte geben Sie das Agentur-Passwort ein:')}</p>
		<input
			id="secret"
			name="secret"
			type="password"
			bind:value={passwordInput}
			aria-label={$_('Passwort')}
			placeholder={$_('Passwort eingeben')}
			autocomplete="current-password"
			required
			class="form-input"
		/>
		<RememberMe />
		{#if loginError}
			<p role="alert" class="m-0 text-sm text-red-600">{$_(loginError)}</p>
		{/if}
		<button type="submit" class="btn-solid rounded px-6 py-2 text-sm font-medium">
			{$_('Anmelden')}
		</button>
		<CancelLogin />
	</LoginCard>
{:else}
	<!-- Editor: neutral admin UI (app.css › Admin-UI), like /admin -->
	<div class="admin">
		<div class="admin-container">
			<AdminHeader title={$_('Agency Gating Editor')} backHref="/agency">
				<form method="POST" action="?/logout">
					<button type="submit" class="admin-btn">{$_('Abmelden')}</button>
				</form>
			</AdminHeader>

			<!-- Reminders: plan and switches live in slicemachine.config.json of this branch -->
			{#if data.justSaved && data.configUncommitted}
				<p class="admin-notice admin-notice-ok">
					✓ {$_('Gespeichert in slicemachine.config.json.')}
					<strong>{$_('Jetzt committen und deployen')}</strong>
					— {$_('sonst gelten Plan und Feature-Schalter nicht in Production.')}
				</p>
			{:else if data.configUncommitted}
				<p class="admin-notice admin-notice-warn">
					⚠ {$_('slicemachine.config.json hat nicht committete Änderungen')}
					— {$_('sonst gelten Plan und Feature-Schalter nicht in Production.')}
					<strong>{$_('Jetzt committen und deployen')}</strong>.
				</p>
			{/if}
			{#if data.legacyMissing?.length}
				<p class="admin-notice admin-notice-warn">
					⚠ {$_(
						'Diese Schalter stehen nur in der alten lokalen Datei gating.overrides.json und gelten nicht in Production'
					)}:
					<span class="admin-mono">{data.legacyMissing.join(', ')}</span>.
					{$_('Unten anwählen und speichern, dann committen.')}
				</p>
			{/if}

			{#if (data.missingEnv?.length ?? 0) > 0}
				<button
					type="button"
					class="admin-notice admin-notice-warn w-full cursor-pointer text-left"
					on:click={() => (showEnvWarning = true)}
				>
					⚠ {data.missingEnv?.length}
					{data.missingEnv?.length === 1
						? $_('aktives Feature mit fehlenden Umgebungsvariablen')
						: $_('aktive Features mit fehlenden Umgebungsvariablen')}
					— {$_('Details anzeigen')}
				</button>
			{/if}

			<form method="POST" action="?/save" on:submit={handleSave} class="admin-card">
				<div class="mb-4">
					<label for="plan" class="admin-label">{$_('Plan')}</label>
					<select id="plan" name="plan" bind:value={selectedPlan} class="admin-input">
						{#each getPlans() as { id, label }}
							<option value={id}>{label}</option>
						{/each}
					</select>
				</div>

				<fieldset class="admin-fieldset">
					<legend>{$_('Features')}</legend>
					<div class="grid gap-2 sm:grid-cols-2">
						{#each allFeatures as { id, label, inPlan }}
							<label class="flex cursor-pointer items-center gap-2 text-sm">
								<input
									type="checkbox"
									class="admin-checkbox"
									checked={selectedFeatures.includes(id)}
									on:change={() => toggleFeature(id)}
								/>
								<span>
									{label}
									{#if inPlan}
										<span class="admin-badge admin-badge-blue">{$_('im Plan')}</span>
									{:else if isBranchFeature(id)}
										<span class="admin-badge admin-badge-yellow">{$_('nur dieser Branch')}</span>
									{:else if isExclusive(id)}
										<span class="admin-badge" title={exclusiveTitle(id)}>{$_('exklusiv')}</span>
									{/if}
									{#if getMissingEnv(id).length > 0}
										<span
											class="admin-badge admin-badge-yellow"
											title="{$_('Fehlende Umgebungsvariablen')}: {getMissingEnv(id).join(', ')}"
										>
											⚠ Env
										</span>
									{/if}
								</span>
							</label>
						{/each}
					</div>
				</fieldset>

				<input type="hidden" name="overrides" value={JSON.stringify(selectedFeatures)} />
				<input
					type="hidden"
					name="admin_sections_disabled"
					value={JSON.stringify(disabledSections)}
				/>

				<fieldset class="admin-fieldset">
					<legend>{$_('Admin-Bereiche')}</legend>
					<div class="grid gap-2 sm:grid-cols-2">
						{#each adminSectionList as section}
							<label
								class="flex cursor-pointer items-center gap-2 text-sm"
								class:admin-muted={!section.gateActive}
							>
								<input
									type="checkbox"
									class="admin-checkbox"
									checked={section.gateActive && !disabledSections.includes(section.id)}
									disabled={!section.gateActive}
									on:change={() => toggleSection(section.id)}
								/>
								<span>
									{section.label}
									{#if section.gateLabel}
										<span class="admin-badge" title={$_('Gate in gating.json')}
											>{section.gateLabel}</span
										>
									{/if}
								</span>
							</label>
						{/each}
					</div>
				</fieldset>

				<p class="admin-hint mb-2">
					{$_(
						'Plan und Schalter werden in slicemachine.config.json dieses Branches gespeichert. Danach committen und deployen, damit sie auch in Production gelten.'
					)}
				</p>
				<button
					type="submit"
					class="admin-btn admin-btn-primary"
					disabled={!data.canEditDefinition}
					title={data.canEditDefinition ? undefined : $_('Nur auf dem lokalen Dev-Server möglich')}
					>{$_('Speichern')}</button
				>
			</form>

			<div class="admin-notice">
				<p><strong>{$_('Übersicht')}</strong></p>
				<p>{$_('Plan')}: {getPlans().find((p) => p.id === selectedPlan)?.label}</p>
				<p>{$_('Plan-Features')}: {planFeatures.join(', ') || $_('keine')}</p>
				<p>
					<strong>{$_('Ausgewählte Features')}:</strong>
					{selectedFeatures.join(', ') || $_('keine')}
				</p>
				<p class="admin-muted text-sm">
					{$_('Zusätzlich')}: {selectedFeatures
						.filter((f) => !planFeatures.includes(f))
						.join(', ') || $_('keine')} / {$_('Entfernt')}: {planFeatures
						.filter((f) => !selectedFeatures.includes(f))
						.join(', ') || $_('keine')}
				</p>
			</div>

			{#if data.canEditDefinition}
				<!-- Branch features: code only on this branch, defined in its slicemachine.config.json -->
				<section class="admin-card">
					<h2 class="admin-card-title">{$_('Features nur auf diesem Branch')}</h2>
					<p class="admin-hint mb-3">
						{$_(
							'Für Code, der nur auf diesem Branch existiert: gespeichert in slicemachine.config.json («branchFeatures»), nie in main. Einschalten oben unter «Features», im Code abfragen mit branchFeatureActive(). klap-web-ch hat sie immer.'
						)}
					</p>
					{#if branchFeatureList.length}
						<ul class="mb-4 flex flex-col">
							{#each branchFeatureList as feature}
								<li
									class="flex flex-wrap items-center justify-between gap-3 border-b border-gray-100 py-2 text-sm"
								>
									<span>
										{feature.label}
										<code class="admin-mono admin-muted">{feature.id}</code>
										{#if feature.env.length}
											<span class="admin-muted text-xs">Env: {feature.env.join(', ')}</span>
										{/if}
									</span>
									<form method="POST" action="?/removeBranchFeature">
										<input type="hidden" name="id" value={feature.id} />
										<button type="submit" class="admin-link-danger">{$_('Löschen')}</button>
									</form>
								</li>
							{/each}
						</ul>
					{/if}
					<form method="POST" action="?/saveBranchFeature" class="grid gap-3 sm:grid-cols-3">
						<label class="admin-label"
							>ID
							<input name="id" required pattern="[a-z][a-z0-9_]*" class="admin-input" />
						</label>
						<label class="admin-label"
							>Label
							<input name="label" required class="admin-input" />
						</label>
						<label class="admin-label"
							>{$_('Env-Vars (optional)')}
							<input name="env" class="admin-input" placeholder="API_KEY, …" />
						</label>
						{#if branchError}
							<p role="alert" class="m-0 text-sm text-red-600 sm:col-span-3">{$_(branchError)}</p>
						{/if}
						<div class="sm:col-span-3">
							<button type="submit" class="admin-btn admin-btn-primary"
								>{$_('Branch-Feature speichern')}</button
							>
						</div>
					</form>
				</section>

				<form method="POST" action="?/savePlanDefinition" class="admin-card">
					<input type="hidden" name="feature_plans" value={JSON.stringify(changedFeaturePlans)} />
					<h2 class="admin-card-title">{$_('Plan-Definition (global)')}</h2>
					<p class="admin-notice admin-notice-warn">
						⚠ {$_(
							'Ändert gating.json – gilt nach Commit und Merge für alle Branches bzw. Kunden, nicht nur für dieses Projekt.'
						)}
					</p>
					<p class="admin-hint mb-2">
						{$_(
							'«Exklusiv»: Funktion ist im Kern, aber in keinem Plan — nur Branches, die sie oben unter «Features» einschalten, haben sie.'
						)}
					</p>
					<div class="mb-4 flex flex-col">
						{#each allFeatures.filter((f) => !isBranchFeature(f.id)) as { id, label }}
							<div
								class="flex flex-wrap items-center justify-between gap-3 border-b border-gray-100 py-2"
							>
								<label for="def-{id}" class="text-sm">
									{label}
									{#if getFeaturePlanList(id).length > 1}
										<span class="admin-badge" title={getFeaturePlanList(id).join(', ')}
											>{$_('Mehrere Pläne')}</span
										>
									{/if}
								</label>
								<select
									id="def-{id}"
									bind:value={featurePlans[id]}
									class="admin-input admin-input-sm w-auto"
								>
									<option value="">{$_('Exklusiv (kein Plan)')}</option>
									{#each getPlans() as plan}
										<option value={plan.id}>{$_('ab')} {plan.label}</option>
									{/each}
								</select>
							</div>
						{/each}
					</div>
					<button type="submit" class="admin-btn admin-btn-primary" disabled={!definitionChanged}>
						{$_('Plan-Definition speichern')}
					</button>
				</form>
			{/if}

			<section class="admin-card">
				<h2 class="admin-card-title">{$_('Gating-Übersicht')}</h2>
				<p class="admin-intro">
					{$_(
						'Alle Einträge aus gating.json: welche Custom Types, Slices, Variationen und Felder zu welchem Feature bzw. Plan gehören. Abgeblendet = mit der aktuellen Auswahl inaktiv.'
					)}
				</p>

				{#if unknownGateItems.length > 0}
					<div class="admin-notice admin-notice-error">
						<strong>⚠ {$_('Unbekannte Features oder Pläne referenziert')}:</strong>
						<ul class="mt-1 list-disc pl-5">
							{#each unknownGateItems as item}
								<li>
									<code class="admin-mono"
										>{item.target}{item.detail ? ` → ${item.detail}` : ''}</code
									>
									({item.gate.feature ?? item.gate.plan})
								</li>
							{/each}
						</ul>
					</div>
				{/if}

				<h3 class="mb-3 mt-4">{$_('Nach Feature')}</h3>
				{#each featureOverview as feature}
					<div
						class="mb-3 rounded-md border border-gray-200 p-3"
						class:opacity-50={!selectedFeatures.includes(feature.id)}
					>
						<div class="mb-2 flex flex-wrap items-center gap-2">
							<strong>{feature.label}</strong>
							<code class="admin-mono admin-muted">{feature.id}</code>
							{#each feature.plans as plan}
								<span class="admin-badge">{$_('ab')} {plan}</span>
							{:else}
								{#if isBranchFeature(feature.id)}
									<span class="admin-badge admin-badge-yellow">{$_('nur dieser Branch')}</span>
								{:else}
									<span class="admin-badge admin-badge-yellow">{$_('exklusiv')}</span>
									<span class="admin-muted text-xs">{exclusiveTitle(feature.id)}</span>
								{/if}
							{/each}
						</div>
						{#if feature.env.length}
							<div class="admin-muted mb-2 text-xs">Env: {feature.env.join(', ')}</div>
						{/if}
						{#if feature.groups.length}
							{#each feature.groups as group}
								<div class="mb-1 flex flex-wrap items-baseline gap-2 text-sm">
									<span class="admin-muted w-28 shrink-0 text-xs">{$_(kindLabels[group.kind])}</span
									>
									<div class="flex flex-wrap gap-1">
										{#each group.items as item}
											<code class="admin-mono rounded bg-gray-100 px-1.5 py-0.5"
												>{item.target}{item.detail ? ` → ${item.detail}` : ''}</code
											>
										{/each}
									</div>
								</div>
							{/each}
						{:else}
							<div class="admin-muted text-xs">
								{$_('Keine Zuordnung in gating.json (nur im Code abgefragt)')}
							</div>
						{/if}
					</div>
				{/each}

				{#if planOverview.length}
					<h3 class="mb-3 mt-6">{$_('Nach Plan (ohne Feature)')}</h3>
					{#each planOverview as plan}
						<div
							class="mb-3 rounded-md border border-gray-200 p-3"
							class:opacity-50={!selectedPlanChain.includes(plan.id)}
						>
							<div class="mb-2 flex flex-wrap items-center gap-2">
								<strong>{$_('ab')} {plan.label}</strong>
								<code class="admin-mono admin-muted">{plan.id}</code>
							</div>
							{#each plan.groups as group}
								<div class="mb-1 flex flex-wrap items-baseline gap-2 text-sm">
									<span class="admin-muted w-28 shrink-0 text-xs">{$_(kindLabels[group.kind])}</span
									>
									<div class="flex flex-wrap gap-1">
										{#each group.items as item}
											<code class="admin-mono rounded bg-gray-100 px-1.5 py-0.5"
												>{item.target}{item.detail ? ` → ${item.detail}` : ''}</code
											>
										{/each}
									</div>
								</div>
							{/each}
						</div>
					{/each}
				{/if}
			</section>
		</div>
	</div>
{/if}

{#if showEnvWarning && data.authenticated}
	<!-- svelte-ignore a11y-click-events-have-key-events a11y-no-static-element-interactions -->
	<div class="admin admin-modal-backdrop min-h-0" on:click={() => (showEnvWarning = false)}>
		<div class="admin-modal" role="dialog" aria-modal="true" on:click|stopPropagation>
			<h2 class="mb-3">⚠ {$_('Fehlende Umgebungsvariablen')}</h2>
			<p class="admin-intro">
				{$_(
					'Für folgende aktive Features sind benötigte Umgebungsvariablen nicht gesetzt. Die betroffenen Funktionen (z.B. E-Mail-Versand, Datenbankzugriff) werden nicht funktionieren.'
				)}
			</p>

			{#each data.missingEnv ?? [] as entry}
				<div class="mb-3">
					<strong>{entry.label}</strong>
					<ul class="mt-1 list-disc pl-5">
						{#each entry.missing as name}
							<li><code class="admin-mono">{name}</code></li>
						{/each}
					</ul>
				</div>
			{/each}

			<p class="admin-hint mb-4">
				<strong>{$_('Setzen')}:</strong>
				{$_('Lokal in der Datei')} <code class="admin-mono">.env</code>, {$_('auf Netlify unter')}
				<strong>Site Settings → Environment variables</strong>. {$_(
					'Hinweis: Die Absender-E-Mail ist keine Variable mehr, sie steht in Prismic unter Einstellungen → «Absender-E-Mail».'
				)}
			</p>

			<button
				type="button"
				class="admin-btn admin-btn-primary"
				on:click={() => (showEnvWarning = false)}
			>
				{$_('Verstanden')}
			</button>
		</div>
	</div>
{/if}
