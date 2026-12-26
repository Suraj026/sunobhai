import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { useTranslation } from "react-i18next";
import {
  readback,
  type Clarification,
  type Locale,
} from "../../supabase/functions/_shared/input";
import { Action, LanguageField } from "../components/ui";
import { catalogue } from "../domain/catalogue";
import type { WorkoutTemplate } from "../domain/types";
import type { Proposal, SetValues, WorkoutSession } from "../domain/workout";
import { exerciseText } from "../i18n";
import { resolveCommand } from "./command";
import {
  requestCommand,
  requestSpeech,
  setDemoCode,
  VoiceBudgetError,
  VoiceRequestError,
} from "./client";
import { startRecording } from "./recorder";

export function VoiceTest({
  locale,
  onLocale,
  session,
  template,
  onConfirm,
  onPain,
}: {
  locale: Locale;
  onLocale: (locale: Locale) => void;
  session?: WorkoutSession;
  template: WorkoutTemplate;
  onConfirm: (proposal: Proposal) => void;
  onPain: (urgent: boolean) => void;
}) {
  const { t } = useTranslation();
  const [enabled, setEnabled] = useState(false);
  const [status, setStatus] = useState("");
  const [transcript, setTranscript] = useState("");
  const [reps, setReps] = useState<number | null>(null);
  const [send, setSend] = useState<(() => void) | null>(null);
  const [replay, setReplay] = useState<(() => void) | null>(null);
  const current = useRef<AbortController | null>(null);
  const clarification = useRef<{
    value: Clarification;
    expiry: number;
    setDetails?: Omit<SetValues, "reps">;
  } | null>(null);
  const [review, setReview] = useState<ReturnType<
    typeof resolveCommand
  > | null>(null);
  const proposal = review?.type === "proposal" ? review.proposal : null;
  const set = proposal?.change.set;
  const replacement = catalogue.exercises.find(
    ({ id }) => id === proposal?.change.replacement?.catalogueId,
  );
  const currentExercise = catalogue.exercises.find(
    ({ id }) =>
      session?.exercises.find(
        (exercise) => exercise.id === session.currentExerciseId,
      )?.catalogueId === id,
  );

  const cancel = useCallback(() => {
    current.current?.abort();
    current.current = null;
    clarification.current = null;
    setReview(null);
    setSend(null);
    setTranscript("");
    setReps(null);
    setReplay(null);
    setStatus("");
  }, []);

  useLayoutEffect(
    () => cancel(),
    [cancel, locale, session?.id, session?.revision, session?.status],
  );

  useEffect(() => {
    function hide() {
      if (document.hidden) cancel();
    }
    document.addEventListener("visibilitychange", hide);
    window.addEventListener("pagehide", cancel);
    return () => {
      document.removeEventListener("visibilitychange", hide);
      window.removeEventListener("pagehide", cancel);
      current.current?.abort();
      setDemoCode("");
    };
  }, [cancel]);

  async function speak(
    count: number,
    signal: AbortSignal,
    start: number,
    clip?: Blob,
  ) {
    setReplay(null);
    setStatus(t("preparingSpeech"));
    try {
      clip ??= await requestSpeech(
        locale,
        "reps_heard",
        { reps: count },
        signal,
      );
      if (signal.aborted) return;
      const url = URL.createObjectURL(clip);
      const audio = new Audio(url);
      function release() {
        audio.pause();
        audio.removeAttribute("src");
        audio.load();
        URL.revokeObjectURL(url);
      }
      signal.addEventListener("abort", release, { once: true });
      try {
        await audio.play();
        if (signal.aborted) return;
        const ms = Math.round(performance.now() - start);
        setStatus(t("playing", { ms }));
        await new Promise<void>((resolve, reject) => {
          audio.onended = () => resolve();
          audio.onerror = () => reject();
          signal.addEventListener("abort", () => resolve(), { once: true });
        });
        if (!signal.aborted) setStatus(t("playbackComplete", { ms }));
      } finally {
        if (!signal.aborted) release();
        signal.removeEventListener("abort", release);
      }
    } catch (error) {
      if (signal.aborted) return;
      if (error instanceof VoiceBudgetError) {
        setStatus(t("voiceBudget"));
        return;
      }
      setStatus(
        error instanceof DOMException && error.name === "TimeoutError"
          ? t("speechTimeout")
          : t("playError"),
      );
      // Autoplay denial needs play() directly inside the next tap, before any network wait.
      const ready =
        error instanceof DOMException && error.name === "NotAllowedError"
          ? clip
          : undefined;
      setReplay(() => () => speak(count, signal, performance.now(), ready));
    }
  }

  async function record() {
    const saved = clarification.current;
    cancel();
    const turn = new AbortController();
    current.current = turn;
    const { signal } = turn;
    let recorded = false;
    setStatus(t("waitingMic"));
    try {
      const recording = await startRecording(signal);
      if (signal.aborted) return;
      let start = performance.now() + 10000;
      setStatus(t("recording"));
      setSend(() => () => {
        start = performance.now();
        recording.stop();
        setSend(null);
        setStatus(t("processing"));
      });
      const audio = await recording.result;
      if (signal.aborted) return;
      recorded = true;
      setSend(null);
      setStatus(t("processing"));
      const pending = saved && saved.expiry > Date.now() ? saved : null;
      const result = await requestCommand(
        audio,
        locale,
        crypto.randomUUID(),
        signal,
        pending?.value,
      );
      if (signal.aborted) return;
      setTranscript(result.transcript);
      if (session?.status === "active") {
        const next = resolveCommand(
          result,
          locale,
          session,
          template,
          new Date().toISOString(),
          pending?.setDetails,
        );
        if (next.type === "pain_stop") {
          cancel();
          onPain(next.urgent);
          return;
        }
        if (next.type === "clarification") {
          const value = next.clarification;
          clarification.current = {
            value,
            expiry: Date.now() + 30000,
            setDetails: next.setDetails,
          };
          setStatus(
            t(
              value.missing === "reps"
                ? "askCompletedReps"
                : "askRemainingMinutes",
            ),
          );
          return;
        }
        setReview(next);
        setStatus(
          next.type === "ambiguous" ||
            next.type === "unsupported" ||
            next.type === "exerciseMismatch" ||
            next.type === "noReplacement" ||
            next.type === "noShorterPlan"
            ? t(next.type)
            : "",
        );
        return;
      }
      if (result.intent.type !== "log_set" || result.intent.reps === null) {
        setStatus(t("repClarification"));
        return;
      }
      setReps(result.intent.reps);
      void speak(result.intent.reps, signal, start);
    } catch (error) {
      if (signal.aborted) return;
      setSend(null);
      if (error instanceof DOMException && error.name === "TimeoutError") {
        setStatus(t("voiceTimeout"));
        return;
      }
      setStatus(
        error instanceof VoiceBudgetError
          ? t("voiceBudget")
          : error instanceof VoiceRequestError
            ? t("voiceRequestFailed", { status: error.status })
            : t(recorded ? "voiceResponseError" : "recordError"),
      );
    }
  }

  return (
    <>
      <h1>{t("voiceTest")}</h1>
      {session?.status === "active" ? (
        <Action to="/workout" secondary>
          {t("backWorkout")}
        </Action>
      ) : (
        <p>{t("voiceExample")}</p>
      )}
      <p>{t("voicePrivacy")}</p>
      <label>
        {t("demoCode")}{" "}
        <input
          autoComplete="off"
          type="password"
          onChange={(event) => {
            cancel();
            const code = event.target.value.trim();
            setEnabled(!!code);
            setDemoCode(code);
          }}
        />
      </label>
      <LanguageField value={locale} onChange={onLocale} />
      <div>
        {send ? (
          <button onClick={send}>{t("send")}</button>
        ) : (
          <button disabled={!enabled} onClick={record}>
            {t("record")}
          </button>
        )}
        <button onClick={cancel}>{t("cancel")}</button>
        {replay && <button onClick={replay}>{t("replay")}</button>}
      </div>
      <p role="status">{status}</p>
      <div lang={locale}>
        <p>{transcript}</p>
        <p>{reps && readback(locale, reps)}</p>
      </div>
      {proposal && (
        <section className="card" aria-label={t("reviewChange")}>
          {set && currentExercise && (
            <>
              <h2>{exerciseText(t, currentExercise)}</h2>
              <p>
                {t("voiceSetPreview", {
                  ordinal: set.ordinal,
                  count: set.reps,
                })}
                {set.difficulty && set.difficulty !== "unspecified" && (
                  <> · {t(set.difficulty)}</>
                )}
                {set.load && <> · {t(set.load.basis, { kg: set.load.kg })}</>}
              </p>
            </>
          )}
          {replacement && currentExercise && (
            <dl className="comparison">
              <div>
                <dt>{t("before")}</dt>
                <dd>{exerciseText(t, currentExercise)}</dd>
              </div>
              <div>
                <dt>{t("after")}</dt>
                <dd>{exerciseText(t, replacement)}</dd>
              </div>
            </dl>
          )}
          <button
            onClick={() => {
              cancel();
              onConfirm(proposal);
            }}
          >
            {t(set ? "confirmSet" : "confirmChange")}
          </button>
        </section>
      )}
      {review?.type === "replay_note" && (
        <p role="status">{exerciseText(t, review.exercise, "instruction")}</p>
      )}
      {review?.type === "load_feedback" && (
        <p role="status">
          {t("reportedDifficulty", { difficulty: t(review.difficulty) })}
        </p>
      )}
      {review?.type === "shorten" && (
        <section className="card" aria-label={t("reviewChange")}>
          <h2>{t("shorterPreview", { minutes: review.minutes })}</h2>
          <p>{t("minutes", { count: Math.ceil(review.seconds / 60) })}</p>
          <ul>
            {review.exercises.map(({ catalogueId, sets, restSeconds }) => {
              const exercise = catalogue.exercises.find(
                ({ id }) => id === catalogueId,
              );
              return (
                exercise && (
                  <li key={catalogueId}>
                    {exerciseText(t, exercise)} ·{" "}
                    {t("voiceShorterSets", {
                      count: sets,
                      seconds: restSeconds,
                    })}
                  </li>
                )
              );
            })}
          </ul>
        </section>
      )}
    </>
  );
}
