import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { useTranslation } from "react-i18next";
import { readback, type Locale } from "../../supabase/functions/_shared/input";
import { LanguageField } from "../components/ui";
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
}: {
  locale: Locale;
  onLocale: (locale: Locale) => void;
}) {
  const { t } = useTranslation();
  const [enabled, setEnabled] = useState(false);
  const [status, setStatus] = useState("");
  const [transcript, setTranscript] = useState("");
  const [reps, setReps] = useState<number | null>(null);
  const [send, setSend] = useState<(() => void) | null>(null);
  const [replay, setReplay] = useState<(() => void) | null>(null);
  const current = useRef<AbortController | null>(null);

  const cancel = useCallback(() => {
    current.current?.abort();
    current.current = null;
    setSend(null);
    setTranscript("");
    setReps(null);
    setReplay(null);
    setStatus("");
  }, []);

  useLayoutEffect(() => cancel(), [cancel, locale]);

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
      const result = await requestCommand(
        audio,
        locale,
        crypto.randomUUID(),
        signal,
      );
      if (signal.aborted) return;
      setTranscript(result.transcript);
      if (result.intent.type === "unsupported") {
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
      <p>{t("voiceExample")}</p>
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
    </>
  );
}
