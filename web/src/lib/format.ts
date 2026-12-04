import type { AuditCart, AuditEvent } from './types';

export function money(value: string | number | null | undefined): string {
	const n = typeof value === 'string' ? Number(value) : value;
	if (n === null || n === undefined || !Number.isFinite(n)) return '—';
	return n.toLocaleString('en-US', { style: 'currency', currency: 'USD' });
}

export function cartTotal(cart: AuditCart | undefined): number | null {
	const items = cart?.items ?? [];
	if (!items.length) return null;
	const total = items.reduce((sum, item) => {
		const unit = Number(item.offer.unit_price ?? 0);
		const qty = Number(item.quantity ?? 0);
		const shipping = Number(item.offer.shipping ?? 0);
		return sum + unit * qty + shipping;
	}, 0);
	return Number.isFinite(total) ? total : null;
}

export function cartMerchant(cart: AuditCart | undefined): string | null {
	return cart?.items?.[0]?.offer?.merchant ?? null;
}

export function shortId(id: string | undefined, length = 8): string {
	if (!id) return '—';
	return id.length <= length ? id : id.slice(0, length);
}

export function clockTime(iso: string | undefined): string {
	if (!iso) return '—';
	const d = new Date(iso);
	if (Number.isNaN(d.getTime())) return '—';
	return d.toLocaleTimeString('en-US', { hour12: false });
}

export function timeAgo(iso: string | undefined, now = Date.now()): string {
	if (!iso) return '—';
	const then = Date.parse(iso);
	if (Number.isNaN(then)) return '—';
	const diff = Math.max(0, now - then);
	if (diff < 5000) return 'just now';
	if (diff < 60_000) return `${Math.floor(diff / 1000)}s ago`;
	if (diff < 3_600_000) return `${Math.floor(diff / 60_000)}m ago`;
	if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)}h ago`;
	return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

export function timeLeft(ms: number): string {
	const total = Math.max(0, Math.ceil(ms / 1000));
	const minutes = Math.floor(total / 60);
	const seconds = total % 60;
	return `${minutes}:${String(seconds).padStart(2, '0')}`;
}

export function decisionTone(decision: string | undefined): 'green' | 'amber' | 'red' | 'violet' | 'muted' {
	switch (decision) {
		case 'auto_buy':
			return 'green';
		case 'confirm':
			return 'amber';
		case 'b2b_review':
			return 'violet';
		case 'reject':
			return 'red';
		default:
			return 'muted';
	}
}

export function decisionLabel(decision: string | undefined): string {
	switch (decision) {
		case 'auto_buy':
			return 'auto-buy';
		case 'confirm':
			return 'confirm';
		case 'b2b_review':
			return 'B2B review';
		case 'reject':
			return 'reject';
		default:
			return decision || '—';
	}
}

export function statusTone(status: string | undefined): 'green' | 'amber' | 'red' | 'blue' | 'muted' {
	switch ((status ?? '').toLowerCase()) {
		case 'purchased':
			return 'green';
		case 'declined':
		case 'failed':
		case 'interrupted':
			return 'red';
		case 'submitted':
		case 'awaiting approval':
			return 'amber';
		case 'processing':
		case 'in progress':
		case 'pending':
			return 'blue';
		default:
			return 'muted';
	}
}

export function eventLabel(event: string | undefined): string {
	switch (event) {
		case 'search':
			return 'Offer search';
		case 'gate':
			return 'Policy gate';
		case 'confirmation':
			return 'Human decision';
		case 'purchased':
			return 'Order placed';
		case 'checkout_failed':
			return 'Checkout failed';
		case 'payment_failed':
			return 'Payment failed';
		case 'void_failed':
			return 'Void failed';
		default:
			return event || 'Event';
	}
}

export function eventSummary(event: AuditEvent): string {
	switch (event.event) {
		case 'search': {
			const count = Array.isArray(event.results) ? event.results.length : 0;
			return `“${event.query ?? 'query'}” · ${event.vertical ?? 'any'} · ${count} offer${count === 1 ? '' : 's'}`;
		}
		case 'gate':
			return `${decisionLabel(event.decision)} · ${event.reasons?.[0] ?? 'policy evaluated'}`;
		case 'confirmation':
			return event.approved
				? 'Operator approved the purchase.'
				: 'Operator declined the purchase.';
		case 'purchased':
			return `${event.receipt?.merchant ?? 'merchant'} · ${money(event.receipt?.total)}`;
		case 'checkout_failed':
		case 'payment_failed':
		case 'void_failed':
			return event.error || 'The transaction did not complete.';
		default:
			return '';
	}
}

export function verticalLabel(vertical: string | undefined): string {
	if (!vertical) return '—';
	return vertical.charAt(0).toUpperCase() + vertical.slice(1);
}
