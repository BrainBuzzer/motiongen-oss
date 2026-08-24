import {
  useCallback,
  useEffect,
  lazy,
  Suspense,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type SetStateAction,
} from "react";
import {
  Activity,
  Anchor,
  BookOpen,
  Box,
  Braces,
  ChartNoAxesCombined,
  Check,
  CircleDot,
  Cuboid,
  Download,
  FileJson,
  FilePlus2,
  FileText,
  Film,
  FolderOpen,
  Gauge,
  Grid3X3,
  Hand,
  HelpCircle,
  ImagePlus,
  Info,
  LibraryBig,
  Link2,
  Magnet,
  Maximize,
  Menu,
  Moon,
  MousePointer2,
  PanelRightOpen,
  PenTool,
  Pause,
  Play,
  Redo2,
  RotateCw,
  Route,
  Save,
  Settings,
  Shapes,
  SkipBack,
  SlidersHorizontal,
  Sparkles,
  Square,
  Sun,
  Trash2,
  Undo2,
  Upload,
  Video,
  Waypoints,
  Wrench,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import {
  analyzeJoint,
  analyzeLink,
  crankRockerExample,
  constructionDependencies,
  emptyDocument,
  estimateMobility,
  examples,
  mechanismToObj,
  mechanismToStl,
  mechanismToSvg,
  mirrorHorizontal,
  mirrorVertical,
  parseProject,
  serializeProject,
  simulateMechanism,
  simulationToCsv,
  sliderCrankExample,
  synthesizeThreePositionGraphicalFourBar,
  synthesizeTwoPositionFourBar,
  synthesizeThreePositionFourBar,
  transformMechanism,
  validateMechanism,
  type MechanismDocument,
  type Pose,
  type SimulationResult,
  type SynthesisObstacle,
  type TopologyFamily,
  type TopologyPathSynthesisResult,
  type TopologySynthesisProgress,
  type MotionCircuitPreference,
  type MotionSynthesisCandidate,
  type FourBarSynthesisResult,
  type Vec2,
} from "@linkagelab/kinematics";
import { EditorCanvas } from "./EditorCanvas";
import { advancedGeometryNodes, ensureAdvancedGeometry, type CommitDocument, type EditorTool, type Selection } from "./editor-types";
import { createAnimatedGif, downloadBlob } from "./exporters";
import {
  AUTOSAVE_KEY,
  THEME_KEY,
  cloneDocument,
  downloadText,
  persistAutosave,
  projectFileName,
  restoreAutosave,
  normalizeProjectDocument,
} from "./model";
import { RightPanel, type RightTab } from "./RightPanel";
import { Field, IconButton, LineChart, Modal, Toggle } from "./ui";
import { importSvgAsShapes } from "./svg-import";
import { readAiBridgeConfig, readBridgedProject, writeBridgedProject } from "./ai-bridge";
import {
  FreeformOutlineView,
  PerforatedHardwareView,
  VIEW_MODES,
  viewModeButtonA11y,
  viewModeFromShortcut,
  type MechanismViewId,
} from "./parity-views";
import {
  ExportProgressPanel,
  RecordingPanel,
  XLSX_MIME_TYPE,
  createAnalysisXlsxJob,
  createDetailedPdfReportJob,
  createPartMeshArchiveJob,
  partArchiveFilename,
  useExportJob,
} from "./parity-export";
import {
  deleteEntities,
  executeAuthoringCommand,
  getAuthoringExtension,
  migrateAuthoringDocument,
  selectionBounds,
  setMeasurementValue,
  updateMeasurement,
  type AuthoringCommand,
  type EntityRef,
  type OperationResult,
} from "./parity-authoring";

const AssemblyPreview3D = lazy(async () => {
  const module = await import("./parity-views/AssemblyPreview3D");
  return { default: module.AssemblyPreview3D };
});

type ModalName = "library" | "settings" | "about" | "export" | "analysis" | "transform" | "help" | null;
type ExportKind = "json" | "csv" | "xlsx" | "svg" | "fabrication-svg" | "pdf" | "gif" | "obj" | "stl" | "parts-obj" | "parts-stl";

interface ToastState {
  message: string;
  tone: "success" | "info" | "error";
}

const defaultPoses: Pose[] = [
  { x: -35, y: 20, angleDeg: -18 },
  { x: 0, y: -10, angleDeg: 5 },
  { x: 42, y: 18, angleDeg: 32 },
];

const leftTools = [
  ["select", MousePointer2, "Select", "V"],
  ["pan", Hand, "Pan", "H"],
  ["link", Link2, "Draw link", "L"],
  ["joint", CircleDot, "Add joint", "J"],
  ["ground", Anchor, "Ground joint", "G"],
  ["trace", Route, "Trace joint", "T"],
  ["motor", RotateCw, "Rotary motor", "R"],
] as const;

function LogoMark() {
  return <span className="logo-mark" aria-hidden="true"><i /><i /><i /></span>;
}

function initialDocument(): MechanismDocument {
  return normalizeProjectDocument(restoreAutosave() ?? crankRockerExample());
}

function emptySimulation(document: MechanismDocument, duration: number, fps: number): SimulationResult {
  return {
    duration,
    fps,
    convergedFrames: 1,
    maxResidual: 0,
    samples: [{
      frame: 0,
      time: 0,
      positions: Object.fromEntries(document.joints.map((joint) => [joint.id, joint.position])),
      converged: true,
      iterations: 0,
      residual: 0,
      diagnostics: [],
    }],
  };
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => typeof reader.result === "string" ? resolve(reader.result) : reject(new Error("Could not encode export."));
    reader.onerror = () => reject(reader.error ?? new Error("Could not read export."));
    reader.readAsDataURL(blob);
  });
}

function baseName(document: MechanismDocument): string {
  return projectFileName(document).replace(/\.linkage\.json$/, "");
}

function documentFromGraphicalSynthesis(result: FourBarSynthesisResult): MechanismDocument | null {
  const geometry = result.mechanism;
  if (!geometry) return null;
  const now = new Date().toISOString();
  return normalizeProjectDocument({
    ...emptyDocument(),
    id: `graphical-${result.kind}-${Date.now()}`,
    name: `${result.kind === "two-position" ? "Two" : "Three"}-position graphical synthesis`,
    description: `Classical graphical four-bar construction. ${result.diagnostics.map((item) => item.message).join(" ")}`,
    joints: [
      { id: "a", name: "Ground A", position: geometry.a, kind: "revolute", grounded: true },
      { id: "b", name: "Moving pivot B", position: geometry.b, kind: "revolute", grounded: false },
      { id: "c", name: "Moving pivot C", position: geometry.c, kind: "revolute", grounded: false },
      { id: "d", name: "Ground D", position: geometry.d, kind: "revolute", grounded: true },
      { id: "p", name: "Coupler origin", position: geometry.couplerOrigin, kind: "revolute", grounded: false },
    ],
    links: [
      { id: "ground", name: "Ground", jointIds: ["a", "d"], kind: "rigid", color: "#64748b", thickness: 16, grounded: true },
      { id: "input", name: "Input", jointIds: ["a", "b"], kind: "rigid", color: "#e8845b", thickness: 20 },
      { id: "coupler", name: "Coupler", jointIds: ["b", "c", "p"], kind: "rigid", color: "#5b7cfa", thickness: 23 },
      { id: "output", name: "Output", jointIds: ["c", "d"], kind: "rigid", color: "#9b72cf", thickness: 20 },
    ],
    actuators: [{ id: "motor", name: "Input motor", type: "rotary", pivotJointId: "a", drivenJointId: "b", rpm: 5, phaseDeg: 0 }],
    traceJointIds: ["p"],
    createdAt: now,
    updatedAt: now,
  });
}

export function App() {
  const [document, setDocument] = useState<MechanismDocument>(initialDocument);
  const [past, setPast] = useState<MechanismDocument[]>([]);
  const [future, setFuture] = useState<MechanismDocument[]>([]);
  const [selectionSet, setSelectionSet] = useState<EntityRef[]>([]);
  const selection: Selection = selectionSet.at(-1) ?? null;
  const [tool, setTool] = useState<EditorTool>("select");
  const [rightTab, setRightTab] = useState<RightTab>("base");
  const [rightOpen, setRightOpen] = useState(true);
  const [modal, setModal] = useState<ModalName>(null);
  const [toast, setToast] = useState<ToastState | null>(null);
  const [dark, setDark] = useState(() => localStorage.getItem(THEME_KEY) === "dark" || (!localStorage.getItem(THEME_KEY) && window.matchMedia("(prefers-color-scheme: dark)").matches));
  const [viewId, setViewId] = useState<MechanismViewId>(() => {
    const mode = initialDocument().view.viewMode;
    return mode === "kinematic" ? "kinematic" : "standard";
  });
  const [pan, setPan] = useState<Vec2>({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(1);
  const [cursor, setCursor] = useState<Vec2>({ x: 0, y: 0 });
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [speed, setSpeed] = useState(1);
  const [duration, setDuration] = useState(6);
  const [fps, setFps] = useState(30);
  const [poses, setPoses] = useState<Pose[]>(defaultPoses);
  const [pathPoints, setPathPoints] = useState<Vec2[]>([]);
  const [pathEmphasized, setPathEmphasized] = useState<number[]>([]);
  const [pathDeemphasized, setPathDeemphasized] = useState<number[]>([]);
  const [pathObstacles, setPathObstacles] = useState<SynthesisObstacle[]>([]);
  const [selectedTopologies, setSelectedTopologies] = useState<TopologyFamily[]>(["RRRR", "Watt I", "Generic eight-bar"]);
  const [topologyResults, setTopologyResults] = useState<TopologyPathSynthesisResult[]>([]);
  const [topologyProgress, setTopologyProgress] = useState<TopologySynthesisProgress | null>(null);
  const [topologyPage, setTopologyPage] = useState(0);
  const [motionCandidates, setMotionCandidates] = useState<MotionSynthesisCandidate[]>([]);
  const [motionPage, setMotionPage] = useState(0);
  const [motionCircuit, setMotionCircuit] = useState<MotionCircuitPreference>("both");
  const [motionRrOnly, setMotionRrOnly] = useState(true);
  const [graphicalResult, setGraphicalResult] = useState<FourBarSynthesisResult | null>(null);
  const [synthesisBusy, setSynthesisBusy] = useState(false);
  const [exportBusy, setExportBusy] = useState<ExportKind | null>(null);
  const [analysisTarget, setAnalysisTarget] = useState("");
  const [transform, setTransform] = useState({ tx: 0, ty: 0, rotation: 0, scaleX: 1, scaleY: 1 });
  const [savedAt, setSavedAt] = useState<Date | null>(null);
  const projectInputRef = useRef<HTMLInputElement>(null);
  const backgroundInputRef = useRef<HTMLInputElement>(null);
  const animationRef = useRef({ frame: 0, previous: 0 });
  const synthesisWorkerRef = useRef<Worker | null>(null);
  const synthesisRunRef = useRef(0);
  const aiBridgeConfigRef = useRef(readAiBridgeConfig());
  const aiBridgeRevisionRef = useRef<string | null>(null);
  const aiBridgeInitializedRef = useRef(false);
  const applyingAiBridgeRef = useRef(false);
  const exportJob = useExportJob<Blob>();

  const setSelection = useCallback((update: SetStateAction<Selection>) => {
    setSelectionSet((current) => {
      const previous = current.at(-1) ?? null;
      const next = typeof update === "function" ? update(previous) : update;
      return next ? [{ ...next }] : [];
    });
  }, []);

  const notify = useCallback((message: string, tone: ToastState["tone"] = "info") => setToast({ message, tone }), []);

  const applyAuthoringResult = useCallback((result: OperationResult, message?: string) => {
    setDocument((current) => {
      setPast((items) => [...items.slice(-49), cloneDocument(current)]);
      setFuture([]);
      return normalizeProjectDocument(result.document);
    });
    setSelectionSet(result.selection);
    if (result.warnings[0]) notify(result.warnings.join(" "), "info");
    else if (message) notify(message, "success");
  }, [notify]);

  const commit: CommitDocument = useCallback((updater) => {
    setDocument((current) => {
      const next = cloneDocument(current);
      updater(next);
      next.updatedAt = new Date().toISOString();
      setPast((items) => [...items.slice(-49), cloneDocument(current)]);
      setFuture([]);
      return next;
    });
  }, []);

  const recordSnapshot = useCallback((snapshot: MechanismDocument) => {
    setPast((items) => [...items.slice(-49), cloneDocument(snapshot)]);
    setFuture([]);
  }, []);

  const replaceDocument = useCallback((next: MechanismDocument, addHistory = true) => {
    setDocument((current) => {
      if (addHistory) setPast((items) => [...items.slice(-49), cloneDocument(current)]);
      setFuture([]);
      return normalizeProjectDocument(cloneDocument(next));
    });
    setSelection(null);
    setPlaying(false);
    setTime(0);
    setPan({ x: 0, y: 0 });
    setZoom(1);
  }, []);

  useEffect(() => {
    const config = aiBridgeConfigRef.current;
    if (!config) return;
    let disposed = false;
    let busy = false;
    let announced = false;
    const synchronize = async () => {
      if (busy || disposed) return;
      busy = true;
      try {
        const remote = await readBridgedProject(config);
        if (disposed) return;
        if (remote.revision !== aiBridgeRevisionRef.current) {
          aiBridgeRevisionRef.current = remote.revision;
          applyingAiBridgeRef.current = true;
          replaceDocument(normalizeProjectDocument(remote.document), false);
        }
        aiBridgeInitializedRef.current = true;
        if (!announced) {
          announced = true;
          notify(`AI bridge connected to ${remote.path}.`, "success");
        }
      } catch (error) {
        if (!announced && !disposed) {
          announced = true;
          notify(error instanceof Error ? `AI bridge: ${error.message}` : "AI bridge connection failed.", "error");
        }
      } finally {
        busy = false;
      }
    };
    void synchronize();
    const timer = window.setInterval(() => void synchronize(), 750);
    return () => { disposed = true; window.clearInterval(timer); };
  }, [notify, replaceDocument]);

  useEffect(() => {
    const config = aiBridgeConfigRef.current;
    const revision = aiBridgeRevisionRef.current;
    if (!config || !aiBridgeInitializedRef.current || !revision) return;
    if (applyingAiBridgeRef.current) {
      applyingAiBridgeRef.current = false;
      return;
    }
    const timer = window.setTimeout(async () => {
      try {
        const stored = await writeBridgedProject(config, document, revision);
        aiBridgeRevisionRef.current = stored.revision;
      } catch (error) {
        notify(error instanceof Error ? `AI bridge: ${error.message}` : "AI bridge update failed.", "error");
      }
    }, 500);
    return () => window.clearTimeout(timer);
  }, [document, notify]);

  const undo = useCallback(() => {
    setPast((items) => {
      const previous = items.at(-1);
      if (!previous) return items;
      setDocument((current) => {
        setFuture((redoItems) => [cloneDocument(current), ...redoItems.slice(0, 49)]);
        return cloneDocument(previous);
      });
      setSelection(null);
      return items.slice(0, -1);
    });
  }, []);

  const redo = useCallback(() => {
    setFuture((items) => {
      const next = items[0];
      if (!next) return items;
      setDocument((current) => {
        setPast((undoItems) => [...undoItems.slice(-49), cloneDocument(current)]);
        return cloneDocument(next);
      });
      setSelection(null);
      return items.slice(1);
    });
  }, []);

  const deleteSelection = useCallback(() => {
    if (selectionSet.length === 0) return;
    applyAuthoringResult(deleteEntities(document, selectionSet));
    notify("Selection deleted. Undo is available.", "info");
  }, [applyAuthoringResult, document, notify, selectionSet]);

  const simulation = useMemo(() => {
    try {
      return simulateMechanism(document, { duration, fps, tolerance: 0.002, maxIterations: 180 });
    } catch {
      return emptySimulation(document, duration, fps);
    }
  }, [document, duration, fps]);

  const frameIndex = Math.min(simulation.samples.length - 1, Math.max(0, Math.round(time * simulation.fps)));
  const currentSample = simulation.samples[frameIndex] ?? simulation.samples[0]!;
  const positions = currentSample.positions;
  const diagnostics = useMemo(() => validateMechanism(document), [document]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      persistAutosave(document);
      setSavedAt(new Date());
    }, 450);
    return () => window.clearTimeout(timer);
  }, [document]);

  useEffect(() => {
    globalThis.document.documentElement.dataset.theme = dark ? "dark" : "light";
    localStorage.setItem(THEME_KEY, dark ? "dark" : "light");
  }, [dark]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 4_000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    if (!playing) {
      cancelAnimationFrame(animationRef.current.frame);
      animationRef.current.previous = 0;
      return;
    }
    const tick = (now: number) => {
      const previous = animationRef.current.previous || now;
      const delta = Math.min(0.1, (now - previous) / 1_000);
      animationRef.current.previous = now;
      setTime((value) => (value + delta * speed) % Math.max(0.001, simulation.duration));
      animationRef.current.frame = requestAnimationFrame(tick);
    };
    animationRef.current.frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(animationRef.current.frame);
  }, [playing, simulation.duration, speed]);

  const openProjectText = useCallback((content: string, filename?: string) => {
    try {
      const parsed = normalizeProjectDocument(parseProject(content));
      replaceDocument(parsed);
      const compatibilityImport = parsed.description.startsWith("Clean-room import of MotionGen");
      const report = (parsed.extensions?.motiongen as { importReport?: { mapped?: { joints?: number; links?: number }; preservedOnly?: string[] } } | undefined)?.importReport;
      notify(
        compatibilityImport
          ? `${filename ?? parsed.name} imported with best-effort compatibility (${report?.mapped?.joints ?? parsed.joints.length} joints, ${report?.mapped?.links ?? parsed.links.length} links mapped${report?.preservedOnly?.length ? `; ${report.preservedOnly.join(", ")} preserved for future migration` : ""}). Review before overwriting another file.`
          : `${filename ?? parsed.name} opened.`,
        compatibilityImport ? "info" : "success",
      );
    } catch (error) {
      notify(error instanceof Error ? error.message : "The project could not be opened.", "error");
    }
  }, [notify, replaceDocument]);

  const openProject = useCallback(async () => {
    if (window.linkageLabDesktop) {
      const result = await window.linkageLabDesktop.openProject();
      if (result) openProjectText(result.content, result.name);
    } else projectInputRef.current?.click();
  }, [openProjectText]);

  const saveProject = useCallback(async () => {
    const content = serializeProject(document);
    const filename = projectFileName(document);
    if (window.linkageLabDesktop) {
      const saved = await window.linkageLabDesktop.saveProject(content, filename);
      if (saved) notify("Project saved.", "success");
    } else {
      downloadText(content, filename, "application/json");
      notify("Project downloaded.", "success");
    }
  }, [document, notify]);

  const selectViewMode = useCallback((next: MechanismViewId) => {
    setViewId(next);
    const metadata = VIEW_MODES.find((mode) => mode.id === next);
    const schemaMode = metadata && "schemaViewMode" in metadata ? metadata.schemaViewMode : undefined;
    if (schemaMode && document.view.viewMode !== schemaMode) commit((draft) => { draft.view.viewMode = schemaMode; });
  }, [commit, document.view.viewMode]);

  const newProject = useCallback(() => {
    if ((document.joints.length || document.links.length) && !window.confirm("Create a new project? Your current work is autosaved locally.")) return;
    replaceDocument(normalizeProjectDocument(emptyDocument()));
    setPast([]);
    localStorage.removeItem(AUTOSAVE_KEY);
    notify("New project ready.", "success");
  }, [document.joints.length, document.links.length, notify, replaceDocument]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      const target = event.target;
      if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement || (target instanceof HTMLElement && target.isContentEditable)) return;
      const requestedView = viewModeFromShortcut(event);
      if (requestedView) { event.preventDefault(); selectViewMode(requestedView); return; }
      const mod = event.metaKey || event.ctrlKey;
      if (mod && event.key.toLowerCase() === "z") { event.preventDefault(); event.shiftKey ? redo() : undo(); return; }
      if (mod && event.key.toLowerCase() === "y") { event.preventDefault(); redo(); return; }
      if (mod && event.key.toLowerCase() === "s") { event.preventDefault(); void saveProject(); return; }
      if (mod && event.key.toLowerCase() === "o") { event.preventDefault(); void openProject(); return; }
      if (event.key === "Delete" || event.key === "Backspace") { event.preventDefault(); deleteSelection(); return; }
      if (event.key === " ") { event.preventDefault(); setPlaying((value) => !value); return; }
      if (event.key === "Escape") { setTool("select"); setSelectionSet([]); setModal(null); return; }
      const shortcuts: Partial<Record<string, EditorTool>> = { v: "select", m: "multi-select", h: "pan", l: "link", j: "joint", g: "ground", t: "trace", r: "motor" };
      const nextTool = shortcuts[event.key.toLowerCase()];
      if (nextTool) setTool(nextTool);
      if (event.key === "0") { setPan({ x: 0, y: 0 }); setZoom(1); }
      if (event.key === "+" || event.key === "=") setZoom((value) => Math.min(4, value * 1.1));
      if (event.key === "-") setZoom((value) => Math.max(0.2, value * 0.9));
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [deleteSelection, openProject, redo, saveProject, selectViewMode, undo]);

  const handleProjectFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = "";
    if (!file) return;
    openProjectText(await file.text(), file.name);
  };

  const handleBackgroundFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = "";
    if (!file) return;
    if (file.size > 8 * 1024 * 1024) { notify("Choose an image smaller than 8 MB.", "error"); return; }
    if (file.type === "image/svg+xml" || file.name.toLowerCase().endsWith(".svg")) {
      try {
        const shapes = await importSvgAsShapes(await file.text(), file.name);
        if (shapes.length === 0) throw new Error("The SVG contains no supported editable geometry.");
        commit((draft) => { draft.shapes.push(...shapes); });
        setSelectionSet([{ type: "shape", id: shapes[0]!.id }]);
        setRightTab("shapes");
        notify(`${shapes.length} editable SVG shape${shapes.length === 1 ? "" : "s"} imported.`, "success");
      } catch (error) {
        notify(error instanceof Error ? error.message : "The SVG could not be imported.", "error");
      }
      return;
    }
    const dataUrl = await blobToDataUrl(file);
    const image = new Image();
    image.onload = () => {
      const scale = Math.min(1, 520 / Math.max(image.naturalWidth, image.naturalHeight));
      commit((draft) => {
        draft.images ??= [];
        draft.images.push({ id: `image-${Date.now()}`, name: file.name, dataUrl, width: image.naturalWidth * scale, height: image.naturalHeight * scale, transform: [1, 0, 0, -1, 0, 0], opacity: 0.55, locked: true });
      });
      notify("Background imported.", "success");
    };
    image.onerror = () => notify("The image could not be decoded.", "error");
    image.src = dataUrl;
  };

  const addShape = (kind: "circle" | "rectangle" | "triangle" | "star" | "polygon") => {
    const center = { x: -pan.x / zoom, y: pan.y / zoom };
    const id = `shape-${Date.now()}`;
    const linkId = selection?.type === "link" ? selection.id : "unassigned";
    commit((draft) => {
      if (kind === "circle") {
        draft.shapes.push({ id, name: "Circle", type: "circle", linkId, center, radius: 45, fill: "#5b7cfa" });
        return;
      }
      const points: Vec2[] = kind === "rectangle"
        ? [{ x: -60, y: -35 }, { x: 60, y: -35 }, { x: 60, y: 35 }, { x: -60, y: 35 }]
        : kind === "triangle"
          ? [{ x: 0, y: 60 }, { x: 55, y: -45 }, { x: -55, y: -45 }]
          : Array.from({ length: kind === "star" ? 10 : 6 }, (_, index) => {
              const radius = kind === "star" && index % 2 ? 24 : 55;
              const angle = Math.PI / 2 + (index * Math.PI * 2) / (kind === "star" ? 10 : 6);
              return { x: Math.cos(angle) * radius, y: Math.sin(angle) * radius };
            });
      draft.shapes.push({ id, name: kind[0]!.toUpperCase() + kind.slice(1), type: "polygon", linkId, points: points.map((point) => ({ x: point.x + center.x, y: point.y + center.y })), fill: kind === "star" ? "#e8845b" : "#5b7cfa" });
    });
    setSelection({ type: "shape", id });
  };

  const addLinearActuator = () => {
    if (document.joints.length < 2) { notify("Add at least two joints first.", "error"); return; }
    const [a, b] = selection?.type === "joint"
      ? [document.joints.find((joint) => joint.id === selection.id), document.joints.find((joint) => joint.id !== selection.id)]
      : document.joints;
    if (!a || !b) return;
    const id = `linear-${Date.now()}`;
    const initial = Math.hypot(b.position.x - a.position.x, b.position.y - a.position.y);
    commit((draft) => draft.actuators.push({ id, name: `Linear actuator ${draft.actuators.filter((item) => item.type === "linear").length + 1}`, type: "linear", jointAId: a.id, jointBId: b.id, speed: 15, minLength: Math.max(5, initial * 0.65), maxLength: initial * 1.35, phase: 0 }));
    setSelection({ type: "actuator", id });
    setRightTab("base");
  };

  const handleAuthoringCommand = useCallback((command: AuthoringCommand) => {
    try {
      const advancedIds = new Set(advancedGeometryNodes(document).map((node) => node.id));
      const advancedSelection = selectionSet.filter((ref) => ref.type === "geometry" && advancedIds.has(ref.id));
      if (advancedSelection.length > 0 && advancedSelection.length === selectionSet.length) {
        const selectedIds = new Set(advancedSelection.map((ref) => ref.id));
        commit((draft) => {
          const nodes = ensureAdvancedGeometry(draft);
          if (command.type === "delete") {
            for (let index = nodes.length - 1; index >= 0; index -= 1) if (selectedIds.has(nodes[index]!.id)) nodes.splice(index, 1);
          } else if (command.type === "duplicate") {
            const copies = nodes.filter((node) => selectedIds.has(node.id)).map((node, index) => ({ ...structuredClone(node), id: `${node.id}-copy-${Date.now().toString(36)}-${index + 1}`, name: `${node.name ?? node.construction.kind} copy` }));
            nodes.push(...copies);
          } else if (command.type === "set-color") {
            nodes.forEach((node) => { if (selectedIds.has(node.id)) node.color = command.color; });
          } else if (command.type === "toggle-hidden") {
            const hide = nodes.some((node) => selectedIds.has(node.id) && !node.hidden);
            nodes.forEach((node) => { if (selectedIds.has(node.id)) node.hidden = hide; });
          } else if (command.type === "toggle-locked") {
            const lock = nodes.some((node) => selectedIds.has(node.id) && !node.locked);
            nodes.forEach((node) => { if (selectedIds.has(node.id)) node.locked = lock; });
          } else if (command.type === "reorder") {
            const moving = nodes.filter((node) => selectedIds.has(node.id));
            const remaining = nodes.filter((node) => !selectedIds.has(node.id));
            nodes.splice(0, nodes.length, ...(command.direction === "front" || command.direction === "forward" ? [...remaining, ...moving] : [...moving, ...remaining]));
          } else if (command.type === "transform") {
            const byId = new Map(nodes.map((node) => [node.id, node]));
            const sourceIds = new Set(selectedIds);
            const pending = [...selectedIds];
            while (pending.length > 0) {
              const node = byId.get(pending.pop()!);
              if (!node) continue;
              for (const dependency of constructionDependencies(node.construction)) if (!sourceIds.has(dependency)) { sourceIds.add(dependency); pending.push(dependency); }
            }
            const radians = command.spec.rotationDeg * Math.PI / 180;
            const cosine = Math.cos(radians);
            const sine = Math.sin(radians);
            nodes.forEach((node) => {
              if (!sourceIds.has(node.id) || node.locked || node.construction.kind !== "point") return;
              const localX = (node.construction.position.x - command.spec.origin.x) * command.spec.scaleX;
              const localY = (node.construction.position.y - command.spec.origin.y) * command.spec.scaleY;
              node.construction.position = {
                x: command.spec.origin.x + localX * cosine - localY * sine + command.spec.translation.x,
                y: command.spec.origin.y + localX * sine + localY * cosine + command.spec.translation.y,
              };
            });
          }
        });
        if (command.type === "delete") setSelectionSet([]);
        notify(`Construction ${command.type.replaceAll("-", " ")} applied.`, "success");
        return;
      }
      const execution = executeAuthoringCommand(document, selectionSet, command);
      if (execution.kind === "operation") {
        applyAuthoringResult(execution.result, execution.label);
        return;
      }
      if (execution.request.type === "add-joint-on-link") setTool("joint-on-link");
      else if (execution.request.type === "measure-angle") setTool("measure-angle");
      else setTool("measure-distance");
    } catch (error) {
      notify(error instanceof Error ? error.message : "Authoring command failed.", "error");
    }
  }, [applyAuthoringResult, commit, document, notify, selectionSet]);

  const commitMeasurement = useCallback((measurementId: string, patch: Parameters<typeof updateMeasurement>[2], value: number | undefined) => {
    const updated = updateMeasurement(document, measurementId, patch);
    const result = value === undefined ? updated : setMeasurementValue(updated.document, measurementId, value);
    applyAuthoringResult(result, "Dimension updated.");
  }, [applyAuthoringResult, document]);

  const runExactSynthesis = () => {
    if (poses.length !== 3) return;
    setSynthesisBusy(true);
    window.setTimeout(() => {
      try {
        const result = synthesizeThreePositionFourBar(poses as [Pose, Pose, Pose]);
        replaceDocument(normalizeProjectDocument(result));
        notify("Exact three-pose mechanism created.", "success");
      } catch (error) { notify(error instanceof Error ? error.message : "Synthesis failed.", "error"); }
      finally { setSynthesisBusy(false); }
    }, 30);
  };

  const runGraphicalSynthesis = (kind: "two" | "three") => {
    const result = kind === "two"
      ? synthesizeTwoPositionFourBar([poses[0]!, poses[1]!])
      : synthesizeThreePositionGraphicalFourBar([poses[0]!, poses[1]!, poses[2]!]);
    setGraphicalResult(result);
    notify(result.ok ? "Graphical construction solved exactly." : "Graphical construction has diagnostics to review.", result.ok ? "success" : "info");
  };

  const applyGraphicalSynthesis = () => {
    if (!graphicalResult) return;
    const next = documentFromGraphicalSynthesis(graphicalResult);
    if (!next) { notify("The graphical construction did not produce an assemblable mechanism.", "error"); return; }
    replaceDocument(next);
    notify("Graphical synthesis candidate opened.", "success");
  };

  const runMotionSynthesis = () => {
    synthesisWorkerRef.current?.terminate();
    setSynthesisBusy(true);
    setMotionCandidates([]);
    const run = ++synthesisRunRef.current;
    const worker = new Worker(new URL("./synthesis.worker.ts", import.meta.url), { type: "module" });
    synthesisWorkerRef.current = worker;
    worker.onmessage = (event: MessageEvent<{ kind: string; id: number; results?: MotionSynthesisCandidate[]; message?: string }>) => {
      if (event.data.id !== run) return;
      if (event.data.kind === "motion-result") {
        setMotionCandidates(event.data.results ?? []);
        setMotionPage(0);
        notify(`${event.data.results?.length ?? 0} motion candidates ranked.`, "success");
      } else if (event.data.kind === "error") notify(event.data.message ?? "Motion synthesis failed.", "error");
      else return;
      worker.terminate();
      synthesisWorkerRef.current = null;
      setSynthesisBusy(false);
    };
    worker.postMessage({ kind: "motion", id: run, poses, options: { resultCount: 12, circuit: motionCircuit, rrOnly: motionRrOnly, iterations: 7, seed: 20260823, verificationDuration: 3, verificationFps: 18 } });
  };

  const runPathSynthesis = () => {
    synthesisWorkerRef.current?.terminate();
    setSynthesisBusy(true);
    setTopologyResults([]);
    setTopologyProgress(null);
    const run = ++synthesisRunRef.current;
    const worker = new Worker(new URL("./synthesis.worker.ts", import.meta.url), { type: "module" });
    synthesisWorkerRef.current = worker;
    worker.onmessage = (event: MessageEvent<{ kind: string; id: number; results?: TopologyPathSynthesisResult[]; progress?: TopologySynthesisProgress; message?: string }>) => {
      if (event.data.id !== run) return;
      if (event.data.kind === "progress" && event.data.progress) { setTopologyProgress(event.data.progress); return; }
      if (event.data.kind === "topology-result") {
        setTopologyResults(event.data.results ?? []);
        setTopologyPage(0);
        notify(`${event.data.results?.length ?? 0} topology candidates ranked.`, "success");
      } else if (event.data.kind === "error") notify(event.data.message ?? "Path synthesis failed.", "error");
      else return;
      worker.terminate();
      synthesisWorkerRef.current = null;
      setSynthesisBusy(false);
    };
    const topologies = selectedTopologies;
    worker.postMessage({ kind: "topology", id: run, points: pathPoints, options: { topologies, resultCount: Math.max(9, topologies.length), generations: 7, population: 110, emphasizedSegments: pathEmphasized, deemphasizedSegments: pathDeemphasized, obstacles: pathObstacles, minimumClearance: pathObstacles.length ? 8 : 0, seed: 20260823 } });
  };

  const cancelSynthesis = useCallback(() => {
    synthesisWorkerRef.current?.terminate();
    synthesisWorkerRef.current = null;
    synthesisRunRef.current += 1;
    setSynthesisBusy(false);
    setTopologyProgress(null);
    notify("Synthesis cancelled.", "info");
  }, [notify]);

  useEffect(() => () => synthesisWorkerRef.current?.terminate(), []);

  const exportContent = async (kind: ExportKind) => {
    setExportBusy(kind);
    const stem = baseName(document);
    const state = { time: currentSample.time, positions };
    try {
      let content: string | Blob;
      let filename: string;
      let mime: string;
      if (kind === "json") { content = serializeProject(document); filename = `${stem}.linkage.json`; mime = "application/json"; }
      else if (kind === "csv") { content = simulationToCsv(document, simulation); filename = `${stem}-analysis.csv`; mime = "text/csv"; }
      else if (kind === "xlsx") {
        const result = await exportJob.start((context) => createAnalysisXlsxJob(document, simulation, context));
        if (!result) return;
        content = result; filename = `${stem}-analysis.xlsx`; mime = XLSX_MIME_TYPE;
      }
      else if (kind === "svg" || kind === "fabrication-svg") { content = mechanismToSvg(document, state, { showGrid: kind === "svg", includeLabels: kind === "svg", fabrication: kind === "fabrication-svg" }); filename = `${stem}${kind === "fabrication-svg" ? "-fabrication" : ""}.svg`; mime = "image/svg+xml"; }
      else if (kind === "obj") { content = mechanismToObj(document, state, { thickness: 3.175 }); filename = `${stem}.obj`; mime = "model/obj"; }
      else if (kind === "stl") { content = mechanismToStl(document, state, { thickness: 3.175 }); filename = `${stem}.stl`; mime = "model/stl"; }
      else if (kind === "parts-obj" || kind === "parts-stl") {
        const format = kind === "parts-obj" ? "obj" : "stl";
        const result = await exportJob.start((context) => createPartMeshArchiveJob(document, state, format, context, { thickness: 3.175 }));
        if (!result) return;
        content = result; filename = partArchiveFilename(document, format); mime = "application/zip";
      }
      else if (kind === "pdf") {
        const reportOptions = { state, ...(document.traceJointIds[0] ? { primaryJointId: document.traceJointIds[0] } : {}), ...(document.links[0] ? { primaryLinkId: document.links[0].id } : {}) };
        const result = await exportJob.start((context) => createDetailedPdfReportJob(document, simulation, context, reportOptions));
        if (!result) return;
        content = result; filename = `${stem}-report.pdf`; mime = "application/pdf";
      }
      else { content = await createAnimatedGif(document, simulation); filename = `${stem}.gif`; mime = "image/gif"; }

      if (window.linkageLabDesktop) {
        const payload = typeof content === "string" ? content : await blobToDataUrl(content);
        const exported = await window.linkageLabDesktop.exportFile(payload, filename, mime);
        if (!exported) return;
      } else if (typeof content === "string") downloadText(content, filename, mime);
      else downloadBlob(content, filename);
      notify(`${filename} exported.`, "success");
    } catch (error) {
      notify(error instanceof Error ? error.message : "Export failed.", "error");
    } finally {
      setExportBusy(null);
    }
  };

  const applyTransform = () => {
    const ids = selection && selection.type !== "actuator" ? [selection.id] : undefined;
    const next = transformMechanism(document, { origin: { x: 0, y: 0 }, translation: { x: transform.tx, y: transform.ty }, scaleX: transform.scaleX, scaleY: transform.scaleY, rotationDeg: transform.rotation }, ids);
    replaceDocument(next);
    setModal(null);
    notify("Transform applied.", "success");
  };

  const openAnalysis = () => {
    const initial = selection?.type === "joint" || selection?.type === "link" ? selection.id : document.traceJointIds[0] ?? document.joints[0]?.id ?? document.links[0]?.id ?? "";
    setAnalysisTarget(initial);
    setModal("analysis");
  };

  const analysisJoint = document.joints.find((joint) => joint.id === analysisTarget);
  const analysisLink = document.links.find((link) => link.id === analysisTarget);
  const jointAnalysis = useMemo(() => analysisJoint ? analyzeJoint(simulation, analysisJoint.id) : null, [analysisJoint, simulation]);
  const linkAnalysis = useMemo(() => analysisLink ? analyzeLink(document, simulation, analysisLink.id) : null, [analysisLink, document, simulation]);

  return (
    <div className="app-shell">
      <a className="skip-link" href="#editor-canvas">Skip to editor canvas</a>
      <header className="topbar">
        <div className="brand" aria-label="LinkageLab home"><LogoMark /><span>Linkage<strong>Lab</strong></span><small>OSS</small></div>
        <nav className="file-actions" aria-label="Project actions">
          <IconButton compact label="New project" onClick={newProject}><FilePlus2 size={18} /></IconButton>
          <IconButton compact label="Open project" onClick={() => void openProject()}><FolderOpen size={18} /></IconButton>
          <IconButton compact label="Save project" onClick={() => void saveProject()}><Save size={18} /></IconButton>
          <span className="top-divider" />
          <IconButton compact label="Import image or SVG" onClick={() => backgroundInputRef.current?.click()}><Upload size={18} /></IconButton>
          <IconButton compact label="Export" onClick={() => setModal("export")}><Download size={18} /></IconButton>
          <IconButton compact label="Settings" onClick={() => setModal("settings")}><Settings size={18} /></IconButton>
          <IconButton compact label="Help and shortcuts" onClick={() => setModal("help")}><HelpCircle size={18} /></IconButton>
          <span className="top-divider" />
          <IconButton compact label="Example library" onClick={() => setModal("library")}><LibraryBig size={18} /></IconButton>
          <IconButton compact label="Analysis" onClick={openAnalysis}><ChartNoAxesCombined size={18} /></IconButton>
        </nav>
        <div className="project-title" title={document.name}><span>{document.name}</span><small>{savedAt ? `Autosaved ${savedAt.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}` : "Local project"}</small></div>
        <div className="topbar-end">
          <button type="button" className="analysis-status" onClick={openAnalysis} title="Open analysis"><i className={simulation.convergedFrames === simulation.samples.length ? "ok" : "warn"} /><span>{simulation.convergedFrames}/{simulation.samples.length}</span></button>
          <IconButton compact label={rightOpen ? "Hide panels" : "Show panels"} active={rightOpen} onClick={() => setRightOpen((value) => !value)}><PanelRightOpen size={18} /></IconButton>
          <IconButton compact label={dark ? "Use light theme" : "Use dark theme"} onClick={() => setDark((value) => !value)}>{dark ? <Sun size={18} /> : <Moon size={18} />}</IconButton>
          <IconButton compact label="About LinkageLab" onClick={() => setModal("about")}><Info size={18} /></IconButton>
        </div>
      </header>

      <div className="workspace">
        {viewId === "standard" || viewId === "kinematic" ? (
          <EditorCanvas
            document={document}
            positions={positions}
            simulation={simulation}
            tool={tool}
            setTool={setTool}
            selection={selection}
            setSelection={setSelection}
            selectionSet={selectionSet}
            setSelectionSet={setSelectionSet}
            commit={commit}
            onAuthoringResult={applyAuthoringResult}
            onAuthoringCommand={handleAuthoringCommand}
            setDocumentRaw={setDocument}
            recordSnapshot={recordSnapshot}
            pathPoints={pathPoints}
            setPathPoints={setPathPoints}
            emphasizedSegments={pathEmphasized}
            setEmphasizedSegments={setPathEmphasized}
            deemphasizedSegments={pathDeemphasized}
            setDeemphasizedSegments={setPathDeemphasized}
            obstacles={pathObstacles}
            setObstacles={setPathObstacles}
            zoom={zoom}
            setZoom={setZoom}
            pan={pan}
            setPan={setPan}
            dark={dark}
            onCursorChange={setCursor}
          />
        ) : (
          <div id="editor-canvas" className="parity-view-host" tabIndex={-1}>
            {viewId === "freeform" && <FreeformOutlineView document={document} positions={positions} simulation={simulation} dark={dark} selectedLinkId={selection?.type === "link" ? selection.id : null} onSelectLink={(id) => setSelection({ type: "link", id })} />}
            {viewId === "hardware" && <PerforatedHardwareView document={document} positions={positions} dark={dark} selectedLinkId={selection?.type === "link" ? selection.id : null} onSelectLink={(id) => setSelection({ type: "link", id })} />}
            {viewId === "assembly-3d" && <Suspense fallback={<div className="three-loading" role="status">Preparing 3D assembly…</div>}><AssemblyPreview3D document={document} positions={positions} simulation={simulation} dark={dark} /></Suspense>}
          </div>
        )}

        <div className="view-strip floating-card" role="toolbar" aria-label="View mode">
          {VIEW_MODES.map((mode) => {
            const Icon = mode.icon === "activity" ? Activity : mode.icon === "pen-tool" ? PenTool : mode.icon === "wrench" ? Wrench : mode.icon === "cuboid" ? Cuboid : Waypoints;
            return <button key={mode.id} {...viewModeButtonA11y(mode.id, viewId)} className={viewId === mode.id ? "is-active" : ""} onClick={() => selectViewMode(mode.id)}><Icon size={18} /><span>{mode.compactLabel}</span></button>;
          })}
        </div>

        {(viewId === "standard" || viewId === "kinematic") && <div className="left-toolbar floating-card" role="toolbar" aria-label="Base tools">
          <div className="toolbar-drag" aria-hidden="true"><span /><span /><span /></div>
          {leftTools.map(([value, Icon, label, shortcut]) => <button key={value} type="button" className={tool === value ? "is-active" : ""} aria-label={`${label} (${shortcut})`} title={`${label} (${shortcut})`} aria-pressed={tool === value} onClick={() => setTool(value)}><Icon size={18} /><span>{label}</span></button>)}
          <span className="toolbar-separator" />
          <button type="button" aria-label="Import image" title="Import image or SVG" onClick={() => backgroundInputRef.current?.click()}><ImagePlus size={18} /><span>Image</span></button>
        </div>}

        <div className="action-hub floating-card" role="toolbar" aria-label="Edit actions">
          <IconButton compact label="Fit view" onClick={() => { setPan({ x: 0, y: 0 }); setZoom(1); }}><Maximize size={18} /></IconButton>
          <IconButton compact label="Undo" disabled={!past.length} onClick={undo}><Undo2 size={18} /></IconButton>
          <IconButton compact label="Redo" disabled={!future.length} onClick={redo}><Redo2 size={18} /></IconButton>
          <IconButton compact label="Delete selection" disabled={!selection} className="danger-action" onClick={deleteSelection}><Trash2 size={18} /></IconButton>
        </div>

        {(viewId === "standard" || viewId === "kinematic") && <div className="zoom-hub floating-card" role="toolbar" aria-label="Zoom controls">
          <IconButton compact label="Zoom out" onClick={() => setZoom((value) => Math.max(0.2, value * 0.85))}><ZoomOut size={17} /></IconButton>
          <button type="button" className="zoom-readout" onClick={() => setZoom(1)}>{Math.round(zoom * 100)}%</button>
          <IconButton compact label="Zoom in" onClick={() => setZoom((value) => Math.min(4, value * 1.15))}><ZoomIn size={17} /></IconButton>
        </div>}

        <div className="playback-hub floating-card" aria-label="Playback controls">
          <button type="button" className="play-button" aria-label={playing ? "Pause simulation" : "Play simulation"} onClick={() => setPlaying((value) => !value)}>{playing ? <Pause size={19} /> : <Play size={19} fill="currentColor" />}</button>
          <button type="button" aria-label="Stop simulation" title="Stop" onClick={() => { setPlaying(false); setTime(0); }}><Square size={16} fill="currentColor" /></button>
          <button type="button" aria-label="Return to start" title="Return to start" onClick={() => setTime(0)}><SkipBack size={17} /></button>
          <input aria-label="Simulation time" type="range" min="0" max={simulation.duration} step={1 / simulation.fps} value={Math.min(time, simulation.duration)} onChange={(event) => { setPlaying(false); setTime(Number(event.target.value)); }} />
          <span className="time-readout">{time.toFixed(2)}s</span>
          <select aria-label="Playback speed" value={speed} onChange={(event) => setSpeed(Number(event.target.value))}><option value="0.25">0.25×</option><option value="0.5">0.5×</option><option value="1">1×</option><option value="2">2×</option><option value="4">4×</option></select>
        </div>

        {(viewId === "standard" || viewId === "kinematic") && <div className="coordinate-readout"><span>{cursor.x.toFixed(1)}, {cursor.y.toFixed(1)}</span><strong>{document.units}</strong></div>}

        {!rightOpen && <button type="button" className="mobile-panel-toggle floating-card" onClick={() => setRightOpen(true)}><Menu size={18} /> Panels</button>}
        {rightOpen && (
          <RightPanel
            document={document}
            selection={selection}
            setSelection={setSelection}
            selectionSet={selectionSet}
            setSelectionSet={setSelectionSet}
            onAuthoringCommand={handleAuthoringCommand}
            onMeasurementCommit={commitMeasurement}
            tool={tool}
            setTool={setTool}
            commit={commit}
            tab={rightTab}
            setTab={setRightTab}
            onClose={() => setRightOpen(false)}
            onAddShape={addShape}
            onImportBackground={() => backgroundInputRef.current?.click()}
            onTransform={() => setModal("transform")}
            onAddLinearActuator={addLinearActuator}
            poses={poses}
            setPoses={setPoses}
            pathPointCount={pathPoints.length}
            emphasizedSegments={pathEmphasized}
            deemphasizedSegments={pathDeemphasized}
            obstacles={pathObstacles}
            selectedTopologies={selectedTopologies}
            setSelectedTopologies={setSelectedTopologies}
            topologyResults={topologyResults}
            topologyProgress={topologyProgress}
            topologyPage={topologyPage}
            setTopologyPage={setTopologyPage}
            motionCandidates={motionCandidates}
            motionPage={motionPage}
            setMotionPage={setMotionPage}
            motionCircuit={motionCircuit}
            setMotionCircuit={setMotionCircuit}
            motionRrOnly={motionRrOnly}
            setMotionRrOnly={setMotionRrOnly}
            graphicalResult={graphicalResult}
            onClearPath={() => { setPathPoints([]); setPathEmphasized([]); setPathDeemphasized([]); setPathObstacles([]); setTopologyResults([]); }}
            onClearPathMetadata={() => { setPathEmphasized([]); setPathDeemphasized([]); setPathObstacles([]); }}
            onExactSynthesis={runExactSynthesis}
            onMotionSynthesis={runMotionSynthesis}
            onPathSynthesis={runPathSynthesis}
            onCancelSynthesis={cancelSynthesis}
            onUseTopologyCandidate={(candidate) => { replaceDocument(normalizeProjectDocument(candidate.document)); notify(`${candidate.topology} candidate opened.`, "success"); }}
            onUseMotionCandidate={(candidate) => { replaceDocument(normalizeProjectDocument(candidate.document)); notify(`${candidate.dyadType} ${candidate.circuit} candidate opened.`, "success"); }}
            onGraphicalSynthesis={runGraphicalSynthesis}
            onUseGraphicalSynthesis={applyGraphicalSynthesis}
            synthesisBusy={synthesisBusy}
          />
        )}
      </div>

      <input ref={projectInputRef} className="visually-hidden" tabIndex={-1} aria-hidden="true" type="file" accept=".json,.linkage.json,.motiongen,application/json" onChange={(event) => void handleProjectFile(event)} />
      <input ref={backgroundInputRef} className="visually-hidden" tabIndex={-1} aria-hidden="true" type="file" accept="image/*,.svg,image/svg+xml" onChange={(event) => void handleBackgroundFile(event)} />

      {modal === "library" && <Modal title="Mechanism library" eyebrow="Start from an example" wide onClose={() => setModal(null)}><div className="library-grid">{examples.map((example, index) => <button type="button" className="library-card" key={example.id} onClick={() => { replaceDocument(index === 0 ? crankRockerExample() : index === 1 ? sliderCrankExample() : cloneDocument(example)); setModal(null); notify(`${example.name} loaded.`, "success"); }}><div className={`library-preview preview-${index + 1}`}><Waypoints size={50} /></div><span className="count-chip">{example.links.length} links</span><h3>{example.name}</h3><p>{example.description}</p><strong>Open example</strong></button>)}</div></Modal>}

      {modal === "export" && <Modal title="Export and record" eyebrow="Portable, open formats" wide onClose={() => { if (!exportBusy && exportJob.status !== "running" && exportJob.status !== "cancelling") { exportJob.reset(); setModal(null); } }}><div className="export-grid">{([
        ["json", FileJson, "LinkageLab JSON", "Editable project source", ".linkage.json"],
        ["csv", ChartNoAxesCombined, "Analysis CSV", "All simulated joint positions", ".csv"],
        ["xlsx", ChartNoAxesCombined, "Analysis workbook", "Real XLSX with graph sheets", ".xlsx"],
        ["svg", Braces, "Presentation SVG", "Labeled vector mechanism", ".svg"],
        ["fabrication-svg", Shapes, "Fabrication SVG", "Monochrome cut paths and holes", ".svg"],
        ["pdf", FileText, "Detailed PDF report", "Vector art, plots, tables, diagnostics", ".pdf"],
        ["gif", Film, "Animated GIF", "Looping simulated motion", ".gif"],
        ["obj", Box, "Wavefront OBJ", "Extruded editable mesh", ".obj"],
        ["stl", Cuboid, "Printable STL", "Extruded fabrication mesh", ".stl"],
        ["parts-obj", Box, "OBJ parts archive", "One mesh per visible link", ".zip"],
        ["parts-stl", Cuboid, "STL parts archive", "One printable mesh per link", ".zip"],
      ] as const).map(([kind, Icon, title, description, extension]) => <button type="button" key={kind} disabled={Boolean(exportBusy) || exportJob.status === "running" || exportJob.status === "cancelling"} onClick={() => void exportContent(kind)}><span className="export-icon"><Icon size={22} /></span><span><strong>{exportBusy === kind ? "Exporting…" : title}</strong><small>{description}</small></span><em>{extension}</em></button>)}</div>
        {exportJob.status !== "idle" && <ExportProgressPanel status={exportJob.status} progress={exportJob.progress} error={exportJob.error} onCancel={exportJob.cancel} onDismiss={exportJob.reset} />}
        <RecordingPanel
          className="recording-panel"
          canvas={globalThis.document.querySelector<HTMLCanvasElement>(".parity-webgl-host canvas")}
          fps={fps}
          filenamePrefix={baseName(document)}
          onReady={(artifact) => {
            if (!window.linkageLabDesktop) return;
            void blobToDataUrl(artifact.blob).then((payload) => window.linkageLabDesktop?.exportFile(payload, artifact.filename, artifact.mimeType));
          }}
        />
        <div className="modal-note"><Check size={17} /><p>Exports and recordings are generated locally. Project data is never uploaded.</p></div>
      </Modal>}

      {modal === "settings" && <Modal title="Project settings" eyebrow="Document and simulation" onClose={() => setModal(null)} footer={<button type="button" className="primary-button" onClick={() => setModal(null)}>Done</button>}><div className="settings-grid"><Field label="Project name"><input value={document.name} onChange={(event) => commit((draft) => { draft.name = event.target.value; })} /></Field><Field label="Description"><textarea rows={3} value={document.description} onChange={(event) => commit((draft) => { draft.description = event.target.value; })} /></Field><div className="field-pair"><Field label="Linear units"><select value={document.units} onChange={(event) => commit((draft) => { draft.units = event.target.value === "cm" ? "cm" : event.target.value === "in" ? "in" : "mm"; })}><option value="mm">Millimeters</option><option value="cm">Centimeters</option><option value="in">Inches</option></select></Field><Field label="Grid spacing"><input type="number" min="1" value={document.view.gridSize} onChange={(event) => commit((draft) => { draft.view.gridSize = Math.max(1, Number(event.target.value)); })} /></Field></div><div className="field-pair"><Field label="Simulation duration"><div className="input-with-unit"><input type="number" min="0.5" max="60" step="0.5" value={duration} onChange={(event) => { setDuration(Math.max(0.5, Number(event.target.value))); setTime(0); }} /><span>s</span></div></Field><Field label="Frame rate"><div className="input-with-unit"><input type="number" min="5" max="120" value={fps} onChange={(event) => setFps(Math.max(5, Number(event.target.value)))} /><span>fps</span></div></Field></div><Toggle label="Dark appearance" checked={dark} onChange={setDark} /><Toggle label="Snap to grid" checked={document.view.snapToGrid} onChange={(value) => commit((draft) => { draft.view.snapToGrid = value; })} /><Toggle label="Show element labels" checked={document.view.showLabels} onChange={(value) => commit((draft) => { draft.view.showLabels = value; })} /></div></Modal>}

      {modal === "transform" && <Modal title="Transform mechanism" eyebrow={selection ? "Transform selection" : "Transform all"} onClose={() => setModal(null)} footer={<><button type="button" className="secondary-button" onClick={() => setModal(null)}>Cancel</button><button type="button" className="primary-button" onClick={applyTransform}>Apply transform</button></>}><div className="settings-grid"><div className="field-pair"><Field label={`Move X (${document.units})`}><input type="number" value={transform.tx} onChange={(event) => setTransform((value) => ({ ...value, tx: Number(event.target.value) }))} /></Field><Field label={`Move Y (${document.units})`}><input type="number" value={transform.ty} onChange={(event) => setTransform((value) => ({ ...value, ty: Number(event.target.value) }))} /></Field></div><Field label="Rotation (degrees)"><input type="number" value={transform.rotation} onChange={(event) => setTransform((value) => ({ ...value, rotation: Number(event.target.value) }))} /></Field><div className="field-pair"><Field label="Scale X"><input type="number" min="0.01" step="0.1" value={transform.scaleX} onChange={(event) => setTransform((value) => ({ ...value, scaleX: Number(event.target.value) }))} /></Field><Field label="Scale Y"><input type="number" min="0.01" step="0.1" value={transform.scaleY} onChange={(event) => setTransform((value) => ({ ...value, scaleY: Number(event.target.value) }))} /></Field></div><div className="inline-actions"><button type="button" className="secondary-button grow" onClick={() => { const ids = selection && selection.type !== "actuator" ? [selection.id] : undefined; replaceDocument(mirrorHorizontal(document, { x: 0, y: 0 }, ids)); setModal(null); }}>Mirror left/right</button><button type="button" className="secondary-button grow" onClick={() => { const ids = selection && selection.type !== "actuator" ? [selection.id] : undefined; replaceDocument(mirrorVertical(document, { x: 0, y: 0 }, ids)); setModal(null); }}>Mirror up/down</button></div></div></Modal>}

      {modal === "analysis" && <Modal title="Kinematic analysis" eyebrow={`${simulation.samples.length} simulated samples`} wide onClose={() => setModal(null)}><div className="analysis-toolbar"><Field label="Analyze entity" inline><select value={analysisTarget} onChange={(event) => setAnalysisTarget(event.target.value)}><optgroup label="Joints">{document.joints.map((joint) => <option key={joint.id} value={joint.id}>{joint.name}</option>)}</optgroup><optgroup label="Links">{document.links.map((link) => <option key={link.id} value={link.id}>{link.name}</option>)}</optgroup></select></Field><div className="analysis-kpis"><span><small>Mobility</small><strong>{estimateMobility(document)}</strong></span><span><small>Convergence</small><strong>{Math.round((simulation.convergedFrames / simulation.samples.length) * 100)}%</strong></span><span><small>Residual</small><strong>{simulation.maxResidual.toExponential(1)}</strong></span></div></div>{jointAnalysis && <div className="chart-grid-layout"><LineChart title={`${analysisJoint?.name} displacement`} unit={document.units} series={[{ label: "X", color: "#0f9d91", samples: jointAnalysis.x }, { label: "Y", color: "#5b7cfa", samples: jointAnalysis.y }]} /><LineChart title="Speed and acceleration magnitude" unit={`${document.units}/s · ${document.units}/s²`} series={[{ label: "Speed", color: "#e8845b", samples: jointAnalysis.speed }, { label: "Acceleration", color: "#9b72cf", samples: jointAnalysis.acceleration }]} /></div>}{linkAnalysis && <div className="chart-grid-layout"><LineChart title={`${analysisLink?.name} angle`} unit="rad" series={[{ label: "Angle", color: "#0f9d91", samples: linkAnalysis.angle }]} /><LineChart title="Angular velocity" unit="rad/s" series={[{ label: "Velocity", color: "#e8845b", samples: linkAnalysis.angularVelocity }, { label: "Acceleration", color: "#9b72cf", samples: linkAnalysis.angularAcceleration }]} /></div>}<div className="analysis-table-wrap"><table><caption>Sampled position data</caption><thead><tr><th>Time</th><th>Converged</th><th>Residual</th>{analysisJoint && <><th>X</th><th>Y</th></>}</tr></thead><tbody>{simulation.samples.filter((_, index) => index % Math.max(1, Math.floor(simulation.samples.length / 8)) === 0).slice(0, 9).map((sample) => <tr key={sample.frame}><td>{sample.time.toFixed(2)}s</td><td>{sample.converged ? "Yes" : "No"}</td><td>{sample.residual.toExponential(2)}</td>{analysisJoint && <><td>{sample.positions[analysisJoint.id]?.x.toFixed(2)}</td><td>{sample.positions[analysisJoint.id]?.y.toFixed(2)}</td></>}</tr>)}</tbody></table></div></Modal>}

      {modal === "help" && <Modal title="Help and shortcuts" eyebrow="Fast editor workflow" wide onClose={() => setModal(null)}><div className="help-layout"><section><h3>Draw a mechanism</h3><ol><li>Choose <strong>Draw link</strong>, then select two locations or existing joints.</li><li>Use <strong>Ground joint</strong> on the fixed pivots.</li><li>Choose <strong>Rotary motor</strong>, then select its pivot and driven joint.</li><li>Press <kbd>Space</kbd> or use the player to simulate.</li></ol></section><section><h3>Keyboard</h3><div className="shortcut-list">{[["V", "Select"], ["M", "Multi-select"], ["L", "Draw link"], ["J", "Add joint"], ["G", "Ground"], ["T", "Trace"], ["R", "Motor"], ["H", "Pan"], ["Alt 1–5", "View modes"], ["Space", "Play / pause"], ["⌘ Z", "Undo"], ["0", "Fit view"]].map(([key, label]) => <div key={key}><kbd>{key}</kbd><span>{label}</span></div>)}</div></section><section><h3>Canvas navigation</h3><p>Scroll to zoom. Choose Pan, hold Alt, or use the middle pointer button to move the canvas. Right-click opens the radial tool wheel.</p><p>All work autosaves in this browser. Download a project file for durable backups and sharing.</p></section></div></Modal>}

      {modal === "about" && <Modal title="About LinkageLab" eyebrow="Open-source mechanism studio" wide onClose={() => setModal(null)}><div className="about-hero"><LogoMark /><div><h3>Design motion, locally.</h3><p>LinkageLab is a standalone planar mechanism editor, solver, analyzer, and synthesis workbench. It runs without cloud services and keeps projects on your device.</p></div></div><div className="about-columns"><section><h3>Capabilities</h3><ul><li>N-bar mechanisms with revolute and prismatic joints</li><li>Rotary and linear actuation with velocity profiles</li><li>Coupler tracing and numerical kinematic analysis</li><li>Exact motion synthesis and approximate path synthesis</li><li>SVG, PDF, GIF, CSV, OBJ, and STL export</li></ul></section><section><h3>Research acknowledgements</h3><p>This clean-room open-source implementation is informed by the published mechanisms and robotics literature underlying MotionGen.</p><div className="citation-list"><a href="https://doi.org/10.1115/1.4064132" target="_blank" rel="noreferrer">Lyu, Purwar &amp; Liao (2024), unified real-time motion generation</a><a href="https://doi.org/10.1115/1.4035899" target="_blank" rel="noreferrer">Purwar, Deshpande &amp; Ge (2017), interactive planar four-bar design</a><a href="https://doi.org/10.1115/1.4048422" target="_blank" rel="noreferrer">Deshpande &amp; Purwar (2021), variational path synthesis</a><a href="https://doi.org/10.1115/1.4037801" target="_blank" rel="noreferrer">Deshpande &amp; Purwar (2017), extended Burmester synthesis</a></div></section></div><div className="license-note"><BookOpen size={18} /><span><strong>MIT licensed</strong> — inspect, modify, learn from, and redistribute the source.</span></div><div className="license-note"><Info size={18} /><span><strong>Independent project</strong> — MotionGen is a third-party trademark; LinkageLab is not affiliated with or endorsed by MotionGen, Mechanismic Inc., Stony Brook University, or SnappyXO.</span></div></Modal>}

      <div className="toast-region" aria-live="polite" aria-atomic="true">{toast && <div className={`toast toast-${toast.tone}`}><span>{toast.tone === "success" ? <Check size={17} /> : toast.tone === "error" ? <X size={17} /> : <Info size={17} />}</span><p>{toast.message}</p><button type="button" aria-label="Dismiss notification" onClick={() => setToast(null)}><X size={15} /></button></div>}</div>
    </div>
  );
}
