import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';

const allowedFiles = new Set([
	'src/lib/components/InputField.svelte',
	'src/lib/components/Checkbox.svelte',
	'src/lib/components/FileField.svelte',
	// Admin input field (InputField has no password/date types and is styled for the website)
	'src/lib/components/admin/AdminInput.svelte',
	// Row/«Alle auswählen» checkbox for admin tables with AdminBulkActions
	'src/lib/components/admin/AdminSelectBox.svelte',
	// Mailed login code (InputField has no digit keyboard and no autocomplete="one-time-code")
	'src/lib/components/auth/CodeInput.svelte'
]);
const controlPattern = /<\s*(input|select|textarea)\b/i;
const technicalPattern = /type\s*=\s*["'](?:hidden|color)["']/i;

/**
 * Form controls on added lines of the staged diff against `base` («file: line»). Whitespace is
 * ignored: re-indenting an existing field (e.g. wrapping a section) does not count as adding it.
 */
function addedControls(base) {
	let diff;
	try {
		diff = execFileSync(
			'git',
			['diff', '--cached', '--unified=0', '--ignore-all-space', base, '--', '*.svelte'],
			{
				encoding: 'utf8',
				maxBuffer: 64 * 1024 * 1024
			}
		);
	} catch (error) {
		console.error('Formularfeld-Check konnte git diff nicht lesen.');
		process.exit(error.status || 1);
	}
	let currentFile = '';
	const found = [];
	for (const line of diff.split('\n')) {
		const fileMatch = line.match(/^\+\+\+ b\/(.+)$/);
		if (fileMatch) {
			currentFile = fileMatch[1];
			continue;
		}
		if (!line.startsWith('+') || line.startsWith('+++') || !controlPattern.test(line)) continue;
		if (allowedFiles.has(currentFile) || technicalPattern.test(line)) continue;
		found.push(`${currentFile}: ${line.slice(1).trim()}`);
	}
	return found;
}

let violations = addedControls('HEAD');
// During a merge every line of the merged branch counts as added against HEAD. Only report
// lines that are new against both parents (written while resolving), not code already in main.
const gitDir = execFileSync('git', ['rev-parse', '--git-dir'], { encoding: 'utf8' }).trim();
if (violations.length > 0 && existsSync(`${gitDir}/MERGE_HEAD`)) {
	const newAgainstMerged = new Set(addedControls('MERGE_HEAD'));
	violations = violations.filter((v) => newAgainstMerged.has(v));
}

if (violations.length > 0) {
	console.error('Direkte benutzereingaberelevante HTML-Felder sind nicht erlaubt:');
	console.error(violations.join('\n'));
	console.error(
		'Bitte InputField.svelte verwenden oder einen dokumentierten technischen Sonderfall schaffen.'
	);
	process.exit(1);
}

console.log('Formularfeld-Check erfolgreich.');
