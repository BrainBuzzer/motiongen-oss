import type { LinkageLabDesktopApi } from "./api";

declare global {
  interface Window {
    readonly linkageLabDesktop: LinkageLabDesktopApi;
  }
}

export {};
