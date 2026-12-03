export type Gender = 'M' | 'F';

export interface StudentRecord {
  studentId: string;
  fullName: string;
  cgpa: number;
  gender: Gender;
  sectionId: string;
  isCafeteriaUser: boolean;
}

export interface RegistrationSubmission {
  sectionId: string;
  attendancePct: number;
  correctAnswers: number;
  completionTimeMs: number;
  hasZeroDisciplinaryFlags: boolean;
  libraryCheckins: number;
  campusEventCheckins: number;
}

export interface ScoredRegistrant {
  anonymousId: string;
  studentId: string;
  fullName: string;
  sectionId: string;
  gender: Gender;
  attendancePct: number;
  correctAnswers: number;
  completionTimeMs: number;
  registeredAt: string;
  totalScore: number;
}

export interface SectionSelectionResult {
  maleWinner: ScoredRegistrant | null;
  femaleWinner: ScoredRegistrant | null;
  totalMaleRegistered: number;
  totalFemaleRegistered: number;
}

export const MAX_ASSESSMENT_TIME_MS = 5 * 60 * 1000;

export function isStudentEligible(student: StudentRecord): boolean {
  if (!student.isCafeteriaUser) return false;
  if (student.gender === 'M') return student.cgpa > 3.0;
  if (student.gender === 'F') return student.cgpa > 2.74;
  return false;
}

function assertFiniteNonNegative(value: number, field: string): void {
  if (!Number.isFinite(value) || value < 0) {
    throw new RangeError(`${field} must be a finite non-negative number`);
  }
}

function engagementPoints(checkins: number): number {
  const firstFive = Math.min(checkins, 5) * 2;
  const remaining = Math.min(Math.max(checkins - 5, 0), 20) * 0.5;
  return firstFive + remaining;
}

export function calculateTotalScore(
  submission: RegistrationSubmission,
  maxTimeMs = MAX_ASSESSMENT_TIME_MS
): number {
  if (!Number.isFinite(submission.attendancePct) || submission.attendancePct < 0) {
    throw new RangeError('attendancePct must be a finite non-negative number');
  }
  if (!Number.isInteger(submission.correctAnswers) ||
      submission.correctAnswers < 0 ||
      submission.correctAnswers > 10) {
    throw new RangeError('correctAnswers must be an integer between 0 and 10');
  }
  if (!Number.isFinite(submission.completionTimeMs) || submission.completionTimeMs <= 0) {
    throw new RangeError('completionTimeMs must be a positive number');
  }
  if (!Number.isFinite(maxTimeMs) || maxTimeMs <= 0) {
    throw new RangeError('maxTimeMs must be a positive number');
  }
  assertFiniteNonNegative(submission.libraryCheckins, 'libraryCheckins');
  assertFiniteNonNegative(submission.campusEventCheckins, 'campusEventCheckins');
  if (!Number.isInteger(submission.libraryCheckins) ||
      !Number.isInteger(submission.campusEventCheckins)) {
    throw new RangeError('Check-in counts must be integers');
  }
  if (!submission.hasZeroDisciplinaryFlags) {
    throw new RangeError('Registrants with disciplinary flags are not eligible');
  }

  const attendanceScore = (Math.min(submission.attendancePct, 100) / 100) * 40;
  const accuracyScore = (submission.correctAnswers / 10) * 30;
  const speedScore =
    Math.max(0, 1 - Math.min(submission.completionTimeMs, maxTimeMs) / maxTimeMs) * 10;
  const engagementScore = Math.min(
    20,
    engagementPoints(submission.libraryCheckins) +
      engagementPoints(submission.campusEventCheckins)
  );

  return attendanceScore + accuracyScore + speedScore + engagementScore;
}

export function compareRegistrants(a: ScoredRegistrant, b: ScoredRegistrant): number {
  return (
    b.totalScore - a.totalScore ||
    b.correctAnswers - a.correctAnswers ||
    a.completionTimeMs - b.completionTimeMs ||
    b.attendancePct - a.attendancePct ||
    Date.parse(a.registeredAt) - Date.parse(b.registeredAt) ||
    a.anonymousId.localeCompare(b.anonymousId)
  );
}

export function selectSectionWinners(
  sectionId: string,
  registrants: ScoredRegistrant[]
): SectionSelectionResult {
  const sectionRegistrants = registrants.filter(
    (registrant) => registrant.sectionId === sectionId
  );
  const malePool = sectionRegistrants.filter((registrant) => registrant.gender === 'M');
  const femalePool = sectionRegistrants.filter((registrant) => registrant.gender === 'F');

  return {
    maleWinner: [...malePool].sort(compareRegistrants)[0] ?? null,
    femaleWinner: [...femalePool].sort(compareRegistrants)[0] ?? null,
    totalMaleRegistered: malePool.length,
    totalFemaleRegistered: femalePool.length
  };
}
