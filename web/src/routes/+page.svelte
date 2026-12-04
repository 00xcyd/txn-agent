<script lang="ts">
	import { onMount } from 'svelte';
	import { fly } from 'svelte/transition';
	import ApprovalCard from '#lib/components/ApprovalCard.svelte';
	import AuditFeed from '#lib/components/AuditFeed.svelte';
	import ConnectionPanel from '#lib/components/ConnectionPanel.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import RunTable from '#lib/components/RunTable.svelte';
	import Stat from '#lib/components/Stat.svelte';
	import { ApiError, HttpApi, fetchOpsConfig, probeLive } from '#lib/api';
	import { DemoApi } from '#lib/demo';
	import { money } from '#lib/format';
	import type { Approval, OpsState } from '#lib/types';

	const KEY_STORAGE = 'txn.ops.key';
	const demoTenant = new DemoApi();
	let liveTenant: HttpApi | null = null;

	function storedKey(): string {
		try {
			return localStorage.getItem(KEY_STORAGE) ?? '';
		} catch {
			return '';
		}
	}

	function rememberKey(key: string) {
		try {
			localStorage.setItem(KEY_STORAGE, key);
		} catch {
			// private browsing can reject storage; the key still works for this session
		}
	}

	let mode = $state<'checking' | 'demo' | 'live'>('checking');
	let data = $state<OpsState | null>(null);
	let loading = $state(true);
	let refreshing = $state(false);
	let error = $state('');

	let panelOpen = $state(false);
	let apiKey = $state('');
	let demoKeyAvailable = $state('');
	let connecting = $state(false);
	let connectError = $state('');

	let selectedApprovalId = $state<string | null>(null);
	let selectedRunId = $state<string | null>(null);
	let busyIds = $state<string[]>([]);
	let filter = $state('all');
	let search = $state('');
	let now = $state(Date.now());
	let lastUpdated = $state<number | null>(null);

	type Toast = { id: number; text: string; tone: 'green' | 'red' };
	let toasts = $state<Toast[]>([]);
	let toastSeq = 0;

	let approvals = $derived(data?.approvals ?? []);
	let audit = $derived(data?.audit ?? []);
	let runs = $derived(data?.runs ?? {});

	let pendingTotal = $derived(
		approvals.reduce((sum, approval) => sum + Number(approval.payload.total || 0), 0)
	);
	let purchased = $derived(audit.filter((event) => event.event === 'purchased'));
	let spend = $derived(
		purchased.reduce((sum, event) => sum + Number(event.receipt?.total || 0), 0)
	);
	let gates = $derived(audit.filter((event) => event.event === 'gate'));
	let autoRate = $derived(
		gates.length
			? Math.round((100 * gates.filter((event) => event.decision === 'auto_buy').length) / gates.length)
			: 0
	);
	let failures = $derived(audit.filter((event) => event.event.includes('failed')).length);
	let runCount = $derived(Object.keys(runs).length);
	let selectedApproval = $derived(
		approvals.find((approval) => approval.approval_id === selectedApprovalId) ?? null
	);
	let timeoutSeconds = $derived(data?.approval_timeout_s ?? 300);

	let connLabel = $derived.by(() => {
		if (mode === 'checking') return 'checking service';
		if (mode === 'demo') return 'demo data';
		return data ? 'live · connected' : 'live · key needed';
	});

	function toast(text: string, tone: 'green' | 'red') {
		const id = ++toastSeq;
		toasts = [...toasts, { id, text, tone }];
		setTimeout(() => {
			toasts = toasts.filter((item) => item.id !== id);
		}, 4200);
	}

	function apiFor(which: 'checking' | 'demo' | 'live' | null = mode) {
		if (which === 'live') return liveTenant;
		if (which === 'demo') return demoTenant;
		return null;
	}

	async function load(options: { silent?: boolean } = {}) {
		const active = apiFor();
		if (!active) {
			loading = false;
			return;
		}
		if (options.silent) refreshing = true;
		else loading = true;
		try {
			data = await active.getState();
			error = '';
			lastUpdated = Date.now();
		} catch (err) {
			error =
				err instanceof Error ? err.message : 'Could not reach the txn-agent service.';
		} finally {
			loading = false;
			refreshing = false;
		}
	}

	async function boot() {
		const saved = storedKey();
		apiKey = saved;
		const live = await probeLive();
		let savedError = '';

		if (live && saved) {
			const candidate = new HttpApi(saved);
			try {
				const snapshot = await candidate.getState();
				liveTenant = candidate;
				mode = 'live';
				data = snapshot;
				lastUpdated = Date.now();
				loading = false;
				return;
			} catch (err) {
				// stored key no longer works; keep the reason for the connect prompt
				savedError = err instanceof ApiError ? err.message : '';
			}
		}

		if (live) {
			// A demo deployment advertises its built-in tenant key; connect with it
			// so the console is usable on first load. Real deployments advertise none.
			const config = await fetchOpsConfig();
			const demoKey = config.demo_key?.trim();
			if (demoKey) {
				const candidate = new HttpApi(demoKey);
				try {
					const snapshot = await candidate.getState();
					liveTenant = candidate;
					apiKey = demoKey;
					demoKeyAvailable = demoKey;
					mode = 'live';
					data = snapshot;
					lastUpdated = Date.now();
					loading = false;
					return;
				} catch {
					// fall through to the connect prompt
				}
			}
			mode = 'live';
			loading = false;
			error =
				savedError || 'This service is live. Connect with a tenant API key to load its state.';
			return;
		}

		mode = 'demo';
		await load();
	}

	async function connect(key: string) {
		connecting = true;
		connectError = '';
		const candidate = new HttpApi(key);
		try {
			const snapshot = await candidate.getState();
			liveTenant = candidate;
			apiKey = key;
			rememberKey(key);
			mode = 'live';
			data = snapshot;
			error = '';
			lastUpdated = Date.now();
			loading = false;
			panelOpen = false;
			toast('Connected to the live service.', 'green');
		} catch (err) {
			connectError = err instanceof ApiError ? err.message : 'Could not connect with that key.';
		} finally {
			connecting = false;
		}
	}

	async function useDemo() {
		liveTenant = null;
		mode = 'demo';
		panelOpen = false;
		connectError = '';
		error = '';
		selectedApprovalId = null;
		selectedRunId = null;
		loading = true;
		await load();
	}

	async function decide(approval: Approval, approved: boolean) {
		if (busyIds.includes(approval.approval_id)) return;
		const active = apiFor();
		if (!active) return;

		busyIds = [...busyIds, approval.approval_id];
		try {
			await active.decide(approval.approval_id, approved);
			toast(
				approved
					? `Approved ${money(approval.payload.total)} at ${approval.payload.merchant}.`
					: `Denied the ${money(approval.payload.total)} purchase at ${approval.payload.merchant}.`,
				approved ? 'green' : 'red'
			);
			await load({ silent: true });
		} catch (err) {
			toast(err instanceof Error ? err.message : 'The decision did not go through.', 'red');
			await load({ silent: true });
		} finally {
			busyIds = busyIds.filter((id) => id !== approval.approval_id);
		}
	}

	function onKeydown(event: KeyboardEvent) {
		const target = event.target as HTMLElement | null;
		if (
			target &&
			(target.tagName === 'INPUT' ||
				target.tagName === 'TEXTAREA' ||
				target.tagName === 'SELECT' ||
				target.isContentEditable)
		) {
			return;
		}
		if (event.metaKey || event.ctrlKey || event.altKey) return;

		if (panelOpen) {
			if (event.key === 'Escape') panelOpen = false;
			return;
		}

		const list = approvals;
		const index = list.findIndex((approval) => approval.approval_id === selectedApprovalId);

		if (event.key === 'a' || event.key === 'A') {
			if (selectedApproval) {
				event.preventDefault();
				void decide(selectedApproval, true);
			}
		} else if (event.key === 'd' || event.key === 'D') {
			if (selectedApproval) {
				event.preventDefault();
				void decide(selectedApproval, false);
			}
		} else if (event.key === 'j' || event.key === 'ArrowDown') {
			if (list.length) {
				event.preventDefault();
				selectedApprovalId = list[(index + 1 + list.length) % list.length].approval_id;
			}
		} else if (event.key === 'k' || event.key === 'ArrowUp') {
			if (list.length) {
				event.preventDefault();
				selectedApprovalId = list[(index - 1 + list.length) % list.length].approval_id;
			}
		} else if (event.key === 'r' || event.key === 'R') {
			void load({ silent: true });
		} else if (event.key === 'c' || event.key === 'C') {
			panelOpen = true;
		} else if (event.key === 'Escape') {
			panelOpen = false;
		}
	}

	onMount(() => {
		void boot();
		const clock = setInterval(() => {
			now = Date.now();
		}, 1000);
		window.addEventListener('keydown', onKeydown);
		return () => {
			clearInterval(clock);
			window.removeEventListener('keydown', onKeydown);
		};
	});

	$effect(() => {
		if (mode !== 'live' || !liveTenant) return;
		const poll = setInterval(() => void load({ silent: true }), 12_000);
		return () => clearInterval(poll);
	});

	$effect(() => {
		const list = data?.approvals ?? [];
		if (!list.length) {
			if (selectedApprovalId !== null) selectedApprovalId = null;
			return;
		}
		if (
			!selectedApprovalId ||
			!list.some((approval) => approval.approval_id === selectedApprovalId)
		) {
			selectedApprovalId = list[0].approval_id;
		}
	});

	function deadlineFor(approval: Approval): number | null {
		const start = Date.parse(approval.payload.requested_at);
		if (Number.isNaN(start)) return null;
		return start + timeoutSeconds * 1000;
	}
</script>

<svelte:head>
	<title>txn-agent ops console</title>
</svelte:head>

<div class="shell">
	<header class="topbar">
		<div class="brand">
			<span class="logo mono" aria-hidden="true">tx</span>
			<div class="brand-text">
				<div class="wordmark">
					txn-agent
					<span class="pill muted">ops console</span>
				</div>
				<div class="tagline">Human approvals and the policy gate for autonomous purchasing.</div>
			</div>
		</div>

		<div class="tools">
			<div class="conn {mode}">
				<span class="dot"></span>
				<span class="conn-label">{connLabel}</span>
			</div>
			<button class="tool" onclick={() => (panelOpen = true)} title="Connection settings (C)">
				<Icon name="key" size={14} />
				<span>API key</span>
			</button>
			<button
				class="tool icon"
				onclick={() => void load({ silent: true })}
				disabled={refreshing || !data}
				title="Refresh (R)"
				aria-label="Refresh"
			>
				<span class="spin {refreshing ? 'active' : ''}"><Icon name="refresh" size={14} /></span>
			</button>
		</div>
	</header>

	{#if mode === 'demo'}
		<div class="demo-banner" transition:fly={{ y: -4, duration: 180 }}>
			<span class="pill amber"><span class="dot"></span> demo mode</span>
			<span>Seeded runs and approvals — decisions stay in this tab and reset on reload.</span>
			<button onclick={() => (panelOpen = true)}>
				Connect a live tenant <Icon name="arrow" size={13} />
			</button>
		</div>
	{/if}

	{#if error}
		<div class="error-banner">
			<Icon name="alert" size={15} />
			<span>{error}</span>
			{#if mode === 'live'}
				<button onclick={() => (panelOpen = true)}>Connect</button>
			{/if}
			<button class="retry" onclick={() => void load()} disabled={refreshing}>Retry</button>
		</div>
	{/if}

	<section class="stats" aria-label="Overview">
		<Stat
			label="Pending approvals"
			value={approvals.length}
			tone={approvals.length ? 'amber' : 'green'}
			hint={`${money(pendingTotal)} in queue`}
		/>
		<Stat
			label="Cleared spend"
			value={money(spend)}
			tone="green"
			hint={`${purchased.length} order${purchased.length === 1 ? '' : 's'} this session`}
		/>
		<Stat
			label="Auto-buy rate"
			value={`${autoRate}%`}
			tone="blue"
			hint={`${gates.length} gate decision${gates.length === 1 ? '' : 's'}`}
		/>
		<Stat
			label="Failures"
			value={failures}
			tone={failures ? 'red' : 'muted'}
			hint={`across ${runCount} tracked run${runCount === 1 ? '' : 's'}`}
		/>
	</section>

	<div class="grid">
		<section class="panel approvals-panel">
			<div class="section-head">
				<div>
					<h2>Approvals</h2>
					<p>Approve only what you would sign for. The gate fails closed.</p>
				</div>
				<div class="head-meta">
					<span class="pill muted mono"><Icon name="clock" size={11} /> {Math.round(
							timeoutSeconds / 60
						)}:00</span>
					<span class="count mono">{approvals.length}</span>
				</div>
			</div>

			<div class="approval-list">
				{#if loading}
					{#each [1, 2] as n (n)}
						<div class="skeleton-card">
							<div class="skeleton" style="width: 38%; height: 14px"></div>
							<div class="skeleton" style="width: 58%; height: 36px; margin-top: 12px"></div>
							<div class="skeleton" style="width: 100%; height: 10px; margin-top: 14px"></div>
							<div class="skeleton" style="width: 100%; height: 10px; margin-top: 6px"></div>
						</div>
					{/each}
				{:else if mode === 'live' && !data}
					<div class="empty">
						<Icon name="shield" size={22} />
						<strong>No live state loaded</strong>
						<p>Connect with a tenant key to read pending approvals from the service.</p>
						<button class="cta" onclick={() => (panelOpen = true)}>
							<Icon name="key" size={13} /> Connect
						</button>
					</div>
				{:else if approvals.length === 0}
					<div class="empty">
						<span class="empty-check"><Icon name="check" size={20} /></span>
						<strong>Queue clear</strong>
						<p>Nothing is waiting on a human. The agent can still auto-buy inside policy.</p>
					</div>
				{:else}
					{#each approvals as approval (approval.approval_id)}
						<ApprovalCard
							{approval}
							{now}
							deadline={deadlineFor(approval)}
							timeoutMs={timeoutSeconds * 1000}
							selected={approval.approval_id === selectedApprovalId}
							busy={busyIds.includes(approval.approval_id)}
							ondecide={decide}
						/>
					{/each}
				{/if}
			</div>

			<div class="approval-foot">
				<span><kbd>J</kbd><kbd>K</kbd> move</span>
				<span><kbd>A</kbd> approve</span>
				<span><kbd>D</kbd> deny</span>
				<span><kbd>R</kbd> refresh</span>
			</div>
		</section>

		<section class="panel runs-panel">
			<div class="section-head">
				<div>
					<h2>Runs</h2>
					<p>Every intent the agent has touched. Click one to scope the audit trail.</p>
				</div>
				<span class="count mono">{runCount}</span>
			</div>
			{#if loading}
				<div class="runs-skeleton">
					{#each [1, 2, 3] as n (n)}
						<div class="skeleton" style="height: 34px"></div>
					{/each}
				</div>
			{:else}
				<RunTable
					{runs}
					{audit}
					pending={approvals.map((approval) => approval.payload.cart_id)}
					{now}
					selectedId={selectedRunId}
					onselect={(id) => {
						selectedRunId = selectedRunId === id ? null : id;
						search = '';
						filter = 'all';
					}}
				/>
			{/if}
		</section>

		<section class="panel audit-panel">
			{#if loading}
				<div class="section-head">
					<div>
						<h2>Audit trail</h2>
						<p>Every search, gate decision, approval and order.</p>
					</div>
				</div>
				<div class="audit-skeleton">
					{#each [1, 2, 3, 4, 5, 6] as n (n)}
						<div class="skeleton" style="height: 26px"></div>
					{/each}
				</div>
			{:else}
				<AuditFeed
					events={audit}
					{now}
					bind:filter
					bind:search
					selectedId={selectedRunId}
					onclear={() => (selectedRunId = null)}
				/>
			{/if}
		</section>
	</div>

	<footer class="foot">
		<div class="foot-left">
			<span class="mono">txn-agent v0.4.5</span>
			<span class="sep">·</span>
			<span>MIT</span>
			<span class="sep">·</span>
			<span>decisions are appended to the audit log</span>
			{#if lastUpdated}
				<span class="sep">·</span>
				<span>updated {new Date(lastUpdated).toLocaleTimeString('en-US', { hour12: false })}</span>
			{/if}
		</div>
		<a href="https://github.com/00xcyd/txn-agent" target="_blank" rel="noreferrer">
			<Icon name="code" size={13} /> 00xcyd/txn-agent
		</a>
	</footer>
</div>

<ConnectionPanel
	open={panelOpen}
	{mode}
	{apiKey}
	demoKey={demoKeyAvailable}
	busy={connecting}
	error={connectError}
	onconnect={connect}
	ondemokey={() => demoKeyAvailable && connect(demoKeyAvailable)}
	ondemo={useDemo}
	onclose={() => (panelOpen = false)}
/>

<div class="toasts" aria-live="polite">
	{#each toasts as item (item.id)}
		<div class="toast {item.tone}" transition:fly={{ y: 8, duration: 180 }}>
			<span class="toast-icon">
				<Icon name={item.tone === 'green' ? 'check' : 'alert'} size={14} />
			</span>
			<span>{item.text}</span>
		</div>
	{/each}
</div>

<style>
	.shell {
		width: min(1400px, 100%);
		margin: 0 auto;
		padding: 18px 22px 30px;
	}

	.topbar {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 18px;
		padding: 4px 2px 16px;
	}

	.brand {
		display: flex;
		align-items: center;
		gap: 12px;
		min-width: 0;
	}

	.logo {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 38px;
		height: 38px;
		flex: 0 0 38px;
		border: 1px solid rgba(61, 220, 151, 0.35);
		border-radius: 11px;
		background:
			radial-gradient(20px 20px at 30% 20%, rgba(61, 220, 151, 0.24), transparent 70%),
			#0b1210;
		color: var(--green);
		font-size: 14px;
		font-weight: 600;
		letter-spacing: -0.04em;
		box-shadow: 0 0 26px -10px rgba(61, 220, 151, 0.5);
	}

	.wordmark {
		display: flex;
		align-items: center;
		gap: 8px;
		font-size: 14.5px;
		font-weight: 650;
		letter-spacing: -0.015em;
	}

	.wordmark .pill {
		font-weight: 500;
	}

	.tagline {
		margin-top: 1px;
		color: var(--muted);
		font-size: 11.5px;
	}

	.tools {
		display: flex;
		align-items: center;
		gap: 7px;
		flex: 0 0 auto;
	}

	.conn {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		height: 30px;
		padding: 0 10px;
		border: 1px solid var(--line);
		border-radius: 8px;
		background: #0b0f14;
		color: var(--muted);
		font-size: 10.5px;
		font-weight: 550;
		letter-spacing: 0.01em;
	}

	.conn .dot {
		background: var(--faint);
	}

	.conn.demo {
		color: var(--amber);
		border-color: rgba(245, 181, 68, 0.22);
		background: var(--amber-dim);
	}

	.conn.demo .dot {
		background: var(--amber);
		box-shadow: 0 0 8px rgba(245, 181, 68, 0.7);
	}

	.conn.live {
		color: var(--green);
		border-color: rgba(61, 220, 151, 0.22);
		background: var(--green-dim);
	}

	.conn.live .dot {
		background: var(--green);
		box-shadow: 0 0 8px rgba(61, 220, 151, 0.7);
	}

	.conn.checking .dot {
		animation: blink 1s ease infinite;
	}

	@keyframes blink {
		50% {
			opacity: 0.25;
		}
	}

	.tool {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		height: 30px;
		padding: 0 10px;
		border: 1px solid var(--line);
		border-radius: 8px;
		background: #0d1218;
		color: var(--muted);
		font-size: 11px;
		font-weight: 550;
		transition:
			color 120ms ease,
			border-color 120ms ease;
	}

	.tool:hover:not(:disabled) {
		color: var(--text);
		border-color: #2a3542;
	}

	.tool.icon {
		width: 30px;
		padding: 0;
		justify-content: center;
	}

	.spin {
		display: inline-flex;
	}

	.spin.active {
		animation: spin 0.8s linear infinite;
	}

	@keyframes spin {
		to {
			transform: rotate(360deg);
		}
	}

	.demo-banner {
		display: flex;
		align-items: center;
		gap: 10px;
		margin-bottom: 12px;
		padding: 8px 12px;
		border: 1px solid rgba(245, 181, 68, 0.16);
		border-radius: 9px;
		background: rgba(245, 181, 68, 0.045);
		color: var(--muted);
		font-size: 11px;
	}

	.demo-banner button {
		display: inline-flex;
		align-items: center;
		gap: 5px;
		margin-left: auto;
		border: 0;
		background: transparent;
		color: var(--amber);
		font-size: 11px;
		font-weight: 600;
		white-space: nowrap;
	}

	.demo-banner button:hover {
		color: #ffd27a;
	}

	.error-banner {
		display: flex;
		align-items: center;
		gap: 8px;
		margin-bottom: 12px;
		padding: 9px 12px;
		border: 1px solid rgba(255, 107, 107, 0.22);
		border-radius: 9px;
		background: var(--red-dim);
		color: var(--red);
		font-size: 11.5px;
	}

	.error-banner span {
		flex: 1;
		min-width: 0;
	}

	.error-banner button {
		padding: 3px 9px;
		border: 1px solid rgba(255, 107, 107, 0.3);
		border-radius: 6px;
		background: transparent;
		color: var(--red);
		font-size: 10.5px;
		font-weight: 600;
	}

	.error-banner button.retry {
		color: var(--text);
		border-color: var(--line);
	}

	.stats {
		display: grid;
		grid-template-columns: repeat(4, minmax(0, 1fr));
		gap: 10px;
		margin-bottom: 14px;
	}

	.grid {
		display: grid;
		grid-template-columns: minmax(0, 1.18fr) minmax(0, 1fr);
		grid-template-rows: auto auto;
		gap: 14px;
		align-items: start;
	}

	.approvals-panel {
		grid-column: 1;
		grid-row: 1;
	}

	.runs-panel {
		grid-column: 1 / -1;
		grid-row: 2;
	}

	.audit-panel {
		position: sticky;
		top: 14px;
		grid-column: 2;
		grid-row: 1;
		overflow: hidden;
	}

	.head-meta {
		display: flex;
		align-items: center;
		gap: 7px;
		flex: 0 0 auto;
	}

	.head-meta .pill {
		font-weight: 500;
	}

	.approval-list {
		display: flex;
		flex-direction: column;
		gap: 9px;
		padding: 12px;
	}

	.approval-foot {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: 12px;
		padding: 9px 14px;
		border-top: 1px solid var(--line-soft);
		color: var(--faint);
		font-size: 10px;
	}

	.approval-foot span {
		display: inline-flex;
		align-items: center;
		gap: 3px;
	}

	.skeleton-card {
		padding: 14px 16px;
		border: 1px solid var(--line);
		border-radius: 12px;
		background: #0d1218;
	}

	.empty-check {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 42px;
		height: 42px;
		margin-bottom: 2px;
		border: 1px solid rgba(61, 220, 151, 0.25);
		border-radius: 50%;
		background: var(--green-dim);
		color: var(--green);
	}

	.empty .cta {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		margin-top: 4px;
		height: 30px;
		padding: 0 12px;
		border: 1px solid var(--green);
		border-radius: 7px;
		background: var(--green);
		color: #04130c;
		font-size: 11.5px;
		font-weight: 650;
	}

	.runs-skeleton,
	.audit-skeleton {
		display: flex;
		flex-direction: column;
		gap: 7px;
		padding: 12px 14px;
	}

	.foot {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 14px;
		margin-top: 18px;
		padding: 0 2px;
		color: var(--faint);
		font-size: 10.5px;
	}

	.foot-left {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: 6px;
	}

	.foot .sep {
		opacity: 0.5;
	}

	.foot a {
		display: inline-flex;
		align-items: center;
		gap: 5px;
		color: var(--faint);
	}

	.foot a:hover {
		color: var(--text);
	}

	.toasts {
		position: fixed;
		right: 18px;
		bottom: 18px;
		z-index: 60;
		display: flex;
		flex-direction: column;
		gap: 7px;
		width: min(360px, calc(100vw - 36px));
		pointer-events: none;
	}

	.toast {
		display: flex;
		align-items: flex-start;
		gap: 8px;
		padding: 10px 12px;
		border: 1px solid var(--line);
		border-radius: 9px;
		background: #10161d;
		box-shadow: 0 18px 40px -20px rgba(0, 0, 0, 0.9);
		color: var(--text);
		font-size: 11.5px;
		line-height: 1.45;
	}

	.toast.green {
		border-color: rgba(61, 220, 151, 0.25);
	}

	.toast.green .toast-icon {
		color: var(--green);
	}

	.toast.red {
		border-color: rgba(255, 107, 107, 0.25);
	}

	.toast.red .toast-icon {
		color: var(--red);
	}

	@media (max-width: 1080px) {
		.stats {
			grid-template-columns: repeat(2, minmax(0, 1fr));
		}

		.grid {
			grid-template-columns: minmax(0, 1fr);
			grid-template-rows: none;
		}

		.approvals-panel,
		.runs-panel,
		.audit-panel {
			grid-column: 1;
			grid-row: auto;
		}

		.audit-panel {
			position: static;
		}
	}

	@media (max-width: 720px) {
		.shell {
			padding: 12px 12px 24px;
		}

		.tagline {
			display: none;
		}

		.tools .tool span:not(.spin) {
			display: none;
		}

		.tools .tool {
			width: 30px;
			padding: 0;
			justify-content: center;
		}

		.conn-label {
			display: none;
		}

		.conn {
			width: 30px;
			justify-content: center;
			padding: 0;
		}

		.demo-banner {
			flex-wrap: wrap;
		}

		.demo-banner button {
			margin-left: 0;
		}

		.foot {
			flex-direction: column;
			align-items: flex-start;
		}
	}
</style>
