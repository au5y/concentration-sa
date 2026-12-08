import { error, json } from '@sveltejs/kit';
import { body } from '$lib/server/http';
import { recordClick } from '$lib/server/live';

/** { round, card } — the server works out first_flip / match / mismatch itself. */
export async function POST({ request, cookies }) {
	const b = await body(request);
	try {
		recordClick(cookies.get('live_player'), b);
	} catch (e) {
		error(409, (e as Error).message);
	}
	return json({ ok: true });
}
