import { error } from '@sveltejs/kit';
import fs from 'node:fs';
import path from 'node:path';
import { paths } from '$lib/server/files';
import { liveImageAllowed } from '$lib/server/live';

/** Images for the class demo's phones: only the theme on the live board, and only SVGs. */
export function GET({ params }) {
	if (!liveImageAllowed(params.theme)) error(404, 'not found');
	const dir = paths.themeDir(params.theme);
	const full = path.resolve(dir, params.file);
	if (!full.startsWith(dir + path.sep) || path.extname(full) !== '.svg' || !fs.existsSync(full)) error(404, 'not found');
	return new Response(fs.readFileSync(full), { headers: { 'content-type': 'image/svg+xml', 'cache-control': 'max-age=300' } });
}
