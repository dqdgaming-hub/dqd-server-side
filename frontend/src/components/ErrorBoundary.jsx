import { Home, RefreshCcw, TriangleAlert } from "lucide-react";
import { Component } from "react";
import { reportCrash } from "../lib/visitor";

/**
 * Catches a crash while drawing the page, reports it (Vitals → Crash reports) and shows a friendly screen
 * instead of a blank page. Plain links/reload are used because the router itself may be what crashed.
 */
export default class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    if (import.meta.env.PROD) reportCrash("react", error, { component_stack: String(info?.componentStack || "").slice(0, 2000) });
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <section role="alert" className="container" style={{ minHeight: "80vh", display: "grid", placeItems: "center", textAlign: "center", padding: "40px 20px" }}>
        <div className="empty">
          <div className="ico"><TriangleAlert size={28} /></div>
          <h1 style={{ fontSize: 30, color: "var(--text)" }}>Something went wrong</h1>
          <p style={{ maxWidth: 420, margin: "10px auto 24px" }}>
            This page hit a glitch. We've been told about it automatically. Reload to try again, or head back home.
          </p>
          <div className="row" style={{ justifyContent: "center", gap: 10, flexWrap: "wrap" }}>
            <button type="button" className="btn primary lg" onClick={() => window.location.reload()}><RefreshCcw size={18} /> Reload</button>
            <a href="/" className="btn lg"><Home size={18} /> Back to home</a>
          </div>
        </div>
      </section>
    );
  }
}
