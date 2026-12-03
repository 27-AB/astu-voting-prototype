import { useEffect, useState } from "react";
import { judgeLogin, getJudgeCandidates, getPollStatus, logout, submitJudgeScore } from "../api";
import Logo from "../components/Logo";

const JUDGE_LABELS = {
  judge_sab_president: "Student Affairs Bureau President",
  judge_sab_vice_president: "Student Affairs Bureau Vice President",
};

export default function JudgeDashboard() {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState("");
  const [candidates, setCandidates] = useState([]);
  const [isOpen, setIsOpen] = useState(null);
  const [scores, setScores] = useState({});
  const [saved, setSaved] = useState({});
  const [error, setError] = useState("");
  const [loadingId, setLoadingId] = useState(null);

  async function loadCandidates() {
    const [rows, poll] = await Promise.all([getJudgeCandidates(), getPollStatus()]);
    setCandidates(rows);
    setIsOpen(poll.isOpen);
    setScores(Object.fromEntries(rows.map((candidate) => [
      candidate.id,
      candidate.score === null ? "" : String(candidate.score),
    ])));
  }

  async function signIn(event) {
    event.preventDefault();
    setError("");
    try {
      const session = await judgeLogin(username, password);
      setRole(session.role);
      await loadCandidates();
    } catch (requestError) {
      setRole("");
      setError(requestError.message);
      logout();
    }
  }

  useEffect(() => {
    if (!role) return undefined;
    const timer = window.setInterval(() => {
      getPollStatus()
        .then((poll) => setIsOpen(poll.isOpen))
        .catch((requestError) => setError(requestError.message));
    }, 10000);
    return () => window.clearInterval(timer);
  }, [role]);

  async function saveScore(candidateId) {
    const score = Number(scores[candidateId]);
    if (!Number.isFinite(score) || score < 0 || score > 20) {
      setError("Enter a score from 0 to 20.");
      return;
    }
    setError("");
    setLoadingId(candidateId);
    try {
      await submitJudgeScore(candidateId, score);
      setSaved((current) => ({ ...current, [candidateId]: true }));
      setCandidates((current) => current.map((candidate) => (
        candidate.id === candidateId ? { ...candidate, score } : candidate
      )));
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoadingId(null);
    }
  }

  function signOut() {
    logout();
    setRole("");
  }

  return (
    <main className="page page-wide">
      <section className="card selection-card">
        <Logo className="login-logo" />
        {!role ? (
          <>
            <p className="eyebrow">Independent proposal evaluation</p>
            <h1>Judge sign in</h1>
            <form onSubmit={signIn}>
              <label htmlFor="judge-username">Judge username</label>
              <input id="judge-username" autoComplete="username" value={username} onChange={(event) => setUsername(event.target.value)} required />
              <label htmlFor="judge-password">Password</label>
              <input id="judge-password" type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} required />
              {error && <p className="error" role="alert">{error}</p>}
              <button className="btn" type="submit">Sign in</button>
            </form>
          </>
        ) : (
          <>
            <p className="eyebrow">{JUDGE_LABELS[role]}</p>
            <h1>Candidate proposal scores</h1>
            <p className="muted">
              Score each candidate’s proposal and presentation from 0 to 20.
              Scores are independent and combined by averaging both judges.
            </p>
            {isOpen === false && <p className="notice">Voting is closed; scores are locked.</p>}
            {error && <p className="error" role="alert">{error}</p>}
            <div className="candidate-list">
              {candidates.map((candidate) => (
                <article className="candidate-card" key={candidate.id}>
                  <p className="eyebrow">{candidate.position}</p>
                  <h2>{candidate.name}</h2>
                  {candidate.bio && <p className="muted">{candidate.bio}</p>}
                  {candidate.manifesto && <p>{candidate.manifesto}</p>}
                  {candidate.proposalUrl ? (
                    <iframe
                      className="proposal-pdf"
                      src={candidate.proposalUrl}
                      title={`${candidate.name}'s ${candidate.position} proposal PDF`}
                      loading="lazy"
                    />
                  ) : (
                    <p className="notice">No PDF proposal has been uploaded for this candidate yet.</p>
                  )}
                  <label htmlFor={`score-${candidate.id}`}>Score out of 20</label>
                  <div className="score-entry">
                    <input
                      id={`score-${candidate.id}`}
                      type="number"
                      min="0"
                      max="20"
                      step="0.1"
                      value={scores[candidate.id] ?? ""}
                      onChange={(event) => {
                        setSaved((current) => ({ ...current, [candidate.id]: false }));
                        setScores((current) => ({ ...current, [candidate.id]: event.target.value }));
                      }}
                      disabled={!isOpen}
                    />
                    <button className="btn" type="button" onClick={() => saveScore(candidate.id)} disabled={!isOpen || loadingId === candidate.id}>
                      {loadingId === candidate.id ? "Saving…" : saved[candidate.id] ? "Saved" : "Save score"}
                    </button>
                  </div>
                </article>
              ))}
            </div>
            <button className="link" onClick={signOut}>Sign out</button>
          </>
        )}
      </section>
    </main>
  );
}
