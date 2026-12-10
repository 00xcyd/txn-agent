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
		min-width: 0;
		padding: 14px 15px 13px;
		border: 1px solid var(--line);
		border-radius: var(--r-md);
		background: var(--panel);
		box-shadow: var(--shadow-1);
	}

	.head {
		display: flex;
		align-items: center;
		gap: 7px;
		color: var(--muted);
	}

	.dot {
		width: 5px;
		height: 5px;
		border-radius: 999px;
		background: currentColor;
		flex: 0 0 5px;
	}

	.dot.green {
		color: var(--green);
	}

	.dot.amber {
		color: var(--golden-apricot);
	}

	.dot.red {
		color: var(--red);
	}

	.dot.blue {
		color: var(--blue);
	}

	.dot.muted {
		color: var(--faint);
	}

	.label {
		font-size: 10.5px;
		font-weight: 500;
		letter-spacing: 0.01em;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.value {
		margin-top: 7px;
		font-size: 27px;
		font-weight: 600;
		letter-spacing: -0.035em;
		line-height: 1.05;
	}

	.hint {
		margin-top: 3px;
		color: var(--faint);
		font-size: 10.5px;
	}
</style>
