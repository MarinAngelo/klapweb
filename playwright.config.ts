import { defineConfig, devices } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

/**
 * Browser tests (`npm run test:e2e`): the booking system end to end against an own dev server
 * (port 5179, independent of `npm run dev`). Uses the blob store and Prismic repo from `.env` —
 * only on a branch with a TEST store (main: Prismic repo «klapweb»). E-mails are never sent:
 * MAIL_CAPTURE_DIR writes them to test-mails, the tests read them from there.
 */
const PORT = 5179;
export const MAIL_DIR = resolve('test-mails');

// ADMIN_SECRET for the admin login, read from .env (never printed)
function envFile(): Record<string, string> {
	try {
		return Object.fromEntries(
			readFileSync('.env', 'utf8')
				.split('\n')
				.filter((line) => /^[A-Z_][A-Z0-9_]*=/.test(line))
				.map((line) => {
					const i = line.indexOf('=');
					return [line.slice(0, i), line.slice(i + 1).replace(/^["']|["']$/g, '')];
				})
		);
	} catch {
		return {};
	}
}
process.env.E2E_ADMIN_SECRET ??= envFile().ADMIN_SECRET ?? '';
process.env.E2E_MAIL_DIR = MAIL_DIR;

export default defineConfig({
	testDir: 'tests/e2e',
	// needs its own server without RESEND_API_KEY (playwright.ohne-mail.config.ts)
	testIgnore: '**/*.ohne-mail.spec.ts',
	fullyParallel: false,
	workers: 1,
	timeout: 90_000,
	expect: { timeout: 15_000 },
	reporter: [['list']],
	use: {
		baseURL: `http://localhost:${PORT}`,
		locale: 'de-CH',
		timezoneId: 'Europe/Zurich',
		trace: 'retain-on-failure',
		...devices['Desktop Chrome']
	},
	webServer: {
		command: `npx vite dev --port ${PORT} --strictPort`,
		url: `http://localhost:${PORT}/`,
		// Port 5179 belongs to these tests only (started with MAIL_CAPTURE_DIR); the tests fail if
		// no mail lands in MAIL_DIR, so a server without capture is noticed
		reuseExistingServer: true,
		timeout: 180_000,
		env: { MAIL_CAPTURE_DIR: MAIL_DIR }
	}
});
