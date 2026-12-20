import { lazy, Suspense } from "react";
import { Empty, Skeleton } from "../components/ui";

/**
 * The arcade (all games, the sound synth) is its own chunk: it downloads only when someone opens /arcade or the
 * "play while you wait" screen, so it never adds weight to the rest of the site.
 */
function ArcadeUnavailable() {
  return (
    <Empty icon="Gamepad2" title="The arcade didn't load" action={<button type="button" className="btn" onClick={() => window.location.reload()}>Reload</button>}>
      Check your connection and try again.
    </Empty>
  );
}

const Arcade = lazy(() => import("./Arcade").catch(() => ({ default: ArcadeUnavailable })));

function ArcadeSkeleton({ compact }) {
  return (
    <div className="arcade-grid" style={{ gridTemplateColumns: `repeat(auto-fill, minmax(min(100%, ${compact ? 210 : 260}px), 1fr))` }} aria-busy="true" aria-label="Loading games">
      {Array.from({ length: 6 }, (_, i) => <Skeleton key={i} h={compact ? 200 : 254} r={26} />)}
    </div>
  );
}

export default function LazyArcade(props) {
  return <Suspense fallback={<ArcadeSkeleton compact={props.compact} />}><Arcade {...props} /></Suspense>;
}
