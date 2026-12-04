import fs from 'node:fs';
import path from 'node:path';
import { redirect } from '@sveltejs/kit';
import { isAdmin } from '$lib/server/admin';
import { paths } from '$lib/server/files';

/**
 * The statistics report written by concentration-sa/analysis/run.sh into DATA_DIR/analysis/
 * (index.html + results.json). Served as-is, outside the admin layout; admin login required.
 * The page fetches its data from the body's data-results attribute.
 */
export function GET({ cookies }) {
	if (!isAdmin(cookies)) redirect(303, '/admin');
	const file = path.join(paths.data, 'analysis', 'index.html');
	const html = fs.existsSync(file)
		? fs.readFileSync(file, 'utf8').replace('<body>', '<body data-results="/admin/analysis/results.json">')
		: '<!DOCTYPE html><meta charset="utf-8"><title>Analysis</title><p style="font:16px system-ui;margin:40px">No analysis yet. Run <code>concentration-sa/analysis/run.sh</code> on the server, then reload. <a href="/admin">Back to admin</a></p>';
	return new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } });
}
