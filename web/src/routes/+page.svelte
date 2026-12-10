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
	let navActive = $state('overview');
	let navLockUntil = 0;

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
		if (mode === 'checking') return 'Checking service';
		if (mode === 'demo') return 'Demo data';
		return data ? 'Live · connected' : 'Live · key needed';
	});

	let connDetail = $derived.by(() => {
		if (mode === 'checking') return 'Probing /healthz';
		if (mode === 'demo') return 'Seeded, resets on reload';
		return data ? 'Tenant key in this browser' : 'Add a tenant key to load state';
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
			setTimeout(updateNav, 60);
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

		window.addEventListener('scroll', updateNav, { passive: true });
		// data lands asynchronously; re-check once the queue has rendered
		const settle = setTimeout(updateNav, 700);

		return () => {
			clearInterval(clock);
			window.removeEventListener('keydown', onKeydown);
			window.removeEventListener('scroll', updateNav);
			clearTimeout(settle);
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

	function updateNav() {
		if (Date.now() < navLockUntil) return;
		if (window.scrollY < 120) {
			navActive = 'overview';
			return;
		}
		let current = 'overview';
		for (const id of ['approvals', 'runs', 'audit']) {
			const node = document.getElementById(id);
			if (node && node.getBoundingClientRect().top <= 160) current = id;
		}
		navActive = current;
	}

	function jump(id: string) {
		navActive = id;
		navLockUntil = Date.now() + 700;
		if (id === 'overview') {
			window.scrollTo({ top: 0, behavior: 'smooth' });
			return;
		}
		document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
	}
</script>

<svelte:head>
	<title>txn-agent ops console</title>
</svelte:head>

<div class="app">
	<aside class="rail">
		<div class="rail-head">
			<span class="mark mono" aria-hidden="true">tx</span>
			<div class="brand-copy">
				<div class="wordmark">txn-agent</div>
				<div class="role">Ops console</div>
			</div>
		</div>

		<nav aria-label="Console sections">
			<button
				class="nav-item"
				class:active={navActive === 'overview'}
				onclick={() => jump('overview')}
				aria-label="Overview"
				title="Overview"
			>
				<Icon name="grid" size={15} />
				<span>Overview</span>
			</button>
			<button
				class="nav-item"
				class:active={navActive === 'approvals'}
				onclick={() => jump('approvals')}
				aria-label="Approvals"
				title="Approvals"
			>
				<Icon name="inbox" size={15} />
				<span>Approvals</span>
				<span class="n mono">{approvals.length}</span>
			</button>
			<button
				class="nav-item"
				class:active={navActive === 'runs'}
				onclick={() => jump('runs')}
				aria-label="Runs"
				title="Runs"
			>
				<Icon name="activity" size={15} />
				<span>Runs</span>
				<span class="n mono">{runCount}</span>
			</button>
			<button
				class="nav-item"
				class:active={navActive === 'audit'}
				onclick={() => jump('audit')}
				aria-label="Audit trail"
				title="Audit trail"
			>
				<Icon name="scroll" size={15} />
				<span>Audit trail</span>
				<span class="n mono">{audit.length}</span>
			</button>
			<button
				class="nav-item"
				onclick={() => (panelOpen = true)}
				aria-label="Connection settings"
				title="Connection settings"
			>
				<Icon name="key" size={15} />
				<span>Connection</span>
			</button>
		</nav>

		<div class="rail-foot">
			<button class="conn-card {mode}" onclick={() => (panelOpen = true)}>
				<span class="dot"></span>
				<span class="conn-copy">
					<span class="conn-title">{connLabel}</span>
					<span class="conn-detail">{connDetail}</span>
				</span>
			</button>
			<div class="keys">
				<span><kbd>J</kbd><kbd>K</kbd> move</span>
				<span><kbd>A</kbd> approve</span>
				<span><kbd>D</kbd> deny</span>
			</div>
		</div>
	</aside>

	<main>
		<header class="page-head">
			<div>
				<h1>Overview</h1>
				<p>Human approvals and the policy gate for autonomous purchasing.</p>
			</div>
			<div class="page-actions">
				<button class="btn" onclick={() => (panelOpen = true)}>
					<Icon name="key" size={14} /> API key
				</button>
				<button
					class="btn icon"
					onclick={() => void load({ silent: true })}
					disabled={refreshing || !data}
					title="Refresh (R)"
					aria-label="Refresh"
				>
					<span class="spin" class:active={refreshing}><Icon name="refresh" size={14} /></span>
				</button>
			</div>
		</header>

		<div class="meta-row">
			<span class="meta">
				<span class="dot {mode === 'live' ? 'ok' : mode === 'demo' ? 'warn' : 'idle'}"></span>
				<strong>{connLabel}</strong>
			</span>
			<span class="meta"><Icon name="shield" size={13} /> Gate: deterministic</span>
			<span class="meta"><Icon name="clock" size={13} /> Approval window {Math.round(timeoutSeconds / 60)} min</span>
			{#if lastUpdated}
				<span class="meta mono">
					<Icon name="refresh" size={12} /> {new Date(lastUpdated).toLocaleTimeString('en-US', {
						hour12: false
					})}
				</span>
			{/if}
		</div>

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

		<div class="stack">
			<section class="panel approvals-panel" id="approvals">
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
								<div class="skeleton" style="width: 58%; height: 34px; margin-top: 12px"></div>
								<div class="skeleton" style="width: 100%; height: 8px; margin-top: 14px"></div>
								<div class="skeleton" style="width: 100%; height: 8px; margin-top: 6px"></div>
							</div>
						{/each}
					{:else if mode === 'live' && !data}
						<div class="empty">
							<Icon name="shield" size={22} />
							<strong>No live state loaded</strong>
							<p>Connect with a tenant key to read pending approvals from the service.</p>
							<button class="btn primary" onclick={() => (panelOpen = true)}>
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

			<section class="panel runs-panel" id="runs">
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
							<div class="skeleton" style="height: 32px"></div>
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

			<section class="panel audit-panel" id="audit">
				{#if loading}
					<div class="section-head">
						<div>
							<h2>Audit trail</h2>
							<p>Every search, gate decision, approval and order.</p>
						</div>
					</div>
					<div class="audit-skeleton">
						{#each [1, 2, 3, 4, 5, 6] as n (n)}
							<div class="skeleton" style="height: 24px"></div>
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
			</div>
			<a href="https://github.com/00xcyd/txn-agent" target="_blank" rel="noreferrer">
				<Icon name="code" size={13} /> 00xcyd/txn-agent
			</a>
		</footer>
	</main>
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
	.app {
		display: grid;
		grid-template-columns: 228px minmax(0, 1fr);
		min-height: 100vh;
	}

	/* ------------------------------------------------------------ rail */

	.rail {
		position: sticky;
		top: 0;
		display: flex;
		flex-direction: column;
		gap: 20px;
		height: 100vh;
		padding: 18px 12px 14px;
		border-right: 1px solid var(--line);
		background: var(--ink-900);
	}

	.rail-head {
		display: flex;
		align-items: center;
		gap: 9px;
		padding: 0 6px;
	}

	.mark {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 32px;
		height: 32px;
		flex: 0 0 32px;
		border-radius: 9px;
		background: var(--sand);
		color: #22291a;
		font-size: 13px;
		font-weight: 700;
		letter-spacing: -0.06em;
	}

	.brand-copy {
		min-width: 0;
	}

	.wordmark {
		font-size: 13px;
		font-weight: 600;
		letter-spacing: -0.015em;
	}

	.role {
		color: var(--faint);
		font-size: 10.5px;
		letter-spacing: 0.01em;
	}

	nav {
		display: flex;
		flex-direction: column;
		gap: 1px;
	}

	.nav-item {
		display: flex;
		align-items: center;
		gap: 9px;
		height: 33px;
		padding: 0 9px;
		border: 1px solid transparent;
		border-radius: var(--r-sm);
		background: transparent;
		color: var(--muted);
		font-size: 12px;
		font-weight: 500;
		text-align: left;
		transition:
			background 130ms ease,
			color 130ms ease;
	}

	.nav-item:hover {
		background: rgba(216, 201, 155, 0.05);
		color: var(--text);
	}

	.nav-item.active {
		border-color: var(--line);
		background: var(--ink-700);
		color: var(--text);
	}

	.nav-item .n {
		margin-left: auto;
		color: var(--faint);
		font-size: 10px;
	}

	.nav-item.active .n {
		color: var(--muted);
	}

	.rail-foot {
		display: flex;
		flex-direction: column;
		gap: 11px;
		margin-top: auto;
	}

	.conn-card {
		display: flex;
		align-items: flex-start;
		gap: 8px;
		padding: 9px 10px;
		border: 1px solid var(--line);
		border-radius: var(--r-md);
		background: var(--ink-800);
		text-align: left;
		transition: border-color 130ms ease;
	}

	.conn-card:hover {
		border-color: var(--line-strong);
	}

	.conn-card .dot {
		margin-top: 5px;
		background: var(--faint);
	}

	.conn-card.demo .dot {
		background: var(--golden-apricot);
	}

	.conn-card.live .dot {
		background: var(--green);
	}

	.conn-card.checking .dot {
		background: var(--faint);
		animation: blink 1.4s ease infinite;
	}

	@keyframes blink {
		50% {
			opacity: 0.3;
		}
	}

	.conn-copy {
		display: flex;
		flex-direction: column;
		gap: 1px;
		min-width: 0;
	}

	.conn-title {
		color: var(--text);
		font-size: 11px;
		font-weight: 550;
	}

	.conn-detail {
		color: var(--faint);
		font-size: 9.5px;
		line-height: 1.4;
	}

	.keys {
		display: flex;
		flex-wrap: wrap;
		gap: 3px 9px;
		padding: 0 3px;
		color: var(--faint);
		font-size: 9px;
	}

	.keys kbd {
		font-size: 8.5px;
	}

	/* ------------------------------------------------------------ page */

	main {
		width: 100%;
		max-width: 1160px;
		margin: 0 auto;
		padding: 24px 28px 40px;
	}

	.page-head {
		display: flex;
		align-items: flex-start;
		justify-content: space-between;
		gap: 20px;
	}

	h1 {
		margin: 0;
		font-size: 24px;
		font-weight: 600;
		letter-spacing: -0.03em;
		line-height: 1.15;
	}

	.page-head p {
		margin: 4px 0 0;
		color: var(--muted);
		font-size: 12.5px;
	}

	.page-actions {
		display: flex;
		align-items: center;
		gap: 6px;
		flex: 0 0 auto;
	}

	.btn {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		gap: 6px;
		height: 33px;
		padding: 0 11px;
		border: 1px solid var(--line);
		border-radius: var(--r-sm);
		background: var(--ink-800);
		color: var(--muted);
		font-size: 11.5px;
		font-weight: 550;
		transition:
			color 130ms ease,
			border-color 130ms ease,
			background 130ms ease;
	}

	.btn:hover:not(:disabled) {
		border-color: var(--line-strong);
		color: var(--text);
	}

	.btn.primary {
		border-color: transparent;
		background: var(--act);
		color: var(--act-text);
		font-weight: 600;
	}

	.btn.primary:hover:not(:disabled) {
		background: var(--act-hover);
		color: var(--act-text);
	}

	.btn.icon {
		width: 33px;
		padding: 0;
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

	.meta-row {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
		margin-top: 16px;
	}

	.meta {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		height: 29px;
		padding: 0 10px;
		border: 1px solid var(--line);
		border-radius: var(--r-sm);
		background: rgba(29, 48, 56, 0.55);
		color: var(--muted);
		font-size: 10.5px;
	}

	.meta strong {
		color: var(--text);
		font-weight: 550;
	}

	.meta .dot.ok {
		background: var(--green);
	}

	.meta .dot.warn {
		background: var(--golden-apricot);
	}

	.meta .dot.idle {
		background: var(--faint);
	}

	/* ------------------------------------------------------------ banners */

	.demo-banner,
	.error-banner {
		display: flex;
		align-items: center;
		gap: 10px;
		margin-top: 14px;
		padding: 9px 12px;
		border: 1px solid var(--line);
		border-radius: var(--r-md);
		font-size: 11.5px;
		color: var(--muted);
	}

	.demo-banner {
		border-color: var(--amber-line);
		background: var(--amber-dim);
	}

	.demo-banner button,
	.error-banner button {
		display: inline-flex;
		align-items: center;
		gap: 4px;
		margin-left: auto;
		border: 0;
		background: transparent;
		color: var(--text);
		font-size: 11px;
		font-weight: 550;
		white-space: nowrap;
	}

	.demo-banner button:hover,
	.error-banner button:hover {
		color: var(--amber);
	}

	.error-banner {
		border-color: var(--red-line);
		background: var(--red-dim);
		color: var(--red);
	}

	.retry {
		margin-left: 8px !important;
	}

	/* ------------------------------------------------------------ stats */

	.stats {
		display: grid;
		grid-template-columns: repeat(4, minmax(0, 1fr));
		gap: 10px;
		margin-top: 18px;
	}

	/* ------------------------------------------------------------ grid */

	.stack {
		display: flex;
		flex-direction: column;
		gap: 12px;
		margin-top: 12px;
	}

	.head-meta {
		display: flex;
		align-items: center;
		gap: 6px;
		flex: 0 0 auto;
	}

	.approval-list {
		display: flex;
		flex-direction: column;
		gap: 9px;
		padding: 10px;
	}

	.skeleton-card {
		padding: 14px;
		border: 1px solid var(--line-soft);
		border-radius: var(--r-md);
		background: var(--ink-800);
	}

	.runs-skeleton,
	.audit-skeleton {
		display: flex;
		flex-direction: column;
		gap: 8px;
		padding: 12px;
	}

	.approval-foot {
		display: flex;
		flex-wrap: wrap;
		gap: 12px;
		padding: 9px 14px 10px;
		border-top: 1px solid var(--line-soft);
		color: var(--faint);
		font-size: 9.5px;
	}

	.approval-foot span {
		display: inline-flex;
		align-items: center;
		gap: 3px;
	}

	.empty-check {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 38px;
		height: 38px;
		margin-bottom: 2px;
		border: 1px solid var(--green-line);
		border-radius: 999px;
		background: var(--green-dim);
		color: var(--green);
	}

	/* ------------------------------------------------------------ footer */

	.foot {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 16px;
		flex-wrap: wrap;
		margin-top: 18px;
		padding-top: 14px;
		border-top: 1px solid var(--line-soft);
		color: var(--faint);
		font-size: 10px;
	}

	.foot-left {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 6px;
	}

	.foot .sep {
		opacity: 0.5;
	}

	.foot a {
		display: inline-flex;
		align-items: center;
		gap: 5px;
		color: var(--muted);
		transition: color 130ms ease;
	}

	.foot a:hover {
		color: var(--text);
	}

	/* ------------------------------------------------------------ toasts */

	.toasts {
		position: fixed;
		right: 18px;
		bottom: 18px;
		z-index: 60;
		display: flex;
		flex-direction: column;
		gap: 8px;
		max-width: min(380px, calc(100vw - 36px));
	}

	.toast {
		display: flex;
		align-items: flex-start;
		gap: 8px;
		padding: 10px 12px;
		border: 1px solid var(--line-strong);
		border-radius: var(--r-md);
		background: var(--ink-700);
		box-shadow: var(--shadow-3);
		color: var(--text);
		font-size: 11.5px;
		line-height: 1.45;
	}

	.toast.green {
		border-color: var(--green-line);
	}

	.toast.red {
		border-color: var(--red-line);
	}

	.toast-icon {
		display: inline-flex;
		margin-top: 1px;
	}

	.toast.green .toast-icon {
		color: var(--green);
	}

	.toast.red .toast-icon {
		color: var(--red);
	}

	/* ------------------------------------------------------------ responsive */

	@media (max-width: 1080px) {
		.stats {
			grid-template-columns: repeat(2, minmax(0, 1fr));
		}
	}

	@media (max-width: 860px) {
		.app {
			grid-template-columns: minmax(0, 1fr);
		}

		.rail {
			position: sticky;
			z-index: 30;
			flex-direction: row;
			align-items: center;
			gap: 12px;
			height: auto;
			padding: 9px 12px;
			overflow-x: auto;
			border-right: 0;
			border-bottom: 1px solid var(--line);
			background: var(--ink-900);
		}

		.rail-head {
			flex: 0 0 auto;
			padding: 0;
		}

		.role {
			display: none;
		}

		nav {
			flex-direction: row;
			gap: 2px;
		}

		.nav-item {
			height: 30px;
			white-space: nowrap;
		}

		.nav-item .n,
		.keys {
			display: none;
		}

		.rail-foot {
			margin-top: 0;
			margin-left: auto;
			flex-direction: row;
			align-items: center;
		}

		.conn-card {
			white-space: nowrap;
		}

		.conn-detail {
			display: none;
		}

		main {
			padding: 18px 16px 32px;
		}
	}

	@media (max-width: 560px) {
		.rail {
			gap: 8px;
			padding: 8px 10px;
		}

		.wordmark {
			display: none;
		}

		.nav-item {
			width: 34px;
			justify-content: center;
			padding: 0;
		}

		.nav-item span {
			display: none;
		}

		.conn-card {
			padding: 7px 9px;
		}

		.stats {
			grid-template-columns: repeat(2, minmax(0, 1fr));
		}

		.page-head {
			flex-direction: column;
			gap: 12px;
		}

		h1 {
			font-size: 21px;
		}

		.demo-banner {
			flex-wrap: wrap;
		}

		.demo-banner button {
			margin-left: 0;
		}
	}
</style>
