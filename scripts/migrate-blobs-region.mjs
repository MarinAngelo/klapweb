#!/usr/bin/env node
/**
 * Copies Netlify Blobs stores of a site from one region to another (default us-east-2 → eu-central-1),
 * keys, contents and metadata, then compares every entry. Order of a migration: docs/blobs-region.md
 *
 *   node scripts/migrate-blobs-region.mjs                       dry run: what would be copied
 *   node scripts/migrate-blobs-region.mjs --copy --confirm <site-name>
 *   node scripts/migrate-blobs-region.mjs --delete-source --confirm <site-name>
 *
 * Options:
 *   --from <region> / --to <region>   default us-east-2 / eu-central-1
 *   --site <site-id>                  default NETLIFY_SITE_ID (env or .env)
 *   --stores a,b                      only these stores (default: all stores in --from)
 *   --overwrite                       with --copy: overwrite entries that differ in the target
 *   --confirm <site-name>             required for --copy / --delete-source (Netlify site name)
 *
 * --copy never deletes. Re-running is safe: equal entries are skipped, differing ones are reported
 * as conflicts and kept (unless --overwrite). --delete-source only deletes source entries whose
 * copy in the target is identical (content + metadata), and only in stores without differences.
 * Token from NETLIFY_TOKEN. Prints store names, keys counts and key names on errors only — never
 * contents (personal data).
 */
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { getStore, listStores } from '@netlify/blobs';

const REGIONS = ['us-east-1', 'us-east-2', 'eu-central-1', 'ap-southeast-1', 'ap-southeast-2'];

function parseArgs(argv) {
	const args = { from: 'us-east-2', to: 'eu-central-1', copy: false, deleteSource: false };
	for (let i = 0; i < argv.length; i++) {
		const a = argv[i];
		const next = () => {
			const v = argv[++i];
			if (!v || v.startsWith('--')) throw new Error(`${a} braucht einen Wert`);
			return v;
		};
		if (a === '--from') args.from = next();
		else if (a === '--to') args.to = next();
		else if (a === '--site') args.site = next();
		else if (a === '--stores')
			args.stores = next()
				.split(',')
				.map((s) => s.trim())
				.filter(Boolean);
		else if (a === '--confirm') args.confirm = next();
		else if (a === '--copy') args.copy = true;
		else if (a === '--delete-source') args.deleteSource = true;
		else if (a === '--overwrite') args.overwrite = true;
		else if (a === '--help' || a === '-h') args.help = true;
		else throw new Error(`Unbekannte Option: ${a}`);
	}
	return args;
}

function dotenv() {
	if (!existsSync('.env')) return {};
	return Object.fromEntries(
		readFileSync('.env', 'utf8')
			.split('\n')
			.filter((l) => /^[A-Z_][A-Z0-9_]*=/.test(l))
			.map((l) => {
				const i = l.indexOf('=');
				return [l.slice(0, i), l.slice(i + 1).replace(/^["']|["']$/g, '')];
			})
	);
}

const sha = (buf) => createHash('sha256').update(new Uint8Array(buf)).digest('hex');
const metaKey = (m) => JSON.stringify(m ?? {}, Object.keys(m ?? {}).sort());

async function siteName(siteID, token) {
	const res = await fetch(`https://api.netlify.com/api/v1/sites/${siteID}`, {
		headers: { authorization: `Bearer ${token}` }
	});
	if (!res.ok) throw new Error(`Site ${siteID} nicht abrufbar (HTTP ${res.status})`);
	return (await res.json()).name;
}

/** Runs fn over items with limited parallelism */
async function pool(items, size, fn) {
	let i = 0;
	await Promise.all(
		Array.from({ length: Math.min(size, items.length) }, async () => {
			while (i < items.length) await fn(items[i++]);
		})
	);
}

async function entry(store, key) {
	const r = await store.getWithMetadata(key, { type: 'arrayBuffer', consistency: 'strong' });
	return r ? { data: r.data, hash: sha(r.data), meta: r.metadata ?? {} } : null;
}

async function main() {
	const args = parseArgs(process.argv.slice(2));
	if (args.help) {
		console.log(
			readFileSync(new URL(import.meta.url))
				.toString()
				.split('*/')[0]
		);
		return;
	}
	for (const r of [args.from, args.to]) {
		if (!REGIONS.includes(r))
			throw new Error(`Ungültige Region ${r} (erlaubt: ${REGIONS.join(', ')})`);
	}
	if (args.from === args.to) throw new Error('--from und --to sind gleich');
	if (args.copy && args.deleteSource)
		throw new Error('--copy und --delete-source nacheinander ausführen, nicht zusammen');

	const env = { ...dotenv(), ...process.env };
	const siteID = args.site ?? env.NETLIFY_SITE_ID;
	const token = env.NETLIFY_TOKEN;
	if (!siteID || !token) throw new Error('NETLIFY_SITE_ID / NETLIFY_TOKEN fehlen (env oder .env)');

	const name = await siteName(siteID, token);
	const mode = args.copy ? 'KOPIEREN' : args.deleteSource ? 'QUELLE LÖSCHEN' : 'TROCKENLAUF';
	console.log(`Site: ${name}  ·  ${args.from} → ${args.to}  ·  ${mode}`);
	if ((args.copy || args.deleteSource) && args.confirm !== name) {
		throw new Error(`Zum Schreiben/Löschen: --confirm ${name}`);
	}

	const base = { siteID, token, consistency: 'strong' };
	const storeOf = (store, region) => getStore({ name: store, ...base, region });
	const { stores: sourceStores } = await listStores({ siteID, token, region: args.from });
	const stores = args.stores ?? sourceStores;

	let problems = 0;
	const rows = [];
	for (const store of stores) {
		const src = storeOf(store, args.from);
		const dst = storeOf(store, args.to);
		const srcKeys = (await src.list()).blobs.map((b) => b.key);
		const dstKeysBefore = new Set((await dst.list()).blobs.map((b) => b.key));
		const stat = { copied: 0, equal: 0, missing: 0, conflict: [], deleted: 0 };

		await pool(srcKeys, 8, async (key) => {
			const s = await entry(src, key);
			if (!s) return; // deleted meanwhile
			const d = dstKeysBefore.has(key) ? await entry(dst, key) : null;
			const same = d && d.hash === s.hash && metaKey(d.meta) === metaKey(s.meta);
			if (same) {
				stat.equal++;
				return;
			}
			if (!args.copy) {
				if (d) stat.conflict.push(key);
				else stat.missing++;
				return;
			}
			if (d && !args.overwrite) {
				stat.conflict.push(key);
				return;
			}
			await dst.set(key, s.data, { metadata: s.meta });
			// Verify the written copy
			const check = await entry(dst, key);
			if (!check || check.hash !== s.hash || metaKey(check.meta) !== metaKey(s.meta)) {
				stat.conflict.push(key);
			} else stat.copied++;
		});

		if (args.deleteSource) {
			if (stat.missing || stat.conflict.length) {
				console.log(`  ${store}: nicht gelöscht — Ziel unvollständig oder abweichend`);
			} else {
				await pool(srcKeys, 8, async (key) => {
					await src.delete(key);
					stat.deleted++;
				});
			}
		}

		const dstCount = (await dst.list()).blobs.length;
		const srcCount = (await src.list()).blobs.length;
		// Dry run: missing entries are expected (not copied yet)
		if (stat.conflict.length || (args.deleteSource && stat.missing)) problems++;
		rows.push({
			store,
			quelle: srcKeys.length,
			ziel_vorher: dstKeysBefore.size,
			...(args.copy ? { kopiert: stat.copied } : { fehlt_im_ziel: stat.missing }),
			gleich: stat.equal,
			abweichend: stat.conflict.length,
			...(args.deleteSource && { geloescht: stat.deleted }),
			ziel_jetzt: dstCount,
			quelle_jetzt: srcCount
		});
		if (stat.conflict.length) {
			console.log(`  ${store}: abweichende Schlüssel: ${stat.conflict.slice(0, 20).join(', ')}`);
		}
	}

	console.table(rows);
	if (!args.copy && !args.deleteSource) {
		console.log('Trockenlauf — nichts geschrieben. Kopieren: --copy --confirm ' + name);
	}
	if (problems) {
		console.log(`${problems} Store(s) mit fehlenden oder abweichenden Einträgen.`);
		process.exitCode = 1;
	} else if (args.copy) {
		console.log('Alle Einträge im Ziel vorhanden und identisch.');
	}
}

main().catch((e) => {
	console.error('Fehler:', e.message);
	process.exit(1);
});
