import type {
	Approval,
	AuditCart,
	AuditCartItem,
	AuditEvent,
	OpsApi,
	OpsState
} from './types';

interface SeedLine {
	id: string;
	title: string;
	qty: number;
	unit: string;
	shipping?: string;
	merchant: string;
	vertical: string;
}

function cartFrom(id: string, lines: SeedLine[], maxTotal = '500.00'): AuditCart {
	const items: AuditCartItem[] = lines.map((line) => ({
		offer: {
			offer_id: line.id,
			merchant: line.merchant,
			vertical: line.vertical,
			title: line.title,
			unit_price: line.unit,
			shipping: line.shipping ?? '0',
			currency: 'USD'
		},
		quantity: line.qty
	}));
	return { cart_id: id, max_total: maxTotal, items };
}

function approvalFrom(
	id: string,
	cartId: string,
	merchant: string,
	vertical: string,
	total: string,
	lines: SeedLine[],
	decision: string,
	reasons: string[],
	requestedAt: string
): Approval {
	return {
		approval_id: id,
		payload: {
			type: 'approval_request',
			cart_id: cartId,
			merchant,
			vertical,
			total,
			lines: lines.map((line) => ({
				offer_id: line.id,
				title: line.title,
				qty: line.qty,
				unit_price: line.unit
			})),
			decision,
			reasons,
			requested_at: requestedAt
		}
	};
}

function seedApprovals(now: number): Approval[] {
	const ago = (seconds: number) => new Date(now - seconds * 1000).toISOString();

	const parts: SeedLine[] = [
		{
			id: 'of_9f21a4',
			title: 'Drain pump assembly, 1/2 HP',
			qty: 3,
			unit: '58.75',
			shipping: '5.99',
			merchant: 'Grainger',
			vertical: 'parts'
		}
	];
	const flights: SeedLine[] = [
		{
			id: 'of_4c81e2',
			title: 'SFO → JFK, main cabin',
			qty: 1,
			unit: '389.00',
			shipping: '23.60',
			merchant: 'United Airlines',
			vertical: 'flights'
		}
	];
	const grocery: SeedLine[] = [
		{
			id: 'of_1120bc',
			title: 'Whole milk, 1 gal',
			qty: 6,
			unit: '4.15',
			shipping: '6.00',
			merchant: 'WebstaurantStore',
			vertical: 'grocery'
		},
		{
			id: 'of_77a1de',
			title: 'Multifold paper towels, 4,000 ct',
			qty: 2,
			unit: '32.75',
			merchant: 'WebstaurantStore',
			vertical: 'grocery'
		}
	];

	return [
		approvalFrom(
			'ap_7f3a91c4',
			'b71c8e2a4d90',
			'Grainger',
			'parts',
			'182.24',
			parts,
			'confirm',
			[
				'Above the $150 auto-buy cap for parts.',
				'Vendor is not on the approved-merchant list.'
			],
			ago(48)
		),
		approvalFrom(
			'ap_2c9e04b7',
			'e42d7b91c3a0',
			'United Airlines',
			'flights',
			'412.60',
			flights,
			'confirm',
			['Flights always require a human confirmation.'],
			ago(185)
		),
		approvalFrom(
			'ap_91bd77f0',
			'f09a2c6d81b4',
			'WebstaurantStore',
			'grocery',
			'96.40',
			grocery,
			'b2b_review',
			['Restocking fee of 15% exceeds the 10% policy limit.'],
			ago(120)
		)
	];
}

function seedAudit(now: number, approvals: Approval[]): AuditEvent[] {
	const ago = (seconds: number) => new Date(now - seconds * 1000).toISOString();
	const events: AuditEvent[] = [];

	const add = (
		seconds: number,
		intentId: string,
		event: string,
		data: Record<string, unknown> = {}
	) => {
		events.push({ ts: ago(seconds), intent_id: intentId, event, ...data });
	};

	const receipt = (orderId: string, merchant: string, total: string) => ({
		order_id: orderId,
		merchant,
		total,
		status: 'confirmed',
		idempotency_key: `idem_${orderId}`
	});

	// Purchased run: door gasket restock, under the auto-buy cap.
	add(2600, 'a03d8c5e6b44', 'search', {
		query: 'door gasket',
		vertical: 'parts',
		results: ['of_201', 'of_202', 'of_203']
	});
	add(2595, 'a03d8c5e6b44', 'gate', {
		decision: 'auto_buy',
		reasons: ['Under the $150 auto-buy cap.'],
		cart: cartFrom('a03d8c5e6b44', [
			{
				id: 'of_201',
				title: 'Door gasket, refrigerator',
				qty: 2,
				unit: '41.95',
				shipping: '5.99',
				merchant: 'Grainger',
				vertical: 'parts'
			}
		])
	});
	add(2590, 'a03d8c5e6b44', 'purchased', {
		receipt: receipt('ord_8f21c4d2', 'Grainger', '89.89')
	});

	// Purchased run: grocery restock.
	add(2000, '9b7e02aa41c0', 'search', {
		query: 'whole milk',
		vertical: 'grocery',
		results: ['of_311', 'of_312']
	});
	add(1995, '9b7e02aa41c0', 'gate', {
		decision: 'auto_buy',
		reasons: ['Under the $120 auto-buy cap.'],
		cart: cartFrom('9b7e02aa41c0', [
			{
				id: 'of_311',
				title: 'Whole milk, 1 gal',
				qty: 8,
				unit: '4.15',
				shipping: '4.99',
				merchant: 'Sysco',
				vertical: 'grocery'
			}
		])
	});
	add(1990, '9b7e02aa41c0', 'purchased', {
		receipt: receipt('ord_2b7e91f0', 'Sysco', '38.19')
	});

	// Declined run: over the line-intent budget.
	add(1500, 'c18f5d6e2a77', 'search', {
		query: 'hydraulic hose',
		vertical: 'parts',
		results: ['of_401', 'of_402']
	});
	add(1495, 'c18f5d6e2a77', 'gate', {
		decision: 'confirm',
		reasons: [
			'Above the $150 auto-buy cap for parts.',
			'Cart total exceeds the $200 line-intent budget.'
		],
		cart: cartFrom('c18f5d6e2a77', [
			{
				id: 'of_401',
				title: 'Hydraulic hose, 3/4 in',
				qty: 1,
				unit: '208.00',
				shipping: '6.00',
				merchant: 'Fastenal',
				vertical: 'parts'
			}
		])
	});
	add(1420, 'c18f5d6e2a77', 'confirmation', { approved: false });

	// Rejected run: price drift caught at revalidation.
	add(700, '7e1c4a9b0f22', 'search', {
		query: 'door gasket',
		vertical: 'parts',
		results: ['of_211', 'of_212']
	});
	add(695, '7e1c4a9b0f22', 'gate', {
		decision: 'reject',
		reasons: ['Price drifted 8.4% since the quote.'],
		cart: cartFrom('7e1c4a9b0f22', [
			{
				id: 'of_211',
				title: 'Door gasket, commercial',
				qty: 1,
				unit: '122.99',
				shipping: '6.00',
				merchant: 'Zoro',
				vertical: 'parts'
			}
		])
	});
	add(690, '7e1c4a9b0f22', 'checkout_failed', {
		error: 'price_drift: quoted $118.99, live $128.99'
	});

	// Purchased run: wheel kit.
	add(500, '4d2a91c3e8f1', 'search', {
		query: 'wheel kit',
		vertical: 'parts',
		results: ['of_501', 'of_502', 'of_503']
	});
	add(495, '4d2a91c3e8f1', 'gate', {
		decision: 'auto_buy',
		reasons: ['Under the $150 auto-buy cap.'],
		cart: cartFrom('4d2a91c3e8f1', [
			{
				id: 'of_501',
				title: 'Dishwasher lower rack wheel kit',
				qty: 1,
				unit: '58.19',
				shipping: '5.99',
				merchant: 'Grainger',
				vertical: 'parts'
			}
		])
	});
	add(490, '4d2a91c3e8f1', 'purchased', {
		receipt: receipt('ord_4d2a91c3', 'Grainger', '64.18')
	});

	// Pending approvals: each has a gate event from when it parked.
	for (const approval of approvals) {
		const p = approval.payload;
		const secondsAgo = Math.round((now - Date.parse(p.requested_at)) / 1000);
		const subtotal = p.lines.reduce((sum, line) => sum + Number(line.unit_price) * line.qty, 0);
		const shipping = Math.max(0, Number(p.total) - subtotal);
		add(secondsAgo + 2, p.cart_id, 'search', {
			query: p.lines[0]?.title ?? 'purchase',
			vertical: p.vertical,
			results: p.lines.map((line) => line.offer_id)
		});
		add(secondsAgo, p.cart_id, 'gate', {
			decision: p.decision,
			reasons: p.reasons,
			cart: {
				cart_id: p.cart_id,
				max_total: '500.00',
				items: p.lines.map((line, index) => ({
					offer: {
						offer_id: line.offer_id,
						merchant: p.merchant,
						vertical: p.vertical,
						title: line.title,
						unit_price: line.unit_price,
						shipping: index === 0 ? shipping.toFixed(2) : '0',
						currency: 'USD'
					},
					quantity: line.qty
				}))
			}
		});
	}

	// In-flight auto-buy, no human involved.
	add(40, '2f9a0b7c3d11', 'search', {
		query: 'drain pump',
		vertical: 'parts',
		results: ['of_601', 'of_602']
	});
	add(35, '2f9a0b7c3d11', 'gate', {
		decision: 'auto_buy',
		reasons: ['Under the $150 auto-buy cap.'],
		cart: cartFrom('2f9a0b7c3d11', [
			{
				id: 'of_601',
				title: 'Drain pump, compact',
				qty: 1,
				unit: '42.11',
				shipping: '4.99',
				merchant: 'Parts Town',
				vertical: 'parts'
			}
		])
	});

	return events.sort((a, b) => Date.parse(a.ts) - Date.parse(b.ts));
}

function buildSeed(): OpsState {
	const now = Date.now();
	const approvals = seedApprovals(now);
	return {
		approvals,
		runs: {
			'4d2a91c3e8f1': 'purchased',
			'9b7e02aa41c0': 'purchased',
			'a03d8c5e6b44': 'purchased',
			'c18f5d6e2a77': 'declined',
			'7e1c4a9b0f22': 'failed',
			'2f9a0b7c3d11': 'processing',
			'b71c8e2a4d90': 'in progress',
			'e42d7b91c3a0': 'in progress',
			'f09a2c6d81b4': 'in progress'
		},
		audit: seedAudit(now, approvals),
		approval_timeout_s: 300,
		server_time: new Date(now).toISOString()
	};
}

export class DemoApi implements OpsApi {
	private data: OpsState;

	constructor() {
		this.data = buildSeed();
	}

	async getState(): Promise<OpsState> {
		this.data.server_time = new Date().toISOString();
		return structuredClone(this.data);
	}

	async decide(id: string, approved: boolean): Promise<void> {
		const approval = this.data.approvals.find((item) => item.approval_id === id);
		if (!approval) throw new Error('That approval was already resolved.');

		await new Promise((resolve) => setTimeout(resolve, 260));

		this.data.approvals = this.data.approvals.filter((item) => item.approval_id !== id);
		const runId = approval.payload.cart_id;
		const ts = new Date().toISOString();
		this.data.audit.push({ ts, intent_id: runId, event: 'confirmation', approved });

		if (approved) {
			const orderId = `ord_${Math.random().toString(36).slice(2, 10)}`;
			this.data.audit.push({
				ts: new Date().toISOString(),
				intent_id: runId,
				event: 'purchased',
				receipt: {
					order_id: orderId,
					merchant: approval.payload.merchant,
					total: approval.payload.total,
					status: 'confirmed',
					idempotency_key: `idem_${runId}`
				}
			});
			this.data.runs[runId] = 'purchased';
		} else {
			this.data.runs[runId] = 'declined';
		}
	}
}
