import { afterEach, expect, test, vi } from "vitest";
import { validateWav } from "../../supabase/functions/_shared/input";
import { startRecording } from "./recorder";
import { normalizeWav } from "./wav";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

function microphone() {
  const tracks = [{ stop: vi.fn() }, { stop: vi.fn() }];
  const stream = { getTracks: () => tracks };
  const getUserMedia = vi.fn().mockResolvedValue(stream);
  vi.stubGlobal("navigator", { mediaDevices: { getUserMedia } });
  class Recorder {
    static isTypeSupported = (type: string) => type.startsWith("audio/mp4");
    state = "inactive";
    ondataavailable?: (event: { data: Blob }) => void;
    onstop?: () => void;
    onerror?: () => void;
    start() {
      this.state = "recording";
    }
    stop() {
      this.state = "inactive";
      queueMicrotask(() => {
        this.ondataavailable?.({ data: new Blob(["final"]) });
        this.onstop?.();
      });
    }
  }
  const create = vi.fn(Recorder);
  vi.stubGlobal("MediaRecorder", create);
  return { tracks, getUserMedia, stream, create };
}

function decoder(length = 2) {
  const decodeAudioData = vi.fn().mockResolvedValue({
    length,
    numberOfChannels: 2,
    getChannelData: (index: number) => {
      const samples = new Float32Array(length);
      samples[0] = index ? 0 : -1;
      samples[1] = 1;
      return samples;
    },
  });
  vi.stubGlobal(
    "OfflineAudioContext",
    class {
      decodeAudioData = decodeAudioData;
    },
  );
  return decodeAudioData;
}

test("recording_permission_canceled", async () => {
  const { tracks, getUserMedia, stream } = microphone();
  let grant!: (value: typeof stream) => void;
  getUserMedia.mockReturnValue(
    new Promise((resolve) => {
      grant = resolve;
    }),
  );
  const controller = new AbortController();
  const pending = startRecording(controller.signal);
  controller.abort();
  grant(stream);
  await expect(pending).rejects.toMatchObject({ name: "AbortError" });
  for (const track of tracks) expect(track.stop).toHaveBeenCalledOnce();
});

test("caps capture, releases the mic and includes final MP4 data in mono WAV", async () => {
  vi.useFakeTimers();
  const { tracks, create } = microphone();
  const decode = decoder();
  const handle = await startRecording(new AbortController().signal);
  expect(create).toHaveBeenCalledWith(expect.anything(), {
    mimeType: expect.stringMatching(/^audio\/mp4/),
  });
  await vi.advanceTimersByTimeAsync(10000);
  const blob = await handle.result;
  for (const track of tracks) expect(track.stop).toHaveBeenCalledOnce();
  expect(new TextDecoder().decode(decode.mock.calls[0][0])).toBe("final");
  const bytes = await blob.arrayBuffer();
  expect(validateWav(new Uint8Array(bytes))).toBe(true);
  expect(new DataView(bytes).getInt16(44, true)).toBe(-16384);
  expect(new DataView(bytes).getInt16(46, true)).toBe(32767);
});

test("automatic stop trims a recording that outlasts the cap", async () => {
  vi.useFakeTimers();
  const { tracks } = microphone();
  decoder(176000);
  const handle = await startRecording(new AbortController().signal);
  const [blob] = await Promise.all([
    handle.result,
    vi.advanceTimersByTimeAsync(10000),
  ]);
  expect(blob.size).toBe(320044);
  const bytes = await blob.arrayBuffer();
  expect(validateWav(new Uint8Array(bytes))).toBe(true);
  expect(new DataView(bytes).getInt16(44, true)).toBe(-16384);
  for (const track of tracks) expect(track.stop).toHaveBeenCalledOnce();
});

test.each(["cancel", "abort", "error"] as const)(
  "recording %s releases tracks and rejects",
  async (action) => {
    const { tracks, create } = microphone();
    const controller = new AbortController();
    const handle = await startRecording(controller.signal);
    if (action === "cancel") handle.cancel();
    if (action === "abort") controller.abort();
    if (action === "error") create.mock.instances[0].onerror?.();
    await expect(handle.result).rejects.toMatchObject({
      name: action === "error" ? "NotReadableError" : "AbortError",
    });
    for (const track of tracks) expect(track.stop).toHaveBeenCalledOnce();
  },
);

test("releases tracks when recorder startup fails", async () => {
  const { tracks, create } = microphone();
  create.mockImplementationOnce(function () {
    throw new Error();
  });
  await expect(
    startRecording(new AbortController().signal),
  ).rejects.toBeInstanceOf(DOMException);
  for (const track of tracks) expect(track.stop).toHaveBeenCalledOnce();
});

test("rejects empty, corrupt and overlong audio, accepts exactly ten seconds", async () => {
  const blob = new Blob(["clip"]);
  const decode = decoder(160000);
  expect((await normalizeWav(blob)).size).toBe(320044);
  await expect(normalizeWav(new Blob())).rejects.toThrow();
  decode.mockRejectedValueOnce(new Error());
  await expect(normalizeWav(blob)).rejects.toThrow();
  for (const n of [0, 160001]) {
    decoder(n);
    await expect(normalizeWav(blob)).rejects.toThrow();
  }
});

test("an inactive recorder error still releases every live track", async () => {
  const { tracks, create } = microphone();
  const handle = await startRecording(new AbortController().signal);
  const recorder = create.mock.instances[0];
  recorder.state = "inactive";
  recorder.onerror?.();
  await expect(handle.result).rejects.toMatchObject({
    name: "NotReadableError",
  });
  for (const track of tracks) expect(track.stop).toHaveBeenCalledOnce();
});
