// Handing a file to the person: through the share sheet on a phone, as a download on a computer.
import { show } from "./store.js";
export async function saveFile(name, text, type) {
    try {
        if (window.dueNorthSave)
            return await window.dueNorthSave(name, text);
        const file = new File([text], name, { type });
        if (matchMedia("(pointer: coarse)").matches && navigator.canShare?.({ files: [file] }))
            return await navigator.share({ files: [file] });
        const link = Object.assign(document.createElement("a"), { href: URL.createObjectURL(file), download: name });
        link.click();
        setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
    }
    catch (e) {
        if (e.name !== "AbortError")
            show("That didn't save. Try again, or use another browser."); // AbortError: they closed the share sheet
    }
}
