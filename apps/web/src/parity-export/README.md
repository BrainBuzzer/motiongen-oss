# Parity export module

This directory is self-contained and adds the remaining local export/recording building blocks without a runtime dependency:

- `RecordingPanel` / `useRecording`: current-tab display capture and direct editor-canvas capture through `MediaRecorder`, with permission, stop, error, ready, and download states.
- `createAnalysisXlsx`: a real OOXML workbook with summary, joint/link inventories, and complete joint/link graph numerical samples.
- `createDetailedPdfReport`: a multi-page PDF containing a vector rendering of the current mechanism pose, four analysis plots, paginated numerical tables, validation findings, and page numbers.
- `createPartMeshArchive`: one STL or OBJ per visible link in a ZIP, plus a machine-readable manifest.
- `useExportJob` / `ExportProgressPanel`: progress, cancellation, stale-job protection, and accessible status UI. The `*Job` exporters accept the context returned by this hook.

No package or lockfile change is needed. Import the barrel from `./parity-export` in the main editor when wiring the export modal.

```tsx
const exportJob = useExportJob<Blob>();
const result = await exportJob.start((context) =>
  createPartMeshArchiveJob(project, pose, "stl", context, { thickness: 3.175 }),
);
if (result) downloadBlob(result, partArchiveFilename(project, "stl"));

<ExportProgressPanel
  status={exportJob.status}
  progress={exportJob.progress}
  error={exportJob.error}
  onCancel={exportJob.cancel}
  onDismiss={exportJob.reset}
/>
```

For recording, pass the actual mechanism canvas element to `RecordingPanel`. “Record this tab” uses the browser’s mandatory sharing picker with a current-tab preference; “Record canvas” needs no screen-capture permission and works in both normal Chromium and the Electron renderer.
