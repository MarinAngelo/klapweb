import { describe, expect, it } from 'vitest';
import { prismicWriteToken, writeTokenVar } from './prismicWriteToken.js';

describe('prismicWriteToken', () => {
	it('derives the variable name from the repository', () => {
		expect(writeTokenVar('ubs-fitnessclub-neu')).toBe('PRISMIC_WRITE_TOKEN_UBS_FITNESSCLUB_NEU');
		expect(writeTokenVar('campelli2')).toBe('PRISMIC_WRITE_TOKEN_CAMPELLI2');
	});

	it('prefers the token of the repository, falls back to PRISMIC_WRITE_TOKEN', () => {
		const env = { PRISMIC_WRITE_TOKEN: 'fallback', PRISMIC_WRITE_TOKEN_MOVINGTOUCH: 'own' };
		expect(prismicWriteToken(env, 'movingtouch')).toBe('own');
		expect(prismicWriteToken(env, 'zfdy2')).toBe('fallback');
		expect(prismicWriteToken({}, 'zfdy2')).toBeUndefined();
	});
});
