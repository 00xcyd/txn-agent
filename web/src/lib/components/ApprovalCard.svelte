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

	<div class="content">
		<div class="price">
			<div class="amount mono">{money(payload.total)}</div>
			<div class="gate">
				Gate
				<span class="pill {decisionTone(payload.decision)}">{payload.decision}</span>
			</div>
		</div>

		<div class="detail">
			{#if lines.length}
				<ul class="lines">
					{#each lines as line}
						<li>
							<span class="title">{line.title}</span>
							<span class="qty mono">×{line.qty}</span>
							<span class="price-cell mono">{money(Number(line.unit_price) * line.qty)}</span>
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
		</div>
	</div>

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
				<Icon name="x" size={13} /> Deny
				<kbd>D</kbd>
			</button>
			<button
				class="btn approve"
				onclick={() => ondecide(approval, true)}
				disabled={busy || expired}
			>
				<Icon name="check" size={13} /> Approve {money(payload.total)}
				<kbd>A</kbd>
			</button>
		</div>
	</footer>
</article>

<style>
	.approval {
		position: relative;
		overflow: hidden;
		padding: 12px 13px 11px;
		border: 1px solid var(--line);
		border-radius: var(--r-md);
		background: var(--ink-800);
		transition:
			border-color 160ms ease,
			box-shadow 160ms ease,
			opacity 160ms ease;
	}

	.approval:hover {
		border-color: var(--line-strong);
	}

	.approval.selected {
		border-color: rgba(216, 201, 155, 0.45);
		box-shadow: inset 0 0 0 1px rgba(216, 201, 155, 0.1);
	}

	.approval.expired {
		opacity: 0.62;
	}

	.countdown {
		position: absolute;
		inset: 0 0 auto;
		height: 2px;
		background: rgba(216, 201, 155, 0.08);
	}

	.countdown span {
		display: block;
		height: 100%;
		background: var(--golden-apricot);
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
		gap: 9px;
		min-width: 0;
	}

	.vicon {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 30px;
		height: 30px;
		flex: 0 0 30px;
		border: 1px solid var(--line);
		border-radius: var(--r-sm);
		background: var(--ink-700);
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
		font-size: 13.5px;
		font-weight: 600;
		letter-spacing: -0.012em;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.meta {
		margin-top: 1px;
		color: var(--faint);
		font-size: 10px;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.status {
		display: flex;
		align-items: center;
		gap: 9px;
		flex: 0 0 auto;
	}

	.timer {
		display: inline-flex;
		align-items: center;
		gap: 4px;
		color: var(--golden-apricot);
		font-family: var(--mono);
		font-size: 11.5px;
		font-variant-numeric: tabular-nums;
	}

	.timer.urgent {
		color: var(--red);
	}

	.content {
		display: grid;
		grid-template-columns: 190px minmax(0, 1fr);
		gap: 22px;
		align-items: start;
		margin-top: 12px;
	}

	.price {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: 5px;
	}

	.amount {
		font-size: 27px;
		font-weight: 600;
		letter-spacing: -0.04em;
		line-height: 1;
	}

	.gate {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		color: var(--faint);
		font-size: 10px;
	}

	.lines {
		margin: 0;
		padding: 7px 0;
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
		color: var(--muted);
		font-size: 11.5px;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.lines .qty {
		color: var(--faint);
		font-size: 10.5px;
	}

	.lines .price-cell {
		color: var(--text);
		font-size: 11.5px;
	}

	.fees {
		display: flex;
		justify-content: space-between;
		padding: 6px 0 0;
		color: var(--faint);
		font-size: 10.5px;
	}

	.reasons {
		margin-top: 10px;
		padding: 8px 10px 7px;
		border: 1px solid var(--amber-line);
		border-radius: var(--r-sm);
		background: rgba(216, 151, 60, 0.06);
	}

	.reasons-label {
		margin-bottom: 4px;
		color: var(--golden-apricot);
		font-size: 9.5px;
		font-weight: 600;
		letter-spacing: 0.02em;
	}

	.reasons ul {
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.reasons li {
		position: relative;
		padding-left: 10px;
		color: #ddcfac;
		font-size: 11px;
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
		width: 3px;
		height: 3px;
		border-radius: 99px;
		background: rgba(216, 151, 60, 0.75);
	}

	footer {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
		margin-top: 11px;
	}

	.requested {
		color: var(--faint);
		font-size: 10px;
	}

	.actions {
		display: flex;
		align-items: center;
		gap: 7px;
	}

	.btn {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		height: 31px;
		padding: 0 10px;
		border: 1px solid var(--line);
		border-radius: var(--r-sm);
		background: transparent;
		color: var(--muted);
		font-size: 11px;
		font-weight: 550;
		transition:
			border-color 140ms ease,
			color 140ms ease,
			background 140ms ease;
	}

	.btn:hover:not(:disabled) {
		border-color: var(--line-strong);
		color: var(--text);
	}

	.btn.deny:hover:not(:disabled) {
		border-color: var(--red-line);
		color: var(--red);
	}

	.btn.approve {
		border-color: transparent;
		background: var(--act);
		color: var(--act-text);
		font-weight: 600;
	}

	.btn.approve:hover:not(:disabled) {
		background: var(--act-hover);
	}

	.btn kbd {
		border-color: rgba(0, 0, 0, 0.16);
		background: rgba(0, 0, 0, 0.1);
		color: inherit;
		opacity: 0.65;
	}

	.btn.deny kbd {
		border-color: var(--line);
		background: rgba(20, 33, 41, 0.7);
		color: inherit;
		opacity: 0.8;
	}

	@media (max-width: 760px) {
		.content {
			grid-template-columns: minmax(0, 1fr);
			gap: 10px;
		}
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
