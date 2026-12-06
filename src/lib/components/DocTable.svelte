<script lang="ts">
	/** Column headers. */
	export let headers: string[];
	/** Rows of plain-text cells. */
	export let rows: string[][];
	/** Indexes of columns rendered as code (monospace, accent colour). */
	export let code: number[] = [0];
</script>

<!-- Phones: one card per row, label above each value -->
<div class="sm:hidden card divide-y divide-zinc-800/60">
	{#each rows as row}
		<div class="px-4 py-3 space-y-1.5">
			{#each row as cell, i}
				{#if cell !== ''}
					{#if i === 0}
						<p class="font-mono text-rust text-xs break-words">{cell}</p>
					{:else}
						<div>
							{#if headers[i]}<p class="text-[10px] font-mono uppercase tracking-wider text-zinc-600">{headers[i]}</p>{/if}
							<p class="{code.includes(i) ? 'font-mono text-rust text-xs' : 'text-zinc-400 text-sm leading-relaxed'} break-words">{cell}</p>
						</div>
					{/if}
				{/if}
			{/each}
		</div>
	{/each}
</div>

<!-- Wider screens: a real table -->
<div class="hidden sm:block card overflow-x-auto">
	<table class="w-full text-sm">
		<thead>
			<tr class="border-b border-zinc-800">
				{#each headers as header}
					<th class="px-4 py-2.5 text-left text-[11px] font-mono font-normal uppercase tracking-wider text-zinc-500 whitespace-nowrap">{header}</th>
				{/each}
			</tr>
		</thead>
		<tbody>
			{#each rows as row}
				<tr class="border-b border-zinc-800/60 last:border-0 align-top">
					{#each row as cell, i}
						{#if code.includes(i)}
							<td class="px-4 py-3 font-mono text-rust text-xs break-words {i === 0 ? 'min-w-[11rem]' : ''}">{cell}</td>
						{:else}
							<td class="px-4 py-3 text-zinc-400 text-sm leading-relaxed min-w-[9rem]">{cell}</td>
						{/if}
					{/each}
				</tr>
			{/each}
		</tbody>
	</table>
</div>
