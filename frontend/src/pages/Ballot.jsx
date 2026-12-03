import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { castVote, getCandidates, getPollStatus } from "../api";

export default function Ballot() {
  const [candidates, setCandidates] = useState([]);
  const [isOpen, setIsOpen] = useState(null);
  const [selected, setSelected] = useState({});
  const [error, setError] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();

  useEffect(() => {
    Promise.all([getCandidates(), getPollStatus()])
      .then(([candidateRows, poll]) => {
        setCandidates(candidateRows);
        setIsOpen(poll.isOpen);
      })
      .catch((requestError) => setError(requestError.message));
  }, []);

  const positions = useMemo(
    () => [...new Set(candidates.map((candidate) => candidate.position))],
    [candidates],
  );

  async function submitBallot(event) {
    event.preventDefault();
    setError("");
    const votingToken = sessionStorage.getItem("voting_token");
    if (!votingToken) {
      setError("Your voting token is missing. Return to the token page to retrieve it.");
      return;
    }
    if (positions.some((position) => !selected[position])) {
      setError("Choose one candidate for every position.");
      return;
    }

    setLoading(true);
    try {
      const votes = Object.values(selected).map(Number);
      await castVote(votingToken, votes);
      sessionStorage.removeItem("voting_token");
      setSubmitted(true);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoading(false);
    }
  }

  if (submitted) {
    return (
      <main className="page">
        <section className="card">
          <h1>Ballot submitted</h1>
          <p>Your vote was recorded without linking it to your identity.</p>
        </section>
      </main>
    );
  }

  return (
    <main className="page page-wide">
      <section className="card selection-card">
        <h1>Anonymous ballot</h1>
        <p className="muted">
          Choose one candidate per position. Your selections are recorded without
          your student identity.
        </p>
        {isOpen === false && <p className="notice">Voting is currently closed.</p>}
        {error && <p className="error" role="alert">{error}</p>}
        {isOpen && candidates.length > 0 && (
          <form onSubmit={submitBallot}>
            {positions.map((position) => (
              <fieldset className="candidate-position" key={position}>
                <legend>{position}</legend>
                {candidates.filter((candidate) => candidate.position === position).map((candidate) => (
                  <article className="ballot-candidate" key={candidate.id}>
                    <label className="candidate-option">
                      <input
                        type="radio"
                        name={`position-${position}`}
                        value={candidate.id}
                        checked={String(selected[position] || "") === String(candidate.id)}
                        onChange={() => setSelected((current) => ({ ...current, [position]: candidate.id }))}
                      />
                      <span>
                        <strong>{candidate.name}</strong>
                        {candidate.bio && <span className="muted candidate-bio">{candidate.bio}</span>}
                        {candidate.manifesto && <span className="candidate-proposal">{candidate.manifesto}</span>}
                      </span>
                    </label>
                    {candidate.proposalUrl ? (
                      <iframe
                        className="proposal-pdf"
                        src={candidate.proposalUrl}
                        title={`${candidate.name}'s ${candidate.position} proposal PDF`}
                        loading="lazy"
                      />
                    ) : (
                      <p className="notice">This candidate has not uploaded a PDF proposal.</p>
                    )}
                  </article>
                ))}
              </fieldset>
            ))}
            <button className="btn" type="submit" disabled={loading}>
              {loading ? "Submitting…" : "Submit anonymous ballot"}
            </button>
          </form>
        )}
        {isOpen && candidates.length === 0 && <p>No candidates are available.</p>}
        {!isOpen && <button className="link" onClick={() => navigate("/")}>Back to sign in</button>}
      </section>
    </main>
  );
}
