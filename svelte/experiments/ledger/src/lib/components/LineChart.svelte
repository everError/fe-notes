<script lang="ts">
	import { compact, num } from '#lib/format';

	/**
	 * 달별 선 차트 — 계열 4개까지 선 끝에 이름·값을 바로 붙이고, 마우스를 올리면
	 * 그 달의 모든 계열 값을 보여 준다. 같은 내용을 표로도 볼 수 있다.
	 * 색은 계열의 고정 순서대로(차트 팔레트 검증 통과: 파랑·주황·청록·노랑).
	 */
	let {
		months: allMonths,
		series: allSeries,
		label,
		height = 240,
		highlight = null
	}: {
		months: string[];
		series: { key: string; name: string; values: number[]; color: string }[];
		label: string; // 차트 설명(스크린리더·표 제목)
		height?: number;
		highlight?: string | null; // 강조할 달(YYYY-MM)
	} = $props();

	/** 기록이 시작되기 전 달(모든 계열이 0)은 잘라 낸다 — 최소 3개월은 보여 준다 */
	const start = $derived.by(() => {
		const first = allMonths.findIndex((_, i) => allSeries.some((x) => (x.values[i] ?? 0) !== 0));
		return first < 0 ? Math.max(0, allMonths.length - 3) : Math.min(first, Math.max(0, allMonths.length - 3));
	});
	const months = $derived(allMonths.slice(start));
	const series = $derived(allSeries.map((x) => ({ ...x, values: x.values.slice(start) })));

	let width = $state(640);
	let hover = $state<number | null>(null);
	let showTable = $state(false);

	const PAD = { top: 16, right: 124, bottom: 26, left: 44 };
	const innerW = $derived(Math.max(120, width - PAD.left - PAD.right));
	const innerH = $derived(height - PAD.top - PAD.bottom);

	/** y 눈금 — 깔끔한 단위로 */
	const ticks = $derived.by(() => {
		const max = Math.max(1, ...series.flatMap((s) => s.values));
		const raw = max / 4;
		const mag = 10 ** Math.floor(Math.log10(raw));
		const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((v) => v >= raw) ?? raw;
		const top = Math.ceil(max / step) * step;
		return Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step);
	});
	const yMax = $derived(ticks[ticks.length - 1] || 1);
	const x = (i: number) => PAD.left + (months.length <= 1 ? innerW / 2 : (i / (months.length - 1)) * innerW);
	const y = (v: number) => PAD.top + innerH - (v / yMax) * innerH;
	const path = (values: number[]) => values.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join('');
	const monthText = (m: string) => `${Number(m.slice(5))}월`;

	/** 선 끝 이름표 — 서로 겹치지 않게 위아래로 민다 */
	const endLabels = $derived.by(() => {
		const last = months.length - 1;
		const items = series
			.map((s) => ({ s, y: y(s.values[last] ?? 0) }))
			.sort((a, b) => a.y - b.y);
		const GAP = 28;
		for (let i = 1; i < items.length; i++)
			if (items[i].y - items[i - 1].y < GAP) items[i].y = items[i - 1].y + GAP;
		const overflow = items.length ? items[items.length - 1].y - (PAD.top + innerH) : 0;
		if (overflow > 0) for (const it of items) it.y -= overflow;
		return items;
	});

	function onMove(e: PointerEvent) {
		const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
		const px = ((e.clientX - rect.left) / rect.width) * width;
		const i = Math.round(((px - PAD.left) / innerW) * (months.length - 1));
		hover = Math.max(0, Math.min(months.length - 1, i));
	}
	function onKey(e: KeyboardEvent) {
		if (e.key === 'ArrowLeft') hover = Math.max(0, (hover ?? months.length) - 1);
		else if (e.key === 'ArrowRight') hover = Math.min(months.length - 1, (hover ?? -1) + 1);
		else return;
		e.preventDefault();
	}
	/** 화면 읽기용 — 그 달의 계열별 값 */
	const valueText = (i: number) =>
		`${months[i]?.slice(0, 4)}년 ${monthText(months[i] ?? '')}: ${series.map((s) => `${s.name} ${num(s.values[i] ?? 0)}원`).join(', ')}`;
	const tipLeft = $derived(hover === null ? 0 : Math.min(Math.max(x(hover) / width, 0.12), 0.72) * 100);
</script>

<div class="space-y-2">
	<!-- 범례 -->
	<div class="flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px] text-mute">
		{#each series as s (s.key)}
			<span class="inline-flex items-center gap-1.5">
				<span class="h-[2px] w-4 rounded" style="background: {s.color}"></span>
				{s.name}
			</span>
		{/each}
		<button type="button" class="ml-auto text-[11.5px] font-semibold text-mute underline-offset-2 hover:text-ink hover:underline" onclick={() => (showTable = !showTable)}>
			{showTable ? '차트로 보기' : '표로 보기'}
		</button>
	</div>

	{#if showTable}
		<div class="overflow-x-auto">
			<table class="tnum w-full min-w-[520px] text-[12px]">
				<caption class="sr-only">{label}</caption>
				<thead>
					<tr class="text-[11px] text-mute">
						<th class="py-1 pr-2 text-left font-semibold">월</th>
						{#each series as s (s.key)}<th class="px-2 text-right font-semibold">{s.name}</th>{/each}
					</tr>
				</thead>
				<tbody class="divide-y divide-line">
					{#each months as m, i (m)}
						<tr class={m === highlight ? 'bg-brand-soft/50 font-semibold' : ''}>
							<td class="py-1.5 pr-2">{m.slice(2, 4)}.{m.slice(5)}</td>
							{#each series as s (s.key)}<td class="px-2 text-right font-num">{s.values[i] ? num(s.values[i]) : '·'}</td>{/each}
						</tr>
					{/each}
				</tbody>
			</table>
		</div>
	{:else}
		<div
			class="relative touch-none rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-brand"
			bind:clientWidth={width}
			role="slider"
			aria-roledescription="달별 차트"
			aria-label="{label} — 왼쪽·오른쪽 화살표로 달을 옮겨 값을 볼 수 있어요"
			aria-valuemin={0}
			aria-valuemax={months.length - 1}
			aria-valuenow={hover ?? months.length - 1}
			aria-valuetext={valueText(hover ?? months.length - 1)}
			tabindex="0"
			onpointermove={onMove}
			onpointerleave={() => (hover = null)}
			onkeydown={onKey}
			onblur={() => (hover = null)}
		>
			<svg {width} {height} viewBox="0 0 {width} {height}" aria-hidden="true" class="block">
				<!-- 눈금 -->
				{#each ticks as t (t)}
					<line x1={PAD.left} x2={PAD.left + innerW} y1={y(t)} y2={y(t)} stroke="var(--color-line)" stroke-width="1" />
					<text x={PAD.left - 6} y={y(t)} dy="0.32em" text-anchor="end" class="fill-faint font-num text-[10.5px]">
						{t === 0 ? '0' : compact(t)}
					</text>
				{/each}
				{#each months as m, i (m)}
					{#if months.length <= 12 || i % 2 === 0}
						<text
							x={x(i)}
							y={height - 8}
							text-anchor="middle"
							class="font-num text-[10.5px] {m === highlight ? 'fill-ink font-bold' : 'fill-faint'}"
						>
							{monthText(m)}
						</text>
					{/if}
				{/each}

				<!-- 크로스헤어 -->
				{#if hover !== null}
					<line x1={x(hover)} x2={x(hover)} y1={PAD.top} y2={PAD.top + innerH} stroke="var(--color-ink)" stroke-opacity="0.35" stroke-width="1" />
				{/if}

				<!-- 선 -->
				{#each series as s (s.key)}
					<path d={path(s.values)} fill="none" stroke={s.color} stroke-width="2" stroke-linejoin="round" stroke-linecap="round" />
				{/each}

				<!-- 끝 점과 이름표 -->
				{#each series as s (s.key)}
					{@const last = months.length - 1}
					<circle cx={x(last)} cy={y(s.values[last] ?? 0)} r="4" fill={s.color} stroke="var(--color-surface)" stroke-width="2" />
				{/each}
				{#each endLabels as it (it.s.key)}
					<text x={PAD.left + innerW + 10} y={it.y} dy="-0.15em" class="fill-ink text-[11px] font-semibold">{it.s.name}</text>
					<text x={PAD.left + innerW + 10} y={it.y} dy="1.05em" class="fill-mute font-num text-[11px]">
						{num(it.s.values[months.length - 1] ?? 0)}
					</text>
				{/each}

				<!-- 마우스가 있는 달의 점 -->
				{#if hover !== null}
					{#each series as s (s.key)}
						<circle cx={x(hover)} cy={y(s.values[hover] ?? 0)} r="4" fill={s.color} stroke="var(--color-surface)" stroke-width="2" />
					{/each}
				{/if}
			</svg>

			{#if hover !== null}
				<div
					class="pointer-events-none absolute top-1 z-10 min-w-[150px] -translate-x-1/2 rounded-lg border border-line bg-surface px-3 py-2 shadow-card"
					style="left: {tipLeft}%"
					role="status"
				>
					<p class="mb-1 text-[11px] font-semibold text-mute">{months[hover].slice(0, 4)}년 {monthText(months[hover])}</p>
					{#each series as s (s.key)}
						<p class="tnum flex items-center justify-between gap-3 text-[12px]">
							<span class="flex items-center gap-1.5 text-mute">
								<span class="h-[2px] w-3 rounded" style="background: {s.color}"></span>{s.name}
							</span>
							<b class="font-num">{num(s.values[hover] ?? 0)}원</b>
						</p>
					{/each}
				</div>
			{/if}
		</div>
	{/if}
</div>
