/** Live class demo (/presentation): join, stages, server-side outcomes, heat map. Throwaway DATA_DIR. */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

let dir: string;
let live: typeof import('../src/lib/server/live');

beforeAll(async () => {
	dir = fs.mkdtempSync(path.join(os.tmpdir(), 'csa-live-'));
	process.env.DATA_DIR = dir;
	live = await import('../src/lib/server/live');
});
afterAll(() => {
	vi.useRealTimers();
	fs.rmSync(dir, { recursive: true, force: true });
});
beforeEach(() => {
	vi.useFakeTimers();
	vi.setSystemTime(1_000_000);
	live._resetLive();
});

/** Indices of the two cards holding each object. */
function pairsOn(cards: string[]) {
	const m = new Map<string, number[]>();
	cards.forEach((id, i) => m.set(id, [...(m.get(id) ?? []), i]));
	return [...m.values()];
}

describe('live demo', () => {
	it('hides the layout from phones until play, then records outcomes and heat', () => {
		const a = live.join('Ana').id;
		const b = live.join('').id;
		expect(live.playerState(b).name).toBe('Player 2');
		expect(live.playerState(a).cards).toBeNull();

		live.hostAction({ action: 'start' });
		expect(live.hostState().stage).toBe('preview');
		expect(live.playerState(a).cards).toBeNull();
		expect(() => live.recordClick(a, { round: 1, card: 0 })).toThrow();

		vi.advanceTimersByTime(live.hostState().previewMs);
		const st = live.playerState(a);
		expect(st.stage).toBe('play');
		const cards = st.cards!;
		expect(Object.keys(st.specs!).length).toBe(cards.length / 2);
		expect(Object.values(st.specs!)[0].src).toMatch(/^\/presentation\/img\/mit\//);

		// Ana clears the board perfectly; player 2 makes one wrong turn.
		const pairs = pairsOn(cards);
		const [p0, p1] = pairs;
		live.recordClick(b, { round: 1, card: p0[0] });
		live.recordClick(b, { round: 1, card: p1[0] });
		for (const [x, y] of pairs) {
			live.recordClick(a, { round: 1, card: x });
			live.recordClick(a, { round: 1, card: y });
		}
		const h = live.hostState();
		expect(h.players[0]).toMatchObject({ name: 'Ana', pairs: pairs.length, clicks: cards.length });
		expect(h.players[0].doneT).not.toBeNull();
		expect(h.heat.all[p0[0]]).toBe(2);
		expect(h.heat.first[p0[0]]).toBe(2);
		expect(h.heat.mismatch[p0[0]]).toBe(1);
		expect(h.heat.mismatch[p1[0]]).toBe(1);
		expect(h.stage).toBe('play'); // player 2 is still going

		vi.advanceTimersByTime(h.playMs);
		expect(live.hostState().stage).toBe('results');
		expect(fs.readdirSync(path.join(dir, 'presentation')).length).toBe(1);

		// Same players, clean board on "play again".
		live.hostAction({ action: 'again' });
		const again = live.hostState();
		expect(again.round).toBe(2);
		expect(again.players.length).toBe(2);
		expect(again.heat.all.every((n) => n === 0)).toBe(true);
		expect(() => live.recordClick(a, { round: 1, card: 0 })).toThrow();
	});

	it('ignores re-clicks on matched cards and caps players', () => {
		const a = live.join('x').id;
		live.hostAction({ action: 'start' });
		vi.advanceTimersByTime(60_000);
		const cards = live.playerState(a).cards!;
		const [[x, y]] = pairsOn(cards);
		live.recordClick(a, { round: 1, card: x });
		live.recordClick(a, { round: 1, card: x });
		live.recordClick(a, { round: 1, card: y });
		live.recordClick(a, { round: 1, card: y });
		expect(live.hostState().players[0]).toMatchObject({ pairs: 1, clicks: 2 });

		live.hostAction({ action: 'reset' });
		for (let i = 0; i < live.MAX_PLAYERS; i++) live.join(`p${i}`);
		expect(() => live.join('one too many')).toThrow(/full/);
	});

	it('only serves images for the live theme and remembers settings', () => {
		expect(live.liveImageAllowed('mit')).toBe(true);
		expect(live.liveImageAllowed('emoji')).toBe(false);
		live.hostAction({ action: 'theme', theme: 'transport' });
		live.hostAction({ action: 'short_url', short_url: ' bit.ly/abc ' });
		expect(live.hostState()).toMatchObject({ theme: 'transport', shortUrl: 'bit.ly/abc' });
		expect(JSON.parse(fs.readFileSync(path.join(dir, 'presentation.json'), 'utf8'))).toEqual({ theme: 'transport', short_url: 'bit.ly/abc' });
		expect(() => live.hostAction({ action: 'theme', theme: 'emoji' })).toThrow();
	});
});
