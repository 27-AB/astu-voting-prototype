import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  getElectionStatus,
  logout,
  startElectionAssessment,
  submitElectionRegistration,
} from "../api";
import Logo from "../components/Logo";

export default function RepresentativeSelection() {
  const [status, setStatus] = useState(null);
  const [assessment, setAssessment] = useState(null);
  const [answers, setAnswers] = useState({});
  const [remainingMs, setRemainingMs] = useState(0);
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();

  useEffect(() => {
    getElectionStatus()
      .then(setStatus)
      .catch((requestError) => setError(requestError.message));
  }, []);

  useEffect(() => {
    if (!assessment) return undefined;
    const updateRemaining = () => {
      setRemainingMs(
        Math.max(0, assessment.maxTimeMs - (Date.now() - assessment.startedAt)),
      );
    };
    updateRemaining();
    const timer = window.setInterval(updateRemaining, 250);
    return () => window.clearInterval(timer);
  }, [assessment]);

  async function beginAssessment() {
    setError("");
    setLoading(true);
    try {
      const started = await startElectionAssessment();
      setAssessment(started);
      setAnswers({});
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoading(false);
    }
  }

  async function submitAssessment(event) {
    event.preventDefault();
    setError("");
    setLoading(true);
    try {
      const registration = await submitElectionRegistration(
        assessment.assessmentId,
        answers,
      );
      setResult(registration);
      setAssessment(null);
      setStatus((current) => ({ ...current, registered: true }));
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoading(false);
    }
  }

  function signOut() {
    logout();
    navigate("/");
  }

  if (error && !status) {
    return (
      <main className="page">
        <section className="card">
          <p className="error">{error}</p>
          <button className="btn secondary" onClick={() => navigate("/eligibility")}>
            Back
          </button>
        </section>
      </main>
    );
  }
  if (!status) {
    return (
      <main className="page">
        <section className="card"><p className="muted">Checking selection status…</p></section>
      </main>
    );
  }

  return (
    <main className="page page-wide">
      <section className="card selection-card">
        <Logo className="selection-logo" />
        <p className="eyebrow">Class representative selection</p>
        <h1>Section {status.sectionId}</h1>
        <p className="muted">
          Eligible students are ranked by attendance, a timed situational assessment,
          and verified campus engagement. CGPA is only used for eligibility.
        </p>

        {result && (
          <div className="notice success-notice" role="status">
            <strong>Registration complete.</strong>
            <p>Your anonymous registration ID is shown only to you:</p>
            <code className="anonymous-id">{result.anonymousId}</code>
          </div>
        )}

        {!result && status.registered && (
          <div className="notice success-notice" role="status">
            Your registration is recorded anonymously.
          </div>
        )}

        {status.registrationClosed && (
          <div className="notice">
            Registration for this section is closed. Final results are available from the
            electoral board.
          </div>
        )}

        {!status.registered && !status.registrationClosed && !assessment && (
          <>
            <div className="notice">
              You will have up to five minutes for ten situational questions. Your answer
              score and elapsed time are recorded by the server.
            </div>
            <button className="btn" onClick={beginAssessment} disabled={loading}>
              {loading ? "Starting…" : "Start timed assessment"}
            </button>
          </>
        )}

        {assessment && (
          <form onSubmit={submitAssessment}>
            <div className="assessment-heading">
              <h2>Situational assessment</h2>
              <strong className={remainingMs === 0 ? "timer expired" : "timer"}>
                {Math.floor(remainingMs / 60000)}:
                {String(Math.floor((remainingMs % 60000) / 1000)).padStart(2, "0")}
              </strong>
            </div>
            <p className="muted">Select one answer per question. Unanswered questions score as incorrect.</p>
            {assessment.questions.map((question, index) => (
              <fieldset className="question" key={question.id}>
                <legend>{index + 1}. {question.prompt}</legend>
                {question.options.map((option) => (
                  <label className="answer-option" key={option.id}>
                    <input
                      type="radio"
                      name={question.id}
                      value={option.id}
                      checked={answers[question.id] === option.id}
                      onChange={() => setAnswers((current) => ({
                        ...current,
                        [question.id]: option.id,
                      }))}
                    />
                    <span>{option.text}</span>
                  </label>
                ))}
              </fieldset>
            ))}
            {error && <p className="error" role="alert">{error}</p>}
            <button className="btn" type="submit" disabled={loading}>
              {loading ? "Submitting…" : "Submit assessment and register"}
            </button>
          </form>
        )}

        {error && status && <p className="error" role="alert">{error}</p>}
        <button className="link" onClick={() => navigate("/eligibility")}>Back to eligibility</button>
        <button className="link" onClick={signOut}>Sign out</button>
      </section>
    </main>
  );
}
