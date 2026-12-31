import { expect, test } from "vitest";
import { acceptedAudioType, pickRecordingFormat } from "./format";

test("prefers mp4, falls back to webm, else null", () => {
  expect(pickRecordingFormat(() => true)).toBe("audio/mp4");
  expect(pickRecordingFormat((type) => type === "audio/webm")).toBe("audio/webm");
  expect(pickRecordingFormat(() => false)).toBeNull();
});

test("strips codecs and rejects other types", () => {
  expect(acceptedAudioType("audio/mp4;codecs=mp4a.40.2")).toBe("audio/mp4");
  expect(acceptedAudioType("Audio/WebM; codecs=opus")).toBe("audio/webm");
  expect(acceptedAudioType("application/json")).toBeNull();
  expect(acceptedAudioType(null)).toBeNull();
});
