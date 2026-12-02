// npm run dev 직전(predev)에 하루 한 번 가계부 DB 를 백업한다.
//   npm run backup          — 지금 바로 하나 더 백업(이름에 시각이 붙는다)
// 백업이 실패해도 개발 서버는 그대로 뜨도록 오류는 경고만 남긴다.
import { backupDatabase, backupDir, keepCount, listBackups } from '../src/lib/server/backup.js';

const now = process.argv.includes('--now');
const pad = (n) => String(n).padStart(2, '0');
const d = new Date();

try {
	const r = backupDatabase(now ? { label: `${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}` } : {});
	const rel = (f) => f.replace(process.cwd(), '.');
	if (r.status === 'no-db') console.log('[백업] 아직 가계부 데이터가 없어 건너뛰었어요.');
	else if (r.status === 'exists') console.log(`[백업] 오늘 백업이 이미 있어요 → ${rel(r.file)}`);
	else console.log(`[백업] 저장했어요 → ${rel(r.file)} (내역 ${r.entries}건)`);
	if (r.removed.length) console.log(`[백업] 오래된 백업 ${r.removed.length}개를 정리했어요: ${r.removed.join(', ')}`);
	console.log(`[백업] ${rel(backupDir())} 에 최근 ${keepCount()}개까지 보관 · 지금 ${listBackups().length}개`);
} catch (err) {
	console.warn('[백업] 백업하지 못했어요(개발 서버는 그대로 켭니다):', err instanceof Error ? err.message : err);
}
