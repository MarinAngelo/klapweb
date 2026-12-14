/**
 * Local tests: every e-mail goes to MAIL_TEST_TO (.env) instead of the real recipient —
 * customers and the website operator never get mails from a developer's test.
 *
 * Only in the dev server (`npm run dev`), never in production, even if the variable is set
 * there by mistake. Installed once in hooks.server.ts by patching the Resend SDK
 * (emails.send/create and batch.send/create), so no sending code can bypass it.
 * The original recipients are put in front of the subject: «[TEST → kunde@… ] Betreff».
 * Netlify Functions (netlify/functions/*) run outside SvelteKit and are not covered.
 *
 * Automated tests: MAIL_CAPTURE_DIR (dev server only) sends nothing at all — every mail is
 * written as JSON into that folder (recipients, subject, html, text, attachment names/sizes),
 * so the browser tests (tests/e2e) can check them. Has priority over MAIL_TEST_TO.
 */
import { Resend } from 'resend';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

type Payload = {
	to?: string | string[];
	cc?: string | string[];
	bcc?: string | string[];
	subject?: string;
	[key: string]: unknown;
};

const list = (v: string | string[] | undefined) => (Array.isArray(v) ? v : v ? [v] : []);

function redirect(payload: Payload, target: string): Payload {
	const original = [...list(payload.to), ...list(payload.cc), ...list(payload.bcc)];
	return {
		...payload,
		to: target,
		cc: undefined,
		bcc: undefined,
		subject: `[TEST → ${original.join(', ') || '–'}] ${payload.subject ?? ''}`
	};
}

let installed = false;

export function installMailRedirect(target: string) {
	if (installed || !target) return;
	installed = true;
	const client = new Resend('re_redirect');
	const emails = Object.getPrototypeOf(client.emails);
	const batch = Object.getPrototypeOf(client.batch);
	const create = emails.create;
	emails.create = function (payload: Payload, options?: unknown) {
		return create.call(this, redirect(payload, target), options);
	};
	const batchCreate = batch.create;
	batch.create = function (payload: Payload[], options?: unknown) {
		return batchCreate.call(
			this,
			payload.map((p) => redirect(p, target)),
			options
		);
	};
	console.warn(`[mail] Testmodus: alle E-Mails gehen an ${target} (MAIL_TEST_TO in .env)`);
}

type Attachment = { filename?: string; content?: string | Buffer | Uint8Array };

let captureCount = 0;

function capture(dir: string, payload: Payload) {
	const id = `captured-${Date.now()}-${++captureCount}`;
	const attachments = ((payload.attachments as Attachment[] | undefined) ?? []).map((a) => ({
		filename: a.filename ?? '',
		size:
			typeof a.content === 'string'
				? Buffer.from(a.content, 'base64').length
				: (a.content?.length ?? 0)
	}));
	// The test runner may have emptied the folder since the start
	mkdirSync(dir, { recursive: true });
	writeFileSync(
		join(dir, `${id}.json`),
		JSON.stringify({ ...payload, attachments, capturedAt: new Date().toISOString() }, null, 2)
	);
	return id;
}

export function installMailCapture(dir: string) {
	if (installed || !dir) return;
	installed = true;
	mkdirSync(dir, { recursive: true });
	const client = new Resend('re_capture');
	const emails = Object.getPrototypeOf(client.emails);
	const batch = Object.getPrototypeOf(client.batch);
	emails.create = async (payload: Payload) => ({
		data: { id: capture(dir, payload) },
		error: null
	});
	batch.create = async (payload: Payload[]) => ({
		data: { data: payload.map((p) => ({ id: capture(dir, p) })) },
		error: null
	});
	console.warn(`[mail] Capture: keine E-Mails werden verschickt, Ablage in ${dir}`);
}
