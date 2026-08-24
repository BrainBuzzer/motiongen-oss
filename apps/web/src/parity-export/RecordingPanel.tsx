import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";

export const RECORDING_MIME_CANDIDATES = [
  "video/webm;codecs=vp9,opus",
  "video/webm;codecs=vp8,opus",
  "video/webm;codecs=vp9",
  "video/webm;codecs=vp8",
  "video/webm",
  "video/mp4;codecs=avc1.42E01E,mp4a.40.2",
  "video/mp4",
] as const;

export type RecordingStatus = "idle" | "requesting" | "preparing" | "recording" | "stopping" | "ready" | "error" | "unsupported";
export type RecordingSource = "tab" | "canvas";

export interface RecordingOptions {
  fps?: number;
  includeAudio?: boolean;
  videoBitsPerSecond?: number;
  filenamePrefix?: string;
}

export interface RecordingArtifact {
  blob: Blob;
  mimeType: string;
  durationMs: number;
  filename: string;
}

export interface MediaRecordingSession {
  readonly stream: MediaStream;
  readonly recorder: MediaRecorder;
  readonly finished: Promise<RecordingArtifact>;
  stop(): Promise<RecordingArtifact>;
  cancel(): void;
}

export interface RecordingController {
  status: RecordingStatus;
  source: RecordingSource | null;
  elapsedSeconds: number;
  artifact: RecordingArtifact | null;
  downloadUrl: string | null;
  error: string | null;
  startTab(): Promise<void>;
  startCanvas(canvas: HTMLCanvasElement): Promise<void>;
  stop(): Promise<void>;
  download(): void;
  clear(): void;
}

export function chooseRecordingMimeType(
  isSupported: (mimeType: string) => boolean,
  candidates: readonly string[] = RECORDING_MIME_CANDIDATES,
): string {
  return candidates.find((candidate) => isSupported(candidate)) ?? "";
}

export function recordingExtension(mimeType: string): "mp4" | "webm" {
  return mimeType.toLowerCase().includes("mp4") ? "mp4" : "webm";
}

export function recordingFilename(prefix: string, mimeType: string, date = new Date()): string {
  const stem = prefix
    .normalize("NFKD")
    .replace(/[^\x20-\x7e]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 72) || "mechanism";
  const stamp = Number.isFinite(date.getTime())
    ? date.toISOString().replace(/[:.]/g, "-")
    : "recording";
  return `${stem}-${stamp}.${recordingExtension(mimeType)}`;
}

export function describeRecordingError(error: unknown): string {
  const name = error instanceof DOMException || error instanceof Error ? error.name : "";
  if (name === "NotAllowedError") return "Recording permission was denied or the browser picker was dismissed. Choose this tab in the picker and allow sharing to record it.";
  if (name === "NotFoundError") return "No recordable screen or window source is available.";
  if (name === "NotReadableError") return "The selected source could not be captured. Another app or system privacy setting may be blocking it.";
  if (name === "SecurityError") return "Screen recording is blocked in this context. Use HTTPS, localhost, or canvas recording.";
  if (name === "InvalidStateError") return "Start tab recording from the active application window and try again.";
  if (name === "AbortError") return "Recording was cancelled.";
  return error instanceof Error && error.message ? error.message : "Recording could not be started.";
}

function stopTracks(stream: MediaStream): void {
  for (const track of stream.getTracks()) track.stop();
}

function mediaRecorderOptions(mimeType: string, videoBitsPerSecond?: number): MediaRecorderOptions {
  const options: MediaRecorderOptions = {};
  if (mimeType) options.mimeType = mimeType;
  if (videoBitsPerSecond !== undefined) options.videoBitsPerSecond = videoBitsPerSecond;
  return options;
}

export function startMediaStreamRecording(
  stream: MediaStream,
  options: RecordingOptions = {},
  Recorder: typeof MediaRecorder = globalThis.MediaRecorder,
): MediaRecordingSession {
  if (!Recorder) {
    stopTracks(stream);
    throw new Error("MediaRecorder is unavailable in this browser.");
  }
  const mimeType = chooseRecordingMimeType((candidate) => Recorder.isTypeSupported(candidate));
  let recorder: MediaRecorder;
  try {
    recorder = new Recorder(stream, mediaRecorderOptions(mimeType, options.videoBitsPerSecond));
  } catch (error) {
    stopTracks(stream);
    throw error;
  }
  const chunks: Blob[] = [];
  const startedAt = globalThis.performance?.now() ?? Date.now();
  let cancelled = false;
  let settled = false;
  let resolveFinished!: (artifact: RecordingArtifact) => void;
  let rejectFinished!: (error: Error | DOMException) => void;
  const finished = new Promise<RecordingArtifact>((resolve, reject) => {
    resolveFinished = resolve;
    rejectFinished = reject;
  });

  const finalize = () => {
    if (settled) return;
    settled = true;
    stopTracks(stream);
    if (cancelled) {
      rejectFinished(new DOMException("Recording discarded.", "AbortError"));
      return;
    }
    const actualType = recorder.mimeType || mimeType || chunks[0]?.type || "video/webm";
    const artifact: RecordingArtifact = {
      blob: new Blob(chunks, { type: actualType }),
      mimeType: actualType,
      durationMs: Math.max(0, (globalThis.performance?.now() ?? Date.now()) - startedAt),
      filename: recordingFilename(options.filenamePrefix ?? "mechanism", actualType),
    };
    resolveFinished(artifact);
  };

  recorder.addEventListener("dataavailable", (event) => {
    if (event.data.size > 0) chunks.push(event.data);
  });
  recorder.addEventListener("stop", finalize, { once: true });
  recorder.addEventListener("error", (event) => {
    if (settled) return;
    settled = true;
    stopTracks(stream);
    const failure = (event as Event & { error?: DOMException }).error;
    rejectFinished(failure ?? new Error("MediaRecorder failed while capturing video."));
  }, { once: true });
  for (const track of stream.getVideoTracks()) {
    track.addEventListener("ended", () => {
      if (recorder.state !== "inactive") recorder.stop();
    }, { once: true });
  }
  try {
    recorder.start(1_000);
  } catch (error) {
    stopTracks(stream);
    settled = true;
    throw error;
  }

  const stop = async (): Promise<RecordingArtifact> => {
    if (recorder.state !== "inactive") recorder.stop();
    return finished;
  };
  return {
    stream,
    recorder,
    finished,
    stop,
    cancel: () => {
      cancelled = true;
      if (recorder.state !== "inactive") recorder.stop();
      else finalize();
    },
  };
}

interface ExperimentalDisplayMediaOptions extends DisplayMediaStreamOptions {
  preferCurrentTab?: boolean;
  selfBrowserSurface?: "include" | "exclude";
  surfaceSwitching?: "include" | "exclude";
}

export async function requestCurrentTabStream(options: RecordingOptions = {}): Promise<MediaStream> {
  if (!globalThis.navigator?.mediaDevices?.getDisplayMedia) throw new Error("Tab recording is unavailable in this browser.");
  const constraints: ExperimentalDisplayMediaOptions = {
    video: { frameRate: { ideal: options.fps ?? 30, max: Math.max(30, options.fps ?? 30) } },
    audio: options.includeAudio ?? false,
    preferCurrentTab: true,
    selfBrowserSurface: "include",
    surfaceSwitching: "include",
  };
  return globalThis.navigator.mediaDevices.getDisplayMedia(constraints);
}

export function canvasRecordingStream(canvas: HTMLCanvasElement, fps = 30): MediaStream {
  if (typeof canvas.captureStream !== "function") throw new Error("Canvas recording is unavailable in this browser.");
  const stream = canvas.captureStream(Math.min(120, Math.max(1, fps)));
  if (stream.getVideoTracks().length === 0) {
    stopTracks(stream);
    throw new Error("The canvas did not provide a video track.");
  }
  return stream;
}

interface RecordingSnapshot {
  status: RecordingStatus;
  source: RecordingSource | null;
  elapsedSeconds: number;
  artifact: RecordingArtifact | null;
  downloadUrl: string | null;
  error: string | null;
}

const initialRecording = (): RecordingSnapshot => ({
  status: typeof globalThis.MediaRecorder === "undefined" ? "unsupported" : "idle",
  source: null,
  elapsedSeconds: 0,
  artifact: null,
  downloadUrl: null,
  error: null,
});

export function useRecording(options: RecordingOptions = {}): RecordingController {
  const [snapshot, setSnapshot] = useState<RecordingSnapshot>(initialRecording);
  const sessionRef = useRef<MediaRecordingSession | null>(null);
  const timerRef = useRef<number | null>(null);
  const urlRef = useRef<string | null>(null);
  const runRef = useRef(0);
  const mountedRef = useRef(true);

  const clearTimer = useCallback(() => {
    if (timerRef.current !== null) globalThis.clearInterval(timerRef.current);
    timerRef.current = null;
  }, []);

  const revokeUrl = useCallback(() => {
    if (urlRef.current) URL.revokeObjectURL(urlRef.current);
    urlRef.current = null;
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      runRef.current += 1;
      clearTimer();
      sessionRef.current?.cancel();
      sessionRef.current = null;
      revokeUrl();
    };
  }, [clearTimer, revokeUrl]);

  const begin = useCallback(async (
    source: RecordingSource,
    streamFactory: () => Promise<MediaStream> | MediaStream,
  ): Promise<void> => {
    const run = ++runRef.current;
    clearTimer();
    sessionRef.current?.cancel();
    sessionRef.current = null;
    revokeUrl();
    setSnapshot({
      status: source === "tab" ? "requesting" : "preparing",
      source,
      elapsedSeconds: 0,
      artifact: null,
      downloadUrl: null,
      error: null,
    });
    try {
      const stream = await streamFactory();
      if (!mountedRef.current || runRef.current !== run) {
        stopTracks(stream);
        return;
      }
      const session = startMediaStreamRecording(stream, options);
      sessionRef.current = session;
      setSnapshot((previous) => ({ ...previous, status: "recording" }));
      const startedAt = Date.now();
      timerRef.current = globalThis.setInterval(() => {
        if (mountedRef.current && runRef.current === run) {
          setSnapshot((previous) => ({ ...previous, elapsedSeconds: Math.floor((Date.now() - startedAt) / 1_000) }));
        }
      }, 250) as unknown as number;
      void session.finished.then((artifact) => {
        if (!mountedRef.current || runRef.current !== run) return;
        clearTimer();
        sessionRef.current = null;
        const downloadUrl = URL.createObjectURL(artifact.blob);
        urlRef.current = downloadUrl;
        setSnapshot((previous) => ({ ...previous, status: "ready", artifact, downloadUrl, error: null }));
      }).catch((error: unknown) => {
        if (!mountedRef.current || runRef.current !== run) return;
        clearTimer();
        sessionRef.current = null;
        if (error instanceof DOMException && error.name === "AbortError") return;
        setSnapshot((previous) => ({ ...previous, status: "error", error: describeRecordingError(error) }));
      });
    } catch (error) {
      if (!mountedRef.current || runRef.current !== run) return;
      clearTimer();
      setSnapshot((previous) => ({ ...previous, status: "error", error: describeRecordingError(error) }));
    }
  }, [clearTimer, options, revokeUrl]);

  const startTab = useCallback(() => begin("tab", () => requestCurrentTabStream(options)), [begin, options]);
  const startCanvas = useCallback((canvas: HTMLCanvasElement) => begin("canvas", () => canvasRecordingStream(canvas, options.fps ?? 30)), [begin, options.fps]);

  const stop = useCallback(async () => {
    const session = sessionRef.current;
    if (!session) return;
    setSnapshot((previous) => ({ ...previous, status: "stopping" }));
    try {
      await session.stop();
    } catch (error) {
      if (mountedRef.current && !(error instanceof DOMException && error.name === "AbortError")) {
        setSnapshot((previous) => ({ ...previous, status: "error", error: describeRecordingError(error) }));
      }
    }
  }, []);

  const download = useCallback(() => {
    if (!snapshot.artifact || !snapshot.downloadUrl) return;
    const anchor = globalThis.document.createElement("a");
    anchor.href = snapshot.downloadUrl;
    anchor.download = snapshot.artifact.filename;
    anchor.click();
  }, [snapshot.artifact, snapshot.downloadUrl]);

  const clear = useCallback(() => {
    runRef.current += 1;
    clearTimer();
    sessionRef.current?.cancel();
    sessionRef.current = null;
    revokeUrl();
    setSnapshot(initialRecording());
  }, [clearTimer, revokeUrl]);

  return { ...snapshot, startTab, startCanvas, stop, download, clear };
}

export interface RecordingPanelProps extends RecordingOptions {
  canvas?: HTMLCanvasElement | null;
  onReady?: (artifact: RecordingArtifact) => void;
  className?: string;
}

const panelStyle: CSSProperties = {
  display: "grid",
  gap: 12,
  padding: 16,
  border: "1px solid color-mix(in srgb, currentColor 16%, transparent)",
  borderRadius: 12,
  background: "color-mix(in srgb, Canvas 94%, #0f766e 6%)",
};

const buttonStyle: CSSProperties = {
  minHeight: 38,
  padding: "8px 13px",
  border: "1px solid color-mix(in srgb, currentColor 22%, transparent)",
  borderRadius: 8,
  background: "Canvas",
  color: "CanvasText",
  cursor: "pointer",
};

export function RecordingPanel(props: RecordingPanelProps) {
  const recordingOptions: RecordingOptions = {};
  if (props.fps !== undefined) recordingOptions.fps = props.fps;
  if (props.includeAudio !== undefined) recordingOptions.includeAudio = props.includeAudio;
  if (props.videoBitsPerSecond !== undefined) recordingOptions.videoBitsPerSecond = props.videoBitsPerSecond;
  if (props.filenamePrefix !== undefined) recordingOptions.filenamePrefix = props.filenamePrefix;
  const recording = useRecording(recordingOptions);
  const lastArtifactRef = useRef<RecordingArtifact | null>(null);
  useEffect(() => {
    if (recording.artifact && recording.artifact !== lastArtifactRef.current) {
      lastArtifactRef.current = recording.artifact;
      props.onReady?.(recording.artifact);
    }
  }, [props.onReady, recording.artifact]);

  const active = recording.status === "recording" || recording.status === "stopping";
  const waiting = recording.status === "requesting" || recording.status === "preparing";
  return (
    <section className={props.className} style={panelStyle} aria-label="Mechanism recorder" aria-live="polite" aria-busy={waiting || active}>
      <div>
        <strong>Record mechanism</strong>
        <p style={{ margin: "5px 0 0", fontSize: 13, opacity: 0.72 }}>Capture only the editor canvas, or choose this browser tab in the sharing picker.</p>
      </div>
      {recording.status === "unsupported" && <p role="alert" style={{ margin: 0 }}>Video recording is not supported by this browser.</p>}
      {recording.status === "requesting" && <p style={{ margin: 0 }}>Waiting for screen-sharing permission… Choose this tab in the browser picker.</p>}
      {recording.status === "preparing" && <p style={{ margin: 0 }}>Preparing the canvas video stream…</p>}
      {recording.status === "recording" && <p style={{ margin: 0 }}><strong>Recording</strong> · {recording.elapsedSeconds}s</p>}
      {recording.status === "stopping" && <p style={{ margin: 0 }}>Finishing the video file…</p>}
      {recording.status === "ready" && recording.artifact && (
        <p style={{ margin: 0 }}>Video ready · {(recording.artifact.blob.size / 1_048_576).toFixed(2)} MB · {recordingExtension(recording.artifact.mimeType).toUpperCase()}</p>
      )}
      {recording.status === "error" && <p role="alert" style={{ margin: 0, color: "#b42318" }}>{recording.error}</p>}
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
        {!active && !waiting && recording.status !== "unsupported" && recording.status !== "ready" && (
          <>
            <button type="button" style={buttonStyle} onClick={() => void recording.startTab()}>Record this tab</button>
            <button type="button" style={buttonStyle} disabled={!props.canvas} onClick={() => props.canvas && void recording.startCanvas(props.canvas)}>Record canvas</button>
          </>
        )}
        {recording.status === "recording" && <button type="button" style={buttonStyle} onClick={() => void recording.stop()}>Stop recording</button>}
        {recording.status === "ready" && <button type="button" style={buttonStyle} onClick={recording.download}>Download video</button>}
        {(recording.status === "ready" || recording.status === "error") && <button type="button" style={buttonStyle} onClick={recording.clear}>Clear</button>}
      </div>
      {props.includeAudio && <small>Tab audio is included only when the browser and selected source allow audio sharing.</small>}
    </section>
  );
}
