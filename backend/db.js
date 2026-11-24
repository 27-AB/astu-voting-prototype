import initSqlJs from 'sql.js';
import fs from 'node:fs';
import path from 'node:path';
import bcrypt from 'bcryptjs';

const DB_DIR = path.resolve(process.cwd(), process.env.DB_DIR || 'data');
const DB_FILE = path.join(DB_DIR, 'astu_voting.sqlite');

let dbInstance = null;
let txDepth = 0;
let databaseHealthy = true;

// Password for every student/judge/candidate account: demo123
export const DEMO_ACCOUNTS = [
    { ugr_id: 'UGR/0001/15', name: 'Eyerusalem Melaku', cgpa: 3.88, department: 'Software Engineering', cafeteria_active: true, expected_status: 'Eligible' },
    { ugr_id: 'UGR/0002/15', name: 'Dawit Tadesse', cgpa: 2.45, department: 'Civil Engineering', cafeteria_active: true, expected_status: 'Rejected (CGPA is below 3.0)' },
    { ugr_id: 'UGR/0003/15', name: 'Natnael Getachew', cgpa: 3.82, department: 'Mechanical Engineering', cafeteria_active: false, expected_status: 'Rejected (No active cafeteria access)' },
    { ugr_id: 'UGR/0004/15', name: 'Chala Bekele', cgpa: 2.15, department: 'Chemical Engineering', cafeteria_active: false, expected_status: 'Rejected (Both reasons)' },
    { ugr_id: 'UGR/0005/15', name: 'Bethlehem Alemu', cgpa: 3.0, department: 'Electrical & Computer Engineering', cafeteria_active: true, expected_status: 'Rejected (CGPA exactly 3.0)' },
    { ugr_id: 'UGR/0006/15', name: 'Selam Haile', cgpa: 3.45, department: 'Architecture', cafeteria_active: true, expected_status: 'Eligible' },
    { ugr_id: 'UGR/0007/15', name: 'Yonas Abebe', cgpa: 3.2, department: 'Applied Biology', cafeteria_active: true, expected_status: 'Eligible' },
    { ugr_id: 'UGR/0008/15', name: 'Liya Mekonnen', cgpa: 3.7, department: 'Software Engineering', cafeteria_active: true, expected_status: 'Eligible' }
];

// Judges and candidate students (also password demo123)
const EXTRA_ACCOUNTS = [
    { ugr_id: 'UGR/0101/15', name: 'Dr. Almaz Worku', cgpa: 4.0, department: 'Judge', cafeteria_active: true },
    { ugr_id: 'UGR/0102/15', name: 'Dr. Kebede Lemma', cgpa: 4.0, department: 'Judge', cafeteria_active: true },
    { ugr_id: 'UGR/0201/15', name: 'Abel Tesfaye', cgpa: 3.7, department: 'Computer Science', cafeteria_active: true },
    { ugr_id: 'UGR/0202/15', name: 'Hana Bekele', cgpa: 3.6, department: 'Electrical Engineering', cafeteria_active: true },
    { ugr_id: 'UGR/0203/15', name: 'Samuel Girma', cgpa: 3.5, department: 'Civil Engineering', cafeteria_active: true },
    { ugr_id: 'UGR/0204/15', name: 'Marta Alemu', cgpa: 3.8, department: 'Software Engineering', cafeteria_active: true },
    { ugr_id: 'UGR/0205/15', name: 'Ruth Desta', cgpa: 3.4, department: 'Architecture', cafeteria_active: true },
    { ugr_id: 'UGR/0206/15', name: 'Biniam Tadesse', cgpa: 3.3, department: 'Mechanical Engineering', cafeteria_active: true }
];

export async function getDb() {
    if (dbInstance) return dbInstance;
    const SQL = await initSqlJs();
    if (!fs.existsSync(DB_DIR)) fs.mkdirSync(DB_DIR, { recursive: true });

    let db;
    if (fs.existsSync(DB_FILE)) {
        try { db = new SQL.Database(fs.readFileSync(DB_FILE)); }
        catch (err) {
            throw new Error('Existing database could not be loaded. Startup stopped.', { cause: err });
        }

    } else {
        db = new SQL.Database();
    }
    const result = db.exec('PRAGMA quick_check');
    if (result[0].values[0][0] !== 'ok') {
        throw new Error('Database integrity check failed. Startup stopped.');
    }
    initializeTables(db);
    seedIfEmpty(db);
    saveDb(db);
    dbInstance = db;
    return db;
}

export function saveDb(db) {
    const target = db || dbInstance;
    if (!target) return;
    try {
        fs.writeFileSync(DB_FILE, Buffer.from(target.export()));
    } catch (err) {
        console.error('Error saving SQLite database:', err);
        throw err;
    }
}

function initializeTables(db) {
    db.run(`
    CREATE TABLE IF NOT EXISTS registrar_students (
      ugr_id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      cgpa REAL NOT NULL,
      department TEXT NOT NULL,
      password_hash TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS cafeteria_records (
      ugr_id TEXT PRIMARY KEY,
      is_active INTEGER NOT NULL DEFAULT 0,
      FOREIGN KEY (ugr_id) REFERENCES registrar_students(ugr_id)
    );
    -- registered: 1 = signed up before the deadline
    -- token_status: 0 none, 1 queued for email, 2 delivered
    CREATE TABLE IF NOT EXISTS voter_registry (
      ugr_id TEXT PRIMARY KEY,
      registered INTEGER NOT NULL DEFAULT 0,
      token_status INTEGER NOT NULL DEFAULT 0,
      FOREIGN KEY (ugr_id) REFERENCES registrar_students(ugr_id)
    );
    -- Temporary retry queue. Rows are DELETED after successful delivery.
    CREATE TABLE IF NOT EXISTS mail_queue (
      ugr_id TEXT PRIMARY KEY,
      token_hash TEXT NOT NULL,
      enc_token TEXT NOT NULL,
      attempts INTEGER NOT NULL DEFAULT 0
    );
    -- Anonymous: no student reference
    CREATE TABLE IF NOT EXISTS tokens (
      token_hash TEXT PRIMARY KEY,
      is_used INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS candidates (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      position TEXT NOT NULL,
      bio TEXT NOT NULL,
      manifesto TEXT NOT NULL,
      student_ugr_id TEXT UNIQUE,
      department TEXT,
      photo_url TEXT
    );
    CREATE TABLE IF NOT EXISTS judge_scores (
      judge_ugr_id TEXT NOT NULL,
      candidate_id INTEGER NOT NULL,
      score INTEGER NOT NULL,
      PRIMARY KEY (judge_ugr_id, candidate_id),
      FOREIGN KEY (candidate_id) REFERENCES candidates(id)
    );
    -- Anonymous: no identity, no token, no timestamp
    CREATE TABLE IF NOT EXISTS votes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      candidate_id INTEGER NOT NULL,
      FOREIGN KEY (candidate_id) REFERENCES candidates(id)
    );
    CREATE TABLE IF NOT EXISTS announcements (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      body TEXT NOT NULL,
      date TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS admin_users (
      username TEXT PRIMARY KEY,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'electoral_board'
    );
  `);
}

function seedIfEmpty(db) {
    const count = Number(db.exec('SELECT COUNT(*) FROM registrar_students')[0].values[0][0]);
    if (count > 0) return;

    const hash = bcrypt.hashSync('demo123', 10);
    for (const a of [...DEMO_ACCOUNTS, ...EXTRA_ACCOUNTS]) {
        db.run('INSERT INTO registrar_students (ugr_id, name, cgpa, department, password_hash) VALUES (?,?,?,?,?)',
            [a.ugr_id, a.name, a.cgpa, a.department, hash]);
        db.run('INSERT INTO cafeteria_records (ugr_id, is_active) VALUES (?,?)', [a.ugr_id, a.cafeteria_active ? 1 : 0]);
        db.run('INSERT INTO voter_registry (ugr_id, registered, token_status) VALUES (?,0,0)', [a.ugr_id]);
    }

    db.run('INSERT INTO admin_users (username, password_hash, role) VALUES (?,?,?)',
        ['admin', bcrypt.hashSync('admin123', 10), 'electoral_board']);

    const cands = [
        ['Abel Tesfaye', 'President', '4th year, Computer Science.', 'Better dorm internet and study spaces.', 'UGR/0201/15'],
        ['Hana Bekele', 'President', '4th year, Electrical Eng.', 'Open student budget and cafeteria feedback.', 'UGR/0202/15'],
        ['Samuel Girma', 'Vice President', '3rd year, Civil Eng.', 'Faster clearance and clubs support.', 'UGR/0203/15'],
        ['Marta Alemu', 'Vice President', '3rd year, Software Eng.', 'Mentorship program for first years.', 'UGR/0204/15'],
        ['Ruth Desta', 'Secretary', '3rd year, Architecture.', 'Publish every meeting minute within 48 hours.', 'UGR/0205/15'],
        ['Biniam Tadesse', 'Secretary', '4th year, Mechanical Eng.', 'A public request tracker for student complaints.', 'UGR/0206/15']
    ];
    for (const c of cands) {
        db.run('INSERT INTO candidates (name, position, bio, manifesto, student_ugr_id) VALUES (?,?,?,?,?)', c);
    }

    db.run('INSERT INTO announcements (title, body, date) VALUES (?,?,?)',
        ['Election date', 'Voting opens on 1 November. Register before the deadline to receive your token by email.', '2026-10-10']);
}

export function executeQuery(sql, params = []) {
    if (!dbInstance) throw new Error('Database not initialized');
    const stmt = dbInstance.prepare(sql);
    if (params && params.length > 0) stmt.bind(params);
    const results = [];
    while (stmt.step()) results.push(stmt.getAsObject());
    stmt.free();
    return results;
}

export function executeQueryOne(sql, params = []) {
    const rows = executeQuery(sql, params);
    return rows.length > 0 ? rows[0] : null;
}

export function executeRun(sql, params = []) {
    if (!dbInstance) throw new Error('Database not initialized');
    if (!databaseHealthy) throw new Error('Database is temporarily unavailable');
    dbInstance.run(sql, params);
    const changes = dbInstance.getRowsModified();
    if (txDepth === 0) {
        try {
            saveDb(dbInstance);
        } catch (err) {
            databaseHealthy = false;
            throw err;
        }
        return { changes };
    }
}

// All-or-nothing group of writes. Saves to disk once, after COMMIT.
export function runTransaction(fn) {
    if (!dbInstance) throw new Error('Database not initialized');
    if (!databaseHealthy) throw new Error('Database is temporarily unavailable');
    dbInstance.run('BEGIN');
    txDepth++;

    let result;
    try {
        result = fn();
        dbInstance.run('COMMIT');

    } catch (err) {
        txDepth--;
        try { dbInstance.run('ROLLBACK'); } catch { /* ignore */ }
        throw err;
    }
    txDepth--;
    try {
        saveDb(dbInstance);
    }
    catch (err) {
        databaseHealthy = false;
        throw err;
    }
    return result;
}

export function performRollover() {
    const n = (sql) => executeQueryOne(sql)?.count || 0;
    const resetVotesCount = n('SELECT COUNT(*) as count FROM votes');
    const resetTokensCount = n('SELECT COUNT(*) as count FROM tokens');
    const resetRegistryCount = n('SELECT COUNT(*) as count FROM voter_registry WHERE registered = 1');
    const resetScoresCount = n('SELECT COUNT(*) as count FROM judge_scores');

    runTransaction(() => {
        dbInstance.run('DELETE FROM votes');
        dbInstance.run('DELETE FROM tokens');
        dbInstance.run('DELETE FROM mail_queue');
        dbInstance.run('DELETE FROM judge_scores');
        dbInstance.run('UPDATE voter_registry SET registered = 0, token_status = 0');
    });
    return { resetVotesCount, resetTokensCount, resetRegistryCount, resetScoresCount };
}
