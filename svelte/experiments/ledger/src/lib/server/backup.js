// 가계부 DB 백업 — `npm run dev` 직전(predev)과 설정 화면의 '지금 백업'이 함께 쓴다.
// 순수 JS(타입은 JSDoc)로 두어 빌드 없이 `node scripts/backup.mjs` 에서도 바로 불러올 수 있다.
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

/** 보관 개수 — 하루 한 번 만드는 일일 백업은 LEDGER_BACKUP_KEEP(기본 14), '지금 백업'처럼 이름이 붙은 백업은 따로 10개 */
export const DEFAULT_KEEP = 14;
export const MANUAL_KEEP = 10;

const NAME_RE = /^ledger-(\d{4}-\d{2}-\d{2})(-[\w-]+)?\.db$/;

/** 가계부 DB 경로 — db.ts 와 같은 규칙 */
export function databasePath() {
	return process.env.LEDGER_DB ?? path.join(process.cwd(), 'data', 'ledger.db');
}

/** 백업 폴더 — DB 파일 옆 backups/daily (기본 data/backups/daily, data/ 는 깃에 올라가지 않는다) */
export function backupDir() {
	return path.join(path.dirname(databasePath()), 'backups', 'daily');
}

/** @param {Date} [d] */
function dayStamp(d = new Date()) {
	const p = (/** @type {number} */ n) => String(n).padStart(2, '0');
	return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** 보관 개수 */
export function keepCount() {
	const n = Number(process.env.LEDGER_BACKUP_KEEP);
	return Number.isInteger(n) && n > 0 ? n : DEFAULT_KEEP;
}

/**
 * 백업 목록(최근 것부터)
 * @param {string} [dir]
 * @returns {{ name: string; file: string; day: string; label: string; size: number; createdAt: string }[]}
 */
export function listBackups(dir = backupDir()) {
	if (!fs.existsSync(dir)) return [];
	return fs
		.readdirSync(dir)
		.filter((name) => NAME_RE.test(name))
		.map((name) => {
			const file = path.join(dir, name);
			const st = fs.statSync(file);
			return {
				name,
				file,
				day: /** @type {RegExpMatchArray} */ (name.match(NAME_RE))[1],
				label: /** @type {RegExpMatchArray} */ (name.match(NAME_RE))[2]?.slice(1) ?? '',
				size: st.size,
				createdAt: st.mtime.toISOString()
			};
		})
		.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

/**
 * 오래된 백업을 지운다 — 일일 백업은 keep 개, 이름이 붙은 백업은 MANUAL_KEEP 개. 지운 파일 이름을 돌려준다
 * ('before-restore' 처럼 되돌리기 직전에 만든 백업은 지우지 않는다)
 * @param {string} dir
 * @param {number} keep
 */
function prune(dir, keep) {
	const all = listBackups(dir);
	const old = [
		...all.filter((b) => !b.label).slice(keep),
		...all.filter((b) => b.label && !b.label.startsWith('before-restore')).slice(MANUAL_KEEP)
	];
	for (const b of old) fs.rmSync(b.file, { force: true });
	return old.map((b) => b.name);
}

/**
 * DB 를 통째로 복사해 둔다. 서버가 켜져 있어도 안전하게 복사되도록 SQLite 의 VACUUM INTO 를 쓴다.
 * 기본은 하루 한 번 — 오늘 날짜 백업이 이미 있으면 건너뛴다. label 을 주면 그 이름으로 하나 더 만든다.
 * @param {{ label?: string; keep?: number; dir?: string }} [opts]
 * @returns {{ status: 'created' | 'exists' | 'no-db'; file?: string; entries?: number; removed: string[] }}
 */
export function backupDatabase(opts = {}) {
	const { label, keep = keepCount(), dir = backupDir() } = opts;
	const src = databasePath();
	if (!fs.existsSync(src)) return { status: 'no-db', removed: [] };
	fs.mkdirSync(dir, { recursive: true });

	const safeLabel = label ? label.replace(/[^\w-]/g, '') : '';
	const name = `ledger-${dayStamp()}${safeLabel ? `-${safeLabel}` : ''}.db`;
	const target = path.join(dir, name);
	if (fs.existsSync(target)) return { status: 'exists', file: target, removed: prune(dir, keep) };

	const tmp = `${target}.tmp`;
	fs.rmSync(tmp, { force: true });
	const db = new DatabaseSync(src);
	try {
		db.exec(`VACUUM INTO '${tmp.replace(/'/g, "''")}'`);
	} finally {
		db.close();
	}
	// 복사본이 제대로 열리는지 확인한 뒤에 이름을 붙인다
	const check = new DatabaseSync(tmp, { readOnly: true });
	let entries = 0;
	try {
		const row = /** @type {{ n: number } | undefined} */ (
			check.prepare("SELECT COUNT(*) AS n FROM sqlite_master WHERE type = 'table' AND name = 'entries'").get()
		);
		if (row?.n) entries = /** @type {{ n: number }} */ (check.prepare('SELECT COUNT(*) AS n FROM entries').get()).n;
	} finally {
		check.close();
	}
	fs.renameSync(tmp, target);
	return { status: 'created', file: target, entries, removed: prune(dir, keep) };
}
