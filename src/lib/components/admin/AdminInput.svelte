<script lang="ts">
	// Input field of the admin UI (neutral .admin-* styles). InputField.svelte is styled for the
	// website and has no password/date types → technical exception in scripts/check-form-controls.js
	export let id: string;
	export let label: string;
	export let name: string | undefined = undefined;
	export let type: 'text' | 'password' | 'number' | 'date' = 'text';
	export let value: string | number | null = '';
	export let required = false;
	export let minlength: number | undefined = undefined;
	export let min: number | undefined = undefined;
	export let max: number | undefined = undefined;
	export let step: number | string | undefined = undefined;
	export let autocomplete: string | undefined = undefined;
	export let placeholder: string | undefined = undefined;
	/** Label only for screen readers (e.g. fields in a table row) */
	export let hideLabel = false;
	export let small = false;

	// Svelte needs a static type for bind:value → set the value via events
	function onInput(event: Event) {
		const target = event.currentTarget as HTMLInputElement;
		value = type === 'number' ? (target.value === '' ? null : Number(target.value)) : target.value;
	}
</script>

<div>
	<label for={id} class={hideLabel ? 'sr-only' : 'admin-label'}>{label}</label>
	<input
		{id}
		{name}
		{type}
		value={value ?? ''}
		on:input={onInput}
		{required}
		{minlength}
		{min}
		{max}
		{step}
		{autocomplete}
		{placeholder}
		class={small ? 'admin-input admin-input-sm' : 'admin-input'}
	/>
</div>
