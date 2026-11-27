import type { HammApi } from "../../shared/hamm";

declare global {
  interface Window {
    hamm: HammApi;
  }
}
