// Ballot.jsx: one candidate for each of the three positions + the emailed token.
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { getCandidates, castVote } from "../api";
import { useStatus, POSITIONS } from "../useStatus";
import Layout from "../components/Layout";

export default function Ballot() {
  const { status } = useStatus();
  const [cands, setCands] = useState([]);
  const [choice, setChoice] = useState({});
  const [token, setToken] = useState("");
  const [review, setReview] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();

  const open = status?.phase === "open";
  const ready = open && status.judging_complete;

  useEffect(() => {
    if (!open) return;
    getCandidates("student_token").then(setCands).catch((e) => setError(e.message));
  }, [open]);

  const complete = POSITIONS.every((p) => choice[p]) && token.trim().length > 0;
  const nameOf = (id) => cands.find((c) => c.id === id)?.name;

  async function submit() {
    setLoading(true);
    setError("");
    try {
      await castVote(token.trim(), POSITIONS.map((p) => choice[p]));
      navigate("/done");
    } catch (err) {
      setError(err.message);
      setReview(false);
    } finally {
      setLoading(false);
    }
  }

  if (!status) return <Layout><div className="card"><p className="muted">Loading...</p></div></Layout>;
  if (!open) return <Layout><div className="card"><h1>Ballot not available</h1><p>Voting is {status.phase === "closed" ? "closed" : "not open yet"}.</p></div></Layout>;
  if (!ready) return <Layout><div className="card"><h1>Ballot not available</h1><p>Voting starts after both judges finish scoring every candidate.</p></div></Layout>;

  return (
    <Layout>
      <div className="card">
        <h1>Official ballot</h1>
        <p className="muted">Choose one candidate for each position. You cannot change your vote after you submit.</p>

        {POSITIONS.map((pos) => (
          <fieldset key={pos} className="position" style={{ border: 0, padding: 0, margin: "0 0 18px" }}>
            <legend><h2>{pos}</h2></legend>
            {cands.filter((c) => c.position === pos).map((c) => (
              <label key={c.id} className={`option ${choice[pos] === c.id ? "selected" : ""}`}>
                <input type="radio" name={pos} checked={choice[pos] === c.id} onChange={() => setChoice({ ...choice, [pos]: c.id })} />
                <span>
                  <strong>{c.name}</strong>
                  {c.judge_score != null && <> <span className="pill">Judges: {c.judge_score}/20</span></>}
                  <span className="meta" style={{ display: "block" }}>{c.bio}</span>
                  <span className="meta" style={{ display: "block" }}>{c.manifesto}</span>
                </span>
              </label>
            ))}
          </fieldset>
        ))}

        <label htmlFor="tok">Voting token from your email</label>
        <input id="tok" className="token-input" placeholder="XXXX-XXXX-XXXX-XXXX-..." value={token} onChange={(e) => setToken(e.target.value)} autoComplete="off" />

        {error && <p className="error" role="alert">{error}</p>}

        {!review ? (
          <button className="btn" disabled={!complete} onClick={() => setReview(true)}>Review my ballot</button>
        ) : (
          <>
            <div className="warning">
              <strong>Confirm your choices</strong>
              <ul>{POSITIONS.map((p) => <li key={p}>{p}: <strong>{nameOf(choice[p])}</strong></li>)}</ul>
              This is final.
            </div>
            <button className="btn" disabled={loading} onClick={submit}>{loading ? "Submitting..." : "Submit my vote"}</button>
            <button className="btn secondary" onClick={() => setReview(false)}>Go back and edit</button>
          </>
        )}
      </div>
    </Layout>
  );
}
