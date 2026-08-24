export const DESKTOP_IPC = {
  openProject: "linkagelab:project:open",
  saveProject: "linkagelab:project:save",
  exportFile: "linkagelab:export:save",
} as const;

export interface OpenProjectResult {
  name?: string;
  content: string;
}

export interface SaveProjectRequest {
  content: string;
  suggestedName: string;
}

export interface ExportFileRequest extends SaveProjectRequest {
  mimeType: string;
}

export interface LinkageLabDesktopApi {
  readonly platform: NodeJS.Platform;
  openProject(): Promise<OpenProjectResult | null>;
  saveProject(content: string, suggestedName: string): Promise<boolean>;
  exportFile(
    content: string,
    suggestedName: string,
    mimeType: string,
  ): Promise<boolean>;
}
