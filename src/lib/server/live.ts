/**
 * The live class demo at /presentation: one shared matching board. The presenter's screen shows
 * the cards face up for the preview, then everyone plays the same layout on their phone (which
 * only ever shows the face-down board until they flip a card), and the presenter's screen ends on
 * a heat map of where the class clicked. Kept in memory (one demo at a time) and separate from the
 * study's database; each finished round is also written to DATA_DIR/presentation/ as JSON.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { renderSpec, type RenderSpec } from '../render';
import { experiment } from './experiment';
import { paths } from './files';

export type LiveStage = 'lobby' | 'preview' | 'play' | 'results';
export type LiveOutcome = 'first_flip' | 'match' | 'mismatch';

interface LiveClick {
	card: number;
	outcome: LiveOutcome;
	/** ms after play started */
	t: number;
}

interface Player {
	id: string;
	name: string;
	joinedAt: number;
	lastSeen: number;
	clicks: LiveClick[];
	/** ms after play started when they cleared the board */
	doneT: number | null;
}

interface Game {
	round: number;
	theme: string;
	rows: number;
	cols: number;
	cards: string[];
	stage: LiveStage;
	previewAt: number;
	playAt: number;
	endAt: number;
	players: Map<string, Player>;
}

export const LIVE_THEMES = ['mit', 'transport'] as const;
export const MAX_PLAYERS = 40;
/** Clicks still in flight when time runs out are accepted for this long. */
const GRACE_MS = 3000;
const NAME_MAX = 20;

const settingsFile = () => path.join(paths.data, 'presentation.json');

interface Settings {
	theme: string;
	short_url: string;
}

function loadSettings(): Settings {
	try {
		const s = JSON.parse(fs.readFileSync(settingsFile(), 'utf8'));
		return {
			theme: LIVE_THEMES.includes(s.theme) ? s.theme : 'mit',
			short_url: typeof s.short_url === 'string' ? s.short_url : ''
		};
	} catch {
		return { theme: 'mit', short_url: '' };
	}
}

function saveSettings(s: Settings) {
	fs.mkdirSync(paths.data, { recursive: true });
	fs.writeFileSync(settingsFile(), JSON.stringify(s, null, '\t'));
}

let settings: Settings | null = null;
let game: Game | null = null;

const getSettings = () => (settings ??= loadSettings());

function timing() {
	const c = experiment().config;
	return { previewMs: c.preview_s * 1000, playMs: (c.board_time_limit_s || 90) * 1000, flipMs: c.mismatch_flip_ms };
}

function newGame(theme: string, round: number, players = new Map<string, Player>()): Game {
	const layout = experiment().layouts.layouts[theme];
	if (!layout) throw new Error(`no layout for theme ${theme}`);
	for (const p of players.values()) {
		p.clicks = [];
		p.doneT = null;
	}
	return { round, theme, rows: layout.rows, cols: layout.cols, cards: [...layout.cards], stage: 'lobby', previewAt: 0, playAt: 0, endAt: 0, players };
}

function current(): Game {
	game ??= newGame(getSettings().theme, 1);
	advanceClock(game);
	return game;
}

const pairsOf = (p: Player) => p.clicks.filter((c) => c.outcome === 'match').length;

/** Move preview -> play -> results as time passes (or once every player has cleared the board). */
function advanceClock(g: Game, now = Date.now()) {
	if (g.stage === 'preview' && now >= g.playAt) g.stage = 'play';
	if (g.stage === 'play') {
		const players = [...g.players.values()];
		const allDone = players.length > 0 && players.every((p) => p.doneT !== null);
		if (now >= g.endAt || allDone) finish(g, Math.min(now, g.endAt));
	}
}

function finish(g: Game, at: number) {
	g.stage = 'results';
	g.endAt = at;
	try {
		const dir = path.join(paths.data, 'presentation');
		fs.mkdirSync(dir, { recursive: true });
		const stamp = new Date(g.playAt).toISOString().replace(/[:.]/g, '-');
		fs.writeFileSync(path.join(dir, `round-${stamp}.json`), JSON.stringify(results(g), null, '\t'));
	} catch (e) {
		console.error('presentation: could not save round', e);
	}
}

/** Object id -> how to draw it, with images served from the public /presentation/img route. */
function specs(g: Game): Record<string, RenderSpec> {
	const exp = experiment();
	const manifest = exp.manifests[g.theme];
	const out: Record<string, RenderSpec> = {};
	for (const o of manifest.objects) {
		if (!g.cards.includes(o.id)) continue;
		const s = renderSpec(g.theme, o, exp.config.colors, exp.config.orientations);
		if (s.src) s.src = s.src.replace(/^\/assets\/themes\//, '/presentation/img/');
		out[o.id] = s;
	}
	return out;
}

function labels(g: Game): Record<string, string> {
	return Object.fromEntries(experiment().manifests[g.theme].objects.map((o) => [o.id, o.label ?? o.id]));
}

const msLeft = (g: Game, now = Date.now()) =>
	g.stage === 'preview' ? g.playAt - now : g.stage === 'play' ? g.endAt - now : 0;

/** Per-card click counts for the heat map. "first" = the first card of each turn. */
function heat(g: Game) {
	const n = g.cards.length;
	const all = new Array(n).fill(0);
	const first = new Array(n).fill(0);
	const mismatch = new Array(n).fill(0);
	for (const p of g.players.values()) {
		for (const c of p.clicks) {
			all[c.card]++;
			if (c.outcome === 'first_flip') first[c.card]++;
			if (c.outcome === 'mismatch') mismatch[c.card]++;
		}
	}
	// A mismatch is a pair of cards; count the first card of a failed turn as a mismatch too.
	for (const p of g.players.values()) {
		p.clicks.forEach((c, i) => {
			if (c.outcome === 'mismatch' && i > 0 && p.clicks[i - 1].outcome === 'first_flip') mismatch[p.clicks[i - 1].card]++;
		});
	}
	return { all, first, mismatch };
}

function playerRows(g: Game) {
	return [...g.players.values()]
		.map((p) => ({ name: p.name, pairs: pairsOf(p), clicks: p.clicks.length, doneT: p.doneT }))
		.sort((a, b) => b.pairs - a.pairs || (a.doneT ?? Infinity) - (b.doneT ?? Infinity) || a.clicks - b.clicks);
}

function results(g: Game) {
	return {
		round: g.round,
		theme: g.theme,
		rows: g.rows,
		cols: g.cols,
		cards: g.cards,
		played_at: new Date(g.playAt).toISOString(),
		players: [...g.players.values()].map((p) => ({ name: p.name, pairs: pairsOf(p), doneT: p.doneT, clicks: p.clicks })),
		heat: heat(g)
	};
}

// ---------- presenter ----------

export function hostState() {
	const g = current();
	const { previewMs, playMs } = timing();
	const s = getSettings();
	return {
		round: g.round,
		stage: g.stage,
		msLeft: msLeft(g),
		previewMs,
		playMs,
		theme: g.theme,
		themes: LIVE_THEMES,
		rows: g.rows,
		cols: g.cols,
		cards: g.cards,
		specs: specs(g),
		labels: labels(g),
		shortUrl: s.short_url,
		players: playerRows(g),
		heat: heat(g),
		maxPlayers: MAX_PLAYERS
	};
}

export type HostState = ReturnType<typeof hostState>;

export function hostAction(b: Record<string, unknown>) {
	const g = current();
	const now = Date.now();
	const { previewMs, playMs } = timing();
	switch (b.action) {
		case 'start':
			if (g.stage !== 'lobby') throw new Error('Already started');
			g.stage = 'preview';
			g.previewAt = now;
			g.playAt = now + previewMs;
			g.endAt = g.playAt + playMs;
			break;
		case 'end':
			if (g.stage === 'preview' || g.stage === 'play') finish(g, now);
			break;
		case 'again':
			// Same players, fresh board.
			game = newGame(g.theme, g.round + 1, g.players);
			break;
		case 'reset':
			// Everyone has to rejoin.
			game = newGame(g.theme, g.round + 1);
			break;
		case 'theme': {
			const theme = String(b.theme);
			if (!(LIVE_THEMES as readonly string[]).includes(theme)) throw new Error('Unknown theme');
			if (g.stage !== 'lobby') throw new Error('Change the theme from the lobby');
			getSettings().theme = theme;
			saveSettings(getSettings());
			game = newGame(theme, g.round + 1, g.players);
			break;
		}
		case 'short_url':
			getSettings().short_url = String(b.short_url ?? '').trim().slice(0, 100);
			saveSettings(getSettings());
			break;
		default:
			throw new Error('Unknown action');
	}
}

// ---------- players ----------

export function join(rawName: unknown, existingId?: string | null): { id: string } {
	const g = current();
	const name = String(rawName ?? '').replace(/\s+/g, ' ').trim().slice(0, NAME_MAX);
	if (existingId && g.players.has(existingId)) {
		const p = g.players.get(existingId)!;
		if (name) p.name = name;
		return { id: p.id };
	}
	if (g.players.size >= MAX_PLAYERS) throw new Error('The game is full');
	const id = crypto.randomBytes(12).toString('base64url');
	const now = Date.now();
	g.players.set(id, { id, name: name || `Player ${g.players.size + 1}`, joinedAt: now, lastSeen: now, clicks: [], doneT: null });
	return { id };
}

export function playerState(id: string | null) {
	const g = current();
	const p = id ? g.players.get(id) : undefined;
	if (p) p.lastSeen = Date.now();
	const { flipMs } = timing();
	const showBoard = g.stage === 'play' || g.stage === 'results';
	return {
		round: g.round,
		stage: g.stage,
		msLeft: msLeft(g),
		rows: g.rows,
		cols: g.cols,
		flipMs,
		joined: !!p,
		name: p?.name ?? null,
		// The layout only goes to phones once the cards are face down on the big screen.
		cards: showBoard && p ? g.cards : null,
		specs: showBoard && p ? specs(g) : null,
		you: p ? { pairs: pairsOf(p), clicks: p.clicks.length, doneT: p.doneT, flips: p.clicks.map((c) => c.card) } : null,
		players: g.players.size
	};
}

export type PlayerState = ReturnType<typeof playerState>;

export function recordClick(id: unknown, b: Record<string, unknown>) {
	const g = current();
	const p = typeof id === 'string' ? g.players.get(id) : undefined;
	if (!p) throw new Error('Not in this game');
	if (b.round !== g.round) throw new Error('Old round');
	const now = Date.now();
	const late = g.stage === 'results' && now <= g.endAt + GRACE_MS;
	if (g.stage !== 'play' && !late) throw new Error('Not playing');
	const card = Number(b.card);
	if (!Number.isInteger(card) || card < 0 || card >= g.cards.length) throw new Error('Bad card');
	if (p.doneT !== null) return;
	// Work the outcome out here from the player's own sequence, so it matches the board.
	const prev = p.clicks.at(-1);
	const openFirst = prev?.outcome === 'first_flip' ? prev : null;
	const matched = new Set(p.clicks.filter((c) => c.outcome === 'match').map((c) => g.cards[c.card]));
	if (matched.has(g.cards[card]) || openFirst?.card === card) return;
	const t = Math.max(0, Math.min(now, g.endAt) - g.playAt);
	let outcome: LiveOutcome = 'first_flip';
	if (openFirst) outcome = g.cards[openFirst.card] === g.cards[card] ? 'match' : 'mismatch';
	p.clicks.push({ card, outcome, t });
	if (pairsOf(p) === g.cards.length / 2) p.doneT = t;
	advanceClock(g, now);
}

/** Theme image for the live game only (the study's /assets route needs a login). */
export function liveImageAllowed(theme: string): boolean {
	return current().theme === theme;
}

/** For tests. */
export function _resetLive() {
	game = null;
	settings = { theme: 'mit', short_url: '' };
}
