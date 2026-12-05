import fs from 'node:fs';
import path from 'node:path';
import { redirect } from '@sveltejs/kit';
import { isAdmin } from '$lib/server/admin';
import { paths } from '$lib/server/files';

/**
 * The archived (first, exploratory) statistics report, written by concentration-sa/analysis/run.sh into
 * DATA_DIR/archive/analysis/ (index.html + results.json). Same serving rules as /admin/analysis.
 */
export function GET({ cookies }) {
	if (!isAdmin(cookies)) redirect(303, '/admin');
	const file = path.join(paths.data, 'archive', 'analysis', 'index.html');
	const html = fs.existsSync(file)
		? fs.readFileSync(file, 'utf8').replace('<body>', '<body data-results="/admin/archive/analysis/results.json">')
		: '<!DOCTYPE html><meta charset="utf-8"><title>Archived analysis</title><p style="font:16px system-ui;margin:40px">No archived analysis yet. Run <code>concentration-sa/analysis/run.sh</code> on the server, then reload. <a href="/admin/analysis">Back to the analysis</a></p>';
	return new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } });
}
