import { useEffect, useRef, useState } from "react";
import {
  locales,
  readback,
  type Locale,
} from "../../supabase/functions/_shared/input";
import {
  requestCommand,
  requestSpeech,
  setDemoCode,
  VoiceBudgetError,
} from "./client";
import { startRecording } from "./recorder";

export function VoiceTest() {
  const [locale, setLocale] = useState<Locale>("en-IN");
  const [enabled, setEnabled] = useState(false);
  const [status, setStatus] = useState("");
  const [transcript, setTranscript] = useState("");
  const [reps, setReps] = useState<number | null>(null);
  const [send, setSend] = useState<(() => void) | null>(null);
  const [replay, setReplay] = useState<(() => void) | null>(null);
  const current = useRef<AbortController | null>(null);

  function cancel() {
    current.current?.abort();
    current.current = null;
    setSend(null);
    setTranscript("");
    setReps(null);
    setReplay(null);
    setStatus("");
  }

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
  }, []);

  async function speak(
    count: number,
    signal: AbortSignal,
    start: number,
    clip?: Blob,
  ) {
    setReplay(null);
    setStatus("Preparing speech…");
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
        const timing = Math.round(performance.now() - start) + " ms to audio";
        setStatus("Playing · " + timing);
        await new Promise<void>((resolve, reject) => {
          audio.onended = () => resolve();
          audio.onerror = () => reject();
          signal.addEventListener("abort", () => resolve(), { once: true });
        });
        if (!signal.aborted) setStatus("Playback complete · " + timing);
      } finally {
        if (!signal.aborted) release();
        signal.removeEventListener("abort", release);
      }
    } catch (error) {
      if (signal.aborted) return;
      if (error instanceof VoiceBudgetError) {
        setStatus(error.message);
        return;
      }
      setStatus(
        error instanceof DOMException && error.name === "TimeoutError"
          ? "Speech request timed out. Try Replay."
          : "Could not play audio. Try Replay.",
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
    setStatus("Waiting for microphone…");
    try {
      const recording = await startRecording(signal);
      let start = performance.now() + 10000;
      setStatus("Recording…");
      setSend(() => () => {
        start = performance.now();
        recording.stop();
        setSend(null);
        setStatus("Processing…");
      });
      const audio = await recording.result;
      if (signal.aborted) return;
      setSend(null);
      setStatus("Processing…");
      const result = await requestCommand(
        audio,
        locale,
        crypto.randomUUID(),
        signal,
      );
      if (signal.aborted) return;
      setTranscript(result.transcript);
      if (result.intent.type === "unsupported") {
        setStatus("Try a single rep count.");
        return;
      }
      setReps(result.intent.reps);
      void speak(result.intent.reps, signal, start);
    } catch (error) {
      if (signal.aborted) return;
      setSend(null);
      if (error instanceof DOMException && error.name === "TimeoutError") {
        setStatus("Voice request timed out. Try again.");
        return;
      }
      setStatus(
        error instanceof Error &&
          (error instanceof VoiceBudgetError ||
            error.message.startsWith("Voice request failed"))
          ? error.message
          : "Recording failed. Check microphone access and try again.",
      );
    }
  }

  return (
    <>
      <h1>Voice test</h1>
      <p>Say a completed set, like “I did eight reps.” No workout is saved.</p>
      <p>
        Record sends up to 10 seconds of audio via Supabase to Sarvam for
        transcription, interpretation and speech. Cancel stops the test. Reload
        clears the code.
      </p>
      <label>
        Demo code{" "}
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
      <label>
        Language{" "}
        <select
          value={locale}
          onChange={(event) => {
            cancel();
            setLocale(event.target.value as Locale);
          }}
        >
          {locales.map((code) => (
            <option key={code}>{code}</option>
          ))}
        </select>
      </label>
      <div>
        {send ? (
          <button onClick={send}>Send</button>
        ) : (
          <button disabled={!enabled} onClick={record}>
            Record
          </button>
        )}
        <button onClick={cancel}>Cancel</button>
        {replay && <button onClick={replay}>Replay</button>}
      </div>
      <p role="status">{status}</p>
      <div lang={locale}>
        <p>{transcript}</p>
        <p>{reps && readback(locale, reps)}</p>
      </div>
    </>
  );
}
