<script lang="ts">
	import { domainOf, jitter, niceTicks } from '$lib/chart';

	/**
	 * Participant characteristic (x) against an outcome (y), dots colored by condition, with a
	 * least-squares line per condition over that condition's own x range.
	 * Discrete x (fitness 1–5, days per week) gets a small deterministic jitter so dots don't stack.
	 */
	interface Point {
		pid: string;
		x: number;
		y: number;
		color: string;
		group: string;
	}
	interface Fit {
		color: string;
		label: string;
		b0: number;
		b1: number;
		x0: number;
		x1: number;
	}
	let {
		points,
		fits,
		xLabel,
		fmtX,
		fmtY,
		xDomain,
		yDomain,
		jitterX = 0,
		href
	}: {
		points: Point[];
		fits: Fit[];
		xLabel: string;
		fmtX: (v: number) => string;
		fmtY: (v: number) => string;
		xDomain?: [number, number];
		yDomain?: [number, number];
		jitterX?: number;
		href: (pid: string) => string;
	} = $props();

	const W = 300;
	const H = 200;
	const M = { l: 40, r: 10, t: 10, b: 34 };
	const [xlo, xhi] = $derived(domainOf(points.map((p) => p.x), xDomain));
	const [ylo, yhi] = $derived(domainOf(points.map((p) => p.y), yDomain));
	const xt = $derived(niceTicks(xlo, xhi, 5));
	const yt = $derived(niceTicks(ylo, yhi, 4));
	const X = (v: number) => M.l + ((v - xlo) / (xhi - xlo)) * (W - M.l - M.r);
	const Y = (v: number) => M.t + (1 - (v - ylo) / (yhi - ylo)) * (H - M.t - M.b);
	/** Keep fit lines inside the plot vertically. */
	const clampY = (v: number) => Math.max(ylo, Math.min(yhi, v));
</script>

<svg viewBox="0 0 {W} {H}" role="img" aria-label="Scatter plot of the outcome against {xLabel}, by condition">
	<clipPath id="plot-{xLabel.replace(/\W/g, '')}"><rect x={M.l} y={M.t} width={W - M.l - M.r} height={H - M.t - M.b} /></clipPath>
	{#each yt as t (t)}
		<line class="grid" x1={M.l} x2={W - M.r} y1={Y(t)} y2={Y(t)} />
		<text class="tick" x={M.l - 5} y={Y(t)} text-anchor="end" dominant-baseline="middle">{fmtY(t)}</text>
	{/each}
	{#each xt as t (t)}
		<text class="tick" x={X(t)} y={H - M.b + 12} text-anchor="middle">{fmtX(t)}</text>
	{/each}
	<line class="axis" x1={M.l} x2={W - M.r} y1={H - M.b} y2={H - M.b} />
	<g clip-path="url(#plot-{xLabel.replace(/\W/g, '')})">
		{#each fits as f (f.label)}
			{#if f.x1 > f.x0}
				<line class="fit" x1={X(f.x0)} x2={X(f.x1)} y1={Y(clampY(f.b0 + f.b1 * f.x0))} y2={Y(clampY(f.b0 + f.b1 * f.x1))} stroke={f.color}>
					<title>{f.label}: slope {f.b1 >= 0 ? '+' : ''}{f.b1.toPrecision(2)} per unit of {xLabel}</title>
				</line>
			{/if}
		{/each}
	</g>
	{#each points as p (p.pid)}
		<a href={href(p.pid)}>
			<circle class="dot" cx={X(p.x + jitter(p.pid) * jitterX)} cy={Y(p.y)} r="4" fill={p.color}>
				<title>{p.pid} ({p.group}) · {xLabel} {fmtX(p.x)} · {fmtY(p.y)}</title>
			</circle>
		</a>
	{/each}
	<text class="label" x={(M.l + W - M.r) / 2} y={H - 4} text-anchor="middle">{xLabel}</text>
</svg>

<style>
	svg {
		width: 100%;
		height: auto;
		display: block;
		overflow: visible;
	}
	.grid {
		stroke: #e6e6e6;
	}
	.axis {
		stroke: #bbb;
	}
	.tick {
		font-size: 9px;
		fill: #6b6b6b;
		font-variant-numeric: tabular-nums;
	}
	.label {
		font-size: 11px;
		fill: #222;
		font-weight: 600;
	}
	.fit {
		stroke-width: 2;
		stroke-dasharray: 5 3;
	}
	.dot {
		stroke: #fff;
		stroke-width: 2;
		paint-order: stroke;
		opacity: 0.85;
		cursor: pointer;
	}
	.dot:hover {
		opacity: 1;
		stroke: #111;
		stroke-width: 1.5;
	}
</style>
