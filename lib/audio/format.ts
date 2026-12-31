export const MAX_CLIP_SECONDS = 30;
/** Vercel rejects request bodies over 4.5 MB. A 30 second clip is well under 1 MB. */
export const MAX_CLIP_BYTES = 4_000_000;

const FORMATS = ["audio/mp4", "audio/webm"] as const;

/** First format this device can record, iPhone's first. */
export function pickRecordingFormat(isSupported: (type: string) => boolean): string | null {
  return FORMATS.find((type) => isSupported(type)) ?? null;
}

/** "audio/mp4;codecs=mp4a.40.2" -> "audio/mp4". Null if it's not a format we accept. */
export function acceptedAudioType(header: string | null): string | null {
  const type = header?.split(";")[0].trim().toLowerCase();
  return FORMATS.find((format) => format === type) ?? null;
}
