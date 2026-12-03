import assert from 'node:assert/strict';
import test from 'node:test';
import {
  calculateCandidateFinalScore,
  calculateTotalScore,
  createAssessment,
  getAssessmentQuestions,
  isStudentEligible,
  scoreAssessmentAnswers,
  selectSectionWinners,
  type Gender,
  type ScoredRegistrant,
  type StudentRecord
} from './election.js';

function student(gender: Gender, cgpa: number, isCafeteriaUser = true): StudentRecord {
  return {
    studentId: 'student-1',
    fullName: 'Test Student',
    cgpa,
    gender,
    sectionId: 'section-1',
    isCafeteriaUser
  };
}

function registrant(
  overrides: Partial<ScoredRegistrant> = {}
): ScoredRegistrant {
  return {
    anonymousId: 'anon-default',
    studentId: 'student-default',
    fullName: 'Default Student',
    sectionId: 'section-1',
    gender: 'M',
    attendancePct: 90,
    correctAnswers: 5,
    completionTimeMs: 1000,
    registeredAt: '2026-01-01T00:00:00.000Z',
    totalScore: 50,
    ...overrides
  };
}

test('eligibility uses strict gender-specific CGPA thresholds and cafeteria status', () => {
  assert.equal(isStudentEligible(student('M', 3.0)), false);
  assert.equal(isStudentEligible(student('M', 3.01)), true);
  assert.equal(isStudentEligible(student('F', 2.74)), false);
  assert.equal(isStudentEligible(student('F', 2.75)), true);
  assert.equal(isStudentEligible(student('M', 4.0, false)), false);
});

test('candidate final score weights judge evaluation at 30% and anonymous vote share at 70%', () => {
  assert.equal(calculateCandidateFinalScore(20, 0), 30);
  assert.equal(calculateCandidateFinalScore(0, 1), 70);
  assert.equal(calculateCandidateFinalScore(10, 0.25), 32.5);
  assert.throws(() => calculateCandidateFinalScore(20.1, 0.5), /judgeAverage/);
  assert.throws(() => calculateCandidateFinalScore(10, 1.1), /voteShare/);
});

test('preserves attendance precision so a two-decimal difference affects ranking', () => {
  const base = {
    sectionId: 'section-1',
    correctAnswers: 10,
    completionTimeMs: 1000,
    hasZeroDisciplinaryFlags: true,
    libraryCheckins: 0,
    campusEventCheckins: 0
  };
  const higher = calculateTotalScore({ ...base, attendancePct: 96.45 });
  const lower = calculateTotalScore({ ...base, attendancePct: 96.44 });
  assert.ok(higher > lower);
  assert.ok(Math.abs((higher - lower) - 0.004) < 1e-12);

  const selection = selectSectionWinners('section-1', [
    registrant({ anonymousId: 'lower-score', totalScore: lower, attendancePct: 96.44 }),
    registrant({ anonymousId: 'higher-score', totalScore: higher, attendancePct: 96.45 })
  ]);
  assert.equal(selection.maleWinner?.anonymousId, 'higher-score');
});

test('applies accuracy, speed, and capped engagement points within the 100-point limit', () => {
  const submission = {
    sectionId: 'section-1',
    attendancePct: 100,
    correctAnswers: 10,
    completionTimeMs: 150_000,
    hasZeroDisciplinaryFlags: true,
    libraryCheckins: 100,
    campusEventCheckins: 100
  };
  const score = calculateTotalScore(submission);
  assert.equal(score, 95);
  assert.ok(score <= 100);
  assert.equal(calculateTotalScore({ ...submission, attendancePct: 101 }), score);
});

test('scores answers against the server-owned assessment key and rejects unknown options', () => {
  const questions = getAssessmentQuestions();
  assert.equal(questions.length, 10);
  const allCorrect: Record<string, string> = {
    'team-disagreement': 'listen',
    'unverified-report': 'verify',
    'urgent-safety': 'safety-team',
    'private-feedback': 'protect-identity',
    'limited-budget': 'criteria',
    rumor: 'confirm',
    'meeting-inclusion': 'invite',
    'budget-error': 'correct-openly',
    accessibility: 'coordinate',
    'low-participation': 'seek-input'
  };
  assert.equal(scoreAssessmentAnswers(allCorrect), 10);
  assert.equal(scoreAssessmentAnswers({ ...allCorrect, rumor: 'repeat' }), 9);
  assert.equal(scoreAssessmentAnswers({}), 0);
  assert.throws(() => scoreAssessmentAnswers({ unknown: 'listen' }), /unknown question ID/);
  assert.throws(
    () => scoreAssessmentAnswers({ 'team-disagreement': 'made-up-option' }),
    /invalid option/
  );
});

test('creates assessments with shuffled, opaque option IDs and scores against their private key', () => {
  const assessment = createAssessment();
  const correctAnswers = Object.fromEntries(
    Object.entries(assessment.answerKey)
  );
  assert.equal(assessment.questions.length, 10);
  assert.equal(scoreAssessmentAnswers(
    correctAnswers,
    assessment.questions,
    assessment.answerKey
  ), 10);
  for (const question of assessment.questions) {
    assert.ok(question.options.every((option) => /^[a-f0-9]{24}$/.test(option.id)));
    assert.ok(question.options.some((option) => option.id === assessment.answerKey[question.id]));
  }
});

test('disqualifies disciplinary flags and validates assessment and engagement inputs', () => {
  assert.throws(
    () => calculateTotalScore({
      sectionId: 'section-1',
      attendancePct: 90,
      correctAnswers: 8,
      completionTimeMs: 1000,
      hasZeroDisciplinaryFlags: false,
      libraryCheckins: 2,
      campusEventCheckins: 3
    }),
    /disciplinary flags/
  );
});

test('breaks exact-score ties by answers, speed, attendance, then registration time', () => {
  const answerTie = selectSectionWinners('section-1', [
    registrant({ anonymousId: 'fewer', correctAnswers: 4 }),
    registrant({ anonymousId: 'more', correctAnswers: 6 })
  ]);
  assert.equal(answerTie.maleWinner?.anonymousId, 'more');

  const speedTie = selectSectionWinners('section-1', [
    registrant({ anonymousId: 'slower', completionTimeMs: 1500 }),
    registrant({ anonymousId: 'faster', completionTimeMs: 500 })
  ]);
  assert.equal(speedTie.maleWinner?.anonymousId, 'faster');

  const attendanceTie = selectSectionWinners('section-1', [
    registrant({ anonymousId: 'lower', attendancePct: 80 }),
    registrant({ anonymousId: 'higher', attendancePct: 95 })
  ]);
  assert.equal(attendanceTie.maleWinner?.anonymousId, 'higher');

  const registrationTimeTie = selectSectionWinners('section-1', [
    registrant({ anonymousId: 'later', registeredAt: '2026-01-02T00:00:00.000Z' }),
    registrant({ anonymousId: 'earlier', registeredAt: '2025-12-31T23:59:59.000Z' })
  ]);
  assert.equal(registrationTimeTie.maleWinner?.anonymousId, 'earlier');
});

test('returns only selected identities and the two gender pool counts', () => {
  const selectedMale = registrant({ anonymousId: 'male-winner', fullName: 'Selected Male' });
  const hiddenMale = registrant({
    anonymousId: 'male-loser',
    studentId: 'private-loser-id',
    fullName: 'Non-selected Male',
    totalScore: 1
  });
  const selectedFemale = registrant({
    anonymousId: 'female-winner',
    gender: 'F',
    fullName: 'Selected Female'
  });
  const otherSection = registrant({
    anonymousId: 'other-section',
    sectionId: 'section-2',
    studentId: 'other-private-id',
    fullName: 'Other Section'
  });

  const result = selectSectionWinners(
    'section-1',
    [selectedMale, hiddenMale, selectedFemale, otherSection]
  );
  assert.deepEqual(Object.keys(result).sort(), [
    'femaleWinner',
    'maleWinner',
    'totalFemaleRegistered',
    'totalMaleRegistered'
  ]);
  assert.equal(result.maleWinner?.studentId, selectedMale.studentId);
  assert.equal(result.femaleWinner?.studentId, selectedFemale.studentId);
  assert.equal(result.totalMaleRegistered, 2);
  assert.equal(result.totalFemaleRegistered, 1);
  const serialized = JSON.stringify(result);
  assert.equal(serialized.includes('Non-selected Male'), false);
  assert.equal(serialized.includes('private-loser-id'), false);
  assert.equal(serialized.includes('other-private-id'), false);
});
