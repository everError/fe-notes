<script lang="ts">
	import { resolve } from '$app/paths';
	import type { PageProps } from './$types';
	import BalanceChart from '#lib/components/BalanceChart.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import SaveProgress from '#lib/components/SaveProgress.svelte';
	import LineChart from '#lib/components/LineChart.svelte';
	import { compact, cycleText, md, monthsBetween, num, signed } from '#lib/format';

	let { data }: PageProps = $props();

	const todayMonth = $derived(data.today.slice(0, 7));
	const todayDay = $derived(Number(data.today.slice(8, 10)));
	const isPast = $derived(data.month < todayMonth);
	const isFuture = $derived(data.month > todayMonth);

	/** 지금까지 지나온 날 수 */
	const elapsed = $derived(data.todayInMonth ? todayDay : isPast ? data.daysInMonth : 0);

	const variableSpend = $derived(data.spendTotal - data.fixedTotal);
	const dailyAvg = $derived(elapsed > 0 ? Math.round(variableSpend / elapsed) : null);

	/** 남은 날에도 같은 속도로 쓰고, 아직 기록하지 않은 고정지출이 나간다고 가정한 월말 예상 잔액 */
	const projected = $derived.by(() => {
		if (!data.todayInMonth || data.balance === null || dailyAvg === null) return null;
		const remainingDays = data.daysInMonth - todayDay;
		const unrecordedFixed = data.fixedDefs
			.filter((d) => !data.recordedFixedIds.includes(d.id))
			.reduce((s, d) => s + d.amount, 0);
		return data.balance - dailyAvg * remainingDays - unrecordedFixed;
	});

	/** 월말 카드에 보일 값 — 지난 달은 확정 잔액, 이번 달은 예상 잔액 */
	const endValue = $derived(isPast ? data.balance : projected);

	const top = $derived(data.byCategory[0] ?? null);

	/* 분류 도넛 */
	const R = 54;
	const C = 2 * Math.PI * R;
	const slices = $derived.by(() => {
		let offset = 0;
		return data.byCategory.map((c) => {
			const frac = data.spendTotal > 0 ? c.amount / data.spendTotal : 0;
			const s = { ...c, frac, dash: frac * C, offset };
			offset += frac * C;
			return s;
		});
	});

	/** 지난달(같은 기간) 분류별 지출 */
	const prevBy = $derived(
		Object.fromEntries(data.compare.byCategory.map((c) => [c.name, c.amount]))
	);
	const compareLabel = $derived(
		data.compare.days > 0 && data.compare.prevSpendTotal > 0 // 지난달에 기록이 없으면 비교하지 않는다
			? data.todayInMonth
				? `지난달 같은 기간(1~${data.compare.days}일)`
				: '지난달'
			: null
	);
	const deltaText = (name: string, amount: number) => {
		if (compareLabel === null) return null;
		const diff = amount - (prevBy[name] ?? 0);
		if ((prevBy[name] ?? 0) === 0) return { text: '지난달엔 없었어요', tone: 'text-mute' };
		if (diff === 0) return { text: '지난달과 같아요', tone: 'text-mute' };
		return {
			text: `지난달보다 ${diff > 0 ? '▲' : '▼'} ${num(Math.abs(diff))}원`,
			tone: diff > 0 ? 'text-danger' : 'text-income'
		};
	};
	const totalDiff = $derived(data.spendTotal - data.compare.prevSpendTotal);

	const methodMax = $derived(Math.max(1, ...data.byMethod.map((m) => m.amount)));
	const methodTotal = $derived(data.byMethod.reduce((s, m) => s + m.amount, 0));
	const unassigned = $derived(Math.max(0, data.spendTotal - methodTotal));

	/** 기록이 시작되기 전 빈 달은 빼고 보여 준다(최소 3개월) */
	const trendRows = $derived.by(() => {
		const first = data.trend.findIndex((t) => t.income || t.spend || t.save || t.cardPaid);
		const start = first < 0 ? data.trend.length - 3 : Math.min(first, data.trend.length - 3);
		return data.trend.slice(Math.max(0, start));
	});
	const trendMax = $derived(Math.max(1, ...data.trend.map((t) => t.spend)));
	const trendAvg = $derived.by(() => {
		const withSpend = data.trend.filter((t) => t.spend > 0);
		return withSpend.length ? Math.round(withSpend.reduce((s, t) => s + t.spend, 0) / withSpend.length) : 0;
	});
	const catMax = $derived(Math.max(1, ...data.catYear.rows.flatMap((r) => r.months)));

	const natureTotal = $derived(data.byNature.consume + data.byNature.bill);
	/* 차트 색 — 검증한 범주 팔레트를 고정 순서로(파랑·주황·청록·노랑…) */
	const SERIES_COLORS = ['#2a78d6', '#eb6834', '#1baf7a', '#eda100', '#e87ba4', '#008300', '#6250d6', '#e34948'];
	const NATURE_COLOR = { consume: SERIES_COLORS[0], bill: SERIES_COLORS[1] } as const;
	const signedCompact = (n: number) => (n > 0 ? `+${compact(n)}` : n < 0 ? `-${compact(-n)}` : '0');

	/** 소비·공과금 각각의 이번 달 합계·건수·지난달 같은 기간·상위 분류 */
	const natureOfCat = $derived(
		new Map(data.categories.filter((c) => c.kind === 'spend').map((c) => [c.name, c.nature]))
	);
	const natureDetail = $derived(
		(['consume', 'bill'] as const).map((key) => {
			const isKey = (name: string) => (natureOfCat.get(name) ?? 'consume') === key;
			const cats = data.byCategory.filter((c) => isKey(c.name));
			return {
				key,
				label: key === 'consume' ? '소비' : '공과금',
				color: NATURE_COLOR[key],
				amount: cats.reduce((sum, c) => sum + c.amount, 0),
				prev: data.compare.byCategory.filter((c) => isKey(c.name)).reduce((sum, c) => sum + c.amount, 0),
				count: data.entries.filter((e) => e.kind === 'spend' && isKey(e.category)).length,
				top: cats.slice(0, 4),
				more: Math.max(0, cats.length - 4)
			};
		})
	);

	const natureSeries = $derived(
		data.natureTrend.series.map((x) => ({ ...x, color: NATURE_COLOR[x.key === 'bill' ? 'bill' : 'consume'] }))
	);
	const cardSeries = $derived(
		data.cardTrend.series.map((x, i) => ({ ...x, color: SERIES_COLORS[i % SERIES_COLORS.length] }))
	);
	/** 이번 달·전달 대비·월평균(기록이 있는 달만 평균) */
	function seriesStats(values: number[], all: { values: number[] }[]) {
		const last = values.length - 1;
		const active = values.map((_, i) => all.some((x) => x.values[i] > 0));
		const n = active.filter(Boolean).length;
		return {
			cur: values[last] ?? 0,
			diff: (values[last] ?? 0) - (values[last - 1] ?? 0),
			avg: n ? Math.round(values.reduce((sum, v, i) => sum + (active[i] ? v : 0), 0) / n) : 0,
			months: n
		};
	}

	const accountNow = $derived(data.accountBalances.reduce((s, a) => s + a.current, 0));
	const cardOwed = $derived(data.cardDebts.reduce((s, c) => s + c.owed, 0));
	const paidThisMonth = $derived(data.cardPayments.reduce((s, p) => s + p.amount, 0));
	

	const goalHint = (g: (typeof data.savingsGoals)[number]) => {
		if (g.saved >= g.targetAmount) return '목표를 달성했어요';
		if (monthsBetween(data.month, g.endMonth) < 0) return `기한(${g.endMonth})이 지났어요`;
		return `이번 달 ${num(g.monthlyNeeded)}원 · ${g.endMonth}까지`;
	};
</script>

<svelte:head>
	<title>분석 — {data.monthLabel}</title>
</svelte:head>

<div class="space-y-4 pt-1">
	<!-- 핵심 지표 -->
	<section class="grid grid-cols-2 gap-3 lg:grid-cols-4" aria-label="핵심 지표">
		<div class="card p-4">
			<h2 class="eyebrow">하루 평균 지출</h2>
			<p class="mt-2 font-num text-[22px] leading-none font-semibold tabular-nums">
				{dailyAvg === null ? '—' : `${num(dailyAvg)}원`}
			</p>
			<p class="mt-1.5 text-[11.5px] text-mute">고정지출 제외</p>
		</div>
		<div class="card p-4">
			<h2 class="eyebrow">{isPast ? '월말 잔액' : '월말 예상 잔액'}</h2>
			<p
				class="mt-2 font-num text-[22px] leading-none font-semibold tabular-nums {endValue !==
					null && endValue < 0
					? 'text-danger'
					: ''}"
			>
				{endValue === null ? '—' : `${num(endValue)}원`}
			</p>
			<p class="mt-1.5 text-[11.5px] text-mute">
				{isPast ? '그 달의 마지막 잔액' : '지금 속도로 쓰고 남은 고정지출이 나가면'}
			</p>
		</div>
		<div class="card p-4">
			<h2 class="eyebrow">가장 많이 쓴 분류</h2>
			<p class="mt-2 flex items-center gap-2 text-[22px] leading-none font-semibold">
				{#if top}
					<span class="h-3 w-3 rounded-full" style="background: {top.color}"></span>
					{top.name}
				{:else}
					—
				{/if}
			</p>
			<p class="tnum mt-1.5 text-[11.5px] text-mute">
				{top
					? `${num(top.amount)}원 · 전체의 ${Math.round((top.amount / data.spendTotal) * 100)}%`
					: '지출 기록 없음'}
			</p>
		</div>
		<div class="card p-4">
			<h2 class="eyebrow">고정지출 비중</h2>
			<p class="mt-2 font-num text-[22px] leading-none font-semibold tabular-nums">
				{data.spendTotal > 0 ? `${Math.round((data.fixedTotal / data.spendTotal) * 100)}%` : '—'}
			</p>
			<p class="tnum mt-1.5 text-[11.5px] text-mute">{num(data.fixedTotal)}원</p>
		</div>
	</section>

	<!-- 소비·공과금 / 통장·카드 + 추이 — 두 열로 쌓아 빈 공간 없이 -->
	<div class="grid items-start gap-4 xl:grid-cols-2">
		<div class="space-y-4">
			<!-- 소비 · 공과금 -->
			<section class="card p-4 sm:p-5" aria-label="소비와 공과금">
				<header class="flex flex-wrap items-baseline justify-between gap-2">
					<h2 class="card-title">소비 · 공과금</h2>
					<span class="tnum text-[12px] text-mute">
						이번 달 지출 <b class="font-num text-[15px] text-ink">{num(natureTotal)}원</b>
					</span>
				</header>
				{#if natureTotal === 0}
					<p class="py-8 text-center text-[13px] text-mute">이 달에 기록된 지출이 없어요.</p>
				{:else}
					<!-- 한 줄 비율 막대 -->
					<div class="mt-3 flex h-3 overflow-hidden rounded-full bg-surface-2" role="img" aria-label="소비와 공과금 비율">
						{#each natureDetail as n, i (n.key)}
							{#if n.amount > 0}
								<span
									class="h-full {i > 0 ? 'border-l-2 border-surface' : ''}"
									style="width: {(n.amount / natureTotal) * 100}%; background: {n.color}"
								></span>
							{/if}
						{/each}
					</div>

					<div class="mt-4 grid gap-4 sm:grid-cols-2">
						{#each natureDetail as n (n.key)}
							<div class="rounded-xl border border-line p-3.5">
								<div class="flex items-baseline justify-between gap-2">
									<a
										class="flex items-center gap-1.5 text-[13.5px] font-bold underline-offset-2 hover:underline"
										href={resolve(`/entries?m=${data.month}&kind=spend&nature=${n.key}`)}
									>
										<span class="h-2.5 w-2.5 rounded-sm" style="background: {n.color}"></span>
										{n.label}
									</a>
									<span class="tnum text-[12px] text-mute">
										{natureTotal > 0 ? Math.round((n.amount / natureTotal) * 100) : 0}%
									</span>
								</div>
								<p class="tnum mt-1 font-num text-[20px] leading-tight font-semibold">{num(n.amount)}원</p>

								<dl class="tnum mt-2 grid grid-cols-3 gap-1.5 text-[11.5px]">
									<div class="rounded-lg bg-surface-2 px-2 py-1.5">
										<dt class="text-mute">건수</dt>
										<dd class="font-num text-[13px] font-semibold text-ink">{n.count}건</dd>
									</div>
									<div class="rounded-lg bg-surface-2 px-2 py-1.5">
										<dt class="text-mute">건당 평균</dt>
										<dd class="font-num text-[13px] font-semibold text-ink">
											{n.count ? compact(Math.round(n.amount / n.count)) : '—'}
										</dd>
									</div>
									<div class="rounded-lg bg-surface-2 px-2 py-1.5">
										<dt class="text-mute">지난달 대비</dt>
										<dd
											class="font-num text-[13px] font-semibold {compareLabel === null
												? 'text-mute'
												: n.amount - n.prev > 0
													? 'text-danger'
													: n.amount - n.prev < 0
														? 'text-income'
														: 'text-mute'}"
										>
											{compareLabel === null ? '—' : n.amount === n.prev ? '같음' : signedCompact(n.amount - n.prev)}
										</dd>
									</div>
								</dl>

								{#if n.top.length > 0}
									<ul class="mt-3 space-y-1.5">
										{#each n.top as c (c.name)}
											<li class="text-[12px]">
												<div class="flex items-baseline justify-between gap-2">
													<a
														class="flex min-w-0 items-center gap-1.5 truncate hover:underline"
														href={resolve(`/entries?m=${data.month}&category=${encodeURIComponent(c.name)}`)}
													>
														<span class="h-2 w-2 shrink-0 rounded-full" style="background: {c.color}"></span>
														<span class="truncate">{c.name}</span>
													</a>
													<span class="tnum shrink-0 font-num font-semibold">{num(c.amount)}</span>
												</div>
												<div class="mt-0.5 h-1 overflow-hidden rounded-full bg-surface-2">
													<div class="h-full rounded-full" style="width: {(c.amount / n.top[0].amount) * 100}%; background: {n.color}"></div>
												</div>
											</li>
										{/each}
									</ul>
									{#if n.more > 0}
										<p class="mt-1.5 text-[11px] text-faint">그 밖의 분류 {n.more}개</p>
									{/if}
								{:else}
									<p class="mt-3 text-[12px] text-mute">이 달 {n.label} 기록이 없어요.</p>
								{/if}
							</div>
						{/each}
					</div>
					<p class="mt-3 text-[11.5px] text-mute">
						{compareLabel ? `지난달 대비는 ${compareLabel}과 비교해요. ` : ''}분류의 성격(소비·공과금)은 설정 › 분류·예산에서 바꿀 수 있어요.
					</p>
				{/if}
			</section>
			<section class="card p-4 sm:p-5" aria-label="소비와 공과금 추이">
				<header class="flex flex-wrap items-baseline justify-between gap-2">
					<h2 class="card-title">소비 · 공과금 추이</h2>
					<span class="text-[11.5px] text-mute">최근 12개월 · 분류의 성격 기준</span>
				</header>
				<div class="mt-3">
					<LineChart
						months={data.natureTrend.months}
						series={natureSeries}
						label="최근 12개월 소비와 공과금 지출"
						highlight={data.month}
					/>
				</div>
				<ul class="mt-3 grid gap-2 sm:grid-cols-2">
					{#each natureSeries as s (s.key)}
						{@const st = seriesStats(s.values, data.natureTrend.series)}
						<li class="tnum rounded-xl bg-surface-2 px-3 py-2 text-[12px]">
							<p class="flex items-center gap-1.5 font-semibold">
								<span class="h-[2px] w-3 rounded" style="background: {s.color}"></span>{s.name}
							</p>
							<p class="mt-0.5 flex flex-wrap justify-between gap-x-2 text-mute">
								<span>이번 달 <b class="font-num text-ink">{num(st.cur)}</b></span>
								<span class={st.diff > 0 ? 'text-danger' : st.diff < 0 ? 'text-income' : ''}>전달 대비 {st.diff === 0 ? '같음' : signed(st.diff)}</span>
							</p>
							<p class="text-mute">월평균 <span class="font-num">{num(st.avg)}</span> ({st.months}개월)</p>
						</li>
					{/each}
				</ul>
			</section>
		</div>
		<div class="space-y-4">
			<!-- 통장 · 카드 -->
			<section class="card p-4 sm:p-5" aria-label="통장과 카드">
				<header class="flex items-baseline justify-between">
					<h2 class="card-title">통장 · 카드</h2>
					<a class="btn-ghost" href={resolve(`/?m=${data.month}`)}>
						<Icon name="edit" size={12} /> 잔액 기록
					</a>
				</header>
				{#if data.accountBalances.length === 0 && data.cardDebts.length === 0}
					<p class="py-8 text-center text-[13px] text-mute">
						설정에서 통장과 카드를 등록하면 여기서 볼 수 있어요.
					</p>
				{:else}
					<ul class="tnum mt-3 divide-y divide-line text-[13px]">
						{#each data.accountBalances as a (a.id)}
							<li class="flex items-center justify-between gap-2 py-2">
								<span class="font-semibold">{a.name}</span>
								<span class="text-right font-num tabular-nums">
									<span class={a.current < 0 ? 'text-danger' : ''}>{num(a.current)}원</span>
									<span class="block text-[11px] text-mute">월초 {num(a.amount)}원</span>
								</span>
							</li>
						{/each}
						{#each data.cardDebts as c (c.id)}
							<li class="py-2">
								<div class="flex items-center justify-between gap-2">
									<span class="font-semibold">
										{c.name}
										
									</span>
									<span class="text-right font-num tabular-nums">
										{num(c.bill.due)}원
										<span class="block text-[11px] text-mute">
											{Number(c.bill.month.slice(5))}월 결제 예정 · {md(c.bill.periodFrom)} ~ {md(c.bill.periodTo)} 사용분
										</span>
									</span>
								</div>
								<p class="mt-0.5 text-[11.5px] leading-relaxed text-mute">
									{cycleText(c.cycleStart, c.payDay)}
									<span class="mt-1 flex flex-wrap items-center gap-1.5">
										<span class="pill bg-surface-2 text-ink">사용 {num(c.bill.usage)}</span>
										{#if c.bill.installment > 0}
											<span class="pill bg-save-soft text-save">할부 {num(c.bill.installment)}</span>
										{/if}
										{#if c.bill.carry > 0}
											<span class="pill bg-surface-2 text-mute">이월 {num(c.bill.carry)}</span>
										{/if}
										{#if c.bill.paid > 0}
											<span class="pill bg-income-soft text-income">결제함 −{num(c.bill.paid)}</span>
										{/if}
										<span class="pill bg-brand-soft text-brand">다음 결제 {num(c.bill.next)}</span>
										{#if c.bill.installLeft > 0}
											<span class="pill border border-save/30 text-save">남은 할부 {num(c.bill.installLeft)}</span>
										{/if}
									</span>
								</p>
							</li>
						{/each}
					</ul>
					<dl class="tnum mt-3 space-y-1 rounded-xl bg-surface-2 px-3 py-2.5 text-[12.5px]">
						<div class="flex justify-between">
							<dt class="text-mute">통장 합계</dt>
							<dd class="font-num tabular-nums">{num(accountNow)}원</dd>
						</div>
						<div class="flex justify-between">
							<dt class="text-mute">카드 미결제 전체 (남은 할부 포함)</dt>
							<dd class="font-num tabular-nums">−{num(cardOwed)}원</dd>
						</div>
						<div class="flex justify-between font-semibold">
							<dt>카드대금을 모두 내고 나면</dt>
							<dd class="font-num tabular-nums">{num(accountNow - cardOwed)}원</dd>
						</div>
						<div class="flex justify-between text-mute">
							<dt>이번 달 카드대금 결제</dt>
							<dd class="font-num tabular-nums">{num(paidThisMonth)}원</dd>
						</div>
					</dl>
				{/if}
			</section>
			<section class="card p-4 sm:p-5" aria-label="카드별 사용 추이">
				<header class="flex flex-wrap items-baseline justify-between gap-2">
					<h2 class="card-title">카드별 사용 추이</h2>
					<span class="text-[11.5px] text-mute">최근 12개월 · 사용한 날 기준(할부는 전체 금액)</span>
				</header>
				{#if cardSeries.length === 0}
					<p class="py-8 text-center text-[13px] text-mute">등록된 카드가 없어요.</p>
				{:else}
					<div class="mt-3">
						<LineChart
							months={data.cardTrend.months}
							series={cardSeries}
							label="최근 12개월 카드별 사용 금액"
							highlight={data.month}
						/>
					</div>
					<ul class="mt-3 grid gap-2 sm:grid-cols-2">
						{#each cardSeries as s (s.key)}
							{@const st = seriesStats(s.values, data.cardTrend.series)}
							<li class="tnum rounded-xl bg-surface-2 px-3 py-2 text-[12px]">
								<p class="flex items-center gap-1.5 font-semibold">
									<span class="h-[2px] w-3 rounded" style="background: {s.color}"></span>{s.name}
								</p>
								<p class="mt-0.5 flex flex-wrap justify-between gap-x-2 text-mute">
									<span>이번 달 <b class="font-num text-ink">{num(st.cur)}</b></span>
									<span class={st.diff > 0 ? 'text-danger' : st.diff < 0 ? 'text-income' : ''}>전달 대비 {st.diff === 0 ? '같음' : signed(st.diff)}</span>
								</p>
								<p class="text-mute">월평균 <span class="font-num">{num(st.avg)}</span> ({st.months}개월)</p>
							</li>
						{/each}
					</ul>
				{/if}
			</section>
		</div>
	</div>

	<!-- 남은 돈 변화 -->
	<section class="card p-4 sm:p-5" aria-label="남은 돈 변화">
		<header class="flex flex-wrap items-baseline justify-between gap-2">
			<h2 class="card-title">남은 돈 변화</h2>
			<p class="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11.5px] text-mute">
				<span class="flex items-center gap-1.5">
					<span class="h-0.5 w-4 rounded bg-brand"></span> 지나온 날
				</span>
				<span class="flex items-center gap-1.5">
					<span class="h-2 w-2 rounded-full border-[1.5px] border-ink bg-surface"></span>
					고정지출이 나간 날
				</span>
				<span class="flex items-center gap-1.5">
					<span class="h-0 w-4 border-t-2 border-dotted border-faint"></span> 오늘 잔액 유지
				</span>
			</p>
		</header>
		{#if isFuture}
			<p class="py-10 text-center text-[13px] text-mute">아직 오지 않은 달이에요.</p>
		{:else}
			<div class="mt-3">
				<BalanceChart
					route={data.route}
					startAmount={data.startAmount}
					today={data.today}
					daysInMonth={data.daysInMonth}
				/>
			</div>
			{#if data.startAmount === null}
				<p class="mt-2 text-[12px] text-mute">
					가계부 화면에서 통장 잔액을 기록하면 이 그래프의 기준선이 생겨요.
				</p>
			{/if}
		{/if}
	</section>

	<!-- 분류별 예산 -->
	<section class="card p-4 sm:p-5" aria-label="분류별 예산">
		<header class="flex flex-wrap items-center justify-between gap-2">
			<h2 class="card-title">분류별 예산</h2>
			<a class="btn-ghost" href={resolve(`/manage?m=${data.month}`)}>
				<Icon name="settings" size={12} /> 예산 설정
			</a>
		</header>
		{#if data.budgets.length === 0}
			<p class="py-6 text-center text-[13px] leading-relaxed text-mute">
				분류마다 월 예산을 정해 두면 80%를 넘을 때 달력과 입력 화면에서 알려줘요.<br />
				설정 › 분류·예산에서 분류별 예산을, 달력 화면에서 이번 달 전체 예산을 정할 수 있어요.
			</p>
		{:else}
			<ul class="mt-4 grid gap-x-8 gap-y-4 md:grid-cols-2">
				{#each data.budgets as b (b.name)}
					<li>
						<div class="flex items-baseline justify-between gap-2 text-[13px]">
							<span class="flex items-center gap-2 font-semibold">
								<span class="h-2.5 w-2.5 rounded-full" style="background: {b.color}"></span>
								{b.name}
								{#if b.level === 'over'}
									<span class="pill bg-danger text-white">초과</span>
								{:else if b.level === 'warn'}
									<span class="pill bg-brand-soft text-brand">80% 넘음</span>
								{/if}
							</span>
							<span class="font-num tabular-nums">
								<span class="font-semibold">{num(b.spent)}</span>
								<span class="text-mute"> / {num(b.budget)}원</span>
							</span>
						</div>
						<div class="mt-1.5 h-2 overflow-hidden rounded-full bg-surface-2">
							<div
								class="h-full rounded-full {b.level === 'over'
									? 'bg-danger'
									: b.level === 'warn'
										? 'bg-brand'
										: 'bg-income'}"
								style="width: {Math.min(100, b.pct)}%"
							></div>
						</div>
						<p class="tnum mt-1 text-[11.5px] text-mute">
							{b.pct}% 사용 ·
							{b.spent > b.budget
								? `${num(b.spent - b.budget)}원 초과`
								: `${num(b.budget - b.spent)}원 남음`}
						</p>
					</li>
				{/each}
			</ul>
		{/if}
	</section>

	<div class="grid items-stretch gap-4 lg:grid-cols-2">
		<!-- 분류별 지출 -->
		<section class="card p-4 sm:p-5" aria-label="분류별 지출">
			<header class="flex items-baseline justify-between">
				<h2 class="card-title">분류별 지출</h2>
				<span class="font-num text-[13px] text-mute tabular-nums">{num(data.spendTotal)}원</span>
			</header>
			{#if compareLabel}
				<p class="tnum mt-1 text-[12px] text-mute">
					{compareLabel}보다
					<span
						class="font-semibold {totalDiff > 0
							? 'text-danger'
							: totalDiff < 0
								? 'text-income'
								: ''}"
					>
						{totalDiff === 0
							? '같아요'
							: `${num(Math.abs(totalDiff))}원 ${totalDiff > 0 ? '많아요' : '적어요'}`}
					</span>
				</p>
			{/if}
			{#if data.byCategory.length === 0}
				<p class="py-8 text-center text-[13px] text-mute">이 달에 기록된 지출이 없어요.</p>
			{:else}
				<div class="mt-4 flex flex-col items-center gap-5 sm:flex-row sm:items-start">
					<svg
						viewBox="0 0 140 140"
						class="h-36 w-36 shrink-0 -rotate-90"
						role="img"
						aria-label="분류별 지출 비율"
					>
						<circle
							cx="70"
							cy="70"
							r={R}
							fill="none"
							stroke="var(--color-surface-2)"
							stroke-width="16"
						/>
						{#each slices as s (s.name)}
							<circle
								cx="70"
								cy="70"
								r={R}
								fill="none"
								stroke={s.color}
								stroke-width="16"
								stroke-dasharray="{Math.max(s.dash - 1.5, 0)} {C}"
								stroke-dashoffset={-s.offset}
							/>
						{/each}
					</svg>
					<ul class="w-full min-w-0 flex-1 space-y-2.5">
						{#each data.byCategory as c (c.name)}
							{@const d = deltaText(c.name, c.amount)}
							<li class="flex items-start gap-2.5 text-[13px]">
								<span class="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full" style="background: {c.color}"
								></span>
								<div class="min-w-0 flex-1">
									<p class="flex items-baseline justify-between gap-2">
										<span class="truncate font-semibold">{c.name}</span>
										<span class="font-num font-semibold tabular-nums">{num(c.amount)}</span>
									</p>
									<p class="tnum text-[11.5px] text-mute">
										{Math.round((c.amount / data.spendTotal) * 100)}%
										{#if d}· <span class={d.tone}>{d.text}</span>{/if}
									</p>
								</div>
							</li>
						{/each}
					</ul>
				</div>
			{/if}
		</section>

		<!-- 결제수단별 지출 -->
		<section class="card p-4 sm:p-5" aria-label="결제수단별 지출">
			<header class="flex items-baseline justify-between">
				<h2 class="card-title">결제수단별 지출</h2>
				<span class="font-num text-[13px] text-mute tabular-nums">{num(methodTotal)}원</span>
			</header>
			{#if data.byMethod.length === 0}
				<p class="py-8 text-center text-[13px] text-mute">결제수단이 지정된 지출이 없어요.</p>
			{:else}
				<ul class="mt-4 space-y-4">
					{#each data.byMethod as m (m.id)}
						<li>
							<div class="flex items-baseline justify-between gap-2 text-[13px]">
								<span class="flex items-center gap-2 font-semibold">
									{m.name}
									<span class="pill bg-surface-2 text-mute"
										>{m.kind === 'card' ? '카드' : '통장'}</span
									>
								</span>
								<span class="font-num font-semibold tabular-nums">{num(m.amount)}원</span>
							</div>
							<div class="mt-1.5 h-2 overflow-hidden rounded-full bg-surface-2">
								<div
									class="h-full rounded-full {m.kind === 'card' ? 'bg-brand' : 'bg-ink/70'}"
									style="width: {(m.amount / methodMax) * 100}%"
								></div>
							</div>
						</li>
					{/each}
				</ul>
				{#if unassigned > 0}
					<p class="tnum mt-4 text-[12px] text-mute">
						결제수단을 지정하지 않은 지출 {num(unassigned)}원
					</p>
				{/if}
			{/if}
		</section>
	</div>

	<!-- 저축 -->
	<section class="card p-4 sm:p-5" aria-label="저축">
		<header class="flex flex-wrap items-center justify-between gap-2">
			<h2 class="card-title">저축</h2>
			<a class="btn-ghost" href={resolve(`/manage?m=${data.month}`)}>
				<Icon name="settings" size={12} /> 목표 관리
			</a>
		</header>

		<div class="mt-3 border-b border-line pb-4">
			<SaveProgress saved={data.saveTotal} plan={data.monthSavePlan} />
		</div>

		{#if data.savingsGoals.length === 0}
			<p class="py-8 text-center text-[13px] text-mute">
				저축 목표가 없어요. 설정에서 만들 수 있어요.
			</p>
		{:else}
			<ul class="mt-3 grid gap-3 md:grid-cols-2">
				{#each data.savingsGoals as g (g.id)}
					<li class="rounded-xl border border-line px-3.5 py-3">
						<div class="flex items-baseline justify-between gap-2">
							<span class="text-[14px] font-bold">{g.name}</span>
							<span class="font-num text-[13px] font-semibold text-save tabular-nums">
								{g.progress}%
							</span>
						</div>
						<div class="mt-2 h-2 overflow-hidden rounded-full bg-save-soft">
							<div class="h-full rounded-full bg-save" style="width: {g.progress}%"></div>
						</div>
						<p class="tnum mt-2 flex justify-between gap-2 text-[12px] text-mute">
							<span>{num(g.saved)} / {num(g.targetAmount)}원</span>
							<span class="text-right">{goalHint(g)}</span>
						</p>
					</li>
				{/each}
			</ul>
		{/if}
	</section>
	<!-- 월별 추이 -->
	<section class="card p-4 sm:p-5" aria-label="월별 추이">
		<header class="flex flex-wrap items-baseline justify-between gap-2">
			<h2 class="card-title">월별 추이</h2>
			<span class="text-[11.5px] text-mute">최근 {trendRows.length}개월 · 평균 지출 {num(trendAvg)}원</span>
		</header>
		<div class="mt-3 overflow-x-auto">
			<table class="tnum w-full min-w-[700px] text-[12.5px]">
				<thead>
					<tr class="text-[11.5px] text-mute">
						<th class="py-1.5 pr-2 text-left font-semibold">월</th>
						<th class="px-2 text-right font-semibold">입금</th>
						<th class="px-2 text-right font-semibold">지출</th>
						<th class="px-2 text-right font-semibold">예산 대비</th>
						<th class="px-2 text-right font-semibold">저축</th>
						<th class="px-2 text-right font-semibold">순증감</th>
						<th class="px-2 text-right font-semibold">카드대금 결제</th>
						<th class="w-28 pl-3 text-left font-semibold">지출 크기</th>
					</tr>
				</thead>
				<tbody class="divide-y divide-line">
					{#each trendRows as t (t.month)}
						{@const net = t.income - t.spend - t.save}
						<tr class={t.month === data.month ? 'bg-brand-soft/60 font-semibold' : ''}>
							<td class="py-2 pr-2">
								<a class="hover:underline" href={resolve(`/insights?m=${t.month}`)}>
									{t.month.slice(2, 4)}.{t.month.slice(5)}
								</a>
							</td>
							<td class="px-2 text-right font-num text-income">{t.income ? `+${num(t.income)}` : '·'}</td>
							<td class="px-2 text-right font-num">{t.spend ? `-${num(t.spend)}` : '·'}</td>
							<td
								class="px-2 text-right font-num {t.budget && t.budgetUsed > t.budget
									? 'text-danger'
									: t.budget && t.budgetUsed >= t.budget * 0.8
										? 'text-brand'
										: 'text-income'}"
								title={t.budget ? `예산 ${num(t.budget)}원 중 ${num(t.budgetUsed)}원` : undefined}
							>
								{t.budget ? `${Math.round((t.budgetUsed / t.budget) * 100)}%` : '·'}
							</td>
							<td class="px-2 text-right font-num text-save">{t.save ? num(t.save) : '·'}</td>
							<td
								class="px-2 text-right font-num {net > 0 ? 'text-income' : net < 0 ? 'text-danger' : 'text-mute'}"
							>
								{t.income || t.spend || t.save ? signed(net) : '·'}
							</td>
							<td class="px-2 text-right font-num">{t.cardPaid ? num(t.cardPaid) : '·'}</td>
							<td class="pl-3">
								<div class="h-1.5 overflow-hidden rounded-full bg-surface-2">
									<div class="h-full rounded-full bg-ink/60" style="width: {(t.spend / trendMax) * 100}%"></div>
								</div>
							</td>
						</tr>
					{/each}
				</tbody>
			</table>
		</div>
		<p class="mt-2 text-[11.5px] text-mute">순증감 = 입금 − 지출 − 저축. 카드대금 결제는 통장에서 카드로 옮긴 돈이라 지출에 다시 넣지 않아요.</p>
	</section>

	<!-- 분류별 월 지출 -->
	<section class="card p-4 sm:p-5" aria-label="분류별 월 지출">
		<header class="flex flex-wrap items-baseline justify-between gap-2">
			<h2 class="card-title">{data.catYear.year}년 분류별 지출</h2>
			<span class="text-[11.5px] text-mute">진할수록 많이 쓴 달이에요</span>
		</header>
		{#if data.catYear.rows.length === 0}
			<p class="py-8 text-center text-[13px] text-mute">이 해에 기록된 지출이 없어요.</p>
		{:else}
			<div class="mt-3 overflow-x-auto">
				<table class="tnum w-full min-w-[860px] border-separate border-spacing-0 text-[12px]">
					<thead>
						<tr class="text-[11px] text-mute">
							<th class="sticky left-0 z-10 bg-surface py-1.5 pr-2 text-left font-semibold">분류</th>
							{#each Array.from({ length: 12 }, (_, i) => i + 1) as mo (mo)}
								<th class="px-1 text-right font-semibold">{mo}월</th>
							{/each}
							<th class="pl-2 text-right font-semibold">합계</th>
						</tr>
					</thead>
					<tbody>
						{#each data.catYear.rows as r (r.name)}
							<tr>
								<td class="sticky left-0 z-10 border-t border-line bg-surface py-1.5 pr-2 font-semibold">
									<span class="inline-flex items-center gap-1.5">
										<span class="h-2 w-2 rounded-full" style="background: {r.color}"></span>
										{r.name}
										{#if r.nature === 'bill'}<span class="pill bg-surface-2 text-mute">공과금</span>{/if}
									</span>
								</td>
								{#each r.months as v, i (i)}
									<td class="border-t border-line px-1 py-1.5 text-right font-num">
										<span
											class="block rounded px-1"
											style="background: color-mix(in srgb, {r.color} {v > 0 ? Math.round((v / catMax) * 38) + 6 : 0}%, transparent)"
										>
											{v ? compact(v) : '·'}
										</span>
									</td>
								{/each}
								<td class="border-t border-line pl-2 text-right font-num font-semibold">{compact(r.total)}</td>
							</tr>
						{/each}
						<tr class="font-semibold">
							<td class="sticky left-0 z-10 border-t border-line-strong bg-surface py-1.5 pr-2">합계</td>
							{#each data.catYear.monthTotals as v, i (i)}
								<td class="border-t border-line-strong px-1 py-1.5 text-right font-num">{v ? compact(v) : '·'}</td>
							{/each}
							<td class="border-t border-line-strong pl-2 text-right font-num">
								{compact(data.catYear.monthTotals.reduce((a, b) => a + b, 0))}
							</td>
						</tr>
					</tbody>
				</table>
			</div>
		{/if}
	</section>
</div>
