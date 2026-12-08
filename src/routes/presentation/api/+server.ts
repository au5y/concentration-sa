import { error, json } from '@sveltejs/kit';
import { body } from '$lib/server/http';
import { join, playerState } from '$lib/server/live';

/** Phones in the class demo: no login, just a cookie naming their player. */
const COOKIE = 'live_player';

export function GET({ cookies }) {
	return json(playerState(cookies.get(COOKIE) ?? null), { headers: { 'cache-control': 'no-store' } });
}

/** Join (or rename): { name } */
export async function POST({ request, cookies }) {
	const b = await body(request);
	try {
		const { id } = join(b.name, cookies.get(COOKIE));
		cookies.set(COOKIE, id, { path: '/presentation', httpOnly: true, sameSite: 'lax', secure: false, maxAge: 12 * 60 * 60 });
	} catch (e) {
		error(409, (e as Error).message);
	}
	return json(playerState(cookies.get(COOKIE) ?? null));
}
