/**
 * Write token of a Prismic repository. The local .env collects the tokens of all customers
 * (PRISMIC_WRITE_TOKEN_<REPO>, e.g. ubs-fitnessclub-neu → PRISMIC_WRITE_TOKEN_UBS_FITNESSCLUB_NEU),
 * so the right one applies after a branch switch; fallback PRISMIC_WRITE_TOKEN (Netlify: one per site).
 * Shared by scripts/push-models.js and the server (Design Studio).
 */

/** @param {string} repositoryName */
export function writeTokenVar(repositoryName) {
	return `PRISMIC_WRITE_TOKEN_${repositoryName.toUpperCase().replace(/[^A-Z0-9]+/g, '_')}`;
}

/**
 * @param {Record<string, string | undefined>} env
 * @param {string} repositoryName
 * @returns {string | undefined}
 */
export function prismicWriteToken(env, repositoryName) {
	return env[writeTokenVar(repositoryName)] || env.PRISMIC_WRITE_TOKEN || undefined;
}
