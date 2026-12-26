import { useEffect, useRef, useState } from "react";
import {
  Link,
  NavLink,
  Route,
  Routes,
  useLocation,
  useNavigate,
} from "react-router";
import type { Locale } from "../supabase/functions/_shared/input";
import { Action, Title } from "./components/ui";
import { catalogue } from "./domain/catalogue";
import type { WorkoutPlan } from "./domain/types";
import { defaultPlan, type Exercise, type SessionStatus } from "./screens/demo";
import { Onboarding, Settings, Welcome } from "./screens/Setup";
import {
  Adjustment,
  ClosedWorkout,
  History,
  Plan,
  Summary,
  Today,
  Workout,
} from "./screens/Training";
import { VoiceTest } from "./voice/VoiceTest";

const navigation = [
  ["/today", "Today"],
  ["/plan", "Plan"],
  ["/history", "History"],
  ["/settings", "Settings"],
];
const painKey = "sunobhai-demo-pain-stop";

function initialStatus(): SessionStatus {
  try {
    return sessionStorage.getItem(painKey) === "true"
      ? "pain-stopped"
      : "ready";
  } catch {
    return "ready";
  }
}

export function App() {
  const { pathname } = useLocation();
  const path = pathname.toLowerCase().replace(/\/+$/, "") || "/";
  const navigate = useNavigate();
  const main = useRef<HTMLElement>(null);
  const lastPath = useRef(pathname);
  const [status, setStatus] = useState(initialStatus);
  const [plan, setPlan] = useState(defaultPlan);
  const [session, setSession] = useState<{
    plan: WorkoutPlan;
    exercises: readonly Exercise[];
  } | null>(null);
  const [until, setUntil] = useState(0);
  const [locale, setLocale] = useState<Locale>("en-IN");
  const [audio, setAudio] = useState(false);
  const [consent, setConsent] = useState(false);
  const [sampleReps, setSampleReps] = useState<number | null>(8);
  const [offline, setOffline] = useState(() => !navigator.onLine);
  const training = path === "/workout" || path === "/adjustment";
  const dedicated =
    training || ["/", "/onboarding", "/voice-test"].includes(path);
  const pain = status === "pain-stopped";
  const closed = pain || status === "ended";
  const sessionPlan = session?.plan ?? plan;
  const exercises: readonly Exercise[] = session?.exercises ?? plan.exercises;
  const current = exercises.find((exercise) => exercise.reps === undefined);
  const alternative =
    current?.equipment === "Machines"
      ? catalogue.exercises.find(
          (candidate) =>
            current.alternatives.includes(candidate.id) &&
            sessionPlan.preferences.equipment.includes(candidate.equipment) &&
            !exercises.some((exercise) => exercise.id === candidate.id),
        )
      : undefined;

  useEffect(() => {
    function updateNetwork() {
      setOffline(!navigator.onLine);
    }
    function restorePainStop() {
      if (initialStatus() === "pain-stopped") setStatus("pain-stopped");
    }
    window.addEventListener("online", updateNetwork);
    window.addEventListener("offline", updateNetwork);
    window.addEventListener("pageshow", restorePainStop);
    return () => {
      window.removeEventListener("online", updateNetwork);
      window.removeEventListener("offline", updateNetwork);
      window.removeEventListener("pageshow", restorePainStop);
    };
  }, []);

  useEffect(() => {
    if (training && status === "ready") {
      setSession({ plan, exercises: plan.exercises });
      setStatus((previous) => (previous === "ready" ? "active" : previous));
    }
  }, [training, status, plan]);

  function focusContent() {
    const title = main.current?.querySelector("h1[tabindex]");
    if (title instanceof HTMLElement) title.focus();
    else main.current?.focus();
  }

  useEffect(() => {
    if (lastPath.current !== pathname) {
      lastPath.current = pathname;
      window.scrollTo(0, 0);
      focusContent();
    }
  }, [pathname]);

  function stopForPain() {
    setStatus("pain-stopped");
    setUntil(0);
    try {
      // shortcut: tab-scoped demo latch, replace with the workout store in Task 07.
      sessionStorage.setItem(painKey, "true");
    } catch {
      // The current tab still stops when browser storage is unavailable.
    }
  }

  function clearDemo() {
    setSession(null);
    setUntil(0);
    setStatus((previous) => (previous === "pain-stopped" ? previous : "ready"));
    setPlan(defaultPlan);
    setLocale("en-IN");
    setAudio(false);
    setConsent(false);
    setSampleReps(null);
  }

  function logSet(reps: number | null) {
    if (closed || !current) return;
    replaceExercise(current, { ...current, reps });
    if (reps !== null)
      setUntil(Date.now() + sessionPlan.template.restSeconds * 1000);
  }

  function replaceExercise(exercise: Exercise, replacement: Exercise) {
    setSession(
      (previous) =>
        previous && {
          ...previous,
          exercises: previous.exercises.map((item) =>
            item === exercise ? replacement : item,
          ),
        },
    );
  }

  return (
    <div className={dedicated ? "app dedicated" : "app dashboard"}>
      <a
        href="#content"
        className="skip-link"
        onClick={(event) => {
          event.preventDefault();
          focusContent();
        }}
      >
        Skip to content
      </a>
      <header className="rail">
        <Link className="brand" to={dedicated ? "/" : "/today"}>
          FitRaho
        </Link>
        {dedicated && path !== "/" && (
          <Link className="rail-action" to="/today">
            Today
          </Link>
        )}
        {!dedicated && (
          <nav className="navigation" aria-label="Main navigation">
            {navigation.map(([url, name]) => (
              <NavLink key={url} to={url}>
                {name}
              </NavLink>
            ))}
          </nav>
        )}
      </header>
      <main
        id="content"
        ref={main}
        tabIndex={-1}
        className={training && !closed ? "with-pain-bar" : undefined}
      >
        {path !== "/voice-test" && (
          <p
            role="status"
            className={offline ? "feedback offline" : "visually-hidden"}
          >
            {offline
              ? "You’re offline. Manual controls still work on this page."
              : ""}
          </p>
        )}
        <Routes>
          <Route
            path="/"
            element={<Welcome locale={locale} onLocale={setLocale} />}
          />
          <Route
            path="/onboarding"
            element={
              <Onboarding
                preferences={plan.preferences}
                onSave={(value) => {
                  setPlan(value);
                  navigate("/plan");
                }}
              />
            }
          />
          <Route
            path="/today"
            element={
              <Today
                status={status}
                exercises={exercises}
                targetMinutes={sessionPlan.template.minutes}
                trainingDays={plan.preferences.days}
              />
            }
          />
          <Route path="/plan" element={<Plan plan={plan} />} />
          <Route
            path="/workout"
            element={
              closed ? (
                <ClosedWorkout pain={pain} />
              ) : (
                <Workout
                  exercises={exercises}
                  until={until}
                  offline={offline}
                  consent={consent}
                  onConsent={() => setConsent(true)}
                  onSet={logSet}
                  onEnd={() => {
                    setStatus("ended");
                    setUntil(0);
                    navigate("/summary");
                  }}
                />
              )
            }
          />
          <Route
            path="/adjustment"
            element={
              closed ? (
                <ClosedWorkout pain={pain} />
              ) : (
                <Adjustment
                  current={current}
                  alternative={alternative}
                  onConfirm={(change) => {
                    if (closed || !current) return;
                    if (change === "skip") logSet(null);
                    else if (alternative) replaceExercise(current, alternative);
                    navigate("/workout", { replace: true });
                  }}
                />
              )
            }
          />
          <Route
            path="/summary"
            element={<Summary exercises={exercises} status={status} />}
          />
          <Route
            path="/history"
            element={
              <History
                exercises={closed ? exercises : []}
                sampleReps={sampleReps}
                onCorrect={(name, reps) => {
                  if (name === "Sample leg press") setSampleReps(reps);
                  else {
                    const exercise = exercises.find(
                      (item) => item.name === name,
                    );
                    if (exercise)
                      replaceExercise(exercise, { ...exercise, reps });
                  }
                }}
              />
            }
          />
          <Route
            path="/settings"
            element={
              <Settings
                locale={locale}
                onLocale={setLocale}
                audio={audio}
                consent={consent}
                onAudio={setAudio}
                onConsent={setConsent}
                onClear={clearDemo}
              />
            }
          />
          <Route path="/voice-test" element={<VoiceTest />} />
          <Route
            path="*"
            element={
              <>
                <Title>Page not found</Title>
                <Action to="/">Back to home</Action>
              </>
            }
          />
        </Routes>
        {training && !closed && (
          <div className="pain-bar">
            <button type="button" className="danger" onClick={stopForPain}>
              Pain / Stop session
            </button>
          </div>
        )}
      </main>
    </div>
  );
}
