import type { ScriptApi } from "../script-api";
import { bond } from "./bond";
import { confrontLie, tellLie } from "./lie";
import { relay } from "./relay";
import { specialize } from "./spec";

export function tacticalCampaign(): boolean {
  try {
    return new URLSearchParams(globalThis.location?.search).get("tactics") === "all";
  } catch {
    return false;
  }
}

export async function visit(api: ScriptApi): Promise<void> {
  switch (api.state.map) {
    case "lan":
      await tellLie(api);
      break;
    case "oro":
      await confrontLie(api);
      break;
    case "mafia":
      await bond(api);
      break;
  }
}

export async function camp(api: ScriptApi): Promise<void> {
  const hasRelay = ["lan", "futuro"].includes(api.state.map);
  const options = ["Especialización"];
  if (hasRelay) options.push("Repetidor");
  const choice = await api.choose({
    who: null,
    text: "El grupo descansa junto a la chincheta.",
    choices: ["Guardar", ...options, "Volver"],
  });
  if (choice === options.length + 1) return;
  if (choice === 1) await specialize(api);
  if (choice === 2 && hasRelay) await relay(api);
  await api.saveMenu();
}
