import type p5Type from 'p5';
import type { SketchParams } from './index';

const PARTICLE_COUNT = 280;
const SPEED = 1.8;
const NOISE_SCALE = 0.003;
/** «Text schwebt mit der Animation»: maximum shift of text / button in px */
const DRIFT_PX = 3;

/**
 * Sketch: Particle Flow
 * Particles drift along a Perlin noise vector field.
 * Suitable as a subtle, text-friendly full-screen hero background.
 */
export function particleFlowSketch(
	sketchParams: SketchParams
): (p5: p5Type, el: HTMLDivElement) => void {
	return (p5, el) => {
		type Particle = { x: number; y: number; alpha: number; size: number };
		let particles: Particle[] = [];
		// Colour for the text (HUE_SKETCHES): CSS variables on the slice section, set directly
		let section: HTMLElement | null = null;
		const reducedMotion =
			typeof window !== 'undefined' &&
			window.matchMedia('(prefers-reduced-motion: reduce)').matches;

		function spawnParticle(): Particle {
			return {
				x: p5.random(p5.width),
				y: p5.random(p5.height),
				alpha: p5.random(20, 80),
				size: p5.random(1.5, 4)
			};
		}

		p5.setup = () => {
			p5.createCanvas(el.offsetWidth || window.innerWidth, window.innerHeight);
			p5.colorMode(p5.HSB, 360, 100, 100, 100);
			p5.noStroke();
			for (let i = 0; i < PARTICLE_COUNT; i++) particles.push(spawnParticle());
			section = el.closest<HTMLElement>('[data-slice-type]');
		};

		// Text drifting with the flow field (DRIFT_SKETCHES): elements + their centres, measured
		// again every second (layout / window size can change)
		type DriftItem = { node: HTMLElement; x: number; y: number };
		let driftItems: DriftItem[] = [];
		function measureDrift() {
			if (!section) return;
			const canvasRect = el.getBoundingClientRect();
			const nodes = section.querySelectorAll<HTMLElement>(
				'[data-flow-drift] :is(h1, h2, h3, h4, p, li), [data-flow-drift-item]'
			);
			driftItems = Array.from(nodes, (node) => {
				const r = node.getBoundingClientRect();
				return {
					node,
					x: r.left + r.width / 2 - canvasRect.left,
					y: r.top + r.height / 2 - canvasRect.top
				};
			});
		}
		function drift(t: number) {
			if (p5.frameCount % 60 === 1) measureDrift();
			for (const item of driftItems) {
				// Same field as the particles: shift in the flow direction at the element's centre
				const angle = p5.noise(item.x * NOISE_SCALE, item.y * NOISE_SCALE, t) * p5.TWO_PI * 2;
				const dx = (p5.cos(angle) * DRIFT_PX).toFixed(2);
				const dy = (p5.sin(angle) * DRIFT_PX).toFixed(2);
				item.node.style.translate = `${dx}px ${dy}px`;
			}
		}

		p5.draw = () => {
			// Semi-transparent background for trail
			if (sketchParams.bgColor) {
				const c = p5.color(sketchParams.bgColor);
				p5.background(p5.hue(c), p5.saturation(c), p5.brightness(c), 25);
			} else {
				p5.background(0, 0, 8, 25);
			}

			const t = p5.frameCount * 0.004;

			// Same hue as the particles at the left / right edge (reduced motion: fixed colour)
			if (section && (!reducedMotion || p5.frameCount === 1)) {
				const hueStart = (p5.frameCount * 0.3) % 360;
				section.style.setProperty('--flow-hue-start', hueStart.toFixed(1));
				section.style.setProperty('--flow-hue-end', (hueStart + p5.width * 0.05).toFixed(1));
			}

			if (!reducedMotion) drift(t);

			for (const pt of particles) {
				// Perlin noise → angle in [0, 4π]
				const angle = p5.noise(pt.x * NOISE_SCALE, pt.y * NOISE_SCALE, t) * p5.TWO_PI * 2;
				pt.x += p5.cos(angle) * SPEED;
				pt.y += p5.sin(angle) * SPEED;

				// Wrap at edges
				if (pt.x < 0) pt.x = p5.width;
				if (pt.x > p5.width) pt.x = 0;
				if (pt.y < 0) pt.y = p5.height;
				if (pt.y > p5.height) pt.y = 0;

				const hue = (p5.frameCount * 0.3 + pt.x * 0.05) % 360;

				p5.fill(hue, 55, 95, pt.alpha);
				p5.circle(pt.x, pt.y, pt.size);
			}
		};
	};
}
