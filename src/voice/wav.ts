export async function normalizeWav(recording: Blob, trimOverrun = false) {
  if (!recording.size)
    throw new DOMException("Empty recording", "EncodingError");
  const context = new OfflineAudioContext(1, 1, 16000);
  const audio = await context.decodeAudioData(await recording.arrayBuffer());
  const length = Math.min(audio.length, 160000);
  if (!length || (!trimOverrun && length < audio.length))
    throw new DOMException("Invalid recording length", "EncodingError");

  const size = length * 2;
  const bytes = new Uint8Array(44 + size);
  const view = new DataView(bytes.buffer);
  const ascii = new TextEncoder();
  bytes.set(ascii.encode("RIFF"));
  view.setUint32(4, size + 36, true);
  bytes.set(ascii.encode("WAVEfmt "), 8);
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, 16000, true);
  view.setUint32(28, 32000, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  bytes.set(ascii.encode("data"), 36);
  view.setUint32(40, size, true);

  const channels = Array.from({ length: audio.numberOfChannels }, (_, i) =>
    audio.getChannelData(i),
  );
  for (let i = 0; i < length; i++) {
    let sum = 0;
    for (const channel of channels) sum += channel[i];
    const sample = Math.max(-1, Math.min(1, sum / channels.length));
    view.setInt16(44 + 2 * i, sample * (sample < 0 ? 32768 : 32767), true);
  }
  return new Blob([bytes], { type: "audio/wav" });
}
