<script lang="ts">
	import Icon from './Icon.svelte';
	import {
		cartMerchant,
		clockTime,
		decisionLabel,
		decisionTone,
		eventLabel,
		eventSummary,
		shortId
	} from '#lib/format';
	import type { AuditEvent } from '#lib/types';

	interface Props {
		events: AuditEvent[];
		now: number;
		filter?: string;
		search?: string;
		selectedId?: string | null;
		onclear?: () => void;
	}

	let {
		events,
		now,
		filter = $bindable('all'),
		search = $bindable(''),
		selectedId = null,
		onclear = () => {}
	}: Props = $props();

	const FILTERS = [
		{ id: 'all', label: 'All' },
		{ id: 'gate', label: 'Gates' },
		{ id: 'confirmation', label: 'Decisions' },
		{ id: 'purchased', label: 'Orders' },
		{ id: 'failed', label: 'Failures' }
	];

	type Group = 'gate' | 'confirmation' | 'purchased' | 'failed' | 'other';

	function groupOf(event: AuditEvent): Group {
		if (event.event === 'gate') return 'gate';
		if (event.event === 'confirmation') return 'confirmation';
		if (event.event === 'purchased') return 'purchased';
		if (event.event.includes('failed')) return 'failed';
		return 'other';
	}

	let scoped = $derived(
		selectedId ? events.filter((event) => event.intent_id === selectedId) : events
	);

	let counts = $derived.by(() => {
		const out: Record<string, number> = {
			all: scoped.length,
			gate: 0,
			confirmation: 0,
			purchased: 0,
			failed: 0,
			other: 0
		};
		for (const event of scoped) out[groupOf(event)] += 1;
		return out;
	});

	let list = $derived.by(() => {
		const query = search.trim().toLowerCase();
		const filtered = scoped.filter((event) => {
			if (filter !== 'all' && groupOf(event) !== filter) return false;
			if (!query) return true;
			const haystack = [
				event.intent_id,
				event.query,
				event.receipt?.merchant,
				cartMerchant(event.cart),
				event.error,
				...(event.reasons ?? [])
			]
				.filter(Boolean)
				.join(' ')
				.toLowerCase();
			return haystack.includes(query);
		});
		return filtered.slice().reverse();
	});

	let open = $state<string | null>(null);
	let copied = $state<string | null>(null);

	function keyOf(event: AuditEvent, index: number): string {
		return `${event.ts}|${event.intent_id}|${event.event}|${index}`;
	}

	function nodeTone(event: AuditEvent): string {
		if (event.event === 'purchased') return 'green';
		if (event.event === 'gate') return decisionTone(event.decision);
		if (event.event === 'confirmation') return event.approved ? 'green' : 'red';
		if (event.event.includes('failed')) return 'red';
		if (event.event === 'search') return 'blue';
		return 'muted';
	}

	async function copy(text: string, key: string) {
		try {
			await navigator.clipboard.writeText(text);
			copied = key;
			setTimeout(() => {
				if (copied === key) copied = null;
			}, 1200);
		} catch {
			// clipboard is unavailable on insecure origins; the JSON is still selectable
		}
	}
</script>

<div class="section-head">
	<div>
		<h2>
			Audit trail
			<span class="live"><span class="pulse"></span>append-only</span>
		</h2>
		<p>Every search, gate decision, approval and order.</p>
	</div>
	<span class="count mono">{list.length}</span>
</div>

<div class="filters">
	<div class="chips" role="group" aria-label="Filter events">
		{#each FILTERS as item}
			<button
				class="chip"
				class:active={filter === item.id}
				onclick={() => (filter = item.id)}
				aria-pressed={filter === item.id}
			>
				{item.label}
				<span class="n">{counts[item.id] ?? 0}</span>
			</button>
		{/each}
	</div>
	<label class="search">
		<Icon name="search" size={13} />
		<input bind:value={search} placeholder="Run id, merchant, reason…" aria-label="Search events" />
		{#if search}
			<button class="clear" onclick={() => (search = '')} aria-label="Clear search">
				<Icon name="x" size={12} />
			</button>
		{/if}
	</label>
</div>

{#if selectedId}
	<div class="scope">
		<span>run <b class="mono">{shortId(selectedId, 10)}</b></span>
		<button onclick={onclear} aria-label="Clear run filter">
			clear <Icon name="x" size={11} />
		</button>
	</div>
{/if}

<div class="feed">
	{#if list.length === 0}
		<div class="empty small">
			<Icon name="search" size={18} />
			<strong>No matching events</strong>
			<p>Try a different filter, or clear the search.</p>
		</div>
	{:else}
		<div class="events">
			{#each list as event, index (keyOf(event, index))}
				{@const key = keyOf(event, index)}
				<div class="event" class:open={open === key}>
					<button
						class="event-main"
						onclick={() => (open = open === key ? null : key)}
						aria-expanded={open === key}
					>
						<span class="time mono">{clockTime(event.ts)}</span>
						<span class="rail"><span class="node {nodeTone(event)}"></span></span>
						<span class="body">
							<span class="line">
								<span class="name">{eventLabel(event.event)}</span>
								{#if event.decision}
									<span class="pill {decisionTone(event.decision)}">
										{decisionLabel(event.decision)}
									</span>
								{/if}
								{#if event.event === 'confirmation'}
									<span class="pill {event.approved ? 'green' : 'red'}">
										{event.approved ? 'approved' : 'declined'}
									</span>
								{/if}
								<span class="id mono">{shortId(event.intent_id, 8)}</span>
							</span>
							<span class="summary">{eventSummary(event)}</span>
						</span>
						<span class="chev" class:rotate={open === key}>
							<Icon name="chevron" size={14} />
						</span>
					</button>

					{#if open === key}
						<div class="json">
							<button class="copy" onclick={() => copy(JSON.stringify(event, null, 2), key)}>
								{copied === key ? 'Copied' : 'Copy JSON'}
							</button>
							<pre>{JSON.stringify(event, null, 2)}</pre>
						</div>
					{/if}
				</div>
			{/each}
		</div>
	{/if}
</div>

<style>
	.live {
		display: inline-flex;
		align-items: center;
		gap: 5px;
		margin-left: 7px;
		color: var(--faint);
		font-size: 9.5px;
		font-weight: 500;
		letter-spacing: 0.04em;
		text-transform: none;
		vertical-align: 1px;
	}

	.pulse {
		width: 5px;
		height: 5px;
		border-radius: 99px;
		background: var(--green);
		box-shadow: 0 0 0 3px rgba(61, 220, 151, 0.1);
	}

	.filters {
		display: flex;
		flex-direction: column;
		gap: 8px;
		padding: 11px 14px;
		border-bottom: 1px solid var(--line-soft);
	}

	.chips {
		display: flex;
		flex-wrap: wrap;
		gap: 4px;
	}

	.chip {
		display: inline-flex;
		align-items: center;
		gap: 5px;
		padding: 4px 8px;
		border: 1px solid transparent;
		border-radius: 7px;
		background: transparent;
		color: var(--muted);
		font-size: 10.5px;
		font-weight: 550;
		transition:
			background 120ms ease,
			color 120ms ease,
			border-color 120ms ease;
	}

	.chip:hover {
		background: rgba(255, 255, 255, 0.03);
		color: var(--text);
	}

	.chip.active {
		border-color: rgba(61, 220, 151, 0.22);
		background: var(--green-dim);
		color: var(--green);
	}

	.n {
		color: var(--faint);
		font-family: var(--mono);
		font-size: 9.5px;
		font-variant-numeric: tabular-nums;
	}

	.chip.active .n {
		color: rgba(61, 220, 151, 0.7);
	}

	.search {
		display: flex;
		align-items: center;
		gap: 7px;
		height: 30px;
		padding: 0 9px;
		border: 1px solid var(--line);
		border-radius: 7px;
		background: #0a0e12;
		color: var(--faint);
	}

	.search:focus-within {
		border-color: rgba(61, 220, 151, 0.35);
	}

	.search input {
		flex: 1;
		min-width: 0;
		border: 0;
		outline: 0;
		background: transparent;
		color: var(--text);
		font-size: 11px;
	}

	.search input::placeholder {
		color: var(--faint);
	}

	.clear {
		display: inline-flex;
		padding: 2px;
		border: 0;
		border-radius: 4px;
		background: transparent;
		color: var(--faint);
	}

	.clear:hover {
		color: var(--text);
	}

	.scope {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 10px;
		padding: 7px 14px;
		border-bottom: 1px solid var(--line-soft);
		background: rgba(61, 220, 151, 0.035);
		color: var(--muted);
		font-size: 10.5px;
	}

	.scope b {
		color: var(--text);
		font-weight: 500;
	}

	.scope button {
		display: inline-flex;
		align-items: center;
		gap: 4px;
		border: 0;
		background: transparent;
		color: var(--faint);
		font-size: 10px;
	}

	.scope button:hover {
		color: var(--text);
	}

	.feed {
		min-height: 240px;
		max-height: calc(100vh - 460px);
		overflow-y: auto;
	}

	.events {
		padding: 6px 0;
	}

	.event {
		position: relative;
	}

	.event-main {
		display: grid;
		grid-template-columns: 44px 12px minmax(0, 1fr) 14px;
		align-items: start;
		gap: 8px;
		width: 100%;
		padding: 7px 14px;
		border: 0;
		background: transparent;
		text-align: left;
		transition: background 120ms ease;
	}

	.event-main:hover {
		background: rgba(255, 255, 255, 0.022);
	}

	.event.open .event-main {
		background: rgba(255, 255, 255, 0.026);
	}

	.time {
		padding-top: 1px;
		color: var(--faint);
		font-size: 9.5px;
		letter-spacing: -0.02em;
	}

	.rail {
		position: relative;
		display: flex;
		justify-content: center;
		height: 100%;
		min-height: 28px;
	}

	.rail::after {
		content: '';
		position: absolute;
		top: 13px;
		bottom: -8px;
		left: 50%;
		width: 1px;
		background: var(--line-soft);
	}

	.event:last-child .rail::after {
		display: none;
	}

	.node {
		position: relative;
		z-index: 1;
		width: 7px;
		height: 7px;
		margin-top: 5px;
		border: 2px solid #0d1218;
		border-radius: 99px;
		background: var(--faint);
		box-shadow: 0 0 0 1px var(--faint);
	}

	.node.green {
		background: var(--green);
		box-shadow: 0 0 0 1px rgba(61, 220, 151, 0.6);
	}

	.node.amber {
		background: var(--amber);
		box-shadow: 0 0 0 1px rgba(245, 181, 68, 0.6);
	}

	.node.red {
		background: var(--red);
		box-shadow: 0 0 0 1px rgba(255, 107, 107, 0.6);
	}

	.node.blue {
		background: var(--blue);
		box-shadow: 0 0 0 1px rgba(99, 169, 255, 0.6);
	}

	.node.violet {
		background: var(--violet);
		box-shadow: 0 0 0 1px rgba(178, 141, 255, 0.6);
	}

	.body {
		min-width: 0;
		display: flex;
		flex-direction: column;
		gap: 1px;
	}

	.line {
		display: flex;
		align-items: center;
		gap: 6px;
		min-width: 0;
	}

	.name {
		font-size: 11.5px;
		font-weight: 600;
		white-space: nowrap;
	}

	.line .pill {
		padding: 0 6px;
		font-size: 9.5px;
		line-height: 1.6;
	}

	.id {
		margin-left: auto;
		color: var(--faint);
		font-size: 9px;
	}

	.summary {
		color: var(--muted);
		font-size: 10.5px;
		line-height: 1.4;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.chev {
		padding-top: 3px;
		color: var(--faint);
		transition: transform 140ms ease;
	}

	.chev.rotate {
		transform: rotate(180deg);
		color: var(--muted);
	}

	.json {
		position: relative;
		margin: 0 14px 8px 58px;
		border: 1px solid var(--line);
		border-radius: 8px;
		background: #090d11;
	}

	.json pre {
		max-height: 260px;
		margin: 0;
		padding: 10px 11px;
		overflow: auto;
		color: #a9b7c6;
		font-family: var(--mono);
		font-size: 10px;
		line-height: 1.55;
	}

	.copy {
		position: absolute;
		top: 6px;
		right: 6px;
		z-index: 1;
		padding: 2px 6px;
		border: 1px solid var(--line);
		border-radius: 5px;
		background: #10151b;
		color: var(--faint);
		font-size: 9px;
	}

	.copy:hover {
		color: var(--text);
	}

	.empty.small {
		padding: 38px 20px;
	}

	@media (max-width: 640px) {
		.event-main {
			grid-template-columns: 38px 10px minmax(0, 1fr) 12px;
			padding-inline: 10px;
		}

		.json {
			margin-left: 48px;
			margin-right: 10px;
		}
	}
</style>
