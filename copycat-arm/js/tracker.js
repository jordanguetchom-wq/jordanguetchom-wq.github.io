const WASM = "vendor/vision_wasm_internal.wasm", WASM_BYTES = 9574032, LOADER = "vendor/vision_wasm_internal.js";
const here = (path) => new URL(path, document.baseURI).href;
function decode(base64) {
    const text = atob(base64), out = new Uint8Array(text.length);
    for (let i = 0; i < text.length; i++)
        out[i] = text.charCodeAt(i);
    return out;
}
export class CameraError extends Error {
    kind;
    constructor(kind) {
        super(kind);
        this.kind = kind;
    }
}
/** Runs the camera and the hand model. The video never leaves the device. */
export class HandTracker {
    video;
    model = null;
    stream = null;
    lastTime = -1;
    lastRun = -Infinity;
    runs = 0;
    loading = null;
    run = 0;
    /** How long the last hand search took, in milliseconds. */
    cost = 0;
    /** What the hand model runs on: the graphics chip or the processor. */
    engine = "CPU";
    constructor(video) {
        this.video = video;
    }
    /** Ask for the camera first: it must happen right after the tap, and there's no point loading 17 MB without it. */
    async start(live, progress) {
        const run = ++this.run, cancelled = () => run !== this.run;
        if (!navigator.mediaDevices?.getUserMedia)
            throw new CameraError("blocked");
        let stream;
        try {
            stream = await navigator.mediaDevices.getUserMedia({
                audio: false, video: { facingMode: "user", width: { ideal: 640 }, height: { ideal: 480 } },
            });
        }
        catch (e) {
            const name = e.name;
            throw new CameraError(cancelled() ? "cancelled" : name === "NotFoundError" || name === "OverconstrainedError" ? "missing" : "blocked");
        }
        // Cancelled while the browser was still asking? Then the camera must not stay on.
        if (cancelled()) {
            stream.getTracks().forEach((t) => t.stop());
            throw new CameraError("cancelled");
        }
        this.stream = stream;
        this.video.srcObject = stream;
        live(); // show the picture right away: people should see that the camera is on, and iPhones skip hidden video
        try {
            await this.video.play();
            this.model = await (this.loading ??= this.load(progress));
        }
        catch (e) {
            if (cancelled())
                throw new CameraError("cancelled");
            console.error(e);
            this.loading = null;
            this.stop();
            throw new CameraError("load");
        }
        if (cancelled())
            throw new CameraError("cancelled");
    }
    get live() { return !!this.stream; }
    stop() {
        this.run++;
        this.stream?.getTracks().forEach((t) => t.stop());
        this.stream = null;
        this.video.srcObject = null;
    }
    /** The hand in the newest video frame, null for no hand, undefined when it isn't time to look yet. */
    read() {
        if (!this.model || !this.stream || this.video.readyState < 2 || this.video.currentTime === this.lastTime)
            return undefined;
        const start = performance.now();
        // On a phone, finding the hand can take longer than a frame. Leave time in between to draw, or the arm stutters.
        if (start - this.lastRun < Math.min(70, this.cost * 1.6))
            return undefined;
        this.lastRun = start;
        this.lastTime = this.video.currentTime;
        const { landmarks, worldLandmarks } = this.model.detectForVideo(this.video, start), took = performance.now() - start;
        this.cost = this.runs++ < 3 ? took : this.cost + (took - this.cost) * 0.2; // the first few are slow
        return landmarks[0] ? { points: landmarks[0], world: worldLandmarks[0] } : null;
    }
    async load(progress) {
        const recipe = await (await fetch(here("vendor/hand_landmarker.json"))).json();
        const total = recipe.pieces.reduce((sum, p) => sum + ("file" in p ? p.length : 0), WASM_BYTES);
        let done = 0;
        const get = async (url) => {
            const res = await fetch(here(url));
            if (!res.ok || !res.body)
                throw new Error(`${url}: ${res.status}`);
            const parts = [], reader = res.body.getReader();
            for (;;) {
                const { value, done: end } = await reader.read();
                if (end)
                    break;
                parts.push(value);
                done += value.byteLength;
                progress(Math.min(done, total), total);
            }
            return new Blob(parts, { type: "application/wasm" });
        };
        const [vision, wasm, ...pieces] = await Promise.all([
            import("@mediapipe/tasks-vision"), get(WASM),
            ...recipe.pieces.map(async (p) => decode("file" in p ? await (await get(`vendor/${p.file}`)).text() : p.base64)),
        ]);
        const model = new Uint8Array(recipe.size);
        let at = 0;
        for (const p of pieces) {
            model.set(p, at);
            at += p.length;
        }
        if (at !== recipe.size)
            throw new Error("the hand model is incomplete");
        const wasmUrl = URL.createObjectURL(wasm);
        // The graphics chip is faster, but on iPhones and iPads some of these models give wrong answers with it,
        // so those start on the processor. The plain download is a fallback for pages that block blob links.
        const apple = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
        const delegates = apple ? ["CPU", "GPU"] : ["GPU", "CPU"];
        let last;
        for (const wasmBinaryPath of [wasmUrl, here(WASM)])
            for (const delegate of delegates) {
                try {
                    const m = await vision.HandLandmarker.createFromOptions({ wasmLoaderPath: here(LOADER), wasmBinaryPath }, {
                        baseOptions: { modelAssetBuffer: model.slice(), delegate }, runningMode: "VIDEO", numHands: 1,
                        minHandDetectionConfidence: 0.6, minTrackingConfidence: 0.5,
                    });
                    URL.revokeObjectURL(wasmUrl);
                    this.engine = delegate;
                    return m;
                }
                catch (e) {
                    last = e;
                }
            }
        throw last;
    }
}
