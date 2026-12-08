<script lang="ts">
	import { onDestroy, onMount } from 'svelte';
	import ObjectImage from '$lib/components/ObjectImage.svelte';
	import type { HostState } from '$lib/server/live';

	let { data } = $props();

	let s = $state<HostState | null>(null);
	let err = $state('');
	let password = $state('');
	let loginError = $state('');
	let shortUrlDraft = $state('');
	let mode = $state<'all' | 'first' | 'mismatch'>('all');
	let hover = $state<number | null>(null);
	/** performance.now() when the current countdown hits zero. */
	let endsAt = 0;
	let left = $state(0);
	let poll: ReturnType<typeof setInterval> | undefined;
	let tick: ReturnType<typeof setInterval> | undefined;

	async function login(e: SubmitEvent) {
		e.preventDefault();
		const r = await fetch('/run/auth', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ password }) });
		if (r.ok) location.reload();
		else loginError = 'Wrong password';
	}

	function take(next: HostState) {
		const firstLoad = !s;
		s = next;
		const target = performance.now() + next.msLeft;
		if (Math.abs(target - endsAt) > 400) endsAt = target;
		if (firstLoad) shortUrlDraft = next.shortUrl;
	}

	async function refresh() {
		try {
			const r = await fetch('/presentation/host');
			if (!r.ok) throw new Error((await r.json().catch(() => null))?.message ?? r.statusText);
			take(await r.json());
			err = '';
		} catch (e) {
			err = `Connection problem: ${(e as Error).message}`;
		}
	}

	async function act(action: string, extra: Record<string, unknown> = {}) {
		const r = await fetch('/presentation/host', {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({ action, ...extra })
		});
		if (r.ok) take(await r.json());
		else err = (await r.json().catch(() => null))?.message ?? r.statusText;
	}

	onMount(() => {
		if (!data.allowed) return;
		refresh();
		poll = setInterval(refresh, 1000);
		tick = setInterval(() => (left = Math.max(0, endsAt - performance.now())), 100);
	});
	onDestroy(() => {
		clearInterval(poll);
		clearInterval(tick);
	});

	const shown = $derived(s?.shortUrl || data.joinUrl.replace(/^https?:\/\//, ''));
	const secs = $derived(Math.ceil(left / 1000));
	const clock = $derived(`${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`);
	const finished = $derived(s ? s.players.filter((p) => p.doneT !== null).length : 0);
	const totalPairs = $derived(s ? s.cards.length / 2 : 0);

	// ----- heat map -----
	/** Sequential blue ramp, 100 -> 700 (light = few clicks, dark = many). */
	const RAMP = ['#cce3fd', '#b6d5f8', '#9dc8f7', '#84b9f3', '#6aabf1', '#519ced', '#338ced', '#257de0', '#2370cd', '#1b64be', '#1757ac', '#0f4a96', '#0e3d7e'];
	const EMPTY = '#eef1f5';
	const MODES = [
		{ id: 'all', label: 'Every flip', blurb: 'every card the class turned over' },
		{ id: 'first', label: 'First pick of each turn', blurb: 'where people went first on each turn: what they thought they remembered' },
		{ id: 'mismatch', label: 'Wrong guesses', blurb: 'cards turned over in a turn that did not make a match' }
	] as const;
	const counts = $derived(s ? s.heat[mode] : []);
	const max = $derived(Math.max(1, ...counts));
	/** Shade from the least- to the most-clicked card, so differences show even when every card got clicks. */
	const min = $derived(Math.min(...counts.filter((n) => n > 0), max));
	function step(n: number) {
		if (!n) return -1;
		if (max === min) return RAMP.length - 1;
		return Math.round(((n - min) / (max - min)) * (RAMP.length - 1));
	}
	const fill = (n: number) => (n ? RAMP[step(n)] : EMPTY);
	const ink = (n: number) => (step(n) >= 6 ? '#ffffff' : '#10213d');
	const pct = (n: number, total: number) => (total ? Math.round((n / total) * 100) : 0);
	const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
	const fmtT = (ms: number | null) => (ms === null ? '—' : `${(ms / 1000).toFixed(1)}s`);
	const avg = (xs: number[]) => (xs.length ? sum(xs) / xs.length : 0);
</script>

<svelte:head><title>Live demo · Memory game</title></svelte:head>

{#if !data.allowed}
	<main class="login">
		<form onsubmit={login}>
			<h1>Presenter login</h1>
			<p>Enter the study (run) password or the admin password to show the live board.</p>
			<!-- svelte-ignore a11y_autofocus -->
			<input type="password" bind:value={password} placeholder="Password" autofocus />
			<button>Log in</button>
			{#if loginError}<p class="error">{loginError}</p>{/if}
		</form>
	</main>
{:else if !s}
	<main class="center"><p>Loading…</p>{#if err}<p class="error">{err}</p>{/if}</main>
{:else}
	<main class="stage-{s.stage}">
		{#if err}<div class="banner">{err}</div>{/if}

		{#if s.stage === 'lobby'}
			<section class="lobby">
				<div class="join">
					<div class="qr">{@html data.qr}</div>
					<p class="url">{shown}</p>
				</div>
				<div class="side">
					<h1>Play along!</h1>
					<ol class="how">
						<li>Scan the code or go to <b>{shown}</b>.</li>
						<li>When we start, <b>memorize the cards on this screen</b>. You get {s.previewMs / 1000} seconds.</li>
						<li>The cards flip face down. Find the pairs <b>on your phone</b> in {s.playMs / 1000} seconds.</li>
					</ol>
					<p class="count"><span>{s.players.length}</span> joined</p>
					<div class="chips">
						{#each s.players as p, i (i)}<span class="chip">{p.name}</span>{/each}
					</div>
					<div class="controls">
						<button class="big" onclick={() => act('start')}>Start game</button>
						<label>
							Cards
							<select value={s.theme} onchange={(e) => act('theme', { theme: e.currentTarget.value })}>
								{#each s.themes as t}<option value={t}>{t === 'mit' ? 'MIT' : 'Transportation'}</option>{/each}
							</select>
						</label>
					</div>
					<details class="settings">
						<summary>Settings</summary>
						<form
							onsubmit={(e) => {
								e.preventDefault();
								act('short_url', { short_url: shortUrlDraft });
							}}
						>
							<label>
								Short link shown under the QR code (make your bit.ly point at <code>{data.joinUrl}</code>)
								<input bind:value={shortUrlDraft} placeholder="bit.ly/your-link" />
							</label>
							<button>Save</button>
						</form>
						<button class="link" onclick={() => confirm('Remove everyone? They will have to scan again.') && act('reset')}>Remove all players</button>
					</details>
				</div>
			</section>
		{:else if s.stage === 'preview' || s.stage === 'play'}
			<section class="game">
				<header>
					{#if s.stage === 'preview'}
						<h1>Memorize the cards!</h1>
						<p class="timer">Cards flip in <b>{secs}</b></p>
					{:else}
						<h1>Find the pairs on your phone</h1>
						<p class="timer"><b>{clock}</b> left · {finished} of {s.players.length} cleared the board</p>
					{/if}
				</header>
				<div class="board" style:--rows={s.rows} style:--cols={s.cols}>
					{#each s.cards as id, i (i)}
						<div class="card" class:up={s.stage === 'preview'}>
							<div class="inner">
								<div class="face back"></div>
								<div class="face front"><ObjectImage spec={s.specs[id]} size="72%" /></div>
							</div>
						</div>
					{/each}
				</div>
				<footer>
					<span class="mini-qr">{@html data.qr}</span>
					<span>Late? Join at <b>{shown}</b></span>
					<button class="link" onclick={() => act('end')}>End now</button>
				</footer>
			</section>
		{:else}
			{@const total = sum(counts)}
			{@const players = s.players}
			{@const cleared = players.filter((p) => p.doneT !== null)}
			<section class="results">
				<div class="map">
					<header>
						<h1>Where did everyone click?</h1>
						<div class="tabs" role="tablist">
							{#each MODES as m}
								<button role="tab" aria-selected={mode === m.id} class:on={mode === m.id} onclick={() => (mode = m.id)}>{m.label}</button>
							{/each}
						</div>
						<p class="blurb">Darker = more clicks. Showing {MODES.find((m) => m.id === mode)?.blurb} ({total} in all).</p>
					</header>
					<div class="board heat" style:--rows={s.rows} style:--cols={s.cols}>
						{#each s.cards as id, i (i)}
							{@const n = counts[i]}
							<div
								class="cell"
								role="img"
								aria-label="{s.labels[id]}: {n} clicks"
								style:background={fill(n)}
								style:color={ink(n)}
								onpointerenter={() => (hover = i)}
								onpointerleave={() => (hover = null)}
							>
								<span class="badge"><ObjectImage spec={s.specs[id]} size="100%" /></span>
								<span class="n">{n}</span>
								{#if hover === i}
									<span class="tip">{s.labels[id]} · {n} ({pct(n, total)}%)</span>
								{/if}
							</div>
						{/each}
					</div>
					<div class="legend" aria-hidden="true">
						<span>{min}</span>
						<span class="ramp" style:background="linear-gradient(90deg, {RAMP.join(', ')})"></span>
						<span>{max}</span>
						<span class="unit">clicks on a card</span>
					</div>
				</div>
				<aside>
					<div class="stats">
						<div><b>{players.length}</b><span>played</span></div>
						<div><b>{cleared.length}</b><span>cleared all {totalPairs} pairs</span></div>
						<div><b>{avg(players.map((p) => p.pairs)).toFixed(1)}</b><span>pairs on average</span></div>
						<div><b>{avg(players.map((p) => p.clicks)).toFixed(0)}</b><span>flips on average (perfect = {s.cards.length})</span></div>
					</div>
					{#if players.length}
						<h2>Top players</h2>
						<ol class="leaders">
							{#each players.slice(0, 5) as p}
								<li><span class="who">{p.name}</span><span>{p.pairs}/{totalPairs} pairs</span><span>{p.clicks} flips</span><span>{fmtT(p.doneT)}</span></li>
							{/each}
						</ol>
					{/if}
					<div class="controls">
						<button class="big" onclick={() => act('again')}>Play again</button>
					</div>
				</aside>
			</section>
		{/if}
	</main>
{/if}

<style>
	:global(body) {
		margin: 0;
		font-family: system-ui, -apple-system, 'Segoe UI', sans-serif;
		background: #f7f8fb;
		color: #10213d;
	}
	main {
		min-height: 100vh;
		box-sizing: border-box;
		padding: 2vh 3vw;
	}
	.center,
	.login {
		display: grid;
		place-items: center;
	}
	.login form {
		display: flex;
		flex-direction: column;
		gap: 0.8rem;
		max-width: 24rem;
	}
	.login input {
		font-size: 1.2rem;
		padding: 0.5rem;
	}
	.error {
		color: #c0392b;
	}
	.banner {
		position: fixed;
		top: 0;
		left: 0;
		right: 0;
		background: #fdecea;
		color: #c0392b;
		text-align: center;
		padding: 0.3rem;
	}
	h1 {
		margin: 0;
		font-size: clamp(1.8rem, 4vh, 3rem);
	}
	button {
		font: inherit;
		cursor: pointer;
	}
	.big {
		font-size: 1.6rem;
		padding: 0.8rem 2.4rem;
		border-radius: 12px;
		border: none;
		background: #1f63d6;
		color: white;
	}
	.link {
		background: none;
		border: none;
		color: #5a6b85;
		text-decoration: underline;
	}

	/* lobby */
	.lobby {
		display: grid;
		grid-template-columns: auto 1fr;
		gap: 4vw;
		align-items: center;
		min-height: 96vh;
	}
	.join {
		text-align: center;
	}
	.qr :global(svg) {
		width: min(70vh, 42vw);
		height: auto;
		display: block;
		border-radius: 12px;
		box-shadow: 0 4px 20px rgba(0, 0, 0, 0.12);
	}
	.url {
		font-size: clamp(1.6rem, 4.5vh, 3.2rem);
		font-weight: 700;
		margin: 1.5vh 0 0;
		letter-spacing: 0.01em;
	}
	.how {
		font-size: clamp(1.1rem, 2.6vh, 1.6rem);
		line-height: 1.5;
		padding-left: 1.4em;
	}
	.count {
		font-size: 1.6rem;
		margin: 1rem 0 0.4rem;
	}
	.count span {
		font-size: 3.2rem;
		font-weight: 800;
		color: #1f63d6;
		font-variant-numeric: tabular-nums;
	}
	.chips {
		display: flex;
		flex-wrap: wrap;
		gap: 0.4rem;
		max-height: 22vh;
		overflow: hidden;
	}
	.chip {
		background: #e3ecfb;
		border-radius: 999px;
		padding: 0.25rem 0.8rem;
		font-size: 1.05rem;
	}
	.controls {
		display: flex;
		gap: 1.5rem;
		align-items: center;
		margin-top: 1.5rem;
	}
	.controls select {
		font-size: 1.1rem;
		margin-left: 0.4rem;
	}
	.settings {
		margin-top: 1.5rem;
		color: #5a6b85;
	}
	.settings form {
		display: flex;
		gap: 0.6rem;
		align-items: end;
		margin: 0.6rem 0;
	}
	.settings label {
		display: flex;
		flex-direction: column;
		gap: 0.3rem;
	}
	.settings input {
		font-size: 1rem;
		padding: 0.3rem;
		width: 18rem;
	}

	/* game */
	.game {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 1.5vh;
	}
	.game header {
		text-align: center;
	}
	.timer {
		margin: 0.3rem 0 0;
		font-size: clamp(1.2rem, 3vh, 2rem);
		font-variant-numeric: tabular-nums;
	}
	.timer b {
		font-size: 1.3em;
	}
	.board {
		display: grid;
		grid-template-columns: repeat(var(--cols), 1fr);
		gap: 1.4vmin;
		width: min(90vw, calc((100vh - 15rem) * var(--cols) / var(--rows)));
	}
	.card {
		aspect-ratio: 1;
		perspective: 900px;
	}
	.inner {
		position: relative;
		width: 100%;
		height: 100%;
		transition: transform 0.4s;
		transform-style: preserve-3d;
	}
	.card.up .inner {
		transform: rotateY(180deg);
	}
	.face {
		position: absolute;
		inset: 0;
		border-radius: 12px;
		backface-visibility: hidden;
		-webkit-backface-visibility: hidden;
		display: flex;
		align-items: center;
		justify-content: center;
	}
	.back {
		background: repeating-linear-gradient(45deg, #2c3e66 0 12px, #34497a 12px 24px);
		box-shadow: 0 2px 6px rgba(0, 0, 0, 0.3);
	}
	.front {
		background: #fafafa;
		border: 2px solid #ccc;
		transform: rotateY(180deg);
	}
	footer {
		display: flex;
		align-items: center;
		gap: 1rem;
		color: #5a6b85;
		font-size: 1.1rem;
	}
	.mini-qr :global(svg) {
		width: 4.5rem;
		height: 4.5rem;
		display: block;
	}

	/* results */
	.results {
		display: grid;
		grid-template-columns: 1fr minmax(18rem, 26rem);
		gap: 3vw;
		align-items: start;
	}
	.map {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 1.2vh;
	}
	.map header {
		text-align: center;
	}
	.tabs {
		display: inline-flex;
		gap: 0.3rem;
		margin-top: 0.6rem;
		background: #e7ebf2;
		padding: 0.25rem;
		border-radius: 10px;
	}
	.tabs button {
		border: none;
		background: none;
		padding: 0.4rem 1rem;
		border-radius: 8px;
		font-size: 1.05rem;
		color: #3a4a63;
	}
	.tabs button.on {
		background: white;
		color: #10213d;
		font-weight: 600;
		box-shadow: 0 1px 3px rgba(0, 0, 0, 0.12);
	}
	.blurb {
		margin: 0.5rem 0 0;
		color: #5a6b85;
	}
	.heat {
		width: min(60vw, calc((100vh - 16rem) * var(--cols) / var(--rows)));
		gap: 2px;
		background: #f7f8fb;
	}
	.cell {
		position: relative;
		aspect-ratio: 1;
		border-radius: 4px;
		display: flex;
		align-items: center;
		justify-content: center;
		transition: background 0.3s;
	}
	.cell {
		flex-direction: column;
		gap: 4%;
	}
	.badge {
		width: 40%;
		height: 40%;
		padding: 5%;
		background: white;
		border-radius: 50%;
		box-shadow: 0 1px 3px rgba(0, 0, 0, 0.18);
		display: flex;
		align-items: center;
		justify-content: center;
	}
	.n {
		font-size: clamp(1.2rem, 4vh, 2.6rem);
		line-height: 1;
		font-weight: 700;
		font-variant-numeric: tabular-nums;
	}
	.tip {
		position: absolute;
		bottom: calc(100% + 6px);
		left: 50%;
		transform: translateX(-50%);
		background: #10213d;
		color: white;
		padding: 0.3rem 0.6rem;
		border-radius: 6px;
		white-space: nowrap;
		font-size: 0.95rem;
		z-index: 2;
		pointer-events: none;
	}
	.legend {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		color: #5a6b85;
		font-variant-numeric: tabular-nums;
	}
	.ramp {
		width: 14rem;
		height: 0.7rem;
		border-radius: 4px;
	}
	.unit {
		margin-left: 0.4rem;
	}
	.stats {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 0.8rem;
		margin-top: 1rem;
	}
	.stats div {
		background: white;
		border-radius: 10px;
		padding: 0.8rem 1rem;
		box-shadow: 0 1px 3px rgba(0, 0, 0, 0.08);
		display: flex;
		flex-direction: column;
	}
	.stats b {
		font-size: 2.2rem;
		font-variant-numeric: tabular-nums;
	}
	.stats span {
		color: #5a6b85;
	}
	h2 {
		margin: 1.5rem 0 0.5rem;
	}
	.leaders {
		padding-left: 1.4em;
		margin: 0;
		font-size: 1.1rem;
	}
	.leaders li {
		padding: 0.25rem 0;
	}
	.leaders li span {
		margin-right: 0.8rem;
		color: #5a6b85;
		font-variant-numeric: tabular-nums;
	}
	.leaders .who {
		color: #10213d;
		font-weight: 600;
	}
</style>
