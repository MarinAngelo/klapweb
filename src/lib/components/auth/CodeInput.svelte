<script lang="ts">
	// Mailed 6-digit login code: digit keyboard, code suggested from the mail, focused at once
	import { _ } from '$lib/stores/i18n';

	const focus = (node: HTMLElement) => node.focus();
</script>

<input
	type="text"
	name="code"
	required
	inputmode="numeric"
	autocomplete="one-time-code"
	aria-label={$_('Code aus der E-Mail (6 Ziffern)')}
	placeholder={$_('Code aus der E-Mail (6 Ziffern)')}
	class="form-input"
	use:focus
/>
