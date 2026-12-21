import { describe, expect, it } from 'vitest';
import * as prismic from '@prismicio/client';
import { error, redirect } from '@sveltejs/kit';
import { isPrismicNotFound, rethrowUnlessNotFound } from './prismicErrors';

const status = (fn: () => void) => {
	try {
		fn();
		return 'returned';
	} catch (e: any) {
		return e.status ?? 'other';
	}
};

describe('prismicErrors', () => {
	it('N1 fehlendes Dokument = not found → Aufrufer wirft 404', () => {
		const e = new prismic.NotFoundError('No documents were returned', '', undefined);
		expect(isPrismicNotFound(e)).toBe(true);
		expect(status(() => rethrowUnlessNotFound(e, 'test'))).toBe('returned');
	});
	it('N2 Netzwerkfehler, Timeout, falsches Repository → 503', () => {
		expect(status(() => rethrowUnlessNotFound(new TypeError('fetch failed'), 'test'))).toBe(503);
		expect(status(() => rethrowUnlessNotFound(new Error('Prismic: keine Antwort'), 'test'))).toBe(
			503
		);
		const repo = new prismic.RepositoryNotFoundError('Repository not found', '', undefined);
		expect(isPrismicNotFound(repo)).toBe(false);
		expect(status(() => rethrowUnlessNotFound(repo, 'test'))).toBe(503);
	});
	it('N3 SvelteKit-Fehler und Weiterleitungen bleiben unverändert', () => {
		expect(status(() => rethrowUnlessNotFound(error(404, 'x'), 'test'))).toBe(404);
		let thrown: any;
		try {
			rethrowUnlessNotFound(redirect(303, '/login'), 'test');
		} catch (e) {
			thrown = e;
		}
		expect(thrown?.location).toBe('/login');
	});
});
