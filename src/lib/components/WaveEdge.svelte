<script lang="ts">
	/**
	 * Wavy edge of a section (same curve as the header / footer curve).
	 * Place it inside a `position: relative` element: `edge="bottom"` hangs below it and reaches
	 * into the next section, `edge="top"` sits above it. Drawn in `color` = the section's own
	 * background, so the transition between two colours becomes a wave instead of a line.
	 */
	export let edge: 'top' | 'bottom' = 'bottom';
	/** Background colour of the section (CMS value or CSS variable) */
	export let color = 'var(--page-bg-color)';
	/** Height of the wave area in px */
	export let height = 32;
	/** Difference between crest and trough in px (max. height) */
	export let amplitude = height;
	/** Number of waves across the width (1–8) */
	export let waves = 1;
	/** Start at the left edge with the maximum height instead of 0 */
	export let startAtMax = false;

	$: h = Math.max(0, Number(height) || 0);
	$: amp = Math.min(h, Math.max(0, Number(amplitude) || 0));
	$: count = Math.min(8, Math.max(1, Math.round(Number(waves) || 1)));
	$: path = (() => {
		const points = 32;
		const values = Array.from({ length: points + 1 }, (_, index) => {
			const x = (index / points) * 100;
			const curve = (amp / 2) * (1 - Math.cos((index / points) * count * Math.PI * 2));
			const y = startAtMax ? h - curve : curve;
			// Bottom edge: mirrored, the filled area is above the curve
			return `${x},${edge === 'bottom' ? h - y : y}`;
		});
		const base = edge === 'bottom' ? 0 : h;
		return `M 0,${base} L 100,${base} L ${values.reverse().join(' L ')} Z`;
	})();
</script>

{#if h > 0}
	<svg
		class="wave-edge wave-edge-{edge}"
		aria-hidden="true"
		viewBox={`0 0 100 ${h}`}
		preserveAspectRatio="none"
		style:height="{h}px"
	>
		<path d={path} fill={color} />
	</svg>
{/if}

<style>
	.wave-edge {
		position: absolute;
		left: 0;
		width: 100%;
		display: block;
		pointer-events: none;
		/* Above the next section's background */
		z-index: 1;
	}
	/* Overlap by 1px → no hairline on fractional device pixel ratios */
	.wave-edge-bottom {
		bottom: 1px;
		transform: translateY(100%);
	}
	.wave-edge-top {
		top: 1px;
		transform: translateY(-100%);
	}
</style>
