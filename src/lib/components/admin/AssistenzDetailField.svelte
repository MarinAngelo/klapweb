<script lang="ts">
	/**
	 * One personal-detail field of an assistant in the admin (settings, applications).
	 * Select for fixed choices, otherwise input; AHV-Nr./IBAN/E-Mail/date are checked
	 * (CHECKED_DETAILS) — an invalid value blocks submitting via setCustomValidity.
	 */
	import { _ } from '$lib/stores/i18n';
	import {
		CHECKED_DETAILS,
		DETAIL_INPUT_TYPE,
		DETAIL_OPTIONS,
		DETAIL_PLACEHOLDER,
		PERSON_DETAILS,
		type PersonDetail
	} from '$lib/assistenz';

	export let key: PersonDetail;
	export let value = '';
	/** id of the form the field belongs to (fields outside the form element) */
	export let form: string | undefined = undefined;

	$: label = PERSON_DETAILS.find((d) => d.key === key)?.label ?? key;
	$: options = DETAIL_OPTIONS[key];
	$: selectOptions = options && value && !options.includes(value) ? [...options, value] : options;
	let error: string | null = null;

	function check(event: Event, final: boolean) {
		const rule = CHECKED_DETAILS[key];
		if (!rule) return;
		const input = event.currentTarget as HTMLInputElement;
		const v = input.value.trim();
		const e = v ? rule.error(v) : null;
		if (final || rule.complete(v) || !e) error = e;
		if (final && v && !e) input.value = rule.format(v);
		input.setCustomValidity(e ? $_(e) : '');
	}
</script>

<label class="admin-label">
	{$_(label)}
	{#if selectOptions}
		<select {form} name={key} {value} class="admin-input">
			<option value="">–</option>
			{#each selectOptions as option}<option value={option}>{$_(option)}</option>{/each}
		</select>
	{:else}
		<input
			{form}
			name={key}
			type={DETAIL_INPUT_TYPE[key] ?? 'text'}
			{value}
			placeholder={DETAIL_PLACEHOLDER[key] ?? ''}
			inputmode={key === 'ahvNr' ? 'numeric' : undefined}
			class="admin-input"
			aria-invalid={!!error || undefined}
			on:input={(e) => check(e, false)}
			on:blur={(e) => check(e, true)}
		/>
		{#if error}<span class="admin-error-text">{$_(error)}</span>{/if}
	{/if}
</label>
