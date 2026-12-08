import { error, json } from '@sveltejs/kit';
import { canRun } from '$lib/server/access';
import { body } from '$lib/server/http';
import { hostAction, hostState } from '$lib/server/live';

/** Presenter's screen: needs the run password or the admin login. */
export function GET({ cookies }) {
	if (!canRun(cookies)) error(401, 'Log in first');
	return json(hostState(), { headers: { 'cache-control': 'no-store' } });
}

/** { action: 'start' | 'end' | 'again' | 'reset' | 'theme' | 'short_url', theme?, short_url? } */
export async function POST({ request, cookies }) {
	if (!canRun(cookies)) error(401, 'Log in first');
	try {
		hostAction(await body(request));
	} catch (e) {
		error(400, (e as Error).message);
	}
	return json(hostState());
}
