import { asset } from '$app/paths';
import type { OpsApi, OpsState } from './types';

export class ApiError extends Error {
	status: number;

	constructor(message: string, status = 0) {
		super(message);
		this.name = 'ApiError';
		this.status = status;
	}
}

export class HttpApi implements OpsApi {
	private readonly key: string;
	private readonly base: string;

	constructor(key: string, base = '') {
		this.key = key;
		this.base = base;
	}

	private headers(): HeadersInit {
		return { 'X-API-Key': this.key, Accept: 'application/json' };
	}

	async getState(): Promise<OpsState> {
		const res = await fetch(`${this.base}/v1/ops/state`, {
			headers: this.headers(),
			cache: 'no-store'
		});
		if (!res.ok) {
			throw new ApiError(
				res.status === 401
					? 'That API key was rejected.'
					: `Could not load ops state (${res.status}).`,
				res.status
			);
		}
		return (await res.json()) as OpsState;
	}

	async decide(id: string, approved: boolean): Promise<void> {
		const res = await fetch(`${this.base}/v1/approvals/${encodeURIComponent(id)}`, {
			method: 'POST',
			headers: { ...this.headers(), 'Content-Type': 'application/json' },
			body: JSON.stringify({ approved })
		});
		if (!res.ok) {
			throw new ApiError(
				res.status === 404
					? 'That approval was already resolved or expired.'
					: `Decision failed (${res.status}).`,
				res.status
			);
		}
	}
}

/** True when this origin is serving the txn-agent FastAPI app. */
export async function probeLive(): Promise<boolean> {
	try {
		const res = await fetch(asset('healthz'), {
			headers: { Accept: 'application/json' },
			cache: 'no-store'
		});
		if (!res.ok) return false;
		if (!(res.headers.get('content-type') ?? '').includes('application/json')) return false;
		const body = (await res.json()) as { status?: string };
		return body.status === 'ok';
	} catch {
		return false;
	}
}

export type OpsConfig = { demo_key?: string | null };

/** Bootstrap hints from the service. The demo key is only advertised when valid. */
export async function fetchOpsConfig(): Promise<OpsConfig> {
	try {
		const res = await fetch('/v1/ops/config', {
			headers: { Accept: 'application/json' },
			cache: 'no-store'
		});
		if (!res.ok) return {};
		return (await res.json()) as OpsConfig;
	} catch {
		return {};
	}
}
