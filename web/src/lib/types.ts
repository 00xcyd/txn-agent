export interface ApprovalLine {
	offer_id: string;
	title: string;
	qty: number;
	unit_price: string;
}

export interface ApprovalPayload {
	type: string;
	cart_id: string;
	merchant: string;
	vertical: string;
	total: string;
	lines: ApprovalLine[];
	decision: string;
	reasons: string[];
	requested_at: string;
}

export interface Approval {
	approval_id: string;
	payload: ApprovalPayload;
}

export interface AuditOffer {
	offer_id?: string;
	merchant?: string;
	vertical?: string;
	title?: string;
	unit_price?: string;
	shipping?: string;
	currency?: string;
}

export interface AuditCartItem {
	offer: AuditOffer;
	quantity: number;
}

export interface AuditCart {
	cart_id?: string;
	max_total?: string | null;
	items?: AuditCartItem[];
}

export interface AuditReceipt {
	order_id?: string;
	merchant?: string;
	total?: string;
	status?: string;
	idempotency_key?: string;
}

export interface AuditEvent {
	ts: string;
	intent_id: string;
	event: string;
	decision?: string;
	reasons?: string[];
	cart?: AuditCart;
	receipt?: AuditReceipt;
	approved?: boolean;
	error?: string;
	query?: string;
	vertical?: string;
	results?: string[];
	[key: string]: unknown;
}

export interface OpsState {
	approvals: Approval[];
	runs: Record<string, string>;
	audit: AuditEvent[];
	approval_timeout_s?: number;
	server_time?: string;
}

export interface OpsApi {
	getState(): Promise<OpsState>;
	decide(id: string, approved: boolean): Promise<void>;
}
