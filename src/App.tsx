import { useEffect, useRef, useState } from "react";
import { I18nextProvider, useTranslation } from "react-i18next";
import {
  Link,
  NavLink,
  Route,
  Routes,
  useLocation,
  useNavigate,
} from "react-router";
import type { Locale } from "../supabase/functions/_shared/input";
import { Action, LanguageField, Title } from "./components/ui";
import { catalogue, templates } from "./domain/catalogue";
import {
  confirmAction,
  correctSet,
  proposeAction,
  startSession,
  stopForPain,
  type Intent,
  type Proposal,
  type WorkoutSession,
} from "./domain/workout";
import { translations } from "./i18n";
import { usePwa } from "./pwa";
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
import { emptyWorkout, hasOpenWorkout } from "./storage/workout-store";
import { useWorkout } from "./storage/use-workout";
import { VoiceTest } from "./voice/VoiceTest";

const navigation = [
  ["/today", "today"],
  ["/plan", "plan"],
  ["/history", "history"],
  ["/settings", "settings"],
] as const;

const legacyPainKey = "sunobhai-demo-pain-stop";

function hasLegacyPainStop() {
  try {
    return sessionStorage.getItem(legacyPainKey) === "true";
  } catch {
    return false;
  }
}

function apply(session: WorkoutSession, intent: Intent): WorkoutSession {
  const result = proposeAction(session, intent);
  return result.ok && "proposal" in result
    ? confirmAction(session, result.proposal).session
    : session;
}

function afterLog(before: WorkoutSession, logged: WorkoutSession) {
  return before.exercises.some(
    ({ id, status }) => status === "planned" && id !== before.currentExerciseId,
  )
    ? apply(logged, { type: "advance" })
    : logged;
}

export function App() {
  const { pathname } = useLocation();
  const path = pathname.toLowerCase().replace(/\/+$/, "") || "/";
  const navigate = useNavigate();
  const main = useRef<HTMLElement>(null);
  const lastPath = useRef(pathname);
  const startedOnRoute = useRef(false);
  const legacyChecked = useRef(false);
  const [until, setUntil] = useState(0);
  const [urgentSession, setUrgentSession] = useState<string | null>(null);
  const [offline, setOffline] = useState(() => !navigator.onLine);
  const { snapshot, status: storage, update, retry, canUpdate } = useWorkout();
  const pwa = usePwa();
  const {
    locale,
    audioEnabled: audio,
    micEnabled: consent,
    sampleReps,
    sessions,
  } = snapshot;
  const i18n = translations[locale];
  const { t } = i18n;
  const plan = snapshot.plan ?? defaultPlan;
  const session = sessions.at(-1);
  const status: SessionStatus =
    session?.status === "completed" ? "ended" : (session?.status ?? "ready");
  const training = path === "/workout" || path === "/adjustment";
  const dedicated =
    training || ["/", "/onboarding", "/voice-test"].includes(path);
  const pain = status === "pain-stopped";
  const voiceWorkout = path === "/voice-test" && status === "active";
  const closed = pain || status === "ended";
  const exercises: readonly Exercise[] = session
    ? session.exercises.flatMap((instance) => {
        const exercise = catalogue.exercises.find(
          ({ id }) => id === instance.catalogueId,
        );
        if (!exercise || instance.status === "replaced") return [];
        const set = session.sets.find(
          ({ exerciseId }) => exerciseId === instance.id,
        );
        return [
          {
            ...exercise,
            reps:
              set?.reps ?? (instance.status === "skipped" ? null : undefined),
          },
        ];
      })
    : plan.exercises;
  const current = exercises.find((exercise) => exercise.reps === undefined);
  const swap =
    session &&
    current?.equipment === "Machines" &&
    proposeAction(session, { type: "equipment_unavailable" });
  const alternative =
    swap && swap.ok && "proposal" in swap
      ? catalogue.exercises.find(
          ({ id }) => id === swap.proposal.change.replacement?.catalogueId,
        )
      : undefined;

  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);

  useEffect(() => {
    function updateNetwork() {
      setOffline(!navigator.onLine);
    }
    window.addEventListener("online", updateNetwork);
    window.addEventListener("offline", updateNetwork);
    return () => {
      window.removeEventListener("online", updateNetwork);
      window.removeEventListener("offline", updateNetwork);
    };
  }, []);

  function startWorkout(recoverPain = false) {
    update(
      (latest) => {
        if (latest.sessions.length) return latest;
        const now = new Date();
        const localDate = new Date(
          now.getTime() - now.getTimezoneOffset() * 60_000,
        )
          .toISOString()
          .slice(0, 10);
        const sessionPlan = latest.plan ?? defaultPlan;
        const previewPlan = {
          ...sessionPlan,
          template: { ...sessionPlan.template, sets: 1 },
        };
        const started = startSession(previewPlan, {
          id: crypto.randomUUID(),
          startedAt: now.toISOString(),
          localDate,
        });
        return {
          ...latest,
          sessions: [
            {
              ...(recoverPain ? stopForPain(started).session : started),
              targetMinutes: sessionPlan.template.minutes,
            },
          ],
        };
      },
      recoverPain ? "pain" : "edit",
    );
  }

  useEffect(() => {
    if (!training) startedOnRoute.current = false;
    if (storage === "loading") return;
    if (!legacyChecked.current) {
      legacyChecked.current = true;
      // Clearing demo data also invalidates the old tab-scoped pain flag.
      if (sampleReps !== null && !session && hasLegacyPainStop()) {
        if (training) startedOnRoute.current = true;
        startWorkout(true);
        return;
      }
    }
    if (!training || startedOnRoute.current) return;
    startedOnRoute.current = true;
    if (!session) startWorkout();
  });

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

  function changeSession(
    change: (current: WorkoutSession) => WorkoutSession,
    pain = false,
  ) {
    update(
      (latest) => {
        const current = latest.sessions.at(-1);
        if (
          !session ||
          !current ||
          current.id !== session.id ||
          (!pain &&
            (session.revision !== current.revision ||
              session.status !== current.status))
        )
          return latest;
        const next = change(current);
        if (next === current) return latest;
        return { ...latest, sessions: [...latest.sessions.slice(0, -1), next] };
      },
      pain ? "pain" : "edit",
    );
  }

  function stopWorkout() {
    changeSession((current) => stopForPain(current).session, true);
    setUntil(0);
  }

  function clearDemo() {
    update(() => ({ ...emptyWorkout(), sampleReps: null }), "clear");
    setUntil(0);
  }

  function changeLocale(locale: Locale) {
    update((latest) =>
      latest.locale === locale ? latest : { ...latest, locale },
    );
  }

  function logSet(reps: number) {
    if (!session) return;
    changeSession((current) => {
      const logged = apply(current, {
        type: "log_set",
        values: { reps },
        loggedAt: new Date().toISOString(),
      });
      return afterLog(current, logged);
    });
    const instance = session.exercises.find(
      ({ id }) => id === session.currentExerciseId,
    );
    if (instance) setUntil(Date.now() + instance.restSeconds * 1000);
  }

  function confirmVoice(proposal: Proposal) {
    if (!session) return;
    const result = confirmAction(session, proposal);
    if (!result.ok) return;
    const logged = proposal.intent.type === "log_set";
    changeSession((current) => {
      const confirmed = confirmAction(current, proposal);
      return logged && confirmed.ok
        ? afterLog(current, confirmed.session)
        : confirmed.session;
    });
    const exercise = session.exercises.find(
      ({ id }) => id === proposal.exerciseId,
    );
    if (logged && exercise) setUntil(Date.now() + exercise.restSeconds * 1000);
  }

  function resumeWorkout() {
    changeSession((current) => apply(current, { type: "resume" }));
    if (path === "/adjustment") navigate("/workout", { replace: true });
  }

  const waitingForWorkout = training && (!session || status === "paused");
  const updateAllowed = storage === "saved" && !hasOpenWorkout(snapshot);

  if (storage === "loading") {
    return (
      <main className="app">
        <p role="status">{t("loading")}</p>
      </main>
    );
  }

  const content = (
    <div className={dedicated ? "app dedicated" : "app dashboard"}>
      <a
        href="#content"
        className="skip-link"
        onClick={(event) => {
          event.preventDefault();
          focusContent();
        }}
      >
        {t("skipContent")}
      </a>
      <header className="rail">
        <Link className="brand" to={dedicated ? "/" : "/today"}>
          FitRaho
        </Link>
        {dedicated && path !== "/" && (
          <Link className="rail-action" to="/today">
            {t("today")}
          </Link>
        )}
        {training && <LanguageField value={locale} onChange={changeLocale} />}
        {!dedicated && (
          <nav className="navigation" aria-label={t("mainNavigation")}>
            {navigation.map(([url, name]) => (
              <NavLink key={url} to={url}>
                {t(name)}
              </NavLink>
            ))}
          </nav>
        )}
      </header>
      <main
        id="content"
        ref={main}
        tabIndex={-1}
        className={
          (training || voiceWorkout) && session && !closed
            ? "with-pain-bar"
            : undefined
        }
      >
        {path !== "/voice-test" && (
          <p
            role="status"
            className={offline ? "feedback offline" : "visually-hidden"}
          >
            {offline ? t("offline") : ""}
          </p>
        )}
        {pwa.offlineReady && !offline && (
          <p className="feedback" role="status">
            {t("offlineReady")}
          </p>
        )}
        {pwa.updateReady && (
          <div className="feedback">
            <p role="status">
              {updateAllowed ? t("updateReady") : t("updateWaiting")}
            </p>
            {updateAllowed && (
              <button type="button" onClick={() => void pwa.update(canUpdate)}>
                {t("updateApp")}
              </button>
            )}
          </div>
        )}
        {(storage === "unsaved" || storage === "conflict") && (
          <div className="feedback error">
            <p role="alert">
              {storage === "conflict"
                ? t("storageConflict")
                : t("storageError")}
            </p>
            <button type="button" className="secondary" onClick={retry}>
              {storage === "conflict" ? t("loadSaved") : t("retrySaving")}
            </button>
          </div>
        )}
        {storage === "saved" && snapshot.storageRevision > 0 && (
          <p className="feedback" role="status">
            {t("workoutSaved")}
          </p>
        )}
        <Routes>
          <Route
            path="/"
            element={<Welcome locale={locale} onLocale={changeLocale} />}
          />
          <Route
            path="/onboarding"
            element={
              <Onboarding
                key={plan.id}
                preferences={plan.preferences}
                onSave={(value) => {
                  update((latest) => ({ ...latest, plan: value }));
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
                targetMinutes={session?.targetMinutes ?? plan.template.minutes}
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
              ) : waitingForWorkout ? (
                <PausedWorkout
                  paused={status === "paused"}
                  onContinue={session ? resumeWorkout : () => startWorkout()}
                />
              ) : (
                <Workout
                  key={session?.revision}
                  exercises={exercises}
                  until={until}
                  offline={offline}
                  consent={consent}
                  onConsent={() =>
                    update((latest) => ({ ...latest, micEnabled: true }))
                  }
                  onSet={logSet}
                  onEnd={() => {
                    changeSession((current) => apply(current, { type: "end" }));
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
              ) : waitingForWorkout ? (
                <PausedWorkout
                  paused={status === "paused"}
                  onContinue={session ? resumeWorkout : () => startWorkout()}
                />
              ) : (
                <Adjustment
                  key={session?.revision}
                  current={current}
                  alternative={alternative}
                  onConfirm={(change) => {
                    changeSession((current) =>
                      apply(current, {
                        type:
                          change === "skip" ? "skip" : "equipment_unavailable",
                      }),
                    );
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
                onCorrect={(id, reps) => {
                  if (id === "sample") {
                    update((latest) => ({ ...latest, sampleReps: reps }));
                  } else {
                    const instance = session?.exercises.find(
                      (item) =>
                        item.catalogueId === id && item.status !== "replaced",
                    );
                    const set = session?.sets.find(
                      (item) => item.exerciseId === instance?.id,
                    );
                    if (set)
                      changeSession(
                        (current) =>
                          correctSet(current, set.id, { ...set, reps }).session,
                      );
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
                onLocale={changeLocale}
                audio={audio}
                consent={consent}
                onAudio={(audioEnabled) =>
                  update((latest) => ({ ...latest, audioEnabled }))
                }
                onConsent={(micEnabled) =>
                  update((latest) => ({ ...latest, micEnabled }))
                }
                onClear={clearDemo}
                onInstall={pwa.install}
              />
            }
          />
          <Route
            path="/voice-test"
            element={
              pain ? (
                <ClosedWorkout pain urgent={urgentSession === session?.id} />
              ) : (
                <VoiceTest
                  locale={locale}
                  onLocale={changeLocale}
                  session={session}
                  template={
                    templates.find(
                      ({ minutes }) => minutes === session?.targetMinutes,
                    ) ?? plan.template
                  }
                  onConfirm={confirmVoice}
                  onPain={(urgent) => {
                    if (urgent && session) setUrgentSession(session.id);
                    stopWorkout();
                  }}
                />
              )
            }
          />
          <Route
            path="*"
            element={
              <>
                <Title>{t("pageMissing")}</Title>
                <Action to="/">{t("backHome")}</Action>
              </>
            }
          />
        </Routes>
        {(training || voiceWorkout) && session && !closed && (
          <div className="pain-bar">
            <button type="button" className="danger" onClick={stopWorkout}>
              {t("painStop")}
            </button>
          </div>
        )}
      </main>
    </div>
  );
  return <I18nextProvider i18n={i18n}>{content}</I18nextProvider>;
}

function PausedWorkout({
  paused,
  onContinue,
}: {
  paused: boolean;
  onContinue: () => void;
}) {
  const { t } = useTranslation();
  return (
    <>
      <Title>{t("workout")}</Title>
      {paused && <p>{t("paused")}</p>}
      <button type="button" onClick={onContinue}>
        {paused ? t("resumeWorkout") : t("startWorkout")}
      </button>
    </>
  );
}
