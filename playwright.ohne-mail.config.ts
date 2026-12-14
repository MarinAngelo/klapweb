import { defineConfig } from '@playwright/test';
import base from './playwright.config';

/**
 * H9 (Mail-Versand fehlt): own dev server on port 5180 with an empty RESEND_API_KEY
 * (process.env has priority over .env). `npx playwright test -c playwright.ohne-mail.config.ts`
 */
const PORT = 5180;

export default defineConfig({
	...base,
	testIgnore: undefined,
	testMatch: '**/*.ohne-mail.spec.ts',
	use: { ...base.use, baseURL: `http://localhost:${PORT}` },
	webServer: {
		command: `npx vite dev --port ${PORT} --strictPort`,
		url: `http://localhost:${PORT}/`,
		reuseExistingServer: false,
		timeout: 180_000,
		env: { MAIL_CAPTURE_DIR: process.env.E2E_MAIL_DIR!, RESEND_API_KEY: '' }
	}
});
