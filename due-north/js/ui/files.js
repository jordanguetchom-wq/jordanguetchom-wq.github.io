// Handing a file to the person: through the share sheet on a phone, as a download on a computer.
// The phone app asks where to put it.
import { phone } from "./phone.js";
import { show } from "./store.js";
let tell = null;
/** The phone app's answer: saved, not saved, or null if they changed their mind. */
export const fileSaved = (saved) => tell?.(saved);
/** True once it's handed over, as far as anyone can tell. */
export async function saveFile(name, text, type) {
    try {
        if (phone) {
            const saved = await new Promise((done) => { tell = done; phone.saveFile(name, type, text); });
            if (saved === false)
                throw new Error("not saved");
            if (saved)
                show("Saved");
            return saved === true;
        }
        if (window.dueNorthSave) {
            await window.dueNorthSave(name, text);
            return true;
        }
        const file = new File([text], name, { type });
        if (matchMedia("(pointer: coarse)").matches && navigator.canShare?.({ files: [file] })) {
            await navigator.share({ files: [file] });
            return true;
        }
        const link = Object.assign(document.createElement("a"), { href: URL.createObjectURL(file), download: name });
        link.click();
        setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
        return true;
    }
    catch (e) {
        if (e.name !== "AbortError")
            show(phone ? "That didn't save. Try another folder." : "That didn't save. Try again, or use another browser."); // AbortError: they closed the share sheet
        return false;
    }
}
