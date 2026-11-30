import { PHASE_PRODUCTION_BUILD } from "next/constants";
import { readConfig } from "./lib/config";

export function register() {
  if (process.env.NEXT_RUNTIME === "nodejs" && process.env.NEXT_PHASE !== PHASE_PRODUCTION_BUILD) {
    readConfig(process.env);
  }
}
