import QRCode from 'qrcode';
import { canRun } from '$lib/server/access';

export async function load({ cookies, url }) {
	const joinUrl = `${process.env.ORIGIN ?? url.origin}/p`;
	if (!canRun(cookies)) return { allowed: false as const, joinUrl, qr: '' };
	const qr = await QRCode.toString(joinUrl, { type: 'svg', margin: 1, errorCorrectionLevel: 'M', color: { dark: '#000000', light: '#ffffff' } });
	return { allowed: true as const, joinUrl, qr };
}
