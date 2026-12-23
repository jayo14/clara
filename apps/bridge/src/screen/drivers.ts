import { type ScreenDriver } from "./control";
import { linuxDriver } from "./linux";
import { macDriver } from "./mac";
import { windowsDriver } from "./windows";

/** The driver for this computer. Each uses what the system already has; nothing is installed. */
export function screenDriver(platform: NodeJS.Platform = process.platform): ScreenDriver {
  if (platform === "darwin") return macDriver();
  if (platform === "win32") return windowsDriver();
  return linuxDriver();
}
