
# ASTU Voting System: API Contract

This file is the agreement between Person A (backend) and Person B (frontend).
Both sides follow it exactly. If anything changes, update this file FIRST, then tell the other person.

---

## General rules

- Base URL: `http://localhost:3000` (change the port if needed)
- All requests and responses use JSON.
- Protected requests send the login token in this header:
  `Authorization: Bearer <token>`
- Errors always look like this, with the right HTTP status (400, 401, 403, 404, 429, 500):
  ```json
  { "error": "Short readable message" }
  ```
- All field names use `snake_case` (example: `ugr_id`, not `ugrId`).

---

## Student endpoints

### GET /api/election/status
Needs a student login header. Returns only the authenticated student's registration
state and section; it never exposes other registrants:

```json
{ "sectionId": "SE-2A", "registered": false, "registrationClosed": false }
```

### POST /api/election/assessment/start
Needs a student login header. Starts or resumes the student's single timed assessment.
The server returns the question choices and starts a five-minute timer.

Success (200):
```json
{
  "assessmentId": "cryptographically-random-id",
  "sectionId": "SE-2A",
  "startedAt": 1796317000000,
  "maxTimeMs": 300000,
  "questions": [{ "id": "team-disagreement", "prompt": "...", "options": [] }]
}
```

The server permits one assessment attempt per student and stores its start time. A
retry resumes that attempt; it cannot restart the timer.

### POST /api/election/register
Needs a student login header. Send the assessment ID and chosen option IDs; correctness
and elapsed time are calculated by the server. Eligibility, section, attendance,
disciplinary status, and engagement values are read only from official server records.

Request:
```json
{
  "assessmentId": "cryptographically-random-id",
  "answers": { "team-disagreement": "listen" }
}
```

Success (201) returns only the registering student's anonymous ID, section, and score:
```json
{ "anonymousId": "cryptographically-random-id", "sectionId": "SE-2A", "totalScore": 82.4 }
```

Errors: `400` for invalid answers or assessment ID, `403` for failed eligibility or a
disciplinary flag, `404` when required official records are unavailable, and `409`
if the student already registered or their section was finalized.

### POST /api/election/sections/:sectionId/finalize
Needs an admin or judge login token in the `Authorization: Bearer <token>` header. Closes registration
for this section and returns the selected representative from each gender pool. A
missing winner is `null`. Only the selected winners' identities are included:

```json
{
  "maleWinner": {
    "anonymousId": "cryptographically-random-id",
    "studentId": "UGR/1234/15",
    "fullName": "Selected Student",
    "sectionId": "SE-2A",
    "gender": "M",
    "attendancePct": 96.45,
    "correctAnswers": 8,
    "completionTimeMs": 92341,
    "registeredAt": "2026-10-01T10:00:00.000Z",
    "totalScore": 82.4
  },
  "femaleWinner": null,
  "totalMaleRegistered": 12,
  "totalFemaleRegistered": 0
}
```

Finalization is idempotent. Repeated calls return the original result, and registration
for that section remains closed.

### POST /api/login
Login with UGR ID and password.

Request:
```json
{ "ugr_id": "UGR/1234/15", "password": "abc123" }
```
Success (200):
```json
{ "token": "jwt-string-here" }
```
Error (401):
```json
{ "error": "Invalid ID or password" }
```

### GET /api/eligibility
Needs login header. Checks the active cafeteria record and gender-specific CGPA
eligibility rule: male students must have CGPA above 3.00 and female students
must have CGPA above 2.74. CGPA is not used to rank eligible students.

Success, eligible (200):
```json
{ "eligible": true, "reason": null, "has_received_token": false }
```
Success, not eligible (200):
```json
{ "eligible": false, "reason": "CGPA must be above 3.00 for male students", "has_received_token": false }
```
The rejection reason identifies the applicable gender threshold and/or inactive
cafeteria access.

### POST /api/token
Needs login header. Creates ONE anonymous voting token. The plain token is shown only once.

Success (200):
```json
{ "token": "a8f3-92kd-xxxx-xxxx" }
```
Errors:
```json
{ "error": "You are not eligible to vote" }
```
```json
{ "error": "You have already received a token" }
```

### GET /api/candidates
Public endpoint. Returns candidate information and whether a proposal PDF is
available, without any voter identity or judge score data. Success (200):
```json
[
  {
    "id": 1,
    "name": "Candidate Name",
    "position": "President",
    "bio": "Short bio text",
    "manifesto": "Optional summary",
    "proposalAvailable": true,
    "proposalUrl": "/api/candidates/1/proposal"
  }
]
```

### POST /api/candidates/apply
Needs an eligible student login. The server takes the candidate's display name and
department from the registrar record; students cannot submit applications for
another identity. One application per student is allowed while applications are
open. Upload the proposal as base64-encoded PDF data no larger than 4 MB:
```json
{
  "position": "President",
  "bio": "Optional candidate biography",
  "manifesto": "Optional short summary",
  "proposalPdfBase64": "JVBERi0xLjQK..."
}
```

### GET /api/candidates/:id/proposal
Public inline `application/pdf` response for judges and voters to read and scroll.
The PDF is served without any link to a voter identity.

### GET /api/candidates/my-application
Needs a student login. Returns only the authenticated student's own application
status and PDF URL.

### GET /api/poll/status
Public endpoint. Returns whether students can currently cast ballots:
```json
{ "isOpen": true }
```

### POST /api/vote
Does not need login. The token is the proof. Voting is rejected while the poll is
closed. A ballot can include one candidate ID per position:

Request:
```json
{ "token": "a8f3-92kd-xxxx-xxxx", "votes": [1, 3] }
```
Success (200):
```json
{ "message": "Vote recorded" }
```
Errors:
```json
{ "error": "Token is missing" }
```
```json
{ "error": "Invalid token" }
```
```json
{ "error": "Token already used" }
```
```json
{ "error": "Candidate does not exist" }
```
Votes are stored only against candidate IDs; no voter ID, token, or identity is
stored with a ballot.

### GET /api/announcements
Success (200):
```json
[
  { "id": 1, "title": "Election date", "body": "Voting opens on ...", "date": "2026-10-10" }
]
```

---

## Administrator endpoints

Administrator endpoints need the admin token in the `Authorization` header.
Without it the answer is 401 `{ "error": "Admin login required" }`.

### POST /api/admin/login
Request:
```json
{ "username": "admin", "password": "admin123" }
```
Success (200):
```json
{ "token": "admin-jwt-string" }
```
Error (401):
```json
{ "error": "Invalid admin login" }
```

### POST /api/judge/login
Judge-only login. The Student Affairs Bureau President and Vice President have
separate accounts and permissions.

Request:
```json
{ "username": "sab_president", "password": "judge123" }
```

### GET /api/judge/candidates
Needs a judge token. Returns public candidate proposals and only the authenticated
judge's own saved score for each candidate.

### POST /api/judge/candidates/:id/score
Needs a judge token. Submit or update that judge's score while voting is open:
```json
{ "score": 17.5 }
```
Scores must be numeric and within 0–20. Judges cannot close voting or view voter
identities.

### POST /api/admin/poll/status
Open or close voting. Closing is rejected until both judges have scored every
candidate. Only administrators may change poll state.

Request:
```json
{ "isOpen": false }
```

### GET /api/admin/results
Administrator-only. Returns anonymous aggregate vote totals, each judge's score,
the average judge score, and the final weighted result after voting is closed.
Candidate final scores are calculated as:

`(average judge score / 20) * 30 + (candidate vote share within position) * 70`

The winner for each position is the candidate with the highest final score.
No voter identities or ballot-to-student links are returned.

### POST /api/admin/candidates
Add a candidate.

Request:
```json
{ "name": "...", "position": "President", "bio": "...", "manifesto": "..." }
```
Success (201):
```json
{ "id": 9, "name": "...", "position": "President", "bio": "...", "manifesto": "..." }
```

### PUT /api/admin/candidates/:id
Edit a candidate. Same request body as POST.

Success (200): the updated candidate (same shape as above).

### DELETE /api/admin/candidates/:id
Success (200):
```json
{ "message": "Candidate deleted" }
```

### POST /api/admin/announcements
Request:
```json
{ "title": "...", "body": "..." }
```
Success (201):
```json
{ "id": 4, "title": "...", "body": "...", "date": "2026-09-30" }
```
(The server sets the date.)

### GET /api/admin/results
Success (200):
```json
{
  "turnout": { "votes_cast": 42, "eligible_voters": 80, "percent": 52.5 },
  "results": [
    { "candidate_id": 1, "name": "Candidate Name", "position": "President", "votes": 20 }
  ]
}
```

### POST /api/admin/rollover
Simulates a new academic year. No request body.

Success (200):
```json
{ "message": "New academic year started. Registry, tokens and votes reset." }
```

---

## Demo accounts

All student accounts use password `demo123`. The representative selection demo uses
section `SE-2A`; eligible users can register once from `/representatives` after login.
The electoral board can finalize the section from `/representatives/admin`.

| Case | UGR ID | Password | Expected result |
| --- | --- | --- | --- |
| Eligible student | UGR/0001/15 | demo123 | Eligible, can get token |
| Low CGPA | UGR/0002/15 | demo123 | Not eligible: CGPA is below 3.0 |
| No cafeteria | UGR/0003/15 | demo123 | Not eligible: No active cafeteria access |
| Both fail | UGR/0004/15 | demo123 | Not eligible: both reasons |
| Male CGPA exactly 3.00 | UGR/0008/15 | demo123 | Not eligible: male CGPA must be above 3.00 |
| Male CGPA 3.01 | UGR/0009/15 | demo123 | Eligible |
| Female CGPA exactly 2.74 | UGR/0010/15 | demo123 | Not eligible: female CGPA must be above 2.74 |
| Female CGPA 2.75 | UGR/0011/15 | demo123 | Eligible |
| Inactive cafeteria access | UGR/0012/15 | demo123 | Not eligible: no active cafeteria access |
| Eligible male representative applicant | UGR/0006/15 | demo123 | Eligible for representative selection |
| Eligible female representative applicant | UGR/0007/15 | demo123 | Eligible for representative selection |
| Existing admin | admin | admin123 | Admin endpoints and section finalization |
| Student Affairs Bureau President judge | sab_president | judge123 | Judge dashboard at `/judges`; score each proposal out of 20 |
| Student Affairs Bureau Vice President judge | sab_vice_president | judge123 | Judge dashboard at `/judges`; score each proposal out of 20 |

These are synthetic demo accounts for testing and must not be used as real student
credentials.

Admin dashboard: `/admin`. Judge dashboard: `/judges`. After signing in, an eligible
student can apply at `/candidate/apply` and upload a PDF (maximum 4 MB).
Candidate proposals are public at `/api/candidates`; ballots are anonymous. The administrator cannot access
judge-only scoring actions, and judges cannot open or close voting.

---

## Change log

- Day 1: first version.
