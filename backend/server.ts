import express from 'express';
import type { Request, Response, NextFunction } from 'express';
import cors from 'cors';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import bcrypt from 'bcryptjs';
import {
  getDb,
  executeQuery,
  executeQueryOne,
  executeRun,
  performRollover,
  saveDb
} from './db.js';
import {
  calculateTotalScore,
  createAssessment,
  isStudentEligible,
  scoreAssessmentAnswers,
  selectSectionWinners,
  type AssessmentPackage,
  type Gender,
  type RegistrationSubmission,
  type ScoredRegistrant,
  type StudentRecord as ElectionStudentRecord
} from './election.js';

// ---------- Types ----------
interface StudentRecord {
  ugr_id: string;
  name: string;
  cgpa: number;
  department: string;
  password_hash: string;
}
interface CafeteriaRecord {
  is_active: number;
}
interface CandidateRecord {
  id: number;
  name: string;
  position: string;
  bio: string;
  manifesto: string;
}
interface AnnouncementRecord {
  id: number;
  title: string;
  body: string;
  date: string;
}
interface AdminUserRecord {
  username: string;
  password_hash: string;
  role: string;
}
interface ElectionProfile extends ElectionStudentRecord {
  attendancePct: number;
  hasZeroDisciplinaryFlags: boolean;
  libraryCheckins: number;
  campusEventCheckins: number;
}

const app = express();
const PORT = process.env.PORT ? parseInt(process.env.PORT, 10) : 3000;
const SESSION_TTL_MS = 2 * 60 * 60 * 1000; // 2 hours
const FRONTEND_DIST_DIR = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../frontend/dist'
);

app.use(cors());
app.use(express.json());

// ---------- In-memory sessions ----------
const studentSessions = new Map<string, { ugr_id: string; createdAt: number }>();
const adminSessions = new Map<string, { username: string; role: string; createdAt: number }>();

// ---------- Rate limiter ----------
interface RateLimitBucket {
  count: number;
  resetAt: number;
}
const rateLimitMap = new Map<string, RateLimitBucket>();

function rateLimiter(limit = 15, windowMs = 60 * 1000) {
  return (req: Request, res: Response, next: NextFunction) => {
    const key = `${req.ip || 'anon'}_${req.path}`;
    const now = Date.now();
    let bucket = rateLimitMap.get(key);

    if (!bucket || now > bucket.resetAt) {
      bucket = { count: 0, resetAt: now + windowMs };
    }
    bucket.count += 1;
    rateLimitMap.set(key, bucket);

    if (bucket.count > limit) {
      res.status(429).json({ error: 'Too many requests. Please wait a minute and try again.' });
      return;
    }
    next();
  };
}

// ---------- Auth middlewares ----------
function requireStudentAuth(req: Request, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Login required' });
    return;
  }
  const token = authHeader.split(' ')[1];
  const session = studentSessions.get(token);
  if (!session || Date.now() - session.createdAt > SESSION_TTL_MS) {
    studentSessions.delete(token);
    res.status(401).json({ error: 'Session expired. Please log in again.' });
    return;
  }
  (req as any).studentUgrId = session.ugr_id;
  next();
}

function requireAdminAuth(req: Request, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Admin login required' });
    return;
  }
  const token = authHeader.split(' ')[1];
  const session = adminSessions.get(token);
  if (!session || Date.now() - session.createdAt > SESSION_TTL_MS) {
    adminSessions.delete(token);
    res.status(401).json({ error: 'Admin login required' });
    return;
  }
  (req as any).adminUser = session;
  next();
}

function loadElectionProfile(studentId: string): ElectionProfile | null {
  const record = executeQueryOne<{
    studentId: string;
    fullName: string;
    cgpa: number;
    gender: Gender;
    sectionId: string;
    isCafeteriaUser: number | null;
    attendancePct: number;
    hasZeroDisciplinaryFlags: number;
    libraryCheckins: number;
    campusEventCheckins: number;
  }>(`
    SELECT
      s.ugr_id AS studentId,
      s.name AS fullName,
      s.cgpa AS cgpa,
      e.gender AS gender,
      e.section_id AS sectionId,
      c.is_active AS isCafeteriaUser,
      e.attendance_pct AS attendancePct,
      e.has_zero_disciplinary_flags AS hasZeroDisciplinaryFlags,
      e.library_checkins AS libraryCheckins,
      e.campus_event_checkins AS campusEventCheckins
    FROM registrar_students s
    JOIN election_student_records e ON e.student_id = s.ugr_id
    LEFT JOIN cafeteria_records c ON c.ugr_id = s.ugr_id
    WHERE s.ugr_id = ?
  `, [studentId]);
  if (!record) return null;

  return {
    studentId: record.studentId,
    fullName: record.fullName,
    cgpa: record.cgpa,
    gender: record.gender,
    sectionId: record.sectionId,
    isCafeteriaUser: record.isCafeteriaUser === 1,
    attendancePct: record.attendancePct,
    hasZeroDisciplinaryFlags: record.hasZeroDisciplinaryFlags === 1,
    libraryCheckins: record.libraryCheckins,
    campusEventCheckins: record.campusEventCheckins
  };
}

function loadScoredRegistrant(anonymousId: string | null): ScoredRegistrant | null {
  if (!anonymousId) return null;
  return executeQueryOne<ScoredRegistrant>(`
    SELECT
      r.anonymous_id AS anonymousId,
      i.student_id AS studentId,
      i.full_name AS fullName,
      r.section_id AS sectionId,
      r.gender AS gender,
      r.attendance_pct AS attendancePct,
      r.correct_answers AS correctAnswers,
      r.completion_time_ms AS completionTimeMs,
      r.registered_at AS registeredAt,
      r.total_score AS totalScore
    FROM election_registrations r
    JOIN election_registration_identity i ON i.anonymous_id = r.anonymous_id
    WHERE r.anonymous_id = ?
  `, [anonymousId]);
}

function loadFinalizedSelection(sectionId: string) {
  const saved = executeQueryOne<{
    male_anonymous_id: string | null;
    female_anonymous_id: string | null;
    total_male_registered: number;
    total_female_registered: number;
  }>(`
    SELECT male_anonymous_id, female_anonymous_id,
      total_male_registered, total_female_registered
    FROM election_section_selections
    WHERE section_id = ?
  `, [sectionId]);
  if (!saved) return null;

  return {
    maleWinner: loadScoredRegistrant(saved.male_anonymous_id),
    femaleWinner: loadScoredRegistrant(saved.female_anonymous_id),
    totalMaleRegistered: saved.total_male_registered,
    totalFemaleRegistered: saved.total_female_registered
  };
}

// GET /api/election/status
app.get('/api/election/status', requireStudentAuth, (req: Request, res: Response) => {
  const studentId = (req as any).studentUgrId as string;
  const profile = loadElectionProfile(studentId);
  if (!profile) {
    res.status(404).json({ error: 'Required registrar and student-services records were not found' });
    return;
  }
  if (!isStudentEligible(profile)) {
    res.status(403).json({ error: 'You are not eligible to register for this selection' });
    return;
  }

  const registration = executeQueryOne(
    'SELECT 1 FROM election_registration_identity WHERE student_id = ?',
    [studentId]
  );
  const finalized = executeQueryOne(
    'SELECT 1 FROM election_section_selections WHERE section_id = ?',
    [profile.sectionId]
  );
  res.json({
    sectionId: profile.sectionId,
    registered: Boolean(registration),
    registrationClosed: Boolean(finalized)
  });
});

// POST /api/election/assessment/start
app.post(
  '/api/election/assessment/start',
  requireStudentAuth,
  rateLimiter(3, 60000),
  async (req: Request, res: Response) => {
    const studentId = (req as any).studentUgrId as string;
    const profile = loadElectionProfile(studentId);
    if (!profile) {
      res.status(404).json({ error: 'Required registrar and student-services records were not found' });
      return;
    }
    if (!isStudentEligible(profile)) {
      res.status(403).json({ error: 'You are not eligible to register for this selection' });
      return;
    }
    if (executeQueryOne('SELECT 1 FROM election_section_selections WHERE section_id = ?', [profile.sectionId])) {
      res.status(409).json({ error: 'Registration for this section is closed' });
      return;
    }
    if (executeQueryOne('SELECT 1 FROM election_registration_identity WHERE student_id = ?', [studentId])) {
      res.status(409).json({ error: 'You have already registered' });
      return;
    }

    const priorAttempt = executeQueryOne<{
      assessment_id: string;
      started_at: number;
      completed_at: number | null;
      questions_json: string;
      answer_key_json: string;
    }>(`
      SELECT assessment_id, started_at, completed_at, questions_json, answer_key_json
      FROM election_assessment_attempts WHERE student_id = ?
    `, [studentId]);
    if (priorAttempt?.completed_at) {
      res.status(409).json({ error: 'Your assessment has already been submitted' });
      return;
    }

    const db = await getDb();
    const assessmentId = priorAttempt?.assessment_id ?? crypto.randomBytes(32).toString('hex');
    const startedAt = priorAttempt?.started_at ?? Date.now();
    let assessment: AssessmentPackage;
    try {
      assessment = priorAttempt
        ? {
          questions: JSON.parse(priorAttempt.questions_json),
          answerKey: JSON.parse(priorAttempt.answer_key_json)
        }
        : createAssessment();
    } catch (error) {
      console.error('Unable to load election assessment attempt:', error);
      res.status(500).json({ error: 'Assessment could not be loaded' });
      return;
    }
    if (!priorAttempt) {
      try {
        db.run(`
          INSERT INTO election_assessment_attempts (
            student_id, assessment_id, section_id, started_at, questions_json, answer_key_json
          ) VALUES (?, ?, ?, ?, ?, ?)
        `, [
          studentId,
          assessmentId,
          profile.sectionId,
          startedAt,
          JSON.stringify(assessment.questions),
          JSON.stringify(assessment.answerKey)
        ]);
        saveDb(db);
      } catch (error) {
        console.error('Unable to start election assessment:', error);
        res.status(500).json({ error: 'Assessment could not be started' });
        return;
      }
    }

    res.json({
      assessmentId,
      sectionId: profile.sectionId,
      startedAt,
      maxTimeMs: 5 * 60 * 1000,
      questions: assessment.questions
    });
  }
);

// POST /api/election/register
app.post(
  '/api/election/register',
  requireStudentAuth,
  rateLimiter(5, 60000),
  async (req: Request, res: Response) => {
    const studentId = (req as any).studentUgrId as string;
    const profile = loadElectionProfile(studentId);
    if (!profile) {
      res.status(404).json({ error: 'Required registrar and student-services records were not found' });
      return;
    }
    if (!isStudentEligible(profile)) {
      res.status(403).json({ error: 'You are not eligible to register for this selection' });
      return;
    }
    const { assessmentId, answers } = req.body || {};
    if (typeof assessmentId !== 'string' || !assessmentId) {
      res.status(400).json({ error: 'A valid assessmentId is required' });
      return;
    }

    const attempt = executeQueryOne<{
      started_at: number;
      completed_at: number | null;
      section_id: string;
      questions_json: string;
      answer_key_json: string;
    }>(`
      SELECT started_at, completed_at, section_id, questions_json, answer_key_json
      FROM election_assessment_attempts
      WHERE assessment_id = ? AND student_id = ?
    `, [assessmentId, studentId]);
    if (!attempt) {
      res.status(400).json({ error: 'Assessment attempt not found' });
      return;
    }
    if (attempt.completed_at) {
      res.status(409).json({ error: 'Assessment has already been submitted' });
      return;
    }
    if (attempt.section_id !== profile.sectionId) {
      res.status(409).json({ error: 'Assessment section no longer matches your records' });
      return;
    }

    let correctAnswers: number;
    try {
      correctAnswers = scoreAssessmentAnswers(
        answers,
        JSON.parse(attempt.questions_json),
        JSON.parse(attempt.answer_key_json)
      );
    } catch (error) {
      if (error instanceof RangeError) {
        res.status(400).json({ error: error.message });
        return;
      }
      throw error;
    }
    const completionTimeMs = Math.max(1, Date.now() - attempt.started_at);
    const submission: RegistrationSubmission = {
      sectionId: profile.sectionId,
      attendancePct: profile.attendancePct,
      correctAnswers,
      completionTimeMs,
      hasZeroDisciplinaryFlags: profile.hasZeroDisciplinaryFlags,
      libraryCheckins: profile.libraryCheckins,
      campusEventCheckins: profile.campusEventCheckins
    };
    if (!profile.hasZeroDisciplinaryFlags) {
      res.status(403).json({ error: 'Registration is unavailable due to disciplinary flags' });
      return;
    }
    const totalScore = calculateTotalScore(submission);

    const anonymousId = crypto.randomBytes(32).toString('hex');
    const registeredAt = new Date().toISOString();
    const db = await getDb();
    let transactionOpen = false;
    try {
      db.run('BEGIN IMMEDIATE');
      transactionOpen = true;

      if (executeQueryOne('SELECT 1 FROM election_registration_identity WHERE student_id = ?', [studentId])) {
        db.run('ROLLBACK');
        transactionOpen = false;
        res.status(409).json({ error: 'You have already registered' });
        return;
      }
      if (executeQueryOne('SELECT 1 FROM election_section_selections WHERE section_id = ?', [profile.sectionId])) {
        db.run('ROLLBACK');
        transactionOpen = false;
        res.status(409).json({ error: 'Registration for this section is closed' });
        return;
      }
      const currentAttempt = executeQueryOne<{ completed_at: number | null }>(`
        SELECT completed_at FROM election_assessment_attempts
        WHERE assessment_id = ? AND student_id = ?
      `, [assessmentId, studentId]);
      if (!currentAttempt || currentAttempt.completed_at) {
        db.run('ROLLBACK');
        transactionOpen = false;
        res.status(409).json({ error: 'Assessment has already been submitted' });
        return;
      }

      db.run(`
        INSERT INTO election_registrations (
          anonymous_id, section_id, gender, attendance_pct, correct_answers,
          completion_time_ms, registered_at, total_score
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `, [
        anonymousId,
        profile.sectionId,
        profile.gender,
        submission.attendancePct,
        submission.correctAnswers,
        submission.completionTimeMs,
        registeredAt,
        totalScore
      ]);
      db.run(`
        INSERT INTO election_registration_identity (anonymous_id, student_id, full_name)
        VALUES (?, ?, ?)
      `, [anonymousId, studentId, profile.fullName]);
      db.run(
        'UPDATE election_assessment_attempts SET completed_at = ? WHERE assessment_id = ?',
        [Date.now(), assessmentId]
      );
      db.run('COMMIT');
      transactionOpen = false;
      saveDb(db);
      res.status(201).json({
        anonymousId,
        sectionId: profile.sectionId,
        totalScore
      });
    } catch (error) {
      if (transactionOpen) db.run('ROLLBACK');
      console.error('Election registration failed:', error);
      res.status(500).json({ error: 'Registration could not be completed' });
    }
  }
);

// POST /api/election/sections/:sectionId/finalize
app.post(
  '/api/election/sections/:sectionId/finalize',
  requireAdminAuth,
  async (req: Request, res: Response) => {
    const sectionId = req.params.sectionId.trim();
    if (!sectionId || sectionId.length > 128) {
      res.status(400).json({ error: 'A valid sectionId is required' });
      return;
    }

    const alreadyFinalized = loadFinalizedSelection(sectionId);
    if (alreadyFinalized) {
      res.json(alreadyFinalized);
      return;
    }

    const db = await getDb();
    let transactionOpen = false;
    try {
      db.run('BEGIN IMMEDIATE');
      transactionOpen = true;

      const currentSelection = loadFinalizedSelection(sectionId);
      if (currentSelection) {
        db.run('COMMIT');
        transactionOpen = false;
        res.json(currentSelection);
        return;
      }

      const registrants = executeQuery<ScoredRegistrant>(`
        SELECT
          r.anonymous_id AS anonymousId,
          i.student_id AS studentId,
          i.full_name AS fullName,
          r.section_id AS sectionId,
          r.gender AS gender,
          r.attendance_pct AS attendancePct,
          r.correct_answers AS correctAnswers,
          r.completion_time_ms AS completionTimeMs,
          r.registered_at AS registeredAt,
          r.total_score AS totalScore
        FROM election_registrations r
        JOIN election_registration_identity i ON i.anonymous_id = r.anonymous_id
        WHERE r.section_id = ?
      `, [sectionId]);
      const selection = selectSectionWinners(sectionId, registrants);

      db.run(`
        INSERT INTO election_section_selections (
          section_id, male_anonymous_id, female_anonymous_id,
          total_male_registered, total_female_registered, finalized_at
        ) VALUES (?, ?, ?, ?, ?, ?)
      `, [
        sectionId,
        selection.maleWinner?.anonymousId ?? null,
        selection.femaleWinner?.anonymousId ?? null,
        selection.totalMaleRegistered,
        selection.totalFemaleRegistered,
        new Date().toISOString()
      ]);
      db.run('COMMIT');
      transactionOpen = false;
      saveDb(db);
      res.json(selection);
    } catch (error) {
      if (transactionOpen) db.run('ROLLBACK');
      console.error('Election finalization failed:', error);
      res.status(500).json({ error: 'Section selection could not be finalized' });
    }
  }
);

// ==========================================
// 1. STUDENT ENDPOINTS
// ==========================================

// POST /api/login
app.post('/api/login', rateLimiter(15, 60000), (req: Request, res: Response) => {
  const { ugr_id, password } = req.body || {};
  if (!ugr_id || !password || typeof ugr_id !== 'string' || typeof password !== 'string') {
    res.status(400).json({ error: 'UGR ID and password are required' });
    return;
  }

  const cleanUgrId = ugr_id.trim().toUpperCase();
  const student = executeQueryOne<StudentRecord>(
    'SELECT * FROM registrar_students WHERE UPPER(ugr_id) = ?',
    [cleanUgrId]
  );

  if (!student || !bcrypt.compareSync(password, student.password_hash)) {
    res.status(401).json({ error: 'Invalid ID or password' });
    return;
  }

  const sessionToken = `stu_sess_${crypto.randomBytes(24).toString('hex')}`;
  studentSessions.set(sessionToken, { ugr_id: student.ugr_id, createdAt: Date.now() });

  res.json({ token: sessionToken });
});

// GET /api/eligibility
app.get('/api/eligibility', requireStudentAuth, (req: Request, res: Response) => {
  const ugr_id = (req as any).studentUgrId as string;

  const student = executeQueryOne<StudentRecord>(
    'SELECT ugr_id, cgpa FROM registrar_students WHERE ugr_id = ?',
    [ugr_id]
  );
  if (!student) {
    res.status(404).json({ error: 'Student record not found' });
    return;
  }

  const cafeteria = executeQueryOne<CafeteriaRecord>(
    'SELECT is_active FROM cafeteria_records WHERE ugr_id = ?',
    [ugr_id]
  );
  const registry = executeQueryOne<{ has_received_token: number }>(
    'SELECT has_received_token FROM voter_registry WHERE ugr_id = ?',
    [ugr_id]
  );

  const hasReceivedToken = registry?.has_received_token === 1;
  const isCafeteriaActive = cafeteria?.is_active === 1;
  const gpaOk = student.cgpa > 3.0; // exactly 3.00 is rejected
  const isEligible = gpaOk && isCafeteriaActive;

  let reason: string | null = null;
  if (!gpaOk && !isCafeteriaActive) reason = 'CGPA is below 3.0 and no active cafeteria access';
  else if (!gpaOk) reason = 'CGPA is below 3.0';
  else if (!isCafeteriaActive) reason = 'No active cafeteria access';

  res.json({
    eligible: isEligible,
    reason,
    has_received_token: hasReceivedToken
  });
});

// POST /api/token
app.post('/api/token', requireStudentAuth, rateLimiter(5, 60000), (req: Request, res: Response) => {
  const ugr_id = (req as any).studentUgrId as string;

  const student = executeQueryOne<StudentRecord>(
    'SELECT cgpa FROM registrar_students WHERE ugr_id = ?',
    [ugr_id]
  );
  const cafeteria = executeQueryOne<CafeteriaRecord>(
    'SELECT is_active FROM cafeteria_records WHERE ugr_id = ?',
    [ugr_id]
  );

  if (!student || !cafeteria) {
    res.status(404).json({ error: 'Student records not found' });
    return;
  }

  // Make sure a registry row exists so the "already received" flag always works
  executeRun('INSERT OR IGNORE INTO voter_registry (ugr_id, has_received_token) VALUES (?, 0)', [ugr_id]);
  const registry = executeQueryOne<{ has_received_token: number }>(
    'SELECT has_received_token FROM voter_registry WHERE ugr_id = ?',
    [ugr_id]
  );

  if (student.cgpa <= 3.0 || cafeteria.is_active !== 1) {
    res.status(403).json({ error: 'You are not eligible to vote' });
    return;
  }

  if (registry?.has_received_token === 1) {
    res.status(403).json({ error: 'You have already received a token' });
    return;
  }

  // Mark as claimed FIRST so a crash or double click can never issue two tokens
  executeRun('UPDATE voter_registry SET has_received_token = 1 WHERE ugr_id = ?', [ugr_id]);

  // 128-bit random token, e.g. 7F89-A21B-4C90-D3E1-....
  const hex = crypto.randomBytes(16).toString('hex').toUpperCase();
  const rawToken = hex.match(/.{4}/g)!.join('-');
  const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');

  // Only the hash is stored, with NO link to the student
  executeRun('INSERT INTO tokens (token_hash, is_used) VALUES (?, 0)', [tokenHash]);

  res.json({ token: rawToken });
});

// ==========================================
// 2. PUBLIC / BALLOT ENDPOINTS
// ==========================================

// GET /api/candidates
app.get('/api/candidates', (_req: Request, res: Response) => {
  const candidates = executeQuery<CandidateRecord>(
    'SELECT id, name, position, bio, manifesto FROM candidates ORDER BY position ASC, name ASC'
  );
  res.json(candidates);
});

// POST /api/vote  (no login: the token is the proof)
app.post('/api/vote', rateLimiter(20, 60000), (req: Request, res: Response) => {
  const { token, candidate_id, votes } = req.body || {};

  if (!token || typeof token !== 'string' || !token.trim()) {
    res.status(400).json({ error: 'Token is missing' });
    return;
  }

  const cleanToken = token.trim().toUpperCase();
  const tokenHash = crypto.createHash('sha256').update(cleanToken).digest('hex');

  const tokenRecord = executeQueryOne<{ token_hash: string; is_used: number }>(
    'SELECT token_hash, is_used FROM tokens WHERE token_hash = ?',
    [tokenHash]
  );
  if (!tokenRecord) {
    res.status(400).json({ error: 'Invalid token' });
    return;
  }
  if (tokenRecord.is_used === 1) {
    res.status(400).json({ error: 'Token already used' });
    return;
  }

  // Accept a single candidate_id, or an array "votes" (one per position)
  const ids: number[] = [];
  if (Array.isArray(votes) && votes.length > 0) {
    for (const v of votes) {
      const n = Number(v);
      if (Number.isInteger(n)) ids.push(n);
    }
  } else if (candidate_id !== undefined && candidate_id !== null) {
    const n = Number(candidate_id);
    if (Number.isInteger(n)) ids.push(n);
  }

  if (ids.length === 0) {
    res.status(400).json({ error: 'Candidate does not exist' });
    return;
  }

  const positionsSeen = new Set<string>();
  for (const cid of ids) {
    const cand = executeQueryOne<{ id: number; position: string }>(
      'SELECT id, position FROM candidates WHERE id = ?',
      [cid]
    );
    if (!cand) {
      res.status(400).json({ error: 'Candidate does not exist' });
      return;
    }
    if (positionsSeen.has(cand.position)) {
      res.status(400).json({ error: 'Only one candidate per position is allowed' });
      return;
    }
    positionsSeen.add(cand.position);
  }

  // Burn the token FIRST, then record the vote (votes have NO identity, NO token, NO timestamp)
  executeRun('UPDATE tokens SET is_used = 1 WHERE token_hash = ?', [tokenHash]);
  for (const cid of ids) {
    executeRun('INSERT INTO votes (candidate_id) VALUES (?)', [cid]);
  }

  res.json({ message: 'Vote recorded' });
});

// GET /api/announcements
app.get('/api/announcements', (_req: Request, res: Response) => {
  const announcements = executeQuery<AnnouncementRecord>(
    'SELECT id, title, body, date FROM announcements ORDER BY id DESC'
  );
  res.json(announcements);
});

// ==========================================
// 3. ADMIN ENDPOINTS
// ==========================================

// POST /api/admin/login
app.post('/api/admin/login', rateLimiter(10, 60000), (req: Request, res: Response) => {
  const { username, password } = req.body || {};
  if (!username || !password || typeof username !== 'string' || typeof password !== 'string') {
    res.status(400).json({ error: 'Admin username and password are required' });
    return;
  }

  const admin = executeQueryOne<AdminUserRecord>(
    'SELECT * FROM admin_users WHERE username = ?',
    [username.trim()]
  );

  if (!admin || !bcrypt.compareSync(password, admin.password_hash)) {
    res.status(401).json({ error: 'Invalid admin login' });
    return;
  }

  const adminToken = `adm_sess_${crypto.randomBytes(24).toString('hex')}`;
  adminSessions.set(adminToken, { username: admin.username, role: admin.role, createdAt: Date.now() });

  res.json({ token: adminToken });
});

// POST /api/admin/candidates
app.post('/api/admin/candidates', requireAdminAuth, (req: Request, res: Response) => {
  const { name, position, bio, manifesto } = req.body || {};
  if (!name || !position) {
    res.status(400).json({ error: 'Name and position are required' });
    return;
  }
  executeRun('INSERT INTO candidates (name, position, bio, manifesto) VALUES (?,?,?,?)', [
    name,
    position,
    bio || '',
    manifesto || ''
  ]);
  const id = executeQueryOne<{ id: number }>('SELECT last_insert_rowid() as id')!.id;
  res.status(201).json({ id, name, position, bio: bio || '', manifesto: manifesto || '' });
});

// PUT /api/admin/candidates/:id
app.put('/api/admin/candidates/:id', requireAdminAuth, (req: Request, res: Response) => {
  const id = Number(req.params.id);
  const { name, position, bio, manifesto } = req.body || {};
  if (!executeQueryOne('SELECT id FROM candidates WHERE id = ?', [id])) {
    res.status(404).json({ error: 'Candidate does not exist' });
    return;
  }
  if (!name || !position) {
    res.status(400).json({ error: 'Name and position are required' });
    return;
  }
  executeRun('UPDATE candidates SET name = ?, position = ?, bio = ?, manifesto = ? WHERE id = ?', [
    name,
    position,
    bio || '',
    manifesto || '',
    id
  ]);
  res.json({ id, name, position, bio: bio || '', manifesto: manifesto || '' });
});

// DELETE /api/admin/candidates/:id
app.delete('/api/admin/candidates/:id', requireAdminAuth, (req: Request, res: Response) => {
  const id = Number(req.params.id);
  executeRun('DELETE FROM votes WHERE candidate_id = ?', [id]); // avoid orphan votes
  executeRun('DELETE FROM candidates WHERE id = ?', [id]);
  res.json({ message: 'Candidate deleted' });
});

// POST /api/admin/announcements
app.post('/api/admin/announcements', requireAdminAuth, (req: Request, res: Response) => {
  const { title, body } = req.body || {};
  if (!title || !body) {
    res.status(400).json({ error: 'Title and body are required' });
    return;
  }
  const date = new Date().toISOString().slice(0, 10);
  executeRun('INSERT INTO announcements (title, body, date) VALUES (?,?,?)', [title, body, date]);
  const id = executeQueryOne<{ id: number }>('SELECT last_insert_rowid() as id')!.id;
  res.status(201).json({ id, title, body, date });
});

// DELETE /api/admin/announcements/:id
app.delete('/api/admin/announcements/:id', requireAdminAuth, (req: Request, res: Response) => {
  executeRun('DELETE FROM announcements WHERE id = ?', [Number(req.params.id)]);
  res.json({ message: 'Announcement deleted' });
});

// GET /api/admin/results
app.get('/api/admin/results', requireAdminAuth, (_req: Request, res: Response) => {
  const eligibleVoters =
    executeQueryOne<{ count: number }>(`
      SELECT COUNT(*) as count
      FROM registrar_students s
      JOIN cafeteria_records c ON s.ugr_id = c.ugr_id
      WHERE s.cgpa > 3.00 AND c.is_active = 1
    `)?.count || 0;

  const tokensUsed =
    executeQueryOne<{ count: number }>('SELECT COUNT(*) as count FROM tokens WHERE is_used = 1')?.count || 0;

  const candidateResults = executeQuery<{
    id: number;
    name: string;
    position: string;
    vote_count: number;
  }>(`
    SELECT c.id, c.name, c.position, COUNT(v.id) as vote_count
    FROM candidates c
    LEFT JOIN votes v ON c.id = v.candidate_id
    GROUP BY c.id
    ORDER BY c.position ASC, vote_count DESC
  `);

  const percent = eligibleVoters > 0 ? Number(((tokensUsed / eligibleVoters) * 100).toFixed(1)) : 0;

  res.json({
    turnout: {
      votes_cast: tokensUsed,
      eligible_voters: eligibleVoters,
      percent
    },
    results: candidateResults.map((c) => ({
      candidate_id: c.id,
      name: c.name,
      position: c.position,
      votes: c.vote_count
    }))
  });
});

// POST /api/admin/rollover
app.post('/api/admin/rollover', requireAdminAuth, (_req: Request, res: Response) => {
  try {
    performRollover();
    res.json({ message: 'New academic year started. Registry, tokens and votes reset.' });
  } catch (err: any) {
    res.status(500).json({ error: 'Rollover failed: ' + err.message });
  }
});

app.use(express.static(FRONTEND_DIST_DIR));
app.get('*', (_req: Request, res: Response, next: NextFunction) => {
  res.sendFile(path.join(FRONTEND_DIST_DIR, 'index.html'), (error) => {
    if (error) next(error);
  });
});

app.use((error: Error & { type?: string }, _req: Request, res: Response, next: NextFunction) => {
  if (res.headersSent) {
    next(error);
    return;
  }
  if (error.type === 'entity.parse.failed') {
    res.status(400).json({ error: 'Request body must contain valid JSON' });
    return;
  }
  console.error('Unhandled API error:', error);
  res.status(500).json({ error: 'Internal server error' });
});

// ---------- Start ----------
async function startServer() {
  await getDb();
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`[ASTU Voting Backend] Running on port ${PORT}`);
  });
}

startServer();