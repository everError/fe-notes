// 백업으로 되돌리기 — 개발 서버를 끈 뒤에 실행한다.
//   npm run restore                         — 백업 목록 보기
//   npm run restore -- ledger-2026-12-02.db  — 그 백업으로 되돌리기
// 되돌리기 전에 지금 데이터를 'before-restore' 이름으로 먼저 백업해 두므로 잘못 골라도 다시 돌아갈 수 있다.
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { backupDatabase, backupDir, databasePath, listBackups } from '../src/lib/server/backup.js';

const arg = process.argv[2];
const list = listBackups();
const rel = (f) => f.replace(process.cwd(), '.');

if (!arg) {
	console.log(`[복원] ${rel(backupDir())} 의 백업 (최근 것부터)`);
	for (const b of list) console.log(`  ${b.name}  ${(b.size / 1024).toFixed(0)}KB  ${new Date(b.createdAt).toLocaleString('ko-KR')}`);
	if (!list.length) console.log('  (백업이 없어요)');
	console.log('\n되돌리려면: npm run restore -- <파일 이름>');
	process.exit(0);
}

const src = list.find((b) => b.name === arg || b.file === path.resolve(arg))?.file ?? (fs.existsSync(arg) ? path.resolve(arg) : null);
if (!src) {
	console.error(`[복원] 백업을 찾지 못했어요: ${arg}`);
	process.exit(1);
}

// 백업 파일이 가계부 DB 인지 확인
const probe = new DatabaseSync(src, { readOnly: true });
const ok = probe.prepare("SELECT COUNT(*) AS n FROM sqlite_master WHERE type = 'table' AND name = 'entries'").get().n === 1;
const entries = ok ? probe.prepare('SELECT COUNT(*) AS n FROM entries').get().n : 0;
probe.close();
if (!ok) {
	console.error('[복원] 가계부 데이터 파일이 아니에요.');
	process.exit(1);
}

// 서버가 DB 를 쓰고 있으면 멈춘다
const target = databasePath();
if (fs.existsSync(target)) {
	const lock = new DatabaseSync(target);
	try {
		lock.exec('PRAGMA busy_timeout = 0; BEGIN EXCLUSIVE; ROLLBACK;');
	} catch {
		console.error('[복원] 개발 서버가 데이터를 쓰고 있어요. 서버(npm run dev)를 끈 뒤 다시 실행해 주세요.');
		process.exit(1);
	} finally {
		lock.close();
	}
	const before = backupDatabase({ label: 'before-restore', keep: Number.MAX_SAFE_INTEGER });
	if (before.file) console.log(`[복원] 지금 데이터를 먼저 백업했어요 → ${rel(before.file)}`);
}

for (const ext of ['-wal', '-shm']) fs.rmSync(target + ext, { force: true });
fs.copyFileSync(src, target);
console.log(`[복원] ${path.basename(src)} 로 되돌렸어요 (내역 ${entries}건). 이제 npm run dev 로 켜면 돼요.`);
