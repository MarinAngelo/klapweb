import { sveltekit } from '@sveltejs/kit/vite';
import { i18nPlugin } from './scripts/vite-plugin-i18n.js';
import { defineConfig } from 'vitest/config';

/**
 * Unit tests (`npm test`): pure logic only (slots, cancellation terms, discount codes …) —
 * no dev server, no Prismic, no blob store. Separate from vite.config.js so its dev plugins
 * (Prismic polling, Pagefind) never run in tests.
 */
export default defineConfig({
	plugins: [i18nPlugin(), sveltekit()],
	test: {
		include: ['src/**/*.test.{js,ts}'],
		environment: 'node',
		// The site's time zone: tests must not depend on the machine running them
		env: { TZ: 'Europe/Zurich' }
	}
});
