import { normalizeWav } from "./wav";

export interface RecordingHandle {
  stop(): void;
  cancel(): void;
  result: Promise<Blob>;
}

export async function startRecording(
  signal: AbortSignal,
): Promise<RecordingHandle> {
  signal.throwIfAborted();
  const mimeType =
    typeof MediaRecorder !== "undefined" &&
    ["audio/webm;codecs=opus", "audio/mp4;codecs=mp4a.40.2", "audio/mp4"].find(
      (type) => MediaRecorder.isTypeSupported(type),
    );
  if (!mimeType || !navigator.mediaDevices)
    throw new DOMException("Recording unavailable", "NotSupportedError");

  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  const release = () => stream.getTracks().forEach((track) => track.stop());
  const canceled = new DOMException("Recording canceled", "AbortError");
  const failed = new DOMException("Recording failed", "NotReadableError");
  try {
    if (signal.aborted) throw canceled;
    const recorder = new MediaRecorder(stream, { mimeType });
    const chunks: Blob[] = [];
    let stopped = false;
    let timeLimitReached = false;
    function stop() {
      if (stopped) return;
      stopped = true;
      clearTimeout(timer);
      if (recorder.state !== "inactive") recorder.stop();
      release();
    }
    let rejectResult: (reason: DOMException) => void;
    function cancel() {
      rejectResult(canceled);
      stop();
    }
    const result = new Promise<Blob>((resolve, reject) => {
      rejectResult = reject;
      recorder.ondataavailable = (event) => chunks.push(event.data);
      recorder.onerror = () => {
        reject(failed);
        stop();
      };
      recorder.onstop = async () => {
        stop();
        try {
          resolve(
            await normalizeWav(
              new Blob(chunks, { type: mimeType }),
              timeLimitReached,
            ),
          );
        } catch {
          reject(new DOMException("Cannot decode recording", "EncodingError"));
        }
      };
    }).finally(() => {
      signal.removeEventListener("abort", cancel);
      recorder.ondataavailable = null;
      recorder.onstop = null;
      chunks.length = 0;
    });
    recorder.start();
    const timer = setTimeout(() => {
      // A delayed timer can leave extra samples past the recording limit.
      timeLimitReached = true;
      stop();
    }, 10000);
    signal.addEventListener("abort", cancel, { once: true });
    return { stop, cancel, result };
  } catch (error) {
    release();
    throw error instanceof DOMException ? error : failed;
  }
}
