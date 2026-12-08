import { redirect } from '@sveltejs/kit';

/** Short join link for the class demo (what the QR code and bit.ly point at). */
export function GET() {
	redirect(302, '/presentation/play');
}
