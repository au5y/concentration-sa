import fs from 'node:fs';
import path from 'node:path';
import { error } from '@sveltejs/kit';
import { requireAdmin } from '$lib/server/admin';
import { paths } from '$lib/server/files';

/** Data for the archived statistics report (DATA_DIR/archive/analysis/results.json). Admin only. */
export function GET({ cookies }) {
	requireAdmin(cookies);
	const file = path.join(paths.data, 'archive', 'analysis', 'results.json');
	if (!fs.existsSync(file)) error(404, 'no archived analysis results; run concentration-sa/analysis/run.sh');
	return new Response(fs.readFileSync(file), {
		headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }
	});
}
