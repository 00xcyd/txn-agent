<script lang="ts">
	import Icon from './Icon.svelte';
	import {
		cartMerchant,
		cartTotal,
		money,
		shortId,
		statusTone,
		timeAgo
	} from '#lib/format';
	import type { AuditEvent } from '#lib/types';

	interface Props {
		runs: Record<string, string>;
		audit: AuditEvent[];
		pending?: string[];
		now: number;
		selectedId?: string | null;
		onselect: (id: string) => void;
	}

	let { runs, audit, pending = [], now, selectedId = null, onselect }: Props = $props();

	let rows = $derived.by(() => {
		return Object.entries(runs)
			.map(([id, status]) => {
				const events = audit.filter((event) => event.intent_id === id);
				const latest = events.length ? events[events.length - 1] : undefined;
				const receiptEvent = [...events].reverse().find((event) => event.receipt);
				const cartEvent = [...events].reverse().find((event) => event.cart);
				const total =
					receiptEvent?.receipt?.total ??
					(cartEvent?.cart ? cartTotal(cartEvent.cart)?.toFixed(2) : undefined);
				const merchant =
					receiptEvent?.receipt?.merchant ?? cartMerchant(cartEvent?.cart) ?? null;
				return {
					id,
					status: pending.includes(id) ? 'awaiting approval' : status,
					ts: latest?.ts,
					total,
					merchant
				};
			})
			.sort((a, b) => (Date.parse(b.ts ?? '') || 0) - (Date.parse(a.ts ?? '') || 0));
	});
</script>

{#if rows.length === 0}
	<div class="empty">
		<Icon name="activity" size={20} />
		<strong>No runs yet</strong>
		<p>Searches and checkouts will appear here as the agent works.</p>
	</div>
{:else}
	<div class="table-wrap">
		<table>
			<thead>
				<tr>
					<th>Run</th>
					<th>Status</th>
					<th>Merchant</th>
					<th class="right">Amount</th>
					<th>Last event</th>
					<th aria-label="Open"></th>
				</tr>
			</thead>
			<tbody>
				{#each rows as row (row.id)}
					<tr
						class:selected={selectedId === row.id}
						onclick={() => onselect(row.id)}
						title="Filter the audit trail to this run"
					>
						<td class="mono id">{shortId(row.id, 10)}</td>
						<td>
							<span class="pill {statusTone(row.status)}">
								<span class="dot"></span>
								{row.status}
							</span>
						</td>
						<td class="merchant">{row.merchant ?? '—'}</td>
						<td class="right mono">{row.total ? money(row.total) : '—'}</td>
						<td class="muted time">{row.ts ? timeAgo(row.ts, now) : '—'}</td>
						<td class="chev"><Icon name="arrow" size={13} /></td>
					</tr>
				{/each}
			</tbody>
		</table>
	</div>
{/if}

<style>
	.table-wrap {
		overflow-x: auto;
	}

	table {
		width: 100%;
		border-collapse: collapse;
		min-width: 640px;
	}

	th {
		padding: 11px 16px 8px;
		border-bottom: 1px solid var(--line-soft);
		color: var(--faint);
		font-size: 10px;
		font-weight: 550;
		letter-spacing: 0.01em;
		text-align: left;
		white-space: nowrap;
	}

	td {
		padding: 10px 16px;
		border-bottom: 1px solid var(--line-soft);
		font-size: 11.5px;
		white-space: nowrap;
	}

	tbody tr {
		cursor: pointer;
		transition: background 120ms ease;
	}

	tbody tr:hover {
		background: rgba(216, 201, 155, 0.035);
	}

	tbody tr.selected {
		background: rgba(216, 201, 155, 0.07);
		box-shadow: inset 2px 0 0 var(--sand);
	}

	tbody tr:last-child td {
		border-bottom: 0;
	}

	.id {
		color: var(--text);
		font-size: 10.5px;
	}

	.merchant {
		max-width: 240px;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.right {
		text-align: right;
	}

	.time {
		font-size: 10.5px;
	}

	.chev {
		width: 28px;
		padding-left: 0;
		color: var(--faint);
		text-align: right;
	}

	tbody tr:hover .chev {
		color: var(--sand);
	}
</style>
