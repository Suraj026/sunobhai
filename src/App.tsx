import { Link, Route, Routes } from "react-router";
import { VoiceTest } from "./voice/VoiceTest";

const routes = [
  ["/onboarding", "Onboarding"],
  ["/plan", "Plan"],
  ["/workout", "Workout"],
  ["/history", "History"],
  ["/summary", "Summary"],
  ["/settings", "Settings"],
];

export function App() {
  return (
    <main>
      <Routes>
        <Route path="/voice-test" element={<VoiceTest />} />
        <Route
          path="/"
          element={
            <>
              <h1>SunoBhai</h1>
              <p>A gym companion for building a workout routine.</p>
              <Link to="/onboarding">Get started</Link>
            </>
          }
        />
        {routes.map(([path, heading]) => (
          <Route
            key={path}
            path={path}
            element={
              <>
                <h1>{heading}</h1>
                <Link to="/">Back to home</Link>
              </>
            }
          />
        ))}
        <Route
          path="*"
          element={
            <>
              <h1>Page not found</h1>
              <Link to="/">Back to home</Link>
            </>
          }
        />
      </Routes>
    </main>
  );
}
