<script lang="ts">
	import { tick } from 'svelte';
	import { page } from '$app/state';
	import type { PageProps } from './$types';
	import WalletPanels from '#lib/components/WalletPanels.svelte';
	import CardStatements from '#lib/components/CardStatements.svelte';

	let { data, form }: PageProps = $props();

	/** 폼 액션 주소 — JS 없이 제출돼도 보던 달이 유지되도록 쿼리를 함께 둔다 */
	const act = (name: string) => `?/${name}&m=${data.month}`;

	/** 카드 상자의 '명세서' → 그 카드의 월별 명세서로 */
	let statementCard = $state<number | null>(null);
	async function showStatements(cardId: number) {
		statementCard = cardId;
		await tick();
		document.getElementById('card-statements')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
	}
</script>

<svelte:head>
	<title>통장·카드 — 달통장</title>
</svelte:head>

<div class="space-y-4 pt-1 pb-4">
	<WalletPanels
		{data}
		{form}
		{act}
		startEditing={page.url.searchParams.get('edit') === '1'}
		onStatements={showStatements}
	/>

	{#if data.cardBooks.length > 0}
		<CardStatements
			books={data.cardBooks}
			accounts={data.accountBalances}
			today={data.today}
			{form}
			{act}
			bind:selected={statementCard}
		/>
	{/if}
</div>
