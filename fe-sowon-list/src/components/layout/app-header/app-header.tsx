import { Terminal } from "lucide-react";
import "./app-header.scss";

export const AppHeader = () => (
  <header className="sowon__header">
    <div className="sowon__brand">
      <Terminal className="sowon__brand-icon" />
      <h1>
        sowon<span>_list</span>
      </h1>
      <span className="sowon__cursor" aria-hidden />
    </div>
    <p className="sowon__tagline">&gt; scan the stores. lock your targets. wait for the drop.</p>
  </header>
);
