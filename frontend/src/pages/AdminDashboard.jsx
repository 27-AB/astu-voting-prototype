import { useState } from "react";
import { Link } from "react-router-dom";
import { adminLogin, getAdminElectionResults, getPollStatus, logout, updatePollStatus } from "../api";
import Logo from "../components/Logo";

export default function AdminDashboard() {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [authenticated, setAuthenticated] = useState(false);
  const [isOpen, setIsOpen] = useState(null);
  const [results, setResults] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function refresh() {
    const [poll, electionResults] = await Promise.all([
      getPollStatus(),
      getAdminElectionResults(),
    ]);
    setIsOpen(poll.isOpen);
    setResults(electionResults);
  }

  async function signIn(event) {
    event.preventDefault();
    setError("");
    setLoading(true);
    try {
      await adminLogin(username, password);
      await refresh();
      setAuthenticated(true);
    } catch (requestError) {
      setError(requestError.message);
      logout();
    } finally {
      setLoading(false);
    }
  }

  async function setPollOpen(nextOpen) {
    setError("");
    setLoading(true);
    try {
      await updatePollStatus(nextOpen);
      await refresh();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoading(false);
    }
  }

  function signOut() {
    logout();
    setAuthenticated(false);
    setResults(null);
    setIsOpen(null);
  }

  return (
    <main className="page page-wide">
      <section className="card selection-card">
        <Logo className="login-logo" />
        {!authenticated ? (
          <>
            <p className="eyebrow">Election administration</p>
            <h1>Administrator sign in</h1>
            <form onSubmit={signIn}>
              <label htmlFor="admin-username">Admin username</label>
              <input id="admin-username" autoComplete="username" value={username} onChange={(event) => setUsername(event.target.value)} required />
              <label htmlFor="admin-password">Password</label>
              <input id="admin-password" type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} required />
              {error && <p className="error" role="alert">{error}</p>}
              <button className="btn" type="submit" disabled={loading}>{loading ? "Signing in…" : "Sign in"}</button>
            </form>
          </>
        ) : (
          <>
            <p className="eyebrow">Administrator dashboard</p>
            <h1>Election status and proposals</h1>
            <div className={`notice ${isOpen ? "success-notice" : ""}`}>
              Voting is <strong>{isOpen ? "open" : "closed"}</strong>.
              {isOpen
                ? " Closing is enabled after both judges score every candidate."
                : " Final scores combine judge evaluation (30%) and anonymous vote share (70%)."}
            </div>
            {error && <p className="error" role="alert">{error}</p>}
            <button className="btn" type="button" onClick={() => setPollOpen(!isOpen)} disabled={loading || isOpen === null}>
              {loading ? "Updating…" : isOpen ? "Close voting" : "Open voting"}
            </button>
            <p className="muted privacy-note">
              This dashboard shows aggregate candidate totals only. It never displays
              voter identities or a link between a student and their ballot.
            </p>
            <h2>Candidate proposals and results</h2>
            {results?.results.map((candidate) => (
              <article className="candidate-card" key={candidate.candidate_id}>
                <p className="eyebrow">{candidate.position}</p>
                <h3>{candidate.name}</h3>
                {candidate.proposal && <p>{candidate.proposal}</p>}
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
                <p><strong>Anonymous votes:</strong> {candidate.votes} ({(candidate.voteShare * 100).toFixed(1)}% of position votes)</p>
                <p>
                  <strong>Judge scores:</strong>{" "}
                  {candidate.judgeScores.sabPresident ?? "Pending"} / 20 (Bureau President),{" "}
                  {candidate.judgeScores.sabVicePresident ?? "Pending"} / 20 (Bureau Vice President)
                </p>
                <p><strong>Average judge score:</strong> {candidate.judgeAverageScore === null ? "Pending" : `${candidate.judgeAverageScore.toFixed(2)} / 20`}</p>
                <p><strong>Final weighted score:</strong> {candidate.finalScore === null ? "Available after voting closes" : `${candidate.finalScore.toFixed(2)} / 100`}</p>
              </article>
            ))}
            {results?.winners?.length > 0 && (
              <section className="winner-results">
                <h2>Election winners</h2>
                {results.winners.map(({ position, winner }) => (
                  <p key={position}><strong>{position}:</strong> {winner.name} ({winner.finalScore.toFixed(2)} / 100)</p>
                ))}
              </section>
            )}
            {results && !results.scoreComplete && (
              <p className="muted">Voting cannot close until both judges score every candidate.</p>
            )}
            <Link className="btn secondary dashboard-link" to="/representatives/admin">Class representative finalization</Link>
            <button className="link" onClick={signOut}>Sign out</button>
          </>
        )}
      </section>
    </main>
  );
}
