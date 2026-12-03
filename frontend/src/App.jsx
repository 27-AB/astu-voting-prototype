// App.jsx: decides which page to show for each web address (route).
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import Login from "./pages/Login";
import Eligibility from "./pages/Eligibility";
import Token from "./pages/Token";
import RepresentativeSelection from "./pages/RepresentativeSelection";
import RepresentativeAdmin from "./pages/RepresentativeAdmin";
import Ballot from "./pages/Ballot";
import AdminDashboard from "./pages/AdminDashboard";
import JudgeDashboard from "./pages/JudgeDashboard";
import CandidateApplication from "./pages/CandidateApplication";

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        {/* "/" is the first page people see */}
        <Route path="/" element={<Login />} />
        <Route path="/eligibility" element={<Eligibility />} />
        <Route path="/token" element={<Token />} />
        <Route path="/ballot" element={<Ballot />} />
        <Route path="/candidate/apply" element={<CandidateApplication />} />
        <Route path="/representatives" element={<RepresentativeSelection />} />
        <Route path="/representatives/admin" element={<RepresentativeAdmin />} />
        <Route path="/admin" element={<AdminDashboard />} />
        <Route path="/judges" element={<JudgeDashboard />} />
        {/* We will add /ballot, /done, /admin here in the next steps */}
        <Route path="*" element={<Navigate to="/" />} />
      </Routes>
    </BrowserRouter>
  );
}
