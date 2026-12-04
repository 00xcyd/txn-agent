<script lang="ts">
	interface Props {
		label: string;
		value: number | string;
		tone?: 'green' | 'amber' | 'red' | 'blue' | 'muted';
		hint?: string;
	}

	let { label, value, tone = 'muted', hint = '' }: Props = $props();
</script>

<div class="stat">
	<div class="head">
		<span class="dot {tone}"></span>
		<span class="label">{label}</span>
	</div>
	<div class="value mono">{value}</div>
	{#if hint}
		<div class="hint">{hint}</div>
	{/if}
</div>

<style>
	.stat {
		padding: 16px 18px 15px;
		border: 1px solid var(--line);
		border-radius: 12px;
		background: linear-gradient(180deg, rgba(255, 255, 255, 0.018), transparent 90px), #0d1218;
		min-width: 0;
	}

	.head {
		display: flex;
		align-items: center;
		gap: 8px;
		color: var(--muted);
	}

	.dot {
		width: 6px;
		height: 6px;
		border-radius: 999px;
		background: currentColor;
		box-shadow: 0 0 10px currentColor;
	}

	.dot.green {
		color: var(--green);
	}

	.dot.amber {
		color: var(--amber);
	}

	.dot.red {
		color: var(--red);
	}

	.dot.blue {
		color: var(--blue);
	}

	.dot.muted {
		color: var(--faint);
		box-shadow: none;
	}

	.label {
		font-size: 11.5px;
		font-weight: 550;
		letter-spacing: 0.02em;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.value {
		margin-top: 8px;
		font-size: 26px;
		font-weight: 600;
		letter-spacing: -0.03em;
		line-height: 1.1;
	}

	.hint {
		margin-top: 3px;
		color: var(--faint);
		font-size: 11px;
	}
</style>
