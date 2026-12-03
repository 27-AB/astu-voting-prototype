import astuLogo from "../assets/astu-logo.png";

export default function Logo({ className = "" }) {
  return (
    <img
      className={`astu-logo ${className}`.trim()}
      src={astuLogo}
      alt="Adama Science and Technology University"
    />
  );
}
