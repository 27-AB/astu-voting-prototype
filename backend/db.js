import initSqlJs from 'sql.js';
import fs from 'node:fs';
import path from 'node:path';
import bcrypt from 'bcryptjs';

const DB_DIR = path.resolve(process.env.ASTU_DB_DIR || path.join(process.cwd(), 'data'));
const DB_FILE = path.join(DB_DIR, 'astu_voting.sqlite');

let dbInstance = null;

// Demo accounts: IDs match docs/api.md. Password for all students: demo123
export const DEMO_ACCOUNTS = [
  { ugr_id: 'UGR/0001/15', name: 'Eyerusalem Melaku', cgpa: 3.88, department: 'Software Engineering', cafeteria_active: true, expected_status: 'Eligible' },
  { ugr_id: 'UGR/0002/15', name: 'Dawit Tadesse', cgpa: 2.45, department: 'Civil Engineering', cafeteria_active: true, expected_status: 'Rejected (CGPA is below 3.0)' },
  { ugr_id: 'UGR/0003/15', name: 'Natnael Getachew', cgpa: 3.82, department: 'Mechanical Engineering', cafeteria_active: false, expected_status: 'Rejected (No active cafeteria access)' },
  { ugr_id: 'UGR/0004/15', name: 'Chala Bekele', cgpa: 2.15, department: 'Chemical Engineering', cafeteria_active: false, expected_status: 'Rejected (Both reasons)' },
  { ugr_id: 'UGR/0005/15', name: 'Bethlehem Alemu', cgpa: 3.0, department: 'Electrical & Computer Engineering', cafeteria_active: true, expected_status: 'Rejected (CGPA exactly 3.0)' },
  { ugr_id: 'UGR/0006/15', name: 'Demo Male Applicant', cgpa: 3.55, department: 'Software Engineering', cafeteria_active: true, expected_status: 'Eligible' },
  { ugr_id: 'UGR/0007/15', name: 'Demo Female Applicant', cgpa: 3.42, department: 'Software Engineering', cafeteria_active: true, expected_status: 'Eligible' }
];

export async function getDb() {
  if (dbInstance) return dbInstance;
  const SQL = await initSqlJs();

  if (!fs.existsSync(DB_DIR)) {
    fs.mkdirSync(DB_DIR, { recursive: true });
  }

  let db;
  if (fs.existsSync(DB_FILE)) {
    try {
      db = new SQL.Database(fs.readFileSync(DB_FILE));
    } catch {
      db = new SQL.Database();
    }
  } else {
    db = new SQL.Database();
  }

  dbInstance = db;
  initializeTables(db);
  seedIfEmpty(db);
  seedElectionDemoRecords(db);
  saveDb(db);
  return db;
}

export function saveDb(db) {
  const target = db || dbInstance;
  if (!target) return;
  try {
    fs.writeFileSync(DB_FILE, Buffer.from(target.export()));
  } catch (err) {
    console.error('Error saving SQLite database:', err);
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

    CREATE TABLE IF NOT EXISTS voter_registry (
      ugr_id TEXT PRIMARY KEY,
      has_received_token INTEGER NOT NULL DEFAULT 0,
      FOREIGN KEY (ugr_id) REFERENCES registrar_students(ugr_id)
    );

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
      department TEXT,
      photo_url TEXT
    );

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

    CREATE TABLE IF NOT EXISTS election_student_records (
      student_id TEXT PRIMARY KEY,
      gender TEXT NOT NULL CHECK (gender IN ('M', 'F')),
      section_id TEXT NOT NULL,
      attendance_pct REAL NOT NULL CHECK (attendance_pct >= 0 AND attendance_pct <= 100),
      has_zero_disciplinary_flags INTEGER NOT NULL CHECK (has_zero_disciplinary_flags IN (0, 1)),
      library_checkins INTEGER NOT NULL CHECK (library_checkins >= 0),
      campus_event_checkins INTEGER NOT NULL CHECK (campus_event_checkins >= 0),
      FOREIGN KEY (student_id) REFERENCES registrar_students(ugr_id)
    );

    CREATE TABLE IF NOT EXISTS election_registrations (
      anonymous_id TEXT PRIMARY KEY,
      section_id TEXT NOT NULL,
      gender TEXT NOT NULL CHECK (gender IN ('M', 'F')),
      attendance_pct REAL NOT NULL,
      correct_answers INTEGER NOT NULL,
      completion_time_ms REAL NOT NULL,
      registered_at TEXT NOT NULL,
      total_score REAL NOT NULL
    );

    CREATE TABLE IF NOT EXISTS election_registration_identity (
      anonymous_id TEXT PRIMARY KEY,
      student_id TEXT NOT NULL UNIQUE,
      full_name TEXT NOT NULL,
      FOREIGN KEY (anonymous_id) REFERENCES election_registrations(anonymous_id),
      FOREIGN KEY (student_id) REFERENCES registrar_students(ugr_id)
    );

    CREATE TABLE IF NOT EXISTS election_assessment_attempts (
      student_id TEXT PRIMARY KEY,
      assessment_id TEXT NOT NULL UNIQUE,
      section_id TEXT NOT NULL,
      started_at INTEGER NOT NULL,
      questions_json TEXT NOT NULL DEFAULT '[]',
      answer_key_json TEXT NOT NULL DEFAULT '{}',
      completed_at INTEGER,
      FOREIGN KEY (student_id) REFERENCES registrar_students(ugr_id)
    );

    CREATE TABLE IF NOT EXISTS election_section_selections (
      section_id TEXT PRIMARY KEY,
      male_anonymous_id TEXT,
      female_anonymous_id TEXT,
      total_male_registered INTEGER NOT NULL,
      total_female_registered INTEGER NOT NULL,
      finalized_at TEXT NOT NULL,
      FOREIGN KEY (male_anonymous_id) REFERENCES election_registrations(anonymous_id),
      FOREIGN KEY (female_anonymous_id) REFERENCES election_registrations(anonymous_id)
    );
  `);

  const assessmentColumns = new Set(
    db.exec('PRAGMA table_info(election_assessment_attempts)')[0].values.map((row) => row[1])
  );
  if (!assessmentColumns.has('questions_json')) {
    db.run("ALTER TABLE election_assessment_attempts ADD COLUMN questions_json TEXT NOT NULL DEFAULT '[]'");
  }
  if (!assessmentColumns.has('answer_key_json')) {
    db.run("ALTER TABLE election_assessment_attempts ADD COLUMN answer_key_json TEXT NOT NULL DEFAULT '{}'");
  }
}

function seedIfEmpty(db) {
  const count = Number(db.exec('SELECT COUNT(*) FROM registrar_students')[0].values[0][0]);
  if (count > 0) return;

  const studentHash = bcrypt.hashSync('demo123', 10);
  for (const a of DEMO_ACCOUNTS) {
    db.run(
      'INSERT INTO registrar_students (ugr_id, name, cgpa, department, password_hash) VALUES (?,?,?,?,?)',
      [a.ugr_id, a.name, a.cgpa, a.department, studentHash]
    );
    db.run('INSERT INTO cafeteria_records (ugr_id, is_active) VALUES (?,?)', [a.ugr_id, a.cafeteria_active ? 1 : 0]);
    db.run('INSERT INTO voter_registry (ugr_id, has_received_token) VALUES (?,0)', [a.ugr_id]);
  }

  db.run('INSERT INTO admin_users (username, password_hash, role) VALUES (?,?,?)', [
    'admin',
    bcrypt.hashSync('admin123', 10),
    'electoral_board'
  ]);

  const cands = [
    ['Abel Tesfaye', 'President', '4th year, Computer Science.', 'Better dorm internet and study spaces.'],
    ['Hana Bekele', 'President', '4th year, Electrical Eng.', 'Open student budget and cafeteria feedback.'],
    ['Samuel Girma', 'Vice President', '3rd year, Civil Eng.', 'Faster clearance and clubs support.'],
    ['Marta Alemu', 'Vice President', '3rd year, Software Eng.', 'Mentorship program for first years.']
  ];
  for (const c of cands) {
    db.run('INSERT INTO candidates (name, position, bio, manifesto) VALUES (?,?,?,?)', c);
  }

  db.run('INSERT INTO announcements (title, body, date) VALUES (?,?,?)', [
    'Election date',
    'Voting opens on 10 October.',
    '2026-09-28'
  ]);
}

function seedElectionDemoRecords(db) {
  for (const account of DEMO_ACCOUNTS.filter((demo) => demo.ugr_id >= 'UGR/0006/15')) {
    if (db.exec('SELECT 1 FROM registrar_students WHERE ugr_id = ?', [account.ugr_id]).length) continue;
    db.run(
      'INSERT INTO registrar_students (ugr_id, name, cgpa, department, password_hash) VALUES (?,?,?,?,?)',
      [account.ugr_id, account.name, account.cgpa, account.department, bcrypt.hashSync('demo123', 10)]
    );
    db.run(
      'INSERT INTO cafeteria_records (ugr_id, is_active) VALUES (?,?)',
      [account.ugr_id, account.cafeteria_active ? 1 : 0]
    );
    db.run('INSERT INTO voter_registry (ugr_id, has_received_token) VALUES (?,0)', [account.ugr_id]);
  }

  const profiles = [
    ['UGR/0001/15', 'F', 'SE-2A', 96.45, 1, 8, 6],
    ['UGR/0002/15', 'M', 'SE-2A', 89.2, 1, 5, 3],
    ['UGR/0003/15', 'M', 'SE-2A', 92.4, 1, 7, 5],
    ['UGR/0004/15', 'M', 'SE-2A', 80.1, 1, 2, 1],
    ['UGR/0005/15', 'M', 'SE-2A', 94.8, 1, 9, 8],
    ['UGR/0006/15', 'M', 'SE-2A', 93.75, 1, 6, 7],
    ['UGR/0007/15', 'F', 'SE-2A', 95.12, 1, 7, 9]
  ];
  for (const profile of profiles) {
    db.run(`
      INSERT OR IGNORE INTO election_student_records (
        student_id, gender, section_id, attendance_pct,
        has_zero_disciplinary_flags, library_checkins, campus_event_checkins
      ) VALUES (?, ?, ?, ?, ?, ?, ?)
    `, profile);
  }
}

export function executeQuery(sql, params = []) {
  if (!dbInstance) throw new Error('Database not initialized');
  const stmt = dbInstance.prepare(sql);
  if (params && params.length > 0) stmt.bind(params);
  const results = [];
  while (stmt.step()) {
    results.push(stmt.getAsObject());
  }
  stmt.free();
  return results;
}

export function executeQueryOne(sql, params = []) {
  const rows = executeQuery(sql, params);
  return rows.length > 0 ? rows[0] : null;
}

export function executeRun(sql, params = []) {
  if (!dbInstance) throw new Error('Database not initialized');
  dbInstance.run(sql, params);
  const changes = dbInstance.getRowsModified();
  saveDb(dbInstance);
  return { changes };
}

export function performRollover() {
  if (!dbInstance) throw new Error('Database not initialized');
  const voteCount = executeQueryOne('SELECT COUNT(*) as count FROM votes')?.count || 0;
  const tokenCount = executeQueryOne('SELECT COUNT(*) as count FROM tokens')?.count || 0;
  const registryCount = executeQueryOne('SELECT COUNT(*) as count FROM voter_registry WHERE has_received_token = 1')?.count || 0;

  dbInstance.run('DELETE FROM votes');
  dbInstance.run('DELETE FROM tokens');
  dbInstance.run('UPDATE voter_registry SET has_received_token = 0');
  saveDb(dbInstance);

  return { resetVotesCount: voteCount, resetTokensCount: tokenCount, resetRegistryCount: registryCount };
}