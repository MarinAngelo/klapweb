<script lang="ts">
	// Password field in the admin UI (new password, e.g. Seiten-Passwort). InputField.svelte is styled
	// for the website and has no password type → technical exception in scripts/check-form-controls.js
	export let id: string;
	export let name: string;
	export let label: string;
	export let minlength: number | undefined = undefined;
	export let required = false;
	export let autocomplete: 'new-password' | 'current-password' = 'new-password';
</script>

<div>
	<label for={id} class="admin-label">{label}</label>
	<input {id} {name} type="password" {autocomplete} {minlength} {required} class="admin-input" />
</div>
