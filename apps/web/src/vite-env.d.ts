/// <reference types="vite/client" />

interface DesktopOpenResult {
  name?: string;
  content: string;
}

interface LinkageLabDesktopBridge {
  platform: string;
  openProject(): Promise<DesktopOpenResult | null>;
  saveProject(content: string, suggestedName: string): Promise<boolean>;
  exportFile(content: string, suggestedName: string, mimeType: string): Promise<boolean>;
}

interface Window {
  linkageLabDesktop?: LinkageLabDesktopBridge;
}
