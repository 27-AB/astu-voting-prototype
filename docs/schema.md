# ASTU Voting System — Database Schema Specification (docs/schema.md)

**System:** Adama Science and Technology University (ASTU) Student Union Voting Prototype  
**Architect:** Person A (Backend & Security)  
**Database Engine:** SQLite 3  

---

## Architecture Overview & Anonymity Model

The primary security requirement of the ASTU voting system is **Unconditional Voter Privacy (Zero Linkage)**. 
At no point can any administrative entity, database administrator, or network observer correlate a cast ballot back to a student's UGR ID.

### The Three Isolated Domains:
1. **Identity & Eligibility Domain:** `registrar_students` + `cafeteria_records`  
   Holds student academic credentials and campus residency status.
2. **Token Issuance Domain:** `voter_registry`  
   Tracks *whether* an eligible student has claimed their one-time ballot token (`has_received_token = 1`), but **never stores the token or token hash**.
3. **Ballot Box Domain:** `tokens` + `votes`  
   - `tokens` stores only the SHA-256 hash of tokens without any user references.
   - `votes` stores only `candidate_id`. There is **no student ID, no token hash, and no fine-grained timestamp** in the votes table.

```
+--------------------------+
|   registrar_students     |
|   (ugr_id, cgpa, ...)    |
+------------+-------------+
             |
             v  [Eligibility Gate: CGPA > 3.00 & Cafeteria Active]
+------------+-------------+
|    cafeteria_records     |
|    (ugr_id, is_active)   |
+------------+-------------+
             |
             v  [Token Claimed]
+------------+-------------+           [Cryptographic Air-Gap]
|     voter_registry       | = = = = = = = = = = = = = = = = = = = => [Student receives raw token]
| (ugr_id, has_received)   |                                                     |
+--------------------------+                                                     |
                                                                                 v
                                                +------------------+     +---------------+
                                                |      tokens      |     |     votes     |
                                                | (token_hash,     |     | (candidate_id)|
                                                |  is_used)        |     +---------------+
                                                +------------------+       NO FOREIGN KEY!
```

---

## Table Definitions

### 1. `registrar_students`
Official university records supplied by the ASTU Office of the Registrar.
```sql
CREATE TABLE registrar_students (
    ugr_id TEXT PRIMARY KEY,               -- e.g. 'UGR/1001/14'
    name TEXT NOT NULL,                    -- Student full name
    cgpa REAL NOT NULL,                    -- Cumulative GPA (must be strictly > 3.00 to vote)
    department TEXT NOT NULL,              -- Academic department / School
    password_hash TEXT NOT NULL            -- bcrypt hash of student password
);
```

### 2. `cafeteria_records`
Campus residency and cafeteria meal authentication status from ASTU Student Services.
```sql
CREATE TABLE cafeteria_records (
    ugr_id TEXT PRIMARY KEY,               -- References UGR ID
    is_active INTEGER NOT NULL DEFAULT 0,  -- 1 = Registered & active on campus, 0 = Inactive / Non-resident
    FOREIGN KEY (ugr_id) REFERENCES registrar_students(ugr_id)
);
```

### 3. `voter_registry`
Tracks election participation status per academic year without linking to cast ballots.
```sql
CREATE TABLE voter_registry (
    ugr_id TEXT PRIMARY KEY,
    has_received_token INTEGER NOT NULL DEFAULT 0, -- 1 = Token already claimed, 0 = Not claimed
    FOREIGN KEY (ugr_id) REFERENCES registrar_students(ugr_id)
);
```

### 4. `tokens`
Stores one-way cryptographic hashes of generated voting tokens.
```sql
CREATE TABLE tokens (
    token_hash TEXT PRIMARY KEY,          -- SHA-256 hash of the 128-bit random token
    is_used INTEGER NOT NULL DEFAULT 0    -- 0 = Valid / Unspent, 1 = Expended / Voted
);
```
*Note:* No student identifier exists in this table. When a student generates a token, the server computes `SHA256(raw_token)`, inserts `token_hash`, and immediately gives `raw_token` to the student. The server discards `raw_token` from memory.

### 5. `candidates`
Nominated student leaders running for union leadership.
```sql
CREATE TABLE candidates (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    position TEXT NOT NULL,               -- e.g. 'President', 'Vice President', 'Academic Affairs'
    bio TEXT NOT NULL,
    manifesto TEXT NOT NULL,
    department TEXT,
    photo_url TEXT
);
```

### 6. `votes`
The digital ballot box.
```sql
CREATE TABLE votes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    candidate_id INTEGER NOT NULL,
    FOREIGN KEY (candidate_id) REFERENCES candidates(id)
);
```
*Security Invariant:*
- NO `ugr_id` column.
- NO `token_hash` column.
- NO timestamp column (prevents timing correlation with token claim or request logs).

### 7. `announcements`
Broadcast updates from the ASTU Electoral Board.
```sql
CREATE TABLE announcements (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    body TEXT NOT NULL,
    date TEXT NOT NULL                    -- e.g. '2026-09-30'
);
```

### 8. `admin_users`
Authorized electoral committee officers.
```sql
CREATE TABLE admin_users (
    username TEXT PRIMARY KEY,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'electoral_board'
);
```

---

## Class-Level Representative Selection

The class-level selection uses separate tables so election pool queries do not join
student identities. The trusted student-services feed must populate
`election_student_records` for each student before registration is available. It
contains the verified gender, section, attendance, disciplinary status, and
engagement counts; CGPA and cafeteria status continue to come from
`registrar_students` and `cafeteria_records`.

`election_registrations` contains a randomly generated anonymous ID, section,
gender, assessment result, registration time, and score. It has no student ID or
name. `election_registration_identity` is the restricted server-side identity map,
keyed by anonymous ID and held outside public pool/selection queries. Only the
finalization endpoint may return identity-map data, and it loads records for the two
selected anonymous IDs only.

```sql
CREATE TABLE election_student_records (
    student_id TEXT PRIMARY KEY REFERENCES registrar_students(ugr_id),
    gender TEXT NOT NULL CHECK (gender IN ('M', 'F')),
    section_id TEXT NOT NULL,
    attendance_pct REAL NOT NULL CHECK (attendance_pct BETWEEN 0 AND 100),
    has_zero_disciplinary_flags INTEGER NOT NULL CHECK (has_zero_disciplinary_flags IN (0, 1)),
    library_checkins INTEGER NOT NULL CHECK (library_checkins >= 0),
    campus_event_checkins INTEGER NOT NULL CHECK (campus_event_checkins >= 0)
);

CREATE TABLE election_registrations (
    anonymous_id TEXT PRIMARY KEY,
    section_id TEXT NOT NULL,
    gender TEXT NOT NULL CHECK (gender IN ('M', 'F')),
    attendance_pct REAL NOT NULL,
    correct_answers INTEGER NOT NULL,
    completion_time_ms REAL NOT NULL,
    registered_at TEXT NOT NULL,
    total_score REAL NOT NULL
);

CREATE TABLE election_registration_identity (
    anonymous_id TEXT PRIMARY KEY REFERENCES election_registrations(anonymous_id),
    student_id TEXT NOT NULL UNIQUE REFERENCES registrar_students(ugr_id),
    full_name TEXT NOT NULL
);

CREATE TABLE election_assessment_attempts (
    student_id TEXT PRIMARY KEY REFERENCES registrar_students(ugr_id),
    assessment_id TEXT NOT NULL UNIQUE,
    section_id TEXT NOT NULL,
    started_at INTEGER NOT NULL,
    completed_at INTEGER
);

CREATE TABLE election_section_selections (
    section_id TEXT PRIMARY KEY,
    male_anonymous_id TEXT REFERENCES election_registrations(anonymous_id),
    female_anonymous_id TEXT REFERENCES election_registrations(anonymous_id),
    total_male_registered INTEGER NOT NULL,
    total_female_registered INTEGER NOT NULL,
    finalized_at TEXT NOT NULL
);
```

Students are eligible only if cafeteria access is active and CGPA is strictly greater
than 3.00 for men or 2.74 for women. CGPA is not stored with the election registration
and is never part of scoring or tie-breaking. Registrants with disciplinary flags are
disqualified. Engagement uses 2 points per check-in for the first five check-ins and
0.5 points per subsequent check-in, capped at 20 points total across both activities.
Scoring is attendance (up to 40 points), assessment accuracy (up to 30), assessment
speed (up to 10 within a five-minute window), and engagement (up to 20). The server
owns the assessment key and attempt start time; the browser submits selected options,
not a self-reported score or duration. Exact score ties use correct answers descending,
completion time ascending, attendance descending, and registration time ascending.
Finalized section selections are immutable, and registration closes when a section is
finalized.
