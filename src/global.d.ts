declare namespace svelte.JSX {
	interface HTMLAttributes<T> {
		'netlify-honeypot'?: string;
	}
}

// Translations per language (scripts/vite-plugin-i18n.js)
declare module 'virtual:i18n' {
	export const dicts: Record<string, unknown>;
	export const keys: Set<string> | null;
	export const loaders: Record<string, () => Promise<{ default: unknown }>>;
}
