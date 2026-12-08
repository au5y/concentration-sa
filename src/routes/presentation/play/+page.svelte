<script lang="ts">
	import { onDestroy, onMount } from 'svelte';
	import ObjectImage from '$lib/components/ObjectImage.svelte';
	import type { PlayerState } from '$lib/server/live';

	let s = $state<PlayerState | null>(null);
	let err = $state('');
	let name = $state('');
	let joining = $state(false);

	/** The board on this phone. */
	let round = -1;
	let cards = $state<{ up: boolean; matched: boolean }[]>([]);
	let first = $state<number | null>(null);
	let locked = $state(false);
	let pairs = $state(0);
	let flips = $state(0);
	let endsAt = 0;
	let left = $state(0);
	let poll: ReturnType<typeof setInterval> | undefined;
	let tick: ReturnType<typeof setInterval> | undefined;
	const timeouts: ReturnType<typeof setTimeout>[] = [];

	/** Rebuild the board from the server's record of this player's flips (new round, or a reload mid-game). */
	function rebuild(next: PlayerState) {
		round = next.round;
		first = null;
		locked = false;
		const n = next.rows * next.cols;
		cards = Array.from({ length: n }, () => ({ up: false, matched: false }));
		pairs = 0;
		flips = 0;
		if (!next.cards || !next.you) return;
		let open: number | null = null;
		for (const i of next.you.flips) {
			flips++;
			if (open === null) open = i;
			else {
				if (next.cards[open] === next.cards[i]) {
					cards[open].matched = cards[i].matched = true;
					cards[open].up = cards[i].up = true;
					pairs++;
				}
				open = null;
			}
		}
		if (open !== null) {
			first = open;
			cards[open].up = true;
		}
	}

	function take(next: PlayerState) {
		const boardArrived = !!next.cards && !s?.cards;
		if (next.round !== round || boardArrived) rebuild(next);
		s = next;
		const target = performance.now() + next.msLeft;
		if (Math.abs(target - endsAt) > 400) endsAt = target;
		left = Math.max(0, endsAt - performance.now());
	}

	async function refresh() {
		try {
			const r = await fetch('/presentation/api');
			if (!r.ok) throw new Error(r.statusText);
			take(await r.json());
			err = '';
		} catch {
			err = 'Reconnecting…';
		}
	}

	async function join(e: SubmitEvent) {
		e.preventDefault();
		joining = true;
		try {
			const r = await fetch('/presentation/api', {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ name })
			});
			if (!r.ok) err = (await r.json().catch(() => null))?.message ?? 'Could not join';
			else take(await r.json());
		} finally {
			joining = false;
		}
	}

	onMount(() => {
		refresh();
		poll = setInterval(refresh, 1500);
		tick = setInterval(() => (left = Math.max(0, endsAt - performance.now())), 200);
	});
	onDestroy(() => {
		clearInterval(poll);
		clearInterval(tick);
		timeouts.forEach(clearTimeout);
	});

	const total = $derived(s ? (s.rows * s.cols) / 2 : 0);
	const done = $derived(total > 0 && pairs === total);
	const playing = $derived(s?.stage === 'play' && left > 0 && !done);
	const secs = $derived(Math.ceil(left / 1000));

	function send(card: number) {
		fetch('/presentation/api/click', {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({ round, card })
		}).catch(() => {});
	}

	function flip(i: number) {
		if (!s?.cards || !playing || locked) return;
		const c = cards[i];
		if (c.up) return;
		c.up = true;
		flips++;
		send(i);
		if (first === null) {
			first = i;
			return;
		}
		const a = first;
		first = null;
		if (s.cards[a] === s.cards[i]) {
			cards[a].matched = c.matched = true;
			pairs++;
			if (navigator.vibrate) navigator.vibrate(40);
		} else {
			locked = true;
			timeouts.push(
				setTimeout(() => {
					cards[a].up = false;
					c.up = false;
					locked = false;
				}, s.flipMs)
			);
		}
	}
</script>

<svelte:head>
	<title>Memory game</title>
	<meta name="theme-color" content="#10213d" />
</svelte:head>

<main>
	{#if err}<p class="err">{err}</p>{/if}

	{#if !s}
		<p class="msg">Loading…</p>
	{:else if !s.joined}
		<form class="join" onsubmit={join}>
			<h1>Memory game</h1>
			<p>Pick a name for the leaderboard (or leave it blank).</p>
			<input bind:value={name} maxlength="20" placeholder="Your name" autocomplete="nickname" enterkeyhint="go" />
			<button class="big" disabled={joining}>Join</button>
		</form>
	{:else if s.stage === 'lobby'}
		<div class="msg">
			<h1>You're in, {s.name}!</h1>
			<p>{s.players} {s.players === 1 ? 'player' : 'players'} so far.</p>
			<p class="look">👀 When the game starts, <b>look at the big screen</b> and memorize where everything is.</p>
		</div>
	{:else if s.stage === 'preview'}
		<div class="msg">
			<p class="look big-look">👀 Look up at the big screen!</p>
			<p>Memorize the cards. They flip face down in</p>
			<p class="count">{secs}</p>
		</div>
	{:else}
		<header>
			<span><b>{pairs}</b>/{total} pairs</span>
			<span>{flips} flips</span>
			{#if playing}<span class="clock" class:warn={secs <= 10}>{secs}s</span>{/if}
		</header>
		{#if s.cards && s.specs}
			<div class="board" style:--cols={s.cols} style:--rows={s.rows} class:over={!playing}>
				{#each cards as c, i (i)}
					<button
						class="card"
						class:up={c.up}
						class:matched={c.matched}
						disabled={!playing || locked || c.up}
						onpointerdown={() => flip(i)}
						aria-label={c.up ? 'face-up card' : 'face-down card'}
					>
						<div class="inner">
							<div class="face back"></div>
							<div class="face front"><ObjectImage spec={s.specs[s.cards[i]]} size="72%" /></div>
						</div>
					</button>
				{/each}
			</div>
		{/if}
		{#if done}
			<p class="result">🎉 You found all {total} pairs in {flips} flips! Look up at the screen.</p>
		{:else if !playing}
			<p class="result">Time's up! You found {pairs} of {total} pairs. Look up at the screen for the heat map.</p>
		{:else}
			<p class="hint">Tap two cards to find a match.</p>
		{/if}
	{/if}
</main>

<style>
	:global(body) {
		margin: 0;
		font-family: system-ui, -apple-system, 'Segoe UI', sans-serif;
		background: #10213d;
		color: #f2f5fa;
		overscroll-behavior: none;
	}
	main {
		min-height: 100dvh;
		box-sizing: border-box;
		padding: 1rem;
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: 0.8rem;
		text-align: center;
	}
	h1 {
		margin: 0 0 0.5rem;
		font-size: 1.8rem;
	}
	p {
		margin: 0.3rem 0;
		font-size: 1.1rem;
	}
	.err {
		position: fixed;
		top: 0.5rem;
		left: 50%;
		transform: translateX(-50%);
		background: #fdecea;
		color: #c0392b;
		padding: 0.2rem 0.8rem;
		border-radius: 6px;
		font-size: 0.9rem;
	}
	.join {
		display: flex;
		flex-direction: column;
		gap: 0.8rem;
		width: min(22rem, 100%);
	}
	.join input {
		font-size: 1.3rem;
		padding: 0.7rem;
		border-radius: 10px;
		border: none;
		text-align: center;
	}
	.big {
		font-size: 1.4rem;
		padding: 0.8rem;
		border-radius: 10px;
		border: none;
		background: #3b82f6;
		color: white;
	}
	.look {
		margin-top: 1.5rem;
		font-size: 1.25rem;
		line-height: 1.4;
	}
	.big-look {
		font-size: 1.8rem;
		font-weight: 700;
	}
	.count {
		font-size: 5rem;
		font-weight: 800;
		font-variant-numeric: tabular-nums;
	}
	header {
		display: flex;
		gap: 1.2rem;
		font-size: 1.15rem;
		font-variant-numeric: tabular-nums;
	}
	.clock.warn {
		color: #ffb4a8;
		font-weight: 700;
	}
	.board {
		display: grid;
		grid-template-columns: repeat(var(--cols), 1fr);
		gap: 2.2vmin;
		width: min(96vw, calc((100dvh - 9rem) * var(--cols) / var(--rows)));
	}
	.board.over {
		opacity: 0.7;
	}
	.card {
		aspect-ratio: 1;
		padding: 0;
		border: none;
		background: none;
		perspective: 700px;
		touch-action: manipulation;
		-webkit-tap-highlight-color: transparent;
	}
	.card:disabled {
		color: inherit;
		opacity: 1;
	}
	.inner {
		position: relative;
		width: 100%;
		height: 100%;
		transition: transform 0.3s;
		transform-style: preserve-3d;
	}
	.card.up .inner {
		transform: rotateY(180deg);
	}
	.face {
		position: absolute;
		inset: 0;
		border-radius: 10px;
		backface-visibility: hidden;
		-webkit-backface-visibility: hidden;
		display: flex;
		align-items: center;
		justify-content: center;
	}
	.back {
		background: repeating-linear-gradient(45deg, #3b5591 0 10px, #45619f 10px 20px);
		box-shadow: 0 2px 4px rgba(0, 0, 0, 0.4);
	}
	.front {
		background: #fafafa;
		transform: rotateY(180deg);
	}
	.card.matched .front {
		box-shadow: inset 0 0 0 3px #2a9d3f;
	}
	.result {
		font-size: 1.25rem;
		font-weight: 600;
		max-width: 22rem;
	}
	.hint {
		color: #b8c4d8;
	}
</style>
