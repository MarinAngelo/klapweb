#!/usr/bin/env node
/**
 * Pushes the generated models (Custom Types + Shared Slices) to Prismic via the Types API,
 * authenticated with the repository's write token (PRISMIC_WRITE_TOKEN) instead of a user login.
 * Alternative to «Push» in Slice Machine, e.g. when the customer owns the Prismic account alone.
 *
 *   node scripts/push-models.js            → shows what would change (nothing is written)
 *   node scripts/push-models.js --apply    → inserts new and updates changed models
 *
 * - Repository from slicemachine.config.json, token PRISMIC_WRITE_TOKEN_<REPO> (fallback
 *   PRISMIC_WRITE_TOKEN) from the environment or .env — src/lib/prismicWriteToken.js
 * - Models: src/lib/slices/<Slice>/model.json and customtypes/<type>/index.json — run
 *   `node scripts/build-customtypes.js` first (npm run push:models does it)
 * - Never deletes: models that exist only in Prismic are listed, nothing more
 * - Slice screenshots (imageUrl) uploaded by Slice Machine are kept when the local one is empty
 */
import { existsSync, readFileSync, readdirSync } from 'fs';
import { join } from 'path';
import { prismicWriteToken, writeTokenVar } from '../src/lib/prismicWriteToken.js';

const API = 'https://customtypes.prismic.io';
const apply = process.argv.includes('--apply');

const smConfig = JSON.parse(readFileSync('slicemachine.config.json', 'utf-8'));
const repository = smConfig.repositoryName;
if (existsSync('.env')) process.loadEnvFile('.env');
const token = prismicWriteToken(process.env, repository);

if (!token) {
	console.error(
		`✗ Kein Write-Token für «${repository}»: ${writeTokenVar(repository)} in .env eintragen.`
	);
	console.error('  Prismic › Settings › API & Security › Write APIs › Token erstellen.');
	process.exit(1);
}
// Placeholder (e.g. «…» from the docs) instead of a real token → fetch would crash on the header
if (!/^[\x21-\x7e]+$/.test(token)) {
	console.error(
		`✗ ${writeTokenVar(repository)} in .env enthält keinen gültigen Token (Platzhalter?).`
	);
	console.error(
		'  Prismic › Settings › API & Security › Write APIs › Token kopieren und eintragen.'
	);
	process.exit(1);
}

const headers = {
	repository,
	Authorization: `Bearer ${token}`,
	'Content-Type': 'application/json'
};

async function api(method, path, body) {
	const res = await fetch(API + path, {
		method,
		headers,
		body: body ? JSON.stringify(body) : undefined
	});
	if (!res.ok) {
		const text = await res.text().catch(() => '');
		const hint =
			res.status === 401 || res.status === 403
				? ` — Token gehört nicht zum Repository «${repository}» oder ist ungültig`
				: '';
		throw new Error(`${method} ${path}: HTTP ${res.status}${hint}${text ? `\n  ${text}` : ''}`);
	}
	return res.status === 204 || res.status === 201 ? null : res.json();
}

function readJson(file) {
	return JSON.parse(readFileSync(file, 'utf-8'));
}

function localSlices() {
	const out = [];
	for (const lib of smConfig.libraries ?? ['./src/lib/slices']) {
		if (!existsSync(lib)) continue;
		for (const dir of readdirSync(lib, { withFileTypes: true })) {
			const file = join(lib, dir.name, 'model.json');
			if (dir.isDirectory() && existsSync(file)) out.push(readJson(file));
		}
	}
	return out;
}

function localCustomTypes() {
	const out = [];
	for (const dir of readdirSync('customtypes', { withFileTypes: true })) {
		if (!dir.isDirectory() || dir.name.startsWith('_')) continue;
		const file = join('customtypes', dir.name, 'index.json');
		if (existsSync(file)) out.push(readJson(file));
	}
	return out;
}

/** Stable JSON (sorted keys) for comparing local and remote models */
function canonical(value) {
	if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
	if (value && typeof value === 'object') {
		return `{${Object.keys(value)
			.filter((key) => value[key] !== undefined)
			.sort()
			.map((key) => `${JSON.stringify(key)}:${canonical(value[key])}`)
			.join(',')}}`;
	}
	return JSON.stringify(value);
}

/** Keep screenshots uploaded by Slice Machine: local imageUrl is empty, Prismic has the S3 URL */
function withRemoteImages(local, remote) {
	if (!remote) return local;
	const images = new Map((remote.variations ?? []).map((v) => [v.id, v.imageUrl]));
	return {
		...local,
		variations: (local.variations ?? []).map((v) =>
			!v.imageUrl && images.get(v.id) ? { ...v, imageUrl: images.get(v.id) } : v
		)
	};
}

/** Remote fields the local models do not carry (e.g. hash) must not count as a change */
function comparable(remote, local) {
	if (!remote) return remote;
	const out = {};
	for (const key of Object.keys(local)) out[key] = remote[key];
	return out;
}

/**
 * Properties Prismic drops when saving (unknown to its field types). Our models use them
 * (e.g. Number default_value for the code), so they would count as a change on every run.
 */
const DROPPED_BY_PRISMIC = {
	Number: ['default_value'],
	Text: ['multiLine'],
	Slices: ['description']
};

function withoutDropped(value) {
	if (Array.isArray(value)) return value.map(withoutDropped);
	if (!value || typeof value !== 'object') return value;
	const out = {};
	for (const [key, child] of Object.entries(value)) out[key] = withoutDropped(child);
	for (const key of DROPPED_BY_PRISMIC[value.type] ?? []) {
		delete out[key];
		if (out.config) delete out.config[key];
	}
	return out;
}

function plan(kind, locals, remotes, prepare = (l) => l) {
	const byId = new Map(remotes.map((r) => [r.id, r]));
	const steps = [];
	for (const local of locals) {
		const remote = byId.get(local.id);
		const model = prepare(local, remote);
		if (!remote) steps.push({ kind, action: 'insert', model });
		else if (
			canonical(withoutDropped(model)) !== canonical(withoutDropped(comparable(remote, model)))
		)
			steps.push({ kind, action: 'update', model });
	}
	const localIds = new Set(locals.map((l) => l.id));
	const remoteOnly = remotes.filter((r) => !localIds.has(r.id)).map((r) => r.id);
	return { steps, remoteOnly };
}

const [remoteSlices, remoteTypes] = await Promise.all([
	api('GET', '/slices'),
	api('GET', '/customtypes')
]);

const slices = plan('slices', localSlices(), remoteSlices, withRemoteImages);
const types = plan('customtypes', localCustomTypes(), remoteTypes);
// Slices first: custom types reference them in their slice zones
const steps = [...slices.steps, ...types.steps];

console.log(`Prismic-Repository: ${repository}`);
const label = { slices: 'Inhalts-Element', customtypes: 'Inhalts-Typ' };
const verb = { insert: 'neu', update: 'geändert' };
if (!steps.length) console.log('✓ Alle Modelle sind aktuell.');
for (const step of steps) {
	console.log(`  ${verb[step.action].padEnd(9)} ${label[step.kind]} ${step.model.id}`);
}
for (const id of slices.remoteOnly) console.log(`  nur in Prismic (bleibt): Inhalts-Element ${id}`);
for (const id of types.remoteOnly) console.log(`  nur in Prismic (bleibt): Inhalts-Typ ${id}`);

if (!steps.length) process.exit(0);
if (!apply) {
	console.log('\nNichts übertragen. Übertragen mit: npm run push:models -- --apply');
	process.exit(0);
}

for (const step of steps) {
	await api('POST', `/${step.kind}/${step.action}`, step.model);
	console.log(`✓ ${label[step.kind]} ${step.model.id} ${verb[step.action]} übertragen`);
}
console.log(`✓ ${steps.length} Modell(e) übertragen.`);
