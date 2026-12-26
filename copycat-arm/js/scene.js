import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { ARM, REACH } from "./kinematics.js";
import { SIZE } from "./blocks.js";
/** Builds and draws everything you see. It holds no rules: main.ts tells it where things are. */
export class Stage {
    camera = new THREE.PerspectiveCamera(32, 1, 0.1, 60);
    renderer;
    scene = new THREE.Scene();
    body = new THREE.MeshStandardMaterial({ roughness: 0.5 });
    ink = new THREE.MeshStandardMaterial({ roughness: 0.6 });
    blockMat = new THREE.MeshStandardMaterial({ roughness: 0.45 });
    litMat = new THREE.MeshStandardMaterial({ roughness: 0.45 });
    line = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.6, depthWrite: false });
    aimMat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.95, depthWrite: false });
    eyeMat = new THREE.MeshBasicMaterial();
    shadow = new THREE.ShadowMaterial({ opacity: 0.28 });
    sky = new THREE.HemisphereLight(0xffffff, 0xffffff, 1.6);
    sun = new THREE.DirectionalLight(0xffffff, 2.6);
    yaw = new THREE.Group();
    shoulder = new THREE.Group();
    elbow = new THREE.Group();
    wrist = new THREE.Group();
    roll = new THREE.Group();
    fingers = [new THREE.Group(), new THREE.Group()];
    eyes = [];
    tail = new THREE.Group();
    aim;
    blocks = [];
    ray = new THREE.Raycaster();
    constructor(canvas) {
        this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
        this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
        this.renderer.shadowMap.enabled = true;
        this.renderer.shadowMap.type = THREE.PCFShadowMap;
        this.sun.position.set(-3.5, 7, 4.5);
        this.sun.castShadow = true;
        this.sun.shadow.mapSize.set(2048, 2048);
        this.sun.shadow.radius = 3;
        this.sun.shadow.normalBias = 0.03;
        Object.assign(this.sun.shadow.camera, { left: -3.6, right: 3.6, top: 3.9, bottom: -3.2, near: 1, far: 18 });
        this.sun.shadow.camera.updateProjectionMatrix();
        this.scene.add(this.sky, this.sun);
        const floor = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), this.shadow);
        floor.rotation.x = -Math.PI / 2;
        floor.receiveShadow = true;
        this.scene.add(floor);
        // Painted floor line at the edge of the arm's reach, like the ones around real robot cells.
        const edge = new THREE.Mesh(new THREE.RingGeometry(REACH.rMax + 0.27, REACH.rMax + 0.31, 120, 1, Math.PI * 0.94, Math.PI * 1.12), this.line);
        edge.rotation.x = -Math.PI / 2;
        edge.position.y = 0.004;
        this.scene.add(edge);
        this.aim = new THREE.Mesh(new THREE.RingGeometry(0.2, 0.255, 48), this.aimMat);
        this.aim.rotation.x = -Math.PI / 2;
        this.aim.renderOrder = 2;
        this.scene.add(this.aim);
        this.buildArm();
    }
    mesh(geo, mat, x = 0, y = 0, z = 0, parent) {
        const m = new THREE.Mesh(geo, mat);
        m.position.set(x, y, z);
        m.castShadow = true;
        m.receiveShadow = true;
        parent?.add(m);
        return m;
    }
    /** A joint: a fat dark disc across the arm with a light cap on each side. */
    joint(parent, radius, width) {
        this.mesh(new THREE.CylinderGeometry(radius, radius, width, 40), this.ink, 0, 0, 0, parent).rotation.z = Math.PI / 2;
        for (const s of [-1, 1])
            this.mesh(new THREE.CylinderGeometry(radius * 0.55, radius * 0.55, 0.05, 32), this.body, (s * width) / 2, 0, 0, parent).rotation.z = Math.PI / 2;
    }
    limb(parent, length, r0, r1) {
        // A tapered tube with rounded ends, turned to lie along +z.
        const pts = [];
        for (let i = 0; i <= 10; i++) {
            const t = (i / 10) * (Math.PI / 2);
            pts.push(new THREE.Vector2(r0 * Math.sin(t), -r0 * Math.cos(t)));
        }
        for (let i = 0; i <= 10; i++) {
            const t = (i / 10) * (Math.PI / 2);
            pts.push(new THREE.Vector2(r1 * Math.cos(t), length + r1 * Math.sin(t)));
        }
        this.mesh(new THREE.LatheGeometry(pts, 40), this.body, 0, 0, 0, parent).rotation.x = Math.PI / 2;
    }
    /** A soft triangle standing on z = 0 and pointing to -z, which is up when the gripper hangs down. */
    triangle(half, height, depth) {
        const s = new THREE.Shape(), r = half * 0.3;
        s.moveTo(-half, 0);
        s.lineTo(-r, height - r);
        s.quadraticCurveTo(0, height, r, height - r);
        s.lineTo(half, 0);
        s.closePath();
        const b = Math.min(0.02, depth / 3);
        const g = new THREE.ExtrudeGeometry(s, { depth: depth - 2 * b, bevelSize: b, bevelThickness: b, bevelSegments: 3, curveSegments: 8 });
        return g.translate(0, 0, b - depth / 2).rotateX(-Math.PI / 2);
    }
    buildArm() {
        this.mesh(new THREE.CylinderGeometry(0.56, 0.62, 0.16, 56), this.ink, 0, 0.08, 0, this.scene);
        this.scene.add(this.yaw);
        this.mesh(new THREE.CylinderGeometry(0.36, 0.48, 0.62, 48), this.body, 0, 0.46, 0, this.yaw);
        this.shoulder.position.y = ARM.shoulderHeight;
        this.yaw.add(this.shoulder);
        this.joint(this.shoulder, 0.33, 0.66);
        this.limb(this.shoulder, ARM.upper, 0.25, 0.2);
        this.elbow.position.z = ARM.upper;
        this.shoulder.add(this.elbow);
        this.joint(this.elbow, 0.25, 0.5);
        this.limb(this.elbow, ARM.fore, 0.185, 0.115);
        this.wrist.position.z = ARM.fore;
        this.elbow.add(this.wrist);
        this.joint(this.wrist, 0.145, 0.24);
        this.wrist.add(this.roll);
        // The head. Tool space: +z points out of the gripper, +y faces the viewer.
        this.mesh(new RoundedBoxGeometry(0.62, 0.4, 0.36, 5, 0.12), this.body, 0, 0, 0.32, this.roll);
        this.mesh(new RoundedBoxGeometry(0.48, 0.06, 0.23, 4, 0.03), this.ink, 0, 0.19, 0.32, this.roll);
        for (const s of [-1, 1]) {
            const ear = new THREE.Group();
            ear.position.set(s * 0.222, 0.05, 0.185);
            ear.rotation.y = s * 0.16;
            this.roll.add(ear);
            this.mesh(this.triangle(0.085, 0.215, 0.1), this.body, 0, 0, 0, ear);
            this.mesh(this.triangle(0.045, 0.115, 0.02), this.ink, 0, 0.055, -0.045, ear);
            const eye = this.mesh(new THREE.CapsuleGeometry(0.034, 0.05, 6, 14), this.eyeMat, s * 0.105, 0.222, 0.32, this.roll);
            eye.rotation.x = Math.PI / 2;
            eye.castShadow = false;
            this.eyes.push(eye);
        }
        this.mesh(new RoundedBoxGeometry(0.84, 0.14, 0.07, 3, 0.03), this.ink, 0, 0, 0.51, this.roll); // rail the fingers slide on
        this.fingers.forEach((f, i) => {
            const s = i ? 1 : -1;
            this.mesh(new RoundedBoxGeometry(0.075, 0.2, 0.4, 3, 0.03), this.ink, s * 0.037, 0, ARM.tool - 0.11, f);
            this.roll.add(f);
        });
        // The power cable. It happens to look like a tail.
        const path = new THREE.CatmullRomCurve3([[0, 0.1, -0.5], [0.25, 0.06, -0.95], [0.95, 0.06, -1.0], [1.35, 0.1, -0.55], [1.3, 0.42, -0.35], [1.16, 0.62, -0.42]].map((p) => new THREE.Vector3(...p)));
        this.mesh(new THREE.TubeGeometry(path, 60, 0.055, 12), this.ink, 0, 0, 0, this.tail);
        this.mesh(new THREE.SphereGeometry(0.055, 16, 12), this.ink, 1.16, 0.62, -0.42, this.tail);
        this.scene.add(this.tail);
    }
    colours(c) {
        this.scene.background = new THREE.Color(c.paper);
        this.body.color.set(c.body);
        this.ink.color.set(c.ink);
        this.blockMat.color.set(c.block);
        this.litMat.color.set(c.lit);
        this.line.color.set(c.line);
        this.aimMat.color.set(c.line);
        this.eyeMat.color.set(c.night ? "#ffd9c2" : "#fff3ea");
        this.sky.groundColor.set(c.night ? "#a34a2a" : c.paper);
        this.sky.intensity = c.night ? 1.35 : 1.5;
        this.sun.intensity = c.night ? 2.2 : 2.1;
        this.shadow.color.set(c.night ? "#140501" : "#5a1500");
        this.shadow.opacity = c.night ? 0.5 : 0.34;
    }
    /**
     * Pulls the camera back just far enough that the whole workspace fits, on any screen shape.
     * `top` and `bottom` are the pixels covered by the title and the buttons.
     */
    resize(width, height, top, bottom) {
        this.renderer.setSize(width, height, false);
        const free = Math.max(120, height - top - bottom), cam = this.camera;
        cam.aspect = width / free;
        // Draw the free part as if it were the whole picture, then let the picture spill over its edges.
        cam.setViewOffset(width, free, 0, -top, width, height);
        const plain = cam.clone();
        plain.clearViewOffset();
        const edges = [];
        for (const x of [-1.72, 1.72])
            edges.push({ x, y: 0, z: 1.2 }, { x, y: 0.4, z: 0.9 });
        for (const x of [-0.7, 0.7])
            edges.push({ x, y: 2.62, z: 0.4 }, { x, y: 0, z: 2.25 });
        // A little to the side, so the arm shows its shape instead of hiding behind its own head.
        const look = new THREE.Vector3(0, 0.95, 0.6), dir = new THREE.Vector3(0.3, 0.5, 1).normalize();
        const reach = () => {
            plain.updateMatrixWorld();
            const q = edges.map((p) => new THREE.Vector3(p.x, p.y, p.z).project(plain)), xs = q.map((v) => v.x), ys = q.map((v) => v.y);
            return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
        };
        let d = 5;
        for (; d < 30; d += 0.05) {
            plain.position.copy(look).addScaledVector(dir, d);
            plain.lookAt(look);
            const b = reach();
            if (b.x1 - b.x0 < 1.92 && b.y1 - b.y0 < 1.94)
                break;
        }
        // Slide sideways and up until it sits in the middle.
        const half = Math.tan((cam.fov * Math.PI) / 360) * d;
        for (let i = 0; i < 4; i++) {
            const b = reach();
            plain.translateX(((b.x0 + b.x1) / 2) * half * plain.aspect);
            plain.translateY(((b.y0 + b.y1) / 2) * half);
        }
        cam.position.copy(plain.position);
        cam.quaternion.copy(plain.quaternion);
        cam.updateMatrixWorld();
    }
    /** Where a screen point (-1 to 1 on both axes) lands on a horizontal plane at height y. */
    pick(nx, ny, y) {
        this.ray.setFromCamera(new THREE.Vector2(nx, ny), this.camera);
        const hit = this.ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -y), new THREE.Vector3());
        return hit && { x: hit.x, y, z: hit.z };
    }
    /** Which block is drawn at a screen point, if any. */
    blockUnder(nx, ny) {
        this.ray.setFromCamera(new THREE.Vector2(nx, ny), this.camera);
        const hit = this.ray.intersectObjects(this.blocks, false)[0];
        return hit ? this.blocks.indexOf(hit.object) : null;
    }
    draw(j, gap, blocks, aim, lit, mood) {
        this.yaw.rotation.y = j.yaw;
        this.shoulder.rotation.x = -j.shoulder;
        this.elbow.rotation.x = -j.elbow;
        this.wrist.rotation.x = -j.wrist;
        this.roll.rotation.z = -j.roll;
        this.fingers.forEach((f, i) => { f.position.x = (i ? 1 : -1) * (gap / 2); });
        for (const e of this.eyes)
            e.scale.set(1, Math.max(0.12, 1 - mood.blink) * (1 - 0.5 * mood.squint), 1);
        this.tail.rotation.y = Math.sin(mood.time * 0.9) * 0.05;
        while (this.blocks.length < blocks.length)
            this.blocks.push(this.mesh(new RoundedBoxGeometry(SIZE, SIZE, SIZE, 4, 0.045), this.blockMat, 0, 0, 0, this.scene));
        blocks.forEach((b, i) => {
            const m = this.blocks[i];
            m.material = b.id === lit ? this.litMat : this.blockMat;
            m.position.set(b.x, b.y, b.z);
            m.rotation.set(0, b.yaw, 0);
            if (b.tumble)
                m[b.tumble.axis === "x" ? "rotateX" : "rotateZ"](b.tumble.dir * b.tumble.t * Math.PI / 2);
        });
        this.aim.visible = !!aim;
        if (aim) {
            this.aim.position.set(aim.x, aim.y + 0.012, aim.z);
            this.aim.scale.setScalar(aim.y > 0.1 ? 0.62 : 1); // small enough to sit on a block
        }
        this.renderer.render(this.scene, this.camera);
    }
}
