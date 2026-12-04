<script lang="ts">
	import { fly } from 'svelte/transition';
	import Icon from './Icon.svelte';
	import { decisionTone, money, shortId, timeAgo, timeLeft } from '#lib/format';
	import type { Approval } from '#lib/types';

	interface Props {
		approval: Approval;
		now: number;
		deadline: number | null;
		timeoutMs: number;
		selected?: boolean;
		busy?: boolean;
		ondecide: (approval: Approval, approved: boolean) => void;
	}

	let {
		approval,
		now,
		deadline,
		timeoutMs,
		selected = false,
		busy = false,
		ondecide
	}: Props = $props();

	let payload = $derived(approval.payload);
	let lines = $derived(payload.lines ?? []);
	let total = $derived(Number(payload.total));
	let subtotal = $derived(
		lines.reduce((sum, line) => sum + Number(line.unit_price) * line.qty, 0)
	);
	let fees = $derived(Number.isFinite(total) ? Math.max(0, total - subtotal) : 0);
	let remaining = $derived(deadline === null ? null : Math.max(0, deadline - now));
	let expired = $derived(remaining !== null && remaining <= 0);
	let urgent = $derived(remaining !== null && remaining < 60_000);
	let progress = $derived(
		remaining === null || timeoutMs <= 0 ? 0 : Math.min(100, (remaining / timeoutMs) * 100)
	);
</script>

<article
	class="approval"
	class:selected
	class:expired
	transition:fly={{ y: 10, duration: 220 }}
	aria-label={`Approval for ${money(payload.total)} at ${payload.merchant}`}
>
	<div class="countdown" aria-hidden="true">
		<span class:urgent style="width: {progress}%"></span>
	</div>

	<header>
		<div class="who">
			<span class="vicon {payload.vertical}">
				<Icon name={payload.vertical} size={16} />
			</span>
			<div class="ident">
				<div class="merchant">{payload.merchant}</div>
				<div class="meta mono">
					{payload.vertical} · cart {shortId(payload.cart_id)} · {lines.length} line{lines.length === 1
						? ''
						: 's'}
				</div>
			</div>
		</div>

		<div class="status">
			{#if expired}
				<span class="pill red"><span class="dot"></span> Expired</span>
			{:else}
				<span class="pill amber"><span class="dot"></span> Awaiting approval</span>
			{/if}
			{#if remaining !== null && !expired}
				<span class="timer" class:urgent>
					<Icon name="clock" size={13} />
					{timeLeft(remaining)}
				</span>
			{/if}
		</div>
	</header>

	<div class="amount-row">
		<div class="amount mono">{money(payload.total)}</div>
		<div class="gate">
			gate said
			<span class="pill {decisionTone(payload.decision)}">{payload.decision}</span>
		</div>
	</div>

	{#if lines.length}
		<ul class="lines">
			{#each lines as line}
				<li>
					<span class="title">{line.title}</span>
					<span class="qty mono">×{line.qty}</span>
					<span class="price mono">{money(Number(line.unit_price) * line.qty)}</span>
				</li>
			{/each}
		</ul>
		{#if fees > 0.004}
			<div class="fees">
				<span>Shipping &amp; fees</span>
				<span class="mono">{money(fees)}</span>
			</div>
		{/if}
	{/if}

	{#if payload.reasons?.length}
		<div class="reasons">
			<div class="reasons-label">Why a human is in the loop</div>
			<ul>
				{#each payload.reasons as reason}
					<li>{reason}</li>
				{/each}
			</ul>
		</div>
	{/if}

	<footer>
		<div class="requested">
			{#if expired}
				Timed out — the gate fails closed.
			{:else}
				requested {timeAgo(payload.requested_at, now)}
			{/if}
		</div>
		<div class="actions">
			<button class="btn deny" onclick={() => ondecide(approval, false)} disabled={busy || expired}>
				<Icon name="x" size={14} /> Deny
				<kbd>D</kbd>
			</button>
			<button
				class="btn approve"
				onclick={() => ondecide(approval, true)}
				disabled={busy || expired}
			>
				<Icon name="check" size={14} /> Approve {money(payload.total)}
				<kbd>A</kbd>
			</button>
		</div>
	</footer>
</article>

<style>
	.approval {
		position: relative;
		overflow: hidden;
		padding: 14px 16px 13px;
		border: 1px solid var(--line);
		border-radius: 12px;
		background: linear-gradient(180deg, rgba(255, 255, 255, 0.016), transparent 90px), #0d1218;
		transition:
			border-color 160ms ease,
			box-shadow 160ms ease,
			opacity 160ms ease;
	}

	.approval.selected {
		border-color: rgba(61, 220, 151, 0.45);
		box-shadow:
			0 0 0 1px rgba(61, 220, 151, 0.12),
			0 18px 40px -30px rgba(61, 220, 151, 0.5);
	}

	.approval.expired {
		opacity: 0.72;
	}

	.countdown {
		position: absolute;
		inset: 0 0 auto;
		height: 2px;
		background: rgba(255, 255, 255, 0.03);
	}

	.countdown span {
		display: block;
		height: 100%;
		background: var(--amber);
		transition: width 1s linear;
	}

	.countdown span.urgent {
		background: var(--red);
	}

	header {
		display: flex;
		align-items: flex-start;
		justify-content: space-between;
		gap: 12px;
	}

	.who {
		display: flex;
		align-items: center;
		gap: 10px;
		min-width: 0;
	}

	.vicon {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 32px;
		height: 32px;
		flex: 0 0 32px;
		border: 1px solid var(--line);
		border-radius: 9px;
		background: #0a0f14;
		color: var(--muted);
	}

	.vicon.parts {
		color: var(--blue);
	}

	.vicon.flights {
		color: var(--violet);
	}

	.vicon.grocery {
		color: var(--green);
	}

	.ident {
		min-width: 0;
	}

	.merchant {
		font-size: 14.5px;
		font-weight: 600;
		letter-spacing: -0.01em;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.meta {
		margin-top: 1px;
		color: var(--muted);
		font-size: 10.5px;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.status {
		display: flex;
		align-items: center;
		gap: 10px;
		flex: 0 0 auto;
	}

	.timer {
		display: inline-flex;
		align-items: center;
		gap: 4px;
		color: var(--amber);
		font-family: var(--mono);
		font-size: 12px;
		font-variant-numeric: tabular-nums;
	}

	.timer.urgent {
		color: var(--red);
	}

	.amount-row {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		gap: 12px;
		margin-top: 12px;
	}

	.amount {
		font-size: 30px;
		font-weight: 600;
		letter-spacing: -0.035em;
		line-height: 1;
	}

	.gate {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		color: var(--faint);
		font-size: 10.5px;
		text-transform: uppercase;
		letter-spacing: 0.06em;
	}

	.lines {
		margin: 12px 0 0;
		padding: 8px 0;
		border-top: 1px solid var(--line-soft);
		border-bottom: 1px solid var(--line-soft);
		list-style: none;
	}

	.lines li {
		display: grid;
		grid-template-columns: minmax(0, 1fr) auto auto;
		align-items: baseline;
		gap: 10px;
		padding: 2px 0;
	}

	.lines .title {
		font-size: 12px;
		color: #cdd8e4;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.lines .qty {
		color: var(--faint);
		font-size: 11px;
	}

	.lines .price {
		font-size: 12px;
		color: var(--muted);
	}

	.fees {
		display: flex;
		justify-content: space-between;
		padding: 6px 0 0;
		color: var(--faint);
		font-size: 11px;
	}

	.reasons {
		margin-top: 11px;
		padding: 9px 11px 8px;
		border: 1px solid rgba(245, 181, 68, 0.14);
		border-radius: 9px;
		background: rgba(245, 181, 68, 0.045);
	}

	.reasons-label {
		margin-bottom: 4px;
		color: var(--amber);
		font-size: 9.5px;
		font-weight: 650;
		letter-spacing: 0.08em;
		text-transform: uppercase;
	}

	.reasons ul {
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.reasons li {
		position: relative;
		padding-left: 11px;
		color: #d8c9ae;
		font-size: 11.5px;
		line-height: 1.45;
	}

	.reasons li + li {
		margin-top: 1px;
	}

	.reasons li::before {
		content: '';
		position: absolute;
		left: 1px;
		top: 0.55em;
		width: 4px;
		height: 4px;
		border-radius: 99px;
		background: rgba(245, 181, 68, 0.7);
	}

	footer {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
		margin-top: 12px;
	}

	.requested {
		color: var(--faint);
		font-size: 10.5px;
	}

	.actions {
		display: flex;
		align-items: center;
		gap: 8px;
	}

	.btn {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		height: 32px;
		padding: 0 11px;
		border: 1px solid var(--line);
		border-radius: 8px;
		background: #121820;
		font-size: 11.5px;
		font-weight: 600;
		transition:
			border-color 140ms ease,
			color 140ms ease,
			background 140ms ease,
			transform 140ms ease;
	}

	.btn:hover:not(:disabled) {
		transform: translateY(-1px);
	}

	.btn.deny:hover:not(:disabled) {
		border-color: rgba(255, 107, 107, 0.45);
		color: var(--red);
	}

	.btn.approve {
		border-color: var(--green);
		background: var(--green);
		color: #04130c;
	}

	.btn.approve:hover:not(:disabled) {
		background: #52e6a6;
	}

	.btn kbd {
		border-color: rgba(255, 255, 255, 0.14);
		background: rgba(0, 0, 0, 0.14);
		color: inherit;
		opacity: 0.7;
	}

	@media (max-width: 640px) {
		header,
		footer {
			flex-direction: column;
			align-items: stretch;
		}

		.status {
			justify-content: space-between;
		}

		.actions {
			display: grid;
			grid-template-columns: 1fr 1.4fr;
		}

		.btn {
			justify-content: center;
		}
	}
</style>
