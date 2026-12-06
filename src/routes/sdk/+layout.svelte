<script lang="ts">
	import { page } from '$app/stores';
	import { sdkPages, CRATE_URL, DOCS_RS_URL, SDK_REPO_URL, SDK_VERSION } from '$lib/sdk';

	let mobileNavOpen = false;

	$: currentPath = $page.url.pathname.replace(/\/$/, '') || '/sdk';
	$: index = sdkPages.findIndex((item) => item.href === currentPath);
	$: current = index >= 0 ? sdkPages[index] : undefined;
	$: prev = index > 0 ? sdkPages[index - 1] : undefined;
	$: next = index >= 0 && index < sdkPages.length - 1 ? sdkPages[index + 1] : undefined;

	$: breadcrumbLd =
		'<script type="application/ld+json">' +
		JSON.stringify({
			'@context': 'https://schema.org',
			'@type': 'BreadcrumbList',
			itemListElement: [
				{ '@type': 'ListItem', position: 1, name: 'Oxmgr', item: 'https://oxmgr.empellio.com/' },
				{ '@type': 'ListItem', position: 2, name: 'Rust SDK', item: 'https://oxmgr.empellio.com/sdk' },
				...(current && current.href !== '/sdk'
					? [{ '@type': 'ListItem', position: 3, name: current.label, item: `https://oxmgr.empellio.com${current.href}` }]
					: [])
			]
		}).replace(/</g, '\\u003c') +
		'</' +
		'script>';

	const external = [
		{ href: CRATE_URL, label: 'crates.io' },
		{ href: DOCS_RS_URL, label: 'docs.rs (API reference)' },
		{ href: SDK_REPO_URL, label: 'Source on GitHub' }
	];
</script>

<svelte:head>
	{@html breadcrumbLd}
</svelte:head>

<div class="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 pt-20 sm:pt-24 pb-24">
	<div class="lg:grid lg:grid-cols-[220px_1fr] lg:gap-12 xl:gap-16">

		<!-- Sidebar (desktop) -->
		<aside class="hidden lg:block">
			<div class="sticky top-24">
				<div class="flex items-center gap-2 mb-4 px-1">
					<p class="text-xs font-mono text-zinc-500 uppercase tracking-widest">Rust SDK</p>
					<span class="text-[10px] font-mono text-zinc-600 border border-zinc-800 rounded-sm px-1.5 py-[2px] leading-none">v{SDK_VERSION}</span>
				</div>
				<nav class="space-y-0.5">
					{#each sdkPages as item}
						<a
							href={item.href}
							class="block px-3 py-2 text-sm font-mono rounded transition-colors {currentPath === item.href ? 'text-white bg-zinc-800/70' : 'text-zinc-500 hover:text-white hover:bg-zinc-800/50'}"
						>
							{item.label}
						</a>
					{/each}
				</nav>
				<div class="mt-8 pt-6 border-t border-zinc-800 space-y-2">
					{#each external as link}
						<a
							href={link.href}
							target="_blank"
							rel="noopener noreferrer"
							class="flex items-center gap-2 text-xs font-mono text-zinc-600 hover:text-zinc-300 transition-colors px-1"
						>
							<svg class="w-3.5 h-3.5" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true">
								<path d="M6 3H3v10h10v-3M9 2h5v5M14 2L7 9" stroke-linecap="round" stroke-linejoin="round" />
							</svg>
							{link.label}
						</a>
					{/each}
					<a
						href="/docs"
						class="flex items-center gap-2 text-xs font-mono text-zinc-600 hover:text-zinc-300 transition-colors px-1"
					>
						<svg class="w-3.5 h-3.5" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true">
							<path d="M3 2.5h7l3 3v8H3z M10 2.5v3h3" stroke-linejoin="round" />
						</svg>
						Oxmgr documentation
					</a>
				</div>
			</div>
		</aside>

		<!-- Main content -->
		<main class="min-w-0">

			<!-- Mobile nav toggle -->
			<div class="lg:hidden mb-8">
				<button
					on:click={() => (mobileNavOpen = !mobileNavOpen)}
					class="flex items-center gap-2 text-sm font-mono text-zinc-400 border border-zinc-800
					       bg-zinc-900/60 rounded px-4 py-2.5 w-full hover:border-zinc-700 transition-colors"
					aria-expanded={mobileNavOpen}
				>
					<svg class="w-4 h-4 text-zinc-600" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5">
						<path d="M2 4h12M2 8h8M2 12h10" stroke-linecap="round"/>
					</svg>
					<span>Rust SDK{current ? `: ${current.label}` : ''}</span>
					<svg class="w-4 h-4 ml-auto text-zinc-600 transition-transform {mobileNavOpen ? 'rotate-180' : ''}" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5">
						<path d="M4 6l4 4 4-4" stroke-linecap="round" stroke-linejoin="round"/>
					</svg>
				</button>
				{#if mobileNavOpen}
					<div class="mt-1 border border-zinc-800 rounded bg-zinc-900/80 overflow-hidden">
						{#each sdkPages as item}
							<a
								href={item.href}
								on:click={() => (mobileNavOpen = false)}
								class="block px-4 py-2.5 text-sm font-mono border-b border-zinc-800/60 last:border-0 transition-colors {currentPath === item.href ? 'text-white bg-zinc-800/50' : 'text-zinc-400 hover:text-white hover:bg-zinc-800/30'}"
							>
								{item.label}
							</a>
						{/each}
					</div>
				{/if}
			</div>

			<slot />

			<!-- Pager -->
			{#if prev || next}
				<div class="mt-16 pt-8 border-t border-zinc-800 grid sm:grid-cols-2 gap-4">
					{#if prev}
						<a href={prev.href} class="group border border-zinc-800 rounded bg-zinc-900/30 px-4 py-4 hover:border-zinc-700 hover:bg-zinc-800/20 transition-colors">
							<p class="text-xs font-mono text-zinc-600 mb-1">← Previous</p>
							<p class="text-sm font-semibold text-zinc-200 group-hover:text-white transition-colors">{prev.label}</p>
						</a>
					{:else}
						<div class="hidden sm:block"></div>
					{/if}
					{#if next}
						<a href={next.href} class="group border border-zinc-800 rounded bg-zinc-900/30 px-4 py-4 hover:border-zinc-700 hover:bg-zinc-800/20 transition-colors sm:text-right">
							<p class="text-xs font-mono text-zinc-600 mb-1">Next →</p>
							<p class="text-sm font-semibold text-zinc-200 group-hover:text-white transition-colors">{next.label}</p>
						</a>
					{/if}
				</div>
			{/if}
		</main>
	</div>
</div>

<style>
	:global(.doc-heading) {
		font-family: var(--font-display, 'Space Grotesk', sans-serif);
		font-size: 1.5rem;
		font-weight: 700;
		color: white;
		margin-bottom: 0.75rem;
		padding-bottom: 0.75rem;
		border-bottom: 1px solid theme('colors.zinc.800');
	}

	:global(.doc-subheading) {
		font-family: var(--font-display, 'Space Grotesk', sans-serif);
		font-size: 0.95rem;
		font-weight: 600;
		color: theme('colors.zinc.300');
		margin-bottom: 0.75rem;
	}

	:global(.doc-text) {
		color: theme('colors.zinc.400');
		font-size: 0.9rem;
		line-height: 1.7;
	}

	:global(.doc-step-label) {
		font-family: 'Space Mono', monospace;
		font-size: 0.75rem;
		color: theme('colors.rust.DEFAULT', #E8572A);
		text-transform: uppercase;
		letter-spacing: 0.06em;
		margin-bottom: 0.75rem;
	}
</style>
