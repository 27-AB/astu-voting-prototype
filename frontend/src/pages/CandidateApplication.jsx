import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  getCandidates,
  getMyCandidateApplication,
  logout,
  submitCandidateApplication,
} from "../api";

const MAX_PROPOSAL_SIZE_BYTES = 4 * 1024 * 1024;

function readPdfAsBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || "");
      const separator = result.indexOf(",");
      if (separator < 0) {
        reject(new Error("Could not read the selected PDF."));
        return;
      }
      resolve(result.slice(separator + 1));
    };
    reader.onerror = () => reject(new Error("Could not read the selected PDF."));
    reader.readAsDataURL(file);
  });
}

export default function CandidateApplication() {
  const [positions, setPositions] = useState([]);
  const [application, setApplication] = useState(null);
  const [position, setPosition] = useState("");
  const [bio, setBio] = useState("");
  const [manifesto, setManifesto] = useState("");
  const [file, setFile] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();

  useEffect(() => {
    Promise.all([getCandidates(), getMyCandidateApplication()])
      .then(([candidates, currentApplication]) => {
        const options = [...new Set(candidates.map((candidate) => candidate.position))];
        setPositions(options);
        setPosition(options[0] || "");
        setApplication(currentApplication);
      })
      .catch((requestError) => setError(requestError.message));
  }, []);

  async function submit(event) {
    event.preventDefault();
    setError("");
    if (!file) {
      setError("Choose your proposal as a PDF file.");
      return;
    }
    if (file.type !== "application/pdf" && !file.name.toLowerCase().endsWith(".pdf")) {
      setError("The proposal must be a PDF file.");
      return;
    }
    if (file.size === 0 || file.size > MAX_PROPOSAL_SIZE_BYTES) {
      setError("The proposal PDF must be between 1 byte and 4 MB.");
      return;
    }

    setLoading(true);
    try {
      const proposalPdfBase64 = await readPdfAsBase64(file);
      const submittedApplication = await submitCandidateApplication({
        position,
        bio,
        manifesto,
        proposalPdfBase64,
      });
      setApplication({ submitted: true, ...submittedApplication });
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

  return (
    <main className="page page-wide">
      <section className="card selection-card">
        <h1>Candidate proposal application</h1>
        <p className="muted">
          Upload your proposal as a PDF. Judges and voters can read it in their
          browsers by scrolling through the document.
        </p>
        {error && <p className="error" role="alert">{error}</p>}
        {application?.submitted ? (
          <>
            <div className="notice success-notice" role="status">
              Application submitted for <strong>{application.position}</strong>.
            </div>
            {application.proposalUrl && (
              <iframe
                className="proposal-pdf"
                src={application.proposalUrl}
                title={`Your ${application.position} proposal PDF`}
              />
            )}
          </>
        ) : positions.length > 0 ? (
          <form onSubmit={submit}>
            <label htmlFor="candidate-position">Position</label>
            <select
              id="candidate-position"
              value={position}
              onChange={(event) => setPosition(event.target.value)}
              required
            >
              {positions.map((candidatePosition) => (
                <option key={candidatePosition} value={candidatePosition}>
                  {candidatePosition}
                </option>
              ))}
            </select>

            <label htmlFor="candidate-bio">Short biography (optional)</label>
            <textarea
              id="candidate-bio"
              value={bio}
              onChange={(event) => setBio(event.target.value)}
              maxLength={2000}
              rows={3}
            />

            <label htmlFor="candidate-manifesto">Proposal summary (optional)</label>
            <textarea
              id="candidate-manifesto"
              value={manifesto}
              onChange={(event) => setManifesto(event.target.value)}
              maxLength={5000}
              rows={4}
            />

            <label htmlFor="candidate-proposal-pdf">Proposal PDF (maximum 4 MB)</label>
            <input
              id="candidate-proposal-pdf"
              type="file"
              accept="application/pdf,.pdf"
              onChange={(event) => setFile(event.target.files?.[0] || null)}
              required
            />
            {file && <p className="muted">Selected: {file.name} ({(file.size / 1024).toFixed(0)} KB)</p>}

            <button className="btn" type="submit" disabled={loading}>
              {loading ? "Submitting application…" : "Submit candidate application"}
            </button>
          </form>
        ) : (
          <p>No candidate positions are currently available.</p>
        )}
        <button className="link" onClick={() => navigate("/eligibility")}>Back to eligibility</button>
        <button className="link" onClick={signOut}>Sign out</button>
      </section>
    </main>
  );
}
