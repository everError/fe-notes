<script lang="ts">
	import { enhance } from '$app/forms';
	import Icon from '#lib/components/Icon.svelte';
	import { cycleText, md, num, signed } from '#lib/format';
	import type { CardBook, CardStatement } from '#lib/types';

	/**
	 * 카드별 월별 명세서 — 결제 달마다 청구액·낸 금액·남은 금액·상태를 보여 주고,
	 * 그 달 기준으로 결제를 등록하거나 명세서 청구액에 맞춰 고칠 수 있다.
	 */
	let {
		books,
		accounts,
		today,
		form,
		act,
		selected = $bindable<number | null>(null)
	}: {
		books: CardBook[];
		accounts: { id: number; name: string; current: number }[];
		today: string;
		form: unknown;
		act: (name: string) => string;
		selected?: number | null;
	} = $props();

	const msgOf = (where: string) => {
		const f = form as { where?: unknown; message?: unknown } | null | undefined;
		return f && f.where === where && typeof f.message === 'string' ? f.message : null;
	};

	/** 처음에는 결제일이 지난 청구가 있는 카드, 없으면 첫 카드 */
	const book = $derived(
		books.find((b) => b.cardId === selected) ??
			books.find((b) => b.statements.some((s) => s.status === 'overdue' || s.status === 'partial')) ??
			books[0]
	);

	let open = $state<{ month: string; mode: 'pay' | 'edit' } | null>(null);
	let payAmount = $state('');
	let payAccount = $state('');
	let payDate = $state('');
	let editTarget = $state('');
	let editMemo = $state('');
	let showAll = $state(false);

	const money = (raw: string) => {
		const digits = raw.replace(/[^\d]/g, '');
		return digits ? num(Number(digits)) : '';
	};
	const editValue = $derived(editTarget.trim() === '' ? null : Number(editTarget.replace(/[^\d]/g, '')));

	function pick(id: number) {
		selected = id;
		open = null;
		showAll = false;
	}
	function openPay(s: CardStatement) {
		if (book) selected = book.cardId; // 결제한 뒤에도 이 카드에 머문다
		open = open?.month === s.month && open.mode === 'pay' ? null : { month: s.month, mode: 'pay' };
		payAmount = s.remaining > 0 ? num(s.remaining) : '';
		payAccount = String(accounts[0]?.id ?? '');
		payDate = today;
	}
	function openEdit(s: CardStatement) {
		if (book) selected = book.cardId;
		open = open?.month === s.month && open.mode === 'edit' ? null : { month: s.month, mode: 'edit' };
		editTarget = num(s.billed);
		editMemo = '';
	}

	const monthName = (m: string) =>
		`${m.slice(0, 4) === today.slice(0, 4) ? '' : `${m.slice(2, 4)}년 `}${Number(m.slice(5))}월`;
	const STATUS: Record<CardStatement['status'], [string, string]> = {
		paid: ['완납', 'bg-income-soft text-income'],
		partial: ['일부 결제', 'bg-brand-soft text-brand'],
		overdue: ['결제일 지남', 'bg-danger text-white'],
		current: ['이번 결제', 'bg-brand text-white'],
		upcoming: ['예정', 'bg-surface-2 text-mute']
	};

	/** 지난 완납 달은 접어 두고, 남은 게 있는 달과 앞으로의 달을 먼저 */
	const rows = $derived.by(() => {
		if (!book) return [];
		const list = book.statements;
		if (showAll) return list;
		const important = list.filter((s) => s.status !== 'paid');
		const recentPaid = list.filter((s) => s.status === 'paid').slice(0, 3);
		const keep = new Set([...important, ...recentPaid].map((s) => s.month));
		return list.filter((s) => keep.has(s.month));
	});
	const hiddenCount = $derived(book ? book.statements.length - rows.length : 0);
	const overdueTotal = $derived(
		book ? book.statements.filter((s) => s.pastDue).reduce((t, s) => t + s.remaining, 0) : 0
	);
	/** 이 달보다 먼저 청구된 달에 남은 돈 — 결제는 그쪽부터 채워진다 */
	const earlierLeft = (s: CardStatement) =>
		book ? book.statements.filter((x) => x.month < s.month).reduce((t, x) => t + x.remaining, 0) : 0;
</script>

<svelte:window onkeydown={(e) => { if (e.key === 'Escape' && open) open = null; }} />

<section id="card-statements" class="card scroll-mt-20 overflow-hidden" aria-label="카드별 월별 명세서">
	<header class="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-3 sm:px-5">
		<div class="flex items-center gap-2.5">
			<span class="grid h-8 w-8 place-items-center rounded-lg bg-brand-soft text-brand">
				<Icon name="list" size={16} />
			</span>
			<div>
				<h2 class="card-title">카드별 월별 명세서</h2>
				<p class="text-[11.5px] text-mute">결제 달마다 청구·결제·남은 금액 · 달마다 결제 등록과 청구액 수정</p>
			</div>
		</div>
		<div class="flex flex-wrap gap-1.5" role="tablist" aria-label="카드 고르기">
			{#each books as b (b.cardId)}
				<button
					type="button"
					role="tab"
					aria-selected={book?.cardId === b.cardId}
					class="chip {book?.cardId === b.cardId ? '!border-ink !bg-ink !text-white' : ''}"
					onclick={() => pick(b.cardId)}
				>
					{b.name}
					{#if b.statements.some((s) => s.status === 'overdue')}
						<span class="h-1.5 w-1.5 rounded-full bg-danger" aria-label="결제일 지난 청구 있음"></span>
					{/if}
				</button>
			{/each}
		</div>
	</header>

	{#if !book}
		<p class="px-5 py-8 text-center text-[13px] text-mute">등록된 카드가 없어요.</p>
	{:else}
		<div class="grid gap-2 border-b border-line bg-surface-2/50 px-4 py-3 text-[12.5px] sm:grid-cols-3 sm:px-5">
			<p class="text-mute">{cycleText(book.cycleStart, book.payDay)}</p>
			<p class="tnum sm:text-center">
				<span class="text-mute">전체 미결제</span>
				<b class="font-num text-[14px]">{num(book.owed)}원</b>
			</p>
			<p class="tnum sm:text-right {overdueTotal > 0 ? 'font-semibold text-danger' : 'text-mute'}">
				결제일 지난 미납 <b class="font-num text-[14px]">{num(overdueTotal)}원</b>
			</p>
		</div>

		{#if msgOf('payCard') || msgOf('adjustCard') || msgOf('deleteCardPayment')}
			<p class="msg-error mx-4 mt-3 sm:mx-5">
				{msgOf('payCard') ?? msgOf('adjustCard') ?? msgOf('deleteCardPayment')}
			</p>
		{/if}

		<!-- 넓은 화면의 열 이름 -->
		<div
			class="hidden grid-cols-[96px_minmax(0,1.1fr)_repeat(3,minmax(0,1fr))_96px_150px] gap-3 px-5 pt-3 pb-1 text-[11px] font-semibold text-mute md:grid"
		>
			<span>결제 달</span>
			<span>이용기간</span>
			<span class="text-right">청구액</span>
			<span class="text-right">낸 금액</span>
			<span class="text-right">남은 금액</span>
			<span class="text-center">상태</span>
			<span></span>
		</div>

		<ul class="divide-y divide-line">
			{#each rows as s (s.month)}
				{@const [label, tone] = STATUS[s.status]}
				<li class={s.status === 'overdue' ? 'bg-danger-soft/40' : s.status === 'current' ? 'bg-brand-soft/30' : ''}>
					<div
						class="grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-1 px-4 py-3 md:grid-cols-[96px_minmax(0,1.1fr)_repeat(3,minmax(0,1fr))_96px_150px] md:px-5"
					>
						<p class="font-bold">
							{monthName(s.month)}
							<span class="block text-[11.5px] font-normal text-mute">
								{s.payDate ? `${md(s.payDate)} 결제` : '결제일 미정'}
							</span>
						</p>
						<span class="pill justify-self-end {tone} md:hidden">{label}</span>
						<p class="tnum col-span-2 text-[12px] text-mute md:col-span-1">
							{md(s.from)} ~ {md(s.to)} 사용분
							<span class="block text-[11px]">
								사용 {num(s.usage)}{s.installment ? ` · 할부 ${num(s.installment)}` : ''}{s.carry
									? ` · 이월 ${num(s.carry)}`
									: ''}{s.adjust ? ` · 조정 ${signed(s.adjust)}` : ''}
							</span>
						</p>
						<p class="tnum font-num md:text-right">
							<span class="text-[11px] text-mute md:hidden">청구 </span>{num(s.billed)}
						</p>
						<p class="tnum font-num text-income md:text-right">
							<span class="text-[11px] text-mute md:hidden">낸 금액 </span>{s.paid ? num(s.paid) : '·'}
						</p>
						<p
							class="tnum font-num font-semibold md:text-right {s.remaining > 0 && s.pastDue
								? 'text-danger'
								: ''}"
						>
							<span class="text-[11px] font-normal text-mute md:hidden">남음 </span>{num(s.remaining)}
						</p>
						<span class="pill hidden justify-self-center {tone} md:inline-flex">{label}</span>
						<div class="col-span-2 flex justify-end gap-1.5 md:col-span-1">
							<button
								class="btn-ghost"
								onclick={() => openEdit(s)}
								aria-expanded={open?.month === s.month && open.mode === 'edit'}>청구액 수정</button
							>
							<button
								class="btn-ghost {s.remaining > 0 && s.status !== 'upcoming' ? '!border-brand/50 !text-brand' : ''}"
								disabled={accounts.length === 0}
								onclick={() => openPay(s)}
								aria-expanded={open?.month === s.month && open.mode === 'pay'}>결제</button
							>
						</div>
					</div>

					{#if open?.month === s.month && open.mode === 'pay'}
						<form
							method="POST"
							action={act('payCard')}
							use:enhance={() => {
								return async ({ result, update }) => {
									await update({ reset: false });
									if (result.type === 'success') open = null;
								};
							}}
							class="mx-4 mb-3 grid gap-2 rounded-lg border border-line bg-surface p-3 sm:grid-cols-[1fr_1fr_1fr_auto] md:mx-5"
						>
							<input type="hidden" name="cardId" value={book.cardId} />
							<label class="block">
								<span class="eyebrow mb-1 block">결제한 날</span>
								<input type="date" name="date" bind:value={payDate} max={today} class="input font-num" />
							</label>
							<label class="block">
								<span class="eyebrow mb-1 block">어느 통장에서</span>
								<select name="accountId" bind:value={payAccount} class="input">
									{#each accounts as a (a.id)}
										<option value={String(a.id)}>{a.name} · {num(a.current)}원</option>
									{/each}
								</select>
							</label>
							<label class="block">
								<span class="eyebrow mb-1 block">금액 (일부·미리 내기 가능)</span>
								<input
									name="amount"
									bind:value={payAmount}
									oninput={() => (payAmount = money(payAmount))}
									inputmode="numeric"
									class="input text-right font-num font-semibold tabular-nums"
								/>
							</label>
							<div class="flex items-end justify-end gap-1.5">
								<button type="button" class="btn-ghost" onclick={() => (open = null)}>취소</button>
								<button class="btn btn-sm">결제 등록</button>
							</div>
							{#if earlierLeft(s) > 0}
								<p class="text-[11.5px] text-mute sm:col-span-4">
									앞선 달에 남은 {num(earlierLeft(s))}원이 있어서, 결제는 그 달부터 먼저 채워져요.
								</p>
							{/if}
						</form>
					{/if}

					{#if open?.month === s.month && open.mode === 'edit'}
						<form
							method="POST"
							action={act('adjustCard')}
							use:enhance={() => {
								return async ({ result, update }) => {
									await update({ reset: false });
									if (result.type === 'success') open = null;
								};
							}}
							class="mx-4 mb-3 space-y-2 rounded-lg border border-line bg-surface p-3 md:mx-5"
						>
							<input type="hidden" name="cardId" value={book.cardId} />
							<input type="hidden" name="date" value={today} />
							<input type="hidden" name="billMonth" value={s.month} />
							<p class="text-[12px] leading-relaxed text-mute">
								{monthName(s.month)} 결제 명세서에 찍힌 <b class="text-ink">청구 금액</b>을 그대로 입력하세요. 지금
								계산된 청구액과의 차이(빠진 사용분·할인 등)를 그 달에 맞춰 드려요.
							</p>
							<div class="grid gap-2 sm:grid-cols-[1fr_1fr]">
								<label class="block">
									<span class="eyebrow mb-1 block">명세서 청구액</span>
									<input
										name="target"
										bind:value={editTarget}
										oninput={() => (editTarget = money(editTarget))}
										inputmode="numeric"
										class="input text-right font-num text-[16px] font-semibold tabular-nums"
										aria-label="{monthName(s.month)} 명세서 청구액"
									/>
								</label>
								<label class="block">
									<span class="eyebrow mb-1 block">메모 (선택)</span>
									<input name="memo" bind:value={editMemo} placeholder="예: 누락 결제, 할인" class="input" />
								</label>
							</div>
							{#if editValue !== null}
								{@const diff = editValue - s.billed}
								<p
									class="tnum flex items-center justify-between gap-2 rounded-lg px-3 py-2 text-[12.5px] {diff > 0
										? 'bg-danger-soft text-danger'
										: diff < 0
											? 'bg-income-soft text-income'
											: 'bg-surface-2 text-mute'}"
								>
									<span>지금 계산 {num(s.billed)}원 → 명세서 {num(editValue)}원</span>
									<b class="font-num">{diff === 0 ? '차이 없음' : `${signed(diff)}원 ${diff > 0 ? '늘어요' : '줄어요'}`}</b>
								</p>
							{/if}
							<div class="flex justify-end gap-1.5">
								<button type="button" class="btn-ghost" onclick={() => (open = null)}>취소</button>
								<button class="btn btn-sm" disabled={editValue === null || editValue === s.billed}>이 금액으로 맞추기</button>
							</div>
						</form>
					{/if}
				</li>
			{:else}
				<li class="px-5 py-8 text-center text-[13px] text-mute">아직 이 카드로 쓴 내역이 없어요.</li>
			{/each}
		</ul>

		{#if hiddenCount > 0 || showAll}
			<div class="border-t border-line px-5 py-2 text-center">
				<button class="btn-ghost" onclick={() => (showAll = !showAll)}>
					{showAll ? '지난 완납 달 접기' : `지난 완납 달 ${hiddenCount}개 더 보기`}
				</button>
			</div>
		{/if}

		<!-- 결제 기록 -->
		<div class="border-t border-line bg-surface-2/50 px-4 py-3 sm:px-5">
			<p class="eyebrow mb-1">{book.name} 결제 기록</p>
			{#if book.payments.length === 0}
				<p class="text-[12px] text-mute">아직 결제 기록이 없어요.</p>
			{:else}
				<ul class="text-[12.5px]">
					{#each book.payments as p (p.id)}
						<li class="tnum flex items-center justify-between gap-2 py-1">
							<span class="min-w-0 flex-1 truncate text-mute">{p.date} · {p.accountName}에서</span>
							<span class="font-num font-semibold">{num(p.amount)}원</span>
							<form method="POST" action={act('deleteCardPayment')} use:enhance>
								<input type="hidden" name="id" value={p.id} />
								<button class="iconbtn iconbtn-danger !h-7 !w-7" aria-label="결제 기록 삭제"
									><Icon name="trash" size={12} /></button
								>
							</form>
						</li>
					{/each}
				</ul>
			{/if}
		</div>
	{/if}
</section>
