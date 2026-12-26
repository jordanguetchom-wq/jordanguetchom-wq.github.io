// Handing a file to the person: through the share sheet on a phone, as a download on a computer.
// The phone app asks where to put it.

import { phone } from "./phone.js";
import { show } from "./store.js";

/** The private preview can't download by itself, so it puts its own way of saving here. */
declare global { interface Window { dueNorthSave?: (name: string, text: string) => Promise<void> } }

let tell: ((saved: boolean | null) => void) | null = null;
/** The phone app's answer: saved, not saved, or null if they changed their mind. */
export const fileSaved = (saved: boolean | null): void => tell?.(saved);

/** True once it's handed over, as far as anyone can tell. */
export async function saveFile(name: string, text: string, type: string): Promise<boolean> {
  try {
    if (phone) {
      const saved = await new Promise<boolean | null>((done) => { tell = done; phone!.saveFile(name, type, text); });
      if (saved === false) throw new Error("not saved");
      if (saved) show("Saved");
      return saved === true;
    }
    if (window.dueNorthSave) { await window.dueNorthSave(name, text); return true; }
    const file = new File([text], name, { type });
    if (matchMedia("(pointer: coarse)").matches && navigator.canShare?.({ files: [file] })) { await navigator.share({ files: [file] }); return true; }
    const link = Object.assign(document.createElement("a"), { href: URL.createObjectURL(file), download: name });
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
    return true;
  } catch (e) {
    if ((e as Error).name !== "AbortError") show(phone ? "That didn't save. Try another folder." : "That didn't save. Try again, or use another browser."); // AbortError: they closed the share sheet
    return false;
  }
}
