<script lang="ts">
	import Icon from './Icon.svelte';
	import type { OpsApi } from '#lib/types';

	interface Props {
		open: boolean;
		mode: 'checking' | 'demo' | 'live';
		apiKey?: string;
		demoKey?: string;
		busy?: boolean;
		error?: string;
		onconnect: (key: string) => void;
		ondemokey?: () => void;
		ondemo: () => void;
		onclose: () => void;
	}

	let {
		open,
		mode,
		apiKey = '',
		demoKey = '',
		busy = false,
		error = '',
		onconnect,
		ondemokey,
		ondemo,
		onclose
	}: Props = $props();

	let draft = $state('');
	let show = $state(false);

	$effect(() => {
		if (open) {
			draft = apiKey;
			show = false;
		}
	});

	let origin = $derived(typeof location === 'undefined' ? '' : location.origin);

	function submit(event: SubmitEvent) {
		event.preventDefault();
		const key = draft.trim();
		if (key) onconnect(key);
	}
</script>

{#if open}
	<div
		class="overlay"
		role="presentation"
		onclick={(event) => event.target === event.currentTarget && onclose()}
		onkeydown={(event) => event.key === 'Escape' && onclose()}
	>
		<div
			class="sheet"
			role="dialog"
			aria-modal="true"
			aria-label="Connection settings"
			tabindex="-1"
		>
			<header>
				<div>
					<h2>Connection</h2>
					<p>Point the console at a running txn-agent service, or explore seeded data.</p>
				</div>
				<button class="icon-btn" onclick={onclose} aria-label="Close">
					<Icon name="x" size={16} />
				</button>
			</header>

			<div class="modes">
				<button
					class="mode"
					class:active={mode === 'demo' || mode === 'checking'}
					onclick={ondemo}
					disabled={busy}
				>
					<span class="mode-icon"><Icon name="terminal" size={15} /></span>
					<span>
						<b>Demo data</b>
						<small>Seeded runs, approvals and audit. Decisions stay in this tab.</small>
					</span>
					{#if mode === 'demo'}
						<span class="pill green"><span class="dot"></span>active</span>
					{/if}
				</button>
				<div class="mode" class:active={mode === 'live'}>
					<span class="mode-icon"><Icon name="shield" size={15} /></span>
					<span>
						<b>Live API</b>
						<small>Talks to the FastAPI service at this origin with your tenant key.</small>
					</span>
					{#if mode === 'live'}
						<span class="pill green"><span class="dot"></span>connected</span>
					{/if}
				</div>
			</div>

			<form onsubmit={submit}>
				<label for="api-key">Tenant API key</label>
				<div class="key-row">
					<div class="key-input">
						<Icon name="key" size={14} />
						<input
							id="api-key"
							type={show ? 'text' : 'password'}
							bind:value={draft}
							placeholder="demo-key"
							autocomplete="off"
							spellcheck="false"
						/>
						<button
							type="button"
							class="reveal"
							onclick={() => (show = !show)}
							aria-label={show ? 'Hide key' : 'Show key'}
						>
							{show ? 'hide' : 'show'}
						</button>
					</div>
					<button class="connect" type="submit" disabled={busy || !draft.trim()}>
						{busy ? 'Connecting…' : 'Connect'}
					</button>
				</div>
				<p class="hint">
					Sent as <code>X-API-Key</code> to <code>{origin}/v1/ops/state</code>. Kept in this
					browser's local storage — never sent anywhere else.
				</p>
				{#if error}
					<p class="error"><Icon name="alert" size={13} /> {error}</p>
				{/if}
			</form>

			<div class="foot">
				{#if demoKey && ondemokey}
					<button type="button" class="demo-key" onclick={ondemokey} disabled={busy}>
						Use <code>{demoKey}</code>
					</button>
					<span>built-in demo tenant — no signup and no LLM key needed.</span>
				{:else}
					<span class="pill muted mono">demo-key</span>
					<span>works for the built-in demo tenant when <code>TXN_TENANTS</code> is unset.</span>
				{/if}
			</div>
		</div>
	</div>
{/if}

<style>
	.overlay {
		position: fixed;
		inset: 0;
		z-index: 50;
		display: flex;
		align-items: flex-start;
		justify-content: flex-end;
		padding: 14px;
		background: rgba(9, 16, 19, 0.7);
		backdrop-filter: blur(5px);
		animation: fade 140ms ease;
	}

	@keyframes fade {
		from {
			opacity: 0;
		}
	}

	.sheet {
		width: min(440px, 100%);
		margin-top: 54px;
		padding: 18px;
		border: 1px solid var(--line-strong);
		border-radius: var(--r-xl);
		background: var(--ink-800);
		box-shadow: var(--shadow-3);
		animation: rise 160ms ease;
	}

	@keyframes rise {
		from {
			transform: translateY(-6px);
			opacity: 0;
		}
	}

	header {
		display: flex;
		align-items: flex-start;
		justify-content: space-between;
		gap: 16px;
	}

	h2 {
		margin: 0;
		font-size: 15px;
		font-weight: 600;
		letter-spacing: -0.02em;
	}

	header p {
		margin: 3px 0 0;
		color: var(--muted);
		font-size: 11.5px;
		line-height: 1.5;
	}

	.icon-btn {
		display: inline-flex;
		padding: 4px;
		border: 1px solid var(--line);
		border-radius: var(--r-xs);
		background: var(--ink-700);
		color: var(--muted);
	}

	.icon-btn:hover {
		color: var(--text);
		border-color: var(--line-strong);
	}

	.modes {
		display: grid;
		gap: 7px;
		margin-top: 16px;
	}

	.mode {
		display: flex;
		align-items: center;
		gap: 10px;
		padding: 10px 11px;
		border: 1px solid var(--line-soft);
		border-radius: var(--r-md);
		background: var(--ink-900);
		text-align: left;
	}

	.mode.active {
		border-color: rgba(216, 201, 155, 0.3);
		background: rgba(216, 201, 155, 0.055);
	}

	.mode-icon {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 28px;
		height: 28px;
		flex: 0 0 28px;
		border: 1px solid var(--line);
		border-radius: var(--r-sm);
		background: var(--ink-700);
		color: var(--muted);
	}

	.mode.active .mode-icon {
		color: var(--sand);
	}

	.mode > span:nth-child(2) {
		display: flex;
		flex-direction: column;
		gap: 1px;
		min-width: 0;
		flex: 1;
	}

	.mode b {
		font-size: 12px;
		font-weight: 600;
	}

	.mode small {
		color: var(--muted);
		font-size: 10.5px;
		line-height: 1.4;
	}

	form {
		margin-top: 18px;
	}

	label {
		display: block;
		margin-bottom: 6px;
		color: var(--faint);
		font-size: 10.5px;
		font-weight: 550;
	}

	.key-row {
		display: flex;
		gap: 7px;
	}

	.key-input {
		display: flex;
		align-items: center;
		gap: 7px;
		flex: 1;
		min-width: 0;
		height: 34px;
		padding: 0 9px;
		border: 1px solid var(--line);
		border-radius: var(--r-sm);
		background: var(--ink-900);
		color: var(--faint);
		transition: border-color 130ms ease;
	}

	.key-input:focus-within {
		border-color: rgba(216, 201, 155, 0.4);
	}

	.key-input input {
		flex: 1;
		min-width: 0;
		border: 0;
		outline: 0;
		background: transparent;
		color: var(--text);
		font-family: var(--mono);
		font-size: 12px;
	}

	.reveal {
		border: 0;
		background: transparent;
		color: var(--faint);
		font-size: 9.5px;
		letter-spacing: 0.02em;
	}

	.reveal:hover {
		color: var(--text);
	}

	.connect {
		height: 34px;
		padding: 0 14px;
		border: 1px solid transparent;
		border-radius: var(--r-sm);
		background: var(--act);
		color: var(--act-text);
		font-size: 11.5px;
		font-weight: 600;
	}

	.connect:hover:not(:disabled) {
		background: var(--act-hover);
	}

	.hint {
		margin: 8px 0 0;
		color: var(--faint);
		font-size: 10.5px;
		line-height: 1.5;
	}

	.hint code,
	.foot code {
		padding: 0 3px;
		border-radius: 3px;
		background: rgba(216, 201, 155, 0.08);
		color: var(--muted);
		font-family: var(--mono);
		font-size: 9.5px;
	}

	.error {
		display: flex;
		align-items: center;
		gap: 5px;
		margin: 10px 0 0;
		padding: 7px 9px;
		border: 1px solid var(--red-line);
		border-radius: var(--r-xs);
		background: var(--red-dim);
		color: var(--red);
		font-size: 10.5px;
	}

	.foot {
		display: flex;
		align-items: center;
		gap: 7px;
		margin-top: 16px;
		padding-top: 12px;
		border-top: 1px solid var(--line-soft);
		color: var(--faint);
		font-size: 10px;
		line-height: 1.5;
	}

	.demo-key {
		flex: none;
		padding: 4px 9px;
		border: 1px solid rgba(216, 201, 155, 0.25);
		border-radius: var(--r-xs);
		background: rgba(216, 201, 155, 0.09);
		color: var(--sand);
		font: inherit;
		cursor: pointer;
	}

	.demo-key:hover {
		background: rgba(216, 201, 155, 0.16);
	}

	.demo-key:disabled {
		opacity: 0.5;
		cursor: default;
	}
</style>
