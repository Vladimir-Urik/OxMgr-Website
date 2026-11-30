<script lang="ts">
	const views = [
		{
			id: 'overview',
			label: 'Overview',
			src: '/dashboard/overview.jpg',
			alt: 'oxmgr web dashboard overview: running services, crashed services with their last error, scheduled jobs with their next run, grouped by namespace',
			title: 'Every process on one screen',
			text: 'Live CPU and memory, status per namespace, the last error of anything that crashed and the next run of every scheduled job. Start, stop, restart and reload without SSH.'
		},
		{
			id: 'logs',
			label: 'Live logs',
			src: '/dashboard/logs.jpg',
			alt: 'oxmgr web dashboard log viewer showing colored request logs and JSON log lines with highlighted keys and values',
			title: 'Logs you can actually read',
			text: 'stdout and stderr stream in live with their ANSI colors. JSON lines from pino or structlog get highlighted keys and values, and one click pretty-prints a line.'
		},
		{
			id: 'history',
			label: 'History and jobs',
			src: '/dashboard/history.jpg',
			alt: 'oxmgr web dashboard history tab for a scheduled backup job with a chart of the last 20 runs and a timeline of results',
			title: 'What happened, and when',
			text: 'A timeline of starts, crashes with their stderr, restarts and health changes for each process. Scheduled jobs add a chart of their last runs and a success rate.'
		},
		{
			id: 'alerts',
			label: 'Alerts',
			src: '/dashboard/alerts.jpg',
			alt: 'oxmgr web dashboard alerts panel listing crashed services and failed job runs with the time they happened',
			title: 'Problems come to you',
			text: 'The bell counts crashes, failed jobs and failing health checks you have not seen yet, and can raise a desktop notification the moment one happens.'
		}
	] as const;

	let active: (typeof views)[number]['id'] = 'overview';
	$: current = views.find((view) => view.id === active) ?? views[0];
</script>

<div class="showcase">
	<div class="showcase-tabs" role="tablist" aria-label="Dashboard views">
		{#each views as view}
			<button
				type="button"
				role="tab"
				id="dash-tab-{view.id}"
				aria-selected={active === view.id}
				aria-controls="dash-panel"
				class="showcase-tab"
				on:click={() => (active = view.id)}
			>
				{view.label}
			</button>
		{/each}
	</div>

	<div id="dash-panel" role="tabpanel" aria-labelledby="dash-tab-{current.id}" class="showcase-panel">
		<div class="browser">
			<div class="browser-bar" aria-hidden="true">
				<span class="dot"></span><span class="dot"></span><span class="dot"></span>
				<span class="address">127.0.0.1 / oxmgr</span>
			</div>
			<div class="browser-body">
				{#each views as view}
					<img
						src={view.src}
						alt={view.alt}
						width="1440"
						height="900"
						loading={view.id === 'overview' ? 'eager' : 'lazy'}
						decoding="async"
						class:visible={view.id === active}
					/>
				{/each}
			</div>
		</div>
		<div class="caption">
			<h3>{current.title}</h3>
			<p>{current.text}</p>
		</div>
	</div>
</div>

<style>
	.showcase-tabs {
		display: flex;
		flex-wrap: wrap;
		gap: 4px;
		padding: 4px;
		width: max-content;
		max-width: 100%;
		margin: 0 auto 20px;
		border: 1px solid #27272a;
		border-radius: 10px;
		background: rgba(24, 24, 27, 0.7);
	}
	.showcase-tab {
		padding: 8px 16px;
		border-radius: 7px;
		font-size: 0.875rem;
		font-weight: 600;
		color: #a1a1aa;
		transition: color 0.15s, background-color 0.15s;
	}
	.showcase-tab:hover {
		color: #fafafa;
	}
	.showcase-tab[aria-selected='true'] {
		background: #27272a;
		color: #fafafa;
		box-shadow: inset 0 -2px 0 #e8572a;
	}
	.showcase-tab:focus-visible {
		outline: 2px solid #e8572a;
		outline-offset: 2px;
	}
	.showcase-panel {
		position: relative;
	}
	.browser {
		position: relative;
		border: 1px solid #27272a;
		border-radius: 12px;
		overflow: hidden;
		background: #09090b;
		box-shadow:
			0 0 0 1px rgba(232, 87, 42, 0.08),
			0 30px 80px -20px rgba(0, 0, 0, 0.8),
			0 0 120px -40px rgba(232, 87, 42, 0.25);
	}
	.browser-bar {
		display: flex;
		align-items: center;
		gap: 7px;
		padding: 10px 14px;
		border-bottom: 1px solid #27272a;
		background: #111113;
	}
	.dot {
		width: 10px;
		height: 10px;
		border-radius: 50%;
		background: #3f3f46;
	}
	.address {
		margin-left: 12px;
		padding: 3px 12px;
		border-radius: 6px;
		background: #18181b;
		font: 11px 'Space Mono', ui-monospace, monospace;
		color: #71717a;
	}
	.browser-body {
		position: relative;
		aspect-ratio: 1440 / 900;
		background: #09090b;
	}
	.browser-body img {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		object-fit: cover;
		object-position: top left;
		opacity: 0;
		transition: opacity 0.25s ease;
	}
	.browser-body img.visible {
		opacity: 1;
	}
	.caption {
		max-width: 40rem;
		margin: 22px auto 0;
		text-align: center;
	}
	.caption h3 {
		margin: 0 0 6px;
		font-family: 'Space Grotesk', sans-serif;
		font-weight: 700;
		font-size: 1.15rem;
		color: #fafafa;
	}
	.caption p {
		margin: 0;
		color: #a1a1aa;
		font-size: 0.95rem;
		line-height: 1.6;
	}
	@media (prefers-reduced-motion: reduce) {
		.browser-body img {
			transition: none;
		}
	}
</style>
