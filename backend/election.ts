import { randomBytes, randomInt } from 'node:crypto';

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

export interface AssessmentQuestion {
  id: string;
  prompt: string;
  options: { id: string; text: string }[];
}
export interface AssessmentPackage {
  questions: AssessmentQuestion[];
  answerKey: Record<string, string>;
}

export const MAX_ASSESSMENT_TIME_MS = 5 * 60 * 1000;

const ASSESSMENT_QUESTIONS: (AssessmentQuestion & { correctOptionId: string })[] = [
  {
    id: 'team-disagreement',
    prompt: 'Two classmates disagree about how to organize a shared project. What is the best first step?',
    options: [
      { id: 'listen', text: 'Hear each person’s concerns and agree on the goal together.' },
      { id: 'choose-fast', text: 'Choose the first suggestion so work can continue.' },
      { id: 'avoid', text: 'Avoid discussing it and hope the disagreement passes.' }
    ],
    correctOptionId: 'listen'
  },
  {
    id: 'unverified-report',
    prompt: 'You are preparing a student update and notice one important figure may be wrong. What should you do?',
    options: [
      { id: 'verify', text: 'Check the original source and correct the update before sharing it.' },
      { id: 'guess', text: 'Use the figure that seems most likely.' },
      { id: 'omit-source', text: 'Share it without mentioning where it came from.' }
    ],
    correctOptionId: 'verify'
  },
  {
    id: 'urgent-safety',
    prompt: 'A crowded campus event develops a possible safety issue. What should you do first?',
    options: [
      { id: 'safety-team', text: 'Alert campus safety staff and follow the event response plan.' },
      { id: 'social-post', text: 'Post about it on social media before checking the situation.' },
      { id: 'continue-event', text: 'Continue the event and discuss the concern afterward.' }
    ],
    correctOptionId: 'safety-team'
  },
  {
    id: 'private-feedback',
    prompt: 'A student shares sensitive feedback about a campus service. How should you handle it?',
    options: [
      { id: 'protect-identity', text: 'Share the concern with the responsible office without exposing the student unnecessarily.' },
      { id: 'name-student', text: 'Publish the student’s name so the feedback seems more credible.' },
      { id: 'ignore-feedback', text: 'Ignore it because it was not submitted publicly.' }
    ],
    correctOptionId: 'protect-identity'
  },
  {
    id: 'limited-budget',
    prompt: 'A student group has a limited budget and several requests. What is the fairest approach?',
    options: [
      { id: 'criteria', text: 'Use clear, agreed criteria and explain how priorities were set.' },
      { id: 'friends-first', text: 'Prioritize requests from people you know.' },
      { id: 'random-cut', text: 'Approve requests randomly without explaining the process.' }
    ],
    correctOptionId: 'criteria'
  },
  {
    id: 'rumor',
    prompt: 'You hear an unconfirmed claim about a university decision. What should you do before relaying it?',
    options: [
      { id: 'confirm', text: 'Confirm it with an authoritative source and distinguish facts from uncertainty.' },
      { id: 'repeat', text: 'Repeat it quickly so everyone hears about it.' },
      { id: 'embellish', text: 'Add details to make the claim easier to understand.' }
    ],
    correctOptionId: 'confirm'
  },
  {
    id: 'meeting-inclusion',
    prompt: 'At a meeting, a few voices dominate while others have not spoken. What should a representative do?',
    options: [
      { id: 'invite', text: 'Invite others to contribute and make space for different views.' },
      { id: 'finish-early', text: 'End the meeting without checking for other views.' },
      { id: 'select-view', text: 'Present the loudest view as everyone’s opinion.' }
    ],
    correctOptionId: 'invite'
  },
  {
    id: 'budget-error',
    prompt: 'You find an error in a budget update you already sent. What is the responsible response?',
    options: [
      { id: 'correct-openly', text: 'Notify recipients promptly, correct the figure, and explain the change.' },
      { id: 'leave-error', text: 'Leave it unchanged unless someone notices.' },
      { id: 'delete-evidence', text: 'Delete the original and avoid discussing the correction.' }
    ],
    correctOptionId: 'correct-openly'
  },
  {
    id: 'accessibility',
    prompt: 'An event participant asks about an accessibility need. What should you do?',
    options: [
      { id: 'coordinate', text: 'Ask what accommodation is needed and coordinate a practical response.' },
      { id: 'dismiss', text: 'Tell them the event plan cannot be changed.' },
      { id: 'assume', text: 'Make assumptions instead of asking the participant.' }
    ],
    correctOptionId: 'coordinate'
  },
  {
    id: 'low-participation',
    prompt: 'Few students attend a consultation about a campus issue. What should you do next?',
    options: [
      { id: 'seek-input', text: 'Seek input through other accessible channels and report the limited turnout honestly.' },
      { id: 'invent-consensus', text: 'Claim the attendees represent all students.' },
      { id: 'drop-feedback', text: 'Ignore all feedback because turnout was low.' }
    ],
    correctOptionId: 'seek-input'
  }
];

export function getAssessmentQuestions(): AssessmentQuestion[] {
  return ASSESSMENT_QUESTIONS.map(({ id, prompt, options }) => ({
    id,
    prompt,
    options: options.map((option) => ({ ...option }))
  }));
}

const defaultQuestions = getAssessmentQuestions();
const defaultAnswerKey = Object.fromEntries(
  ASSESSMENT_QUESTIONS.map((question) => [question.id, question.correctOptionId])
);

export function createAssessment(): AssessmentPackage {
  const answerKey: Record<string, string> = {};
  const questions = ASSESSMENT_QUESTIONS.map(({ id, prompt, options, correctOptionId }) => {
    const shuffledOptions = options.map((option) => ({
      id: randomBytes(12).toString('hex'),
      text: option.text,
      correct: option.id === correctOptionId
    }));
    for (let index = shuffledOptions.length - 1; index > 0; index -= 1) {
      const swapIndex = randomInt(index + 1);
      [shuffledOptions[index], shuffledOptions[swapIndex]] =
        [shuffledOptions[swapIndex], shuffledOptions[index]];
    }

    answerKey[id] = shuffledOptions.find((option) => option.correct)!.id;
    return {
      id,
      prompt,
      options: shuffledOptions.map(({ id: optionId, text }) => ({
        id: optionId,
        text
      }))
    };
  });
  return { questions, answerKey };
}

export function scoreAssessmentAnswers(
  answers: unknown,
  questions: AssessmentQuestion[] = defaultQuestions,
  answerKey: Record<string, string> = defaultAnswerKey
): number {
  if (!answers || typeof answers !== 'object' || Array.isArray(answers)) {
    throw new RangeError('answers must be an object keyed by question ID');
  }
  const submittedAnswers = answers as Record<string, unknown>;
  const allowedQuestionIds = new Set(questions.map((question) => question.id));
  if (Object.keys(submittedAnswers).some((questionId) => !allowedQuestionIds.has(questionId))) {
    throw new RangeError('answers contain an unknown question ID');
  }

  for (const [questionId, optionId] of Object.entries(submittedAnswers)) {
    const question = questions.find((item) => item.id === questionId);
    if (typeof optionId !== 'string' || !question?.options.some((option) => option.id === optionId)) {
      throw new RangeError(`answers contain an invalid option for ${questionId}`);
    }
  }

  return questions.reduce(
    (score, question) => score + Number(submittedAnswers[question.id] === answerKey[question.id]),
    0
  );
}

export function isStudentEligible(student: StudentRecord): boolean {
  if (!student.isCafeteriaUser) return false;
  if (student.gender === 'M') return student.cgpa > 3.0;
  if (student.gender === 'F') return student.cgpa > 2.74;
  return false;
}

export function calculateCandidateFinalScore(judgeAverage: number, voteShare: number): number {
  if (!Number.isFinite(judgeAverage) || judgeAverage < 0 || judgeAverage > 20) {
    throw new RangeError('judgeAverage must be between 0 and 20');
  }
  if (!Number.isFinite(voteShare) || voteShare < 0 || voteShare > 1) {
    throw new RangeError('voteShare must be between 0 and 1');
  }
  return (judgeAverage / 20) * 30 + voteShare * 70;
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
