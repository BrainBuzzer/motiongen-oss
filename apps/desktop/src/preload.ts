import { contextBridge, ipcRenderer } from "electron";

import {
  DESKTOP_IPC,
  type ExportFileRequest,
  type LinkageLabDesktopApi,
  type OpenProjectResult,
  type SaveProjectRequest,
} from "./api";

const desktopApi: LinkageLabDesktopApi = {
  platform: process.platform,
  openProject: () => ipcRenderer.invoke(DESKTOP_IPC.openProject) as Promise<OpenProjectResult | null>,
  saveProject: (content, suggestedName) => {
    const request: SaveProjectRequest = { content, suggestedName };
    return ipcRenderer.invoke(DESKTOP_IPC.saveProject, request) as Promise<boolean>;
  },
  exportFile: (content, suggestedName, mimeType) => {
    const request: ExportFileRequest = { content, suggestedName, mimeType };
    return ipcRenderer.invoke(DESKTOP_IPC.exportFile, request) as Promise<boolean>;
  },
};

contextBridge.exposeInMainWorld("linkageLabDesktop", desktopApi);
