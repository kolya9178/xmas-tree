/* ============================================================
   Merry Christmas · 3D tree
   Three.js scene + recorded carol + synthesized chimes
   ============================================================ */
(function () {
    "use strict";

    if (THREE.ColorManagement) THREE.ColorManagement.legacyMode = false;

    const $ = (sel) => document.querySelector(sel);
    const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
    const rand = (a, b) => a + Math.random() * (b - a);
    const easeOut = (t) => 1 - Math.pow(1 - t, 3);

    const forceMobile = Boolean(window.__FORCE_MOBILE__);
    const isCompact = forceMobile || window.matchMedia("(max-width: 820px)").matches;
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    /* ============================================================
       Audio · recorded carol + synthesized chimes
       ============================================================ */
    function midiToFreq(midi) {
        return 440 * Math.pow(2, (midi - 69) / 12);
    }

    class ChristmasAudio {
        constructor() {
            this.ctx = null;
            this.master = null;
            this.sfxBus = null;
            this.reverb = null;
            this.active = new Set();
            this.playing = false;
            this.bgmFailed = false;
            this.fadeTimer = 0;
            this.bgm = document.getElementById("bg-music");

            if (this.bgm) {
                this.bgm.volume = 0;
                this.bgm.addEventListener("error", () => {
                    this.bgmFailed = true;
                    this.playing = false;
                    window.setTimeout(() => setMusicUI(), 0);
                });
            }
        }

        init() {
            if (this.ctx) return;
            const Ctx = window.AudioContext || window.webkitAudioContext;
            if (!Ctx) throw new Error("Web Audio is not supported");
            const ctx = new Ctx();
            this.ctx = ctx;

            const master = ctx.createGain();
            master.gain.value = 0.9;
            const compressor = ctx.createDynamicsCompressor();
            compressor.threshold.value = -16;
            compressor.knee.value = 24;
            compressor.ratio.value = 3;
            compressor.attack.value = 0.004;
            compressor.release.value = 0.24;
            master.connect(compressor);
            compressor.connect(ctx.destination);
            this.master = master;

            const reverb = ctx.createConvolver();
            reverb.buffer = this.makeImpulse(2.9, 2.4);
            const wet = ctx.createGain();
            wet.gain.value = 0.38;
            reverb.connect(wet);
            wet.connect(master);
            this.reverb = reverb;

            const sfxBus = ctx.createGain();
            sfxBus.gain.value = 0.9;
            sfxBus.connect(master);
            const sfxWet = ctx.createGain();
            sfxWet.gain.value = 0.42;
            sfxBus.connect(sfxWet);
            sfxWet.connect(reverb);
            this.sfxBus = sfxBus;
        }

        makeImpulse(seconds, decay) {
            const ctx = this.ctx;
            const length = Math.floor(ctx.sampleRate * seconds);
            const buffer = ctx.createBuffer(2, length, ctx.sampleRate);
            for (let c = 0; c < 2; c++) {
                const data = buffer.getChannelData(c);
                let lp = 0;
                for (let i = 0; i < length; i++) {
                    const t = i / length;
                    const n = Math.random() * 2 - 1;
                    lp += 0.32 * (n - lp);
                    data[i] = lp * Math.pow(1 - t, decay);
                }
                const tap = Math.floor(ctx.sampleRate * (0.07 + c * 0.013));
                if (tap < length) data[tap] += 0.35;
            }
            return buffer;
        }

        async ensure() {
            try {
                this.init();
                if (this.ctx.state === "suspended") await this.ctx.resume();
                return this.ctx.state === "running";
            } catch (err) {
                console.warn("Web Audio unavailable:", err);
                return false;
            }
        }

        track(node) {
            this.active.add(node);
            node.onended = () => this.active.delete(node);
        }

        fadeTo(target, seconds, done) {
            const el = this.bgm;
            if (!el) return;
            window.clearInterval(this.fadeTimer);
            const from = el.volume;
            const steps = Math.max(1, Math.round(seconds * 20));
            let step = 0;
            this.fadeTimer = window.setInterval(() => {
                step++;
                el.volume = clamp(from + (target - from) * (step / steps), 0, 1);
                if (step >= steps) {
                    window.clearInterval(this.fadeTimer);
                    this.fadeTimer = 0;
                    if (typeof done === "function") done();
                }
            }, (seconds * 1000) / steps);
        }

        async start() {
            if (this.playing) return true;
            const el = this.bgm;
            if (!el || this.bgmFailed) return false;
            try {
                el.volume = 0;
                const promise = el.play();
                if (promise && typeof promise.then === "function") await promise;
                this.playing = true;
                this.fadeTo(0.58, 1.15);
                return true;
            } catch (err) {
                this.playing = false;
                console.warn("BGM playback blocked:", err);
                return false;
            }
        }

        stop() {
            if (!this.playing) return;
            this.playing = false;
            this.fadeTo(0, 0.22, () => {
                if (!this.playing && this.bgm) this.bgm.pause();
            });
        }

        panner(dest, pan) {
            const ctx = this.ctx;
            if (typeof ctx.createStereoPanner !== "function") return dest;
            const p = ctx.createStereoPanner();
            p.pan.value = pan || 0;
            p.connect(dest);
            return p;
        }

        bell(dest, freq, when, dur, vel, pan) {
            const ctx = this.ctx;
            const out = this.panner(dest, pan);
            const partials = [
                [1, 0.55, 1.9],
                [2.005, 0.22, 1.25],
                [3.01, 0.1, 0.9],
                [4.08, 0.055, 0.65],
                [5.42, 0.028, 0.45]
            ];
            partials.forEach(([ratio, amp, life]) => {
                const osc = ctx.createOscillator();
                const gain = ctx.createGain();
                osc.type = "sine";
                osc.frequency.value = freq * ratio;
                const decay = Math.max(0.22, Math.min(2.6, dur * life));
                const level = Math.max(0.0002, vel * amp);
                gain.gain.setValueAtTime(0.0001, when);
                gain.gain.linearRampToValueAtTime(level, when + 0.006);
                gain.gain.exponentialRampToValueAtTime(0.0001, when + decay);
                osc.connect(gain);
                gain.connect(out);
                osc.start(when);
                osc.stop(when + decay + 0.05);
                this.track(osc);
            });
        }

        async chime(midi, delaySeconds) {
            const ok = await this.ensure();
            if (!ok) return;
            const when = this.ctx.currentTime + 0.02 + (delaySeconds || 0);
            this.bell(this.sfxBus, midiToFreq(midi), when, 1.1, 0.34, 0);
        }

        async chimeStar() {
            const ok = await this.ensure();
            if (!ok) return;
            const base = this.ctx.currentTime + 0.02;
            [72, 76, 79, 84, 88].forEach((midi, i) => {
                this.bell(this.sfxBus, midiToFreq(midi), base + i * 0.085, 1.5, 0.3 - i * 0.025, (i - 2) * 0.15);
            });
        }
    }

    const audio = new ChristmasAudio();


    /* ============================================================
       Three.js scene
       ============================================================ */
    let scene;
    let camera;
    let renderer;
    let composer;
    let controls;
    let bloom;
    let clock;
    let treeGroup;
    let snowSystems = [];
    let starGroup;
    let starLight;
    let lightPoints;
    let lightGeometry;
    let lightMaterial;
    let ornamentAura;
    let hoverGlow;
    let raycaster;
    let pointer;
    let clickables = [];
    let bursts = [];
    let ornamentPulses = [];
    let introTime = 0;
    let elapsed = 0;
    let snowOn = true;
    let lightMode = 0;
    let autoRotate = true;
    let hovered = null;
    let pointerDown = null;
    let pointerMoved = false;
    let lastHoverTime = 0;

    const lightPalette = [
        new THREE.Color(0xffdf9a),
        new THREE.Color(0xffc35e),
        new THREE.Color(0xff6b6b),
        new THREE.Color(0x9fd8ff),
        new THREE.Color(0xa8ffd8)
    ];

    const warmPalette = [
        new THREE.Color(0xffe3b0),
        new THREE.Color(0xffd18a),
        new THREE.Color(0xfff0d0)
    ];

    function initScene() {
        const root = $("#scene-root");
        scene = new THREE.Scene();
        scene.background = new THREE.Color(0x03060e);
        scene.fog = new THREE.FogExp2(0x03060e, 0.019);

        const shortScreen = isCompact && window.innerHeight < 720;
        camera = new THREE.PerspectiveCamera(isCompact ? (shortScreen ? 48 : 45) : 40, window.innerWidth / window.innerHeight, 0.1, 180);
        const camDist = isCompact ? (shortScreen ? 38 : 33) : 23.5;
        camera.position.set(0, isCompact ? (shortScreen ? 12 : 11) : 10, camDist);

        renderer = new THREE.WebGLRenderer({
            antialias: true,
            alpha: false,
            powerPreference: "high-performance"
        });
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isCompact ? 1.7 : 2));
        renderer.setSize(window.innerWidth, window.innerHeight);
        renderer.outputEncoding = THREE.sRGBEncoding;
        renderer.toneMapping = THREE.ACESFilmicToneMapping;
        renderer.toneMappingExposure = 1.0;
        renderer.shadowMap.enabled = true;
        renderer.shadowMap.type = THREE.PCFSoftShadowMap;
        root.appendChild(renderer.domElement);

        controls = new THREE.OrbitControls(camera, renderer.domElement);
        controls.target.set(0, 6.2, 0);
        controls.enableDamping = true;
        controls.dampingFactor = 0.055;
        controls.rotateSpeed = 0.52;
        controls.zoomSpeed = 0.75;
        controls.enablePan = false;
        controls.minDistance = isCompact ? 24 : 13;
        controls.maxDistance = isCompact ? 48 : 36;
        controls.minPolarAngle = 0.62;
        controls.maxPolarAngle = 1.62;
        controls.autoRotate = !reducedMotion;
        controls.autoRotateSpeed = 0.36;
        autoRotate = controls.autoRotate;

        clock = new THREE.Clock();
        raycaster = new THREE.Raycaster();
        pointer = new THREE.Vector2(2, 2);

        setupEnvironment();
        setupLights();
        buildSky();
        buildGround();
        buildTree();
        buildGifts();
        buildSnowman();
        buildSnow();
        reduceEnvironment();
        setupPostProcessing();
        setupInteraction();
        setupWishUI();
        onResize();
    }

    function setupEnvironment() {
        const pmrem = new THREE.PMREMGenerator(renderer);
        pmrem.compileEquirectangularShader();
        const envScene = new THREE.RoomEnvironment();
        scene.environment = pmrem.fromScene(envScene, 0.035).texture;
    }

    function reduceEnvironment() {
        scene.traverse((obj) => {
            if (!obj.isMesh || !obj.material) return;
            const materials = Array.isArray(obj.material) ? obj.material : [obj.material];
            materials.forEach((m) => {
                if ("envMapIntensity" in m) m.envMapIntensity = 0.32;
            });
        });
    }

    function setupLights() {
        scene.add(new THREE.AmbientLight(0x8aa2cc, 0.18));
        const hemi = new THREE.HemisphereLight(0x7f9ed6, 0x0a0d13, 0.25);
        scene.add(hemi);

        const key = new THREE.SpotLight(0xffd7a4, 1.2, 70, 0.52, 0.62, 1.15);
        key.position.set(12, 23, 15);
        key.castShadow = true;
        key.shadow.mapSize.set(isCompact ? 1024 : 2048, isCompact ? 1024 : 2048);
        key.shadow.camera.near = 6;
        key.shadow.camera.far = 70;
        key.shadow.bias = -0.0008;
        key.shadow.radius = 4;
        scene.add(key);

        const fill = new THREE.SpotLight(0x6e93ff, 0.55, 62, 0.7, 0.72, 1.4);
        fill.position.set(-17, 13, 7);
        scene.add(fill);

        const rim = new THREE.DirectionalLight(0xa8c2ff, 0.42);
        rim.position.set(-2, 10, -20);
        scene.add(rim);

        const warmCore = new THREE.PointLight(0xffa64f, 0.95, 17, 1.8);
        warmCore.position.set(0, 4.4, 0);
        scene.add(warmCore);

        const giftGlow = new THREE.PointLight(0xffb56b, 0.58, 17, 2);
        giftGlow.position.set(0, 1.6, 6.2);
        scene.add(giftGlow);

        starLight = new THREE.PointLight(0xffd27a, 1.1, 22, 1.8);
        scene.add(starLight);
    }

    function makeGlowTexture(size, softness) {
        const canvas = document.createElement("canvas");
        canvas.width = canvas.height = size;
        const ctx = canvas.getContext("2d");
        const grad = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
        grad.addColorStop(0, "rgba(255,255,255,1)");
        grad.addColorStop(clamp(softness, 0.02, 0.7), "rgba(255,255,255,0.82)");
        grad.addColorStop(0.55, "rgba(255,255,255,0.2)");
        grad.addColorStop(1, "rgba(255,255,255,0)");
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, size, size);
        const texture = new THREE.CanvasTexture(canvas);
        texture.minFilter = THREE.LinearFilter;
        texture.magFilter = THREE.LinearFilter;
        return texture;
    }

    function makeAlphaTexture(size) {
        const canvas = document.createElement("canvas");
        canvas.width = canvas.height = size;
        const ctx = canvas.getContext("2d");
        const grad = ctx.createRadialGradient(size / 2, size / 2, size * 0.05, size / 2, size / 2, size / 2);
        grad.addColorStop(0, "rgba(255,255,255,1)");
        grad.addColorStop(0.55, "rgba(255,255,255,0.86)");
        grad.addColorStop(0.82, "rgba(255,255,255,0.32)");
        grad.addColorStop(1, "rgba(255,255,255,0)");
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, size, size);
        return new THREE.CanvasTexture(canvas);
    }

    function makeMaskTexture(size) {
        const canvas = document.createElement("canvas");
        canvas.width = canvas.height = size;
        const ctx = canvas.getContext("2d");
        ctx.fillStyle = "#000";
        ctx.fillRect(0, 0, size, size);
        const grad = ctx.createRadialGradient(size / 2, size / 2, size * 0.05, size / 2, size / 2, size / 2);
        grad.addColorStop(0, "#fff");
        grad.addColorStop(0.5, "#dedede");
        grad.addColorStop(0.72, "#5a5a5a");
        grad.addColorStop(1, "#000");
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, size, size);
        const texture = new THREE.CanvasTexture(canvas);
        return texture;
    }

    const glowTexture = makeGlowTexture(128, 0.16);
    const starTexture = makeGlowTexture(128, 0.1);

    function buildSky() {
        // gradient dome
        const geo = new THREE.SphereGeometry(120, 40, 28);
        const pos = geo.attributes.position;
        const colors = [];
        const top = new THREE.Color(0x02040b);
        const mid = new THREE.Color(0x061122);
        const horizon = new THREE.Color(0x102238);
        const bottom = new THREE.Color(0x020308);
        const tmp = new THREE.Color();
        for (let i = 0; i < pos.count; i++) {
            const y = pos.getY(i) / 120;
            if (y > 0.18) {
                tmp.copy(mid).lerp(top, clamp((y - 0.18) / 0.82, 0, 1));
            } else if (y > -0.08) {
                tmp.copy(horizon).lerp(mid, clamp((y + 0.08) / 0.26, 0, 1));
            } else {
                tmp.copy(bottom).lerp(horizon, clamp((y + 0.7) / 0.62, 0, 1));
            }
            colors.push(tmp.r, tmp.g, tmp.b);
        }
        geo.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
        const mat = new THREE.MeshBasicMaterial({
            vertexColors: true,
            side: THREE.BackSide,
            fog: false,
            depthWrite: false
        });
        const dome = new THREE.Mesh(geo, mat);
        dome.renderOrder = -10;
        scene.add(dome);

        // aurora wisps, very low opacity
        const auroraTex = makeGlowTexture(256, 0.4);
        const wisps = [
            { pos: [-26, 24, -50], scale: [46, 18], color: 0x3b8c85, opacity: 0.055 },
            { pos: [28, 18, -55], scale: [42, 14], color: 0x4c6fb5, opacity: 0.05 },
            { pos: [2, 30, -64], scale: [60, 20], color: 0x6a4e9c, opacity: 0.035 }
        ];
        wisps.forEach((w) => {
            const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
                map: auroraTex,
                color: w.color,
                transparent: true,
                opacity: w.opacity,
                blending: THREE.AdditiveBlending,
                depthWrite: false,
                fog: false
            }));
            sprite.position.set(w.pos[0], w.pos[1], w.pos[2]);
            sprite.scale.set(w.scale[0], w.scale[1], 1);
            scene.add(sprite);
        });

        // star field
        const count = isCompact ? 900 : 1600;
        const positions = new Float32Array(count * 3);
        const starColorArray = new Float32Array(count * 3);
        const col = new THREE.Color();
        for (let i = 0; i < count; i++) {
            const radius = 55 + Math.random() * 55;
            const theta = Math.random() * Math.PI * 2;
            const phi = Math.acos(rand(-0.18, 1));
            positions[i * 3] = Math.sin(phi) * Math.cos(theta) * radius;
            positions[i * 3 + 1] = Math.cos(phi) * radius * 0.72 + 8;
            positions[i * 3 + 2] = Math.sin(phi) * Math.sin(theta) * radius;
            const warmStar = Math.random() < 0.18;
            col.set(warmStar ? 0xffe1a8 : 0xcddfff);
            const b = rand(0.45, 1);
            starColorArray[i * 3] = col.r * b;
            starColorArray[i * 3 + 1] = col.g * b;
            starColorArray[i * 3 + 2] = col.b * b;
        }
        const starGeo = new THREE.BufferGeometry();
        starGeo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
        starGeo.setAttribute("color", new THREE.BufferAttribute(starColorArray, 3));
        const starMat = new THREE.PointsMaterial({
            size: isCompact ? 0.55 : 0.46,
            map: starTexture,
            vertexColors: true,
            transparent: true,
            opacity: 0.86,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
            fog: false,
            sizeAttenuation: true
        });
        const stars = new THREE.Points(starGeo, starMat);
        stars.renderOrder = -5;
        scene.add(stars);
    }

    function buildGround() {
        const groundGeo = new THREE.CircleGeometry(38, 96);
        const groundMat = new THREE.MeshStandardMaterial({
            color: 0x43566f,
            roughness: 0.98,
            metalness: 0.02,
            transparent: true,
            alphaMap: makeMaskTexture(512),
            depthWrite: true
        });
        const ground = new THREE.Mesh(groundGeo, groundMat);
        ground.rotation.x = -Math.PI / 2;
        ground.position.y = -0.02;
        ground.receiveShadow = true;
        scene.add(ground);

        // warm pool of light under the tree
        const glowMat = new THREE.MeshBasicMaterial({
            map: makeGlowTexture(256, 0.3),
            color: 0xffb968,
            transparent: true,
            opacity: 0.3,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
            side: THREE.DoubleSide
        });
        const glow = new THREE.Mesh(new THREE.PlaneGeometry(17, 17), glowMat);
        glow.rotation.x = -Math.PI / 2;
        glow.position.y = 0.01;
        scene.add(glow);

        // soft contact shadow
        const shadowMat = new THREE.MeshBasicMaterial({
            map: makeAlphaTexture(256),
            color: 0x000000,
            transparent: true,
            opacity: 0.55,
            depthWrite: false
        });
        const contact = new THREE.Mesh(new THREE.PlaneGeometry(9, 9), shadowMat);
        contact.rotation.x = -Math.PI / 2;
        contact.position.y = 0.015;
        scene.add(contact);

        // sparse sparkles in the snow
        const count = isCompact ? 220 : 420;
        const positions = new Float32Array(count * 3);
        for (let i = 0; i < count; i++) {
            const angle = rand(0, Math.PI * 2);
            const radius = rand(2.5, 22);
            positions[i * 3] = Math.cos(angle) * radius;
            positions[i * 3 + 1] = 0.06;
            positions[i * 3 + 2] = Math.sin(angle) * radius;
        }
        const geo = new THREE.BufferGeometry();
        geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
        const mat = new THREE.PointsMaterial({
            color: 0xeaf4ff,
            size: 0.08,
            map: glowTexture,
            transparent: true,
            opacity: 0.85,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
            sizeAttenuation: true
        });
        scene.add(new THREE.Points(geo, mat));
    }

    function makeFoliageTexture() {
        const size = 256;
        const canvas = document.createElement("canvas");
        canvas.width = canvas.height = size;
        const ctx = canvas.getContext("2d");
        ctx.fillStyle = "#0a3324";
        ctx.fillRect(0, 0, size, size);
        for (let i = 0; i < 3600; i++) {
            const x = Math.random() * size;
            const y = Math.random() * size;
            const len = rand(2, 9);
            const angle = rand(-0.9, 0.9);
            const shade = Math.floor(rand(28, 92));
            ctx.strokeStyle = `rgba(${Math.floor(shade * 0.42)}, ${shade}, ${Math.floor(shade * 0.62)}, ${rand(0.18, 0.55)})`;
            ctx.lineWidth = rand(0.5, 1.4);
            ctx.beginPath();
            ctx.moveTo(x, y);
            ctx.lineTo(x + Math.cos(angle) * len, y + Math.sin(angle) * len);
            ctx.stroke();
        }
        const texture = new THREE.CanvasTexture(canvas);
        texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
        texture.repeat.set(3, 4);
        texture.encoding = THREE.sRGBEncoding;
        texture.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
        return texture;
    }

    function buildTree() {
        treeGroup = new THREE.Group();
        scene.add(treeGroup);

        const trunkMat = new THREE.MeshStandardMaterial({
            color: 0x3b2316,
            roughness: 0.9,
            metalness: 0.05
        });
        const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.48, 2.4, 20, 3), trunkMat);
        trunk.position.y = 1.0;
        trunk.castShadow = true;
        trunk.receiveShadow = true;
        treeGroup.add(trunk);

        const layerCount = 7;
        const layerData = [];
        const foliageTexture = makeFoliageTexture();

        for (let i = 0; i < layerCount; i++) {
            const baseY = 1.32 + i * 1.04;
            const radius = 4.28 * (1 - i * 0.133);
            const height = 2.78 - i * 0.115;
            const geo = new THREE.ConeGeometry(radius, height, 64, 5, false);
            const pos = geo.attributes.position;
            for (let v = 0; v < pos.count; v++) {
                const x = pos.getX(v);
                const y = pos.getY(v);
                const z = pos.getZ(v);
                const t = (y + height / 2) / height;
                const angle = Math.atan2(z, x);
                const wobble = 1 + 0.03 * Math.sin(angle * 7 + i * 1.9) + 0.014 * Math.sin(angle * 19 + i * 0.7) + 0.012 * Math.sin(t * 9 + i);
                pos.setX(v, x * wobble);
                pos.setZ(v, z * wobble);
            }
            geo.computeVertexNormals();

            const mat = new THREE.MeshStandardMaterial({
                color: 0xd6e3da,
                map: foliageTexture,
                roughness: 0.94,
                metalness: 0.02,
                emissive: 0x02170e,
                emissiveIntensity: 0.45,
                flatShading: true
            });
            const cone = new THREE.Mesh(geo, mat);
            cone.position.y = baseY + height / 2;
            cone.rotation.y = i * 0.63;
            cone.castShadow = true;
            cone.receiveShadow = true;
            treeGroup.add(cone);
            layerData.push({ baseY, radius, height });
        }

        // a low skirt keeps the trunk from looking like it floats
        const skirtGeo = new THREE.ConeGeometry(4.36, 1.5, 64, 3, false);
        const skirtMat = new THREE.MeshStandardMaterial({
            color: 0xa8b8ad,
            map: foliageTexture,
            roughness: 0.96,
            metalness: 0,
            emissive: 0x01110a,
            emissiveIntensity: 0.5,
            flatShading: true
        });
        const skirt = new THREE.Mesh(skirtGeo, skirtMat);
        skirt.position.y = 0.95;
        skirt.rotation.y = 0.4;
        skirt.castShadow = true;
        skirt.receiveShadow = true;
        treeGroup.add(skirt);
        layerData.unshift({ baseY: 0.25, radius: 4.36, height: 1.5 });

        buildNeedles(layerData);
        buildOrnaments(layerData);
        buildGarland(layerData);
        buildTreeLights(layerData);
        buildStar();
    }

    function buildNeedles(layerData) {
        const count = isCompact ? 2600 : 5600;
        const geo = new THREE.ConeGeometry(0.052, 0.36, 3, 1);
        geo.translate(0, 0.18, 0);
        const mat = new THREE.MeshStandardMaterial({
            color: 0xffffff,
            roughness: 0.94,
            metalness: 0,
            flatShading: true
        });
        const mesh = new THREE.InstancedMesh(geo, mat, count);
        mesh.instanceMatrix.setUsage(THREE.StaticDrawUsage);
        mesh.castShadow = false;
        mesh.receiveShadow = true;
        mesh.frustumCulled = false;

        const dummy = new THREE.Object3D();
        const up = new THREE.Vector3(0, 1, 0);
        const dir = new THREE.Vector3();
        const dark = new THREE.Color(0x072b1c);
        const light = new THREE.Color(0x25784e);
        const tip = new THREE.Color(0x459468);
        const color = new THREE.Color();

        for (let i = 0; i < count; i++) {
            const layer = layerData[Math.floor(Math.random() * layerData.length)];
            const t = Math.pow(Math.random(), 0.85);
            const angle = rand(0, Math.PI * 2);
            const r = layer.radius * (1 - t) * 0.995;
            const y = layer.baseY + t * layer.height;
            dir.set(Math.cos(angle), rand(-0.32, 0.06), Math.sin(angle)).normalize();
            dummy.position.set(Math.cos(angle) * r, y, Math.sin(angle) * r);
            dummy.quaternion.setFromUnitVectors(up, dir);
            const sx = rand(0.7, 1.25);
            dummy.scale.set(sx, rand(0.7, 1.3), sx);
            dummy.updateMatrix();
            mesh.setMatrixAt(i, dummy.matrix);

            color.copy(dark).lerp(light, Math.random() * 0.85);
            if (Math.random() < 0.2) color.lerp(tip, 0.55);
            mesh.setColorAt(i, color);
        }
        mesh.instanceColor.needsUpdate = true;
        treeGroup.add(mesh);
    }

    function buildOrnaments(layerData) {
        const geo = new THREE.SphereGeometry(1, 24, 18);
        const capGeo = new THREE.CylinderGeometry(0.052, 0.052, 0.08, 8);
        const materials = [
            new THREE.MeshPhysicalMaterial({
                color: 0xc72338, roughness: 0.16, metalness: 0.32, clearcoat: 1, clearcoatRoughness: 0.12,
                emissive: 0x3d0207, emissiveIntensity: 0.45
            }),
            new THREE.MeshStandardMaterial({
                color: 0xffd27a, roughness: 0.17, metalness: 1,
                emissive: 0x5e3b00, emissiveIntensity: 0.3
            }),
            new THREE.MeshPhysicalMaterial({
                color: 0xfff1d4, roughness: 0.22, metalness: 0.28, clearcoat: 1, clearcoatRoughness: 0.18,
                emissive: 0x2d2417, emissiveIntensity: 0.25
            }),
            new THREE.MeshPhysicalMaterial({
                color: 0x2fbca3, roughness: 0.18, metalness: 0.55, clearcoat: 1, clearcoatRoughness: 0.1,
                emissive: 0x033d31, emissiveIntensity: 0.35
            })
        ];
        const capMat = new THREE.MeshStandardMaterial({
            color: 0xffd98d, roughness: 0.25, metalness: 1,
            emissive: 0x3d2600, emissiveIntensity: 0.2
        });
        const count = isCompact ? 54 : 92;
        const auraPositions = [];
        const auraColors = [];
        const auraColor = new THREE.Color();

        for (let i = 0; i < count; i++) {
            const layer = layerData[Math.floor(Math.random() * (layerData.length - 1))];
            const t = rand(0.14, 0.72);
            const angle = rand(0, Math.PI * 2);
            const r = layer.radius * (1 - t) * 1.02;
            const size = rand(0.15, 0.3);
            const type = i % 7 === 0 ? 3 : (i % 5 === 0 ? 2 : (i % 3 === 0 ? 1 : 0));
            const group = new THREE.Group();
            group.position.set(Math.cos(angle) * r, layer.baseY + t * layer.height, Math.sin(angle) * r);
            group.rotation.y = -angle;

            const ball = new THREE.Mesh(geo, materials[type]);
            ball.scale.set(size, size * 1.1, size);
            ball.castShadow = true;
            ball.userData.baseSize = size;
            ball.userData.kind = "ornament";
            ball.userData.type = type;
            ball.userData.pulse = 0;
            group.add(ball);

            const cap = new THREE.Mesh(capGeo, capMat);
            cap.position.y = size * 1.12;
            group.add(cap);

            treeGroup.add(group);
            clickables.push(ball);
            ornamentPulses.push(ball);

            auraPositions.push(group.position.x, group.position.y, group.position.z);
            auraColor.set(type === 0 ? 0xff6a71 : type === 1 ? 0xffcf72 : type === 2 ? 0xffefd3 : 0x6ff2d8);
            auraColors.push(auraColor.r, auraColor.g, auraColor.b);
        }

        const auraGeo = new THREE.BufferGeometry();
        auraGeo.setAttribute("position", new THREE.Float32BufferAttribute(auraPositions, 3));
        auraGeo.setAttribute("color", new THREE.Float32BufferAttribute(auraColors, 3));
        const auraMat = new THREE.PointsMaterial({
            size: 0.28,
            map: glowTexture,
            vertexColors: true,
            transparent: true,
            opacity: 0.4,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
            sizeAttenuation: true
        });
        ornamentAura = new THREE.Points(auraGeo, auraMat);
        treeGroup.add(ornamentAura);
    }

    function buildGarland(layerData) {
        const h = 9.45;
        const colors = [0xffcf75, 0xff7a7a, 0x8fc4ff];
        for (let band = 0; band < 3; band++) {
            const points = [];
            const turns = 3.6 + band * 0.42;
            const steps = isCompact ? 140 : 230;
            for (let i = 0; i <= steps; i++) {
                const p = i / steps;
                const t = 0.07 + p * 0.83;
                const radius = 4.05 * Math.pow(1 - t, 0.94) * 1.045 + 0.03;
                const angle = p * Math.PI * 2 * turns + band * 2.1;
                points.push(new THREE.Vector3(
                    Math.cos(angle) * radius,
                    1.35 + t * h,
                    Math.sin(angle) * radius
                ));
            }
            const curve = new THREE.CatmullRomCurve3(points);
            const geo = new THREE.TubeGeometry(curve, steps, 0.012, 5, false);
            const mat = new THREE.MeshBasicMaterial({
                color: colors[band],
                transparent: true,
                opacity: 0.32,
                blending: THREE.AdditiveBlending,
                depthWrite: false
            });
            treeGroup.add(new THREE.Mesh(geo, mat));
        }
    }

    function buildTreeLights(layerData) {
        const count = isCompact ? 210 : 390;
        const positions = new Float32Array(count * 3);
        const colors = new Float32Array(count * 3);
        const phases = new Float32Array(count);
        const scales = new Float32Array(count);
        const color = new THREE.Color();

        for (let i = 0; i < count; i++) {
            const t = 0.055 + (i / (count - 1)) * 0.88 + rand(-0.008, 0.008);
            const angle = t * 52 + i * 0.63;
            const radius = 4.08 * Math.pow(1 - t, 0.94) * 1.055;
            positions[i * 3] = Math.cos(angle) * radius;
            positions[i * 3 + 1] = 1.33 + t * 9.4;
            positions[i * 3 + 2] = Math.sin(angle) * radius;
            color.copy(lightPalette[i % lightPalette.length]);
            colors[i * 3] = color.r;
            colors[i * 3 + 1] = color.g;
            colors[i * 3 + 2] = color.b;
            phases[i] = Math.random() * Math.PI * 2;
            scales[i] = rand(0.65, 1.3);
        }

        lightGeometry = new THREE.BufferGeometry();
        lightGeometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
        lightGeometry.setAttribute("aColor", new THREE.BufferAttribute(colors, 3));
        lightGeometry.setAttribute("aPhase", new THREE.BufferAttribute(phases, 1));
        lightGeometry.setAttribute("aScale", new THREE.BufferAttribute(scales, 1));

        lightMaterial = new THREE.ShaderMaterial({
            uniforms: {
                uTime: { value: 0 },
                uSize: { value: isCompact ? 0.13 : 0.115 },
                uScale: { value: 1000 },
                uOpacity: { value: 1 }
            },
            vertexShader: `
                uniform float uTime;
                uniform float uSize;
                uniform float uScale;
                attribute vec3 aColor;
                attribute float aPhase;
                attribute float aScale;
                varying vec3 vColor;
                varying float vTwinkle;
                void main() {
                    vec4 mv = modelViewMatrix * vec4(position, 1.0);
                    float twinkle = 0.58 + 0.42 * sin(uTime * 2.1 + aPhase);
                    vTwinkle = twinkle;
                    vColor = aColor;
                    gl_PointSize = uSize * aScale * uScale / max(1.0, -mv.z) * (0.82 + twinkle * 0.5);
                    gl_Position = projectionMatrix * mv;
                }
            `,
            fragmentShader: `
                uniform float uOpacity;
                varying vec3 vColor;
                varying float vTwinkle;
                void main() {
                    float d = length(gl_PointCoord - vec2(0.5));
                    float alpha = smoothstep(0.5, 0.03, d);
                    alpha *= alpha;
                    vec3 col = vColor * (0.7 + 2.2 * vTwinkle);
                    gl_FragColor = vec4(col, alpha * uOpacity);
                }
            `,
            transparent: true,
            depthWrite: false,
            blending: THREE.AdditiveBlending
        });

        lightPoints = new THREE.Points(lightGeometry, lightMaterial);
        treeGroup.add(lightPoints);
    }

    function buildStar() {
        const shape = new THREE.Shape();
        const points = 5;
        const outer = 0.87;
        const inner = 0.375;
        for (let i = 0; i < points * 2; i++) {
            const angle = (i * Math.PI) / points + Math.PI / 2;
            const r = i % 2 === 0 ? outer : inner;
            const x = Math.cos(angle) * r;
            const y = Math.sin(angle) * r;
            if (i === 0) shape.moveTo(x, y);
            else shape.lineTo(x, y);
        }
        shape.closePath();

        const geo = new THREE.ExtrudeGeometry(shape, {
            depth: 0.16,
            bevelEnabled: true,
            bevelThickness: 0.045,
            bevelSize: 0.045,
            bevelSegments: 3
        });
        geo.center();

        const mat = new THREE.MeshStandardMaterial({
            color: 0xffd06a,
            emissive: 0xff9f18,
            emissiveIntensity: 0.95,
            metalness: 1,
            roughness: 0.22
        });
        const star = new THREE.Mesh(geo, mat);
        star.userData.kind = "star";
        star.userData.baseScale = 1;
        star.userData.pulse = 0;
        star.castShadow = false;

        const coreMat = new THREE.MeshBasicMaterial({
            color: 0xfff8e5,
            transparent: true,
            opacity: 0.92
        });
        const core = new THREE.Mesh(geo, coreMat);
        core.scale.setScalar(0.55);
        core.position.z = 0.13;
        core.userData.kind = "star";

        const glow = new THREE.Sprite(new THREE.SpriteMaterial({
            map: starTexture,
            color: 0xffc96a,
            transparent: true,
            opacity: 0.58,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
            depthTest: true
        }));
        glow.scale.set(4.2, 4.2, 1);
        glow.position.z = -0.1;

        starGroup = new THREE.Group();
        starGroup.position.set(0, 10.32, 0);
        starGroup.add(glow, star, core);
        treeGroup.add(starGroup);
        clickables.push(star);
        clickables.push(core);

        starLight.position.copy(starGroup.position);
        starGroup.userData.glow = glow;
        starGroup.userData.core = core;
        starGroup.userData.star = star;

        starGroup.traverse((child) => {
            if (child.isMesh) child.castShadow = false;
        });
    }

    function makeGift(x, z, w, h, d, color, ribbonColor, rotation) {
        const group = new THREE.Group();
        group.position.set(x, h / 2, z);
        group.rotation.y = rotation;

        const boxMat = new THREE.MeshStandardMaterial({
            color,
            roughness: 0.42,
            metalness: 0.08
        });
        const box = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), boxMat);
        box.castShadow = true;
        box.receiveShadow = true;
        box.userData.kind = "gift";
        box.userData.baseScale = 1;
        box.userData.pulse = 0;
        group.add(box);
        clickables.push(box);

        const ribbonMat = new THREE.MeshStandardMaterial({
            color: ribbonColor,
            roughness: 0.28,
            metalness: 0.55,
            emissive: 0x281500,
            emissiveIntensity: 0.22
        });
        const bandW = Math.max(0.055, w * 0.12);
        const band1 = new THREE.Mesh(new THREE.BoxGeometry(bandW, h + 0.012, d + 0.012), ribbonMat);
        const band2 = new THREE.Mesh(new THREE.BoxGeometry(w + 0.012, h + 0.012, bandW), ribbonMat);
        group.add(band1, band2);

        const bowGeo = new THREE.TorusGeometry(Math.min(w, d) * 0.16, 0.035, 8, 18);
        const bow1 = new THREE.Mesh(bowGeo, ribbonMat);
        bow1.position.y = h / 2 + 0.04;
        bow1.rotation.x = Math.PI / 2;
        bow1.rotation.z = Math.PI / 4;
        bow1.position.x = -w * 0.08;
        const bow2 = bow1.clone();
        bow2.rotation.z = -Math.PI / 4;
        bow2.position.x = w * 0.08;
        const knot = new THREE.Mesh(new THREE.SphereGeometry(0.055, 10, 8), ribbonMat);
        knot.position.y = h / 2 + 0.04;
        group.add(bow1, bow2, knot);

        scene.add(group);
        return group;
    }

    function buildGifts() {
        const gifts = [
            [-4.6, 3.9, 1.35, 1.05, 1.25, 0xa8202e, 0xffd27a, 0.35],
            [4.5, 3.7, 1.15, 0.88, 1.05, 0xe8dcc0, 0xa8202e, -0.28],
            [-4.2, 2.6, 0.9, 0.7, 0.9, 0x174d38, 0xffd27a, 0.15],
            [4.2, 2.4, 0.82, 0.62, 0.8, 0x7e1c2b, 0xe8dcc0, -0.5],
            [-5.7, 1.0, 1.05, 0.8, 0.95, 0x1b3f5c, 0xffd27a, 0.6],
            [5.6, 1.15, 0.95, 0.72, 1.1, 0xb08a4a, 0x7e1c2b, -0.35]
        ];
        gifts.forEach((g, i) => {
            if (isCompact && (i === 4 || i === 5)) return;
            const data = g.slice();
            if (isCompact) {
                data[0] *= 0.86;
                data[1] *= 0.9;
            }
            makeGift(...data);
        });
    }

    function buildSnowman() {
        const group = new THREE.Group();
        group.position.set(-7.2, 0, 3.1);
        group.rotation.y = 0.42;
        group.scale.setScalar(0.8);
        if (isCompact) group.visible = false;

        const snowMat = new THREE.MeshStandardMaterial({
            color: 0xf2f7ff,
            roughness: 0.88,
            metalness: 0
        });
        const coalMat = new THREE.MeshStandardMaterial({ color: 0x14100e, roughness: 0.5 });
        const carrotMat = new THREE.MeshStandardMaterial({ color: 0xe8762c, roughness: 0.55 });
        const scarfMat = new THREE.MeshStandardMaterial({ color: 0xa91f2d, roughness: 0.7 });
        const twigMat = new THREE.MeshStandardMaterial({ color: 0x3d2a1b, roughness: 0.9 });

        const body = new THREE.Mesh(new THREE.SphereGeometry(0.62, 28, 22), snowMat);
        body.position.y = 0.6;
        body.castShadow = true;
        body.receiveShadow = true;
        group.add(body);

        const middle = new THREE.Mesh(new THREE.SphereGeometry(0.44, 26, 20), snowMat);
        middle.position.y = 1.35;
        middle.castShadow = true;
        group.add(middle);

        const head = new THREE.Mesh(new THREE.SphereGeometry(0.32, 24, 18), snowMat);
        head.position.y = 1.96;
        head.castShadow = true;
        head.userData.kind = "snowman";
        group.add(head);
        clickables.push(head);

        const eyeGeo = new THREE.SphereGeometry(0.035, 8, 8);
        [-0.11, 0.11].forEach((x) => {
            const eye = new THREE.Mesh(eyeGeo, coalMat);
            eye.position.set(x, 2.04, 0.285);
            group.add(eye);
        });
        for (let i = 0; i < 3; i++) {
            const button = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 8), coalMat);
            button.position.set(0, 1.43 - i * 0.24, 0.405 - i * 0.02);
            group.add(button);
        }

        const nose = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.3, 10), carrotMat);
        nose.position.set(0, 1.96, 0.46);
        nose.rotation.x = Math.PI / 2;
        group.add(nose);

        const scarf = new THREE.Mesh(new THREE.TorusGeometry(0.33, 0.065, 8, 24), scarfMat);
        scarf.position.y = 1.72;
        scarf.rotation.x = Math.PI / 2;
        group.add(scarf);
        const scarfTail = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.52, 0.055), scarfMat);
        scarfTail.position.set(0.31, 1.46, 0.18);
        scarfTail.rotation.z = 0.24;
        group.add(scarfTail);

        const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.055, 18), coalMat);
        brim.position.y = 2.23;
        group.add(brim);
        const hat = new THREE.Mesh(new THREE.CylinderGeometry(0.23, 0.25, 0.34, 18), coalMat);
        hat.position.y = 2.41;
        group.add(hat);

        [-1, 1].forEach((side) => {
            const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.018, 1.05, 6), twigMat);
            arm.position.set(side * 0.7, 1.4, 0);
            arm.rotation.z = side * -Math.PI / 2.6;
            group.add(arm);
            const twig = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.01, 0.34, 5), twigMat);
            twig.position.set(side * 1.05, 1.56, 0.05);
            twig.rotation.z = side * -Math.PI / 5;
            group.add(twig);
        });

        scene.add(group);
    }

    function buildSnow() {
        const glow = glowTexture;

        function makeLayer(count, size, opacity, area, minY, maxY) {
            const positions = new Float32Array(count * 3);
            const speeds = new Float32Array(count);
            const phases = new Float32Array(count);
            for (let i = 0; i < count; i++) {
                positions[i * 3] = rand(-area, area);
                positions[i * 3 + 1] = rand(minY, maxY);
                positions[i * 3 + 2] = rand(-area, area);
                speeds[i] = rand(0.5, 1.35);
                phases[i] = rand(0, Math.PI * 2);
            }
            const geo = new THREE.BufferGeometry();
            geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
            const mat = new THREE.PointsMaterial({
                color: 0xeaf4ff,
                size,
                map: glow,
                transparent: true,
                opacity,
                depthWrite: false,
                sizeAttenuation: true
            });
            const points = new THREE.Points(geo, mat);
            points.frustumCulled = false;
            scene.add(points);
            snowSystems.push({ points, positions, speeds, phases, count, area, minY, maxY });
        }

        makeLayer(isCompact ? 520 : 950, 0.1, 0.78, 25, 0, 26);
        makeLayer(isCompact ? 800 : 1450, 0.055, 0.58, 34, 0, 30);
    }

    function setupPostProcessing() {
        composer = new THREE.EffectComposer(renderer);
        composer.addPass(new THREE.RenderPass(scene, camera));
        bloom = new THREE.UnrealBloomPass(
            new THREE.Vector2(window.innerWidth, window.innerHeight),
            0.38,
            0.5,
            0.82
        );
        bloom.threshold = 0.8;
        bloom.strength = 0.5;
        bloom.radius = 0.48;
        composer.addPass(bloom);
    }

    /* ============================================================
       Interactions
       ============================================================ */
    function setupInteraction() {
        const canvas = renderer.domElement;

        // hover glow
        hoverGlow = new THREE.Sprite(new THREE.SpriteMaterial({
            map: starTexture,
            color: 0xffe2a3,
            transparent: true,
            opacity: 0,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
            depthTest: false
        }));
        hoverGlow.scale.set(1.4, 1.4, 1);
        hoverGlow.renderOrder = 5;
        scene.add(hoverGlow);

        canvas.addEventListener("pointerdown", (e) => {
            if (e.button !== 0 && e.pointerType === "mouse") return;
            pointerDown = { x: e.clientX, y: e.clientY, time: performance.now() };
            pointerMoved = false;
        });

        canvas.addEventListener("pointermove", (e) => {
            pointer.x = (e.clientX / window.innerWidth) * 2 - 1;
            pointer.y = -(e.clientY / window.innerHeight) * 2 + 1;
            if (pointerDown) {
                const dx = e.clientX - pointerDown.x;
                const dy = e.clientY - pointerDown.y;
                if (Math.hypot(dx, dy) > 7) pointerMoved = true;
            }
            const now = performance.now();
            if (now - lastHoverTime > 55) {
                lastHoverTime = now;
                updateHover();
            }
        });

        canvas.addEventListener("pointerleave", () => {
            setHovered(null);
        });

        canvas.addEventListener("pointerup", (e) => {
            if (!pointerDown) return;
            const dt = performance.now() - pointerDown.time;
            const wasMoved = pointerMoved;
            pointerDown = null;
            if (wasMoved || dt > 700) return;
            if (e.button !== 0 && e.pointerType === "mouse") return;
            pointer.x = (e.clientX / window.innerWidth) * 2 - 1;
            pointer.y = -(e.clientY / window.innerHeight) * 2 + 1;
            const hit = pick();
            if (hit) activate(hit);
        });

        window.addEventListener("keydown", (e) => {
            if (e.repeat) return;
            const key = e.key.toLowerCase();
            if (key === "m") toggleMusic();
            else if (key === "s") toggleSnow();
            else if (key === "l") cycleLights();
            else if (key === "r") toggleRotate();
        });
    }

    function pick() {
        raycaster.setFromCamera(pointer, camera);
        const hits = raycaster.intersectObjects(clickables, false);
        for (let i = 0; i < hits.length; i++) {
            const obj = hits[i].object;
            if (obj.visible) return obj;
        }
        return null;
    }

    function updateHover() {
        if (pointerDown && pointerMoved) {
            setHovered(null);
            return;
        }
        const hit = pick();
        setHovered(hit);
    }

    function setHovered(obj) {
        if (hovered === obj) {
            if (obj) positionHoverGlow(obj);
            return;
        }
        hovered = obj;
        if (renderer) renderer.domElement.style.cursor = obj ? "pointer" : "grab";
        if (obj) positionHoverGlow(obj);
        if (hoverGlow) hoverGlow.material.opacity = obj ? 0.55 : 0;
    }

    function positionHoverGlow(obj) {
        if (!hoverGlow) return;
        const pos = new THREE.Vector3();
        obj.getWorldPosition(pos);
        hoverGlow.position.copy(pos);
        const kind = obj.userData.kind;
        const scale = kind === "star" ? 5.5 : (kind === "gift" ? 2.8 : (kind === "snowman" ? 2.4 : 1.35));
        hoverGlow.scale.set(scale, scale, 1);
    }

    function activate(obj) {
        const kind = obj.userData.kind;
        const pos = new THREE.Vector3();
        obj.getWorldPosition(pos);

        if (kind === "ornament") {
            obj.userData.pulse = 1;
            const notes = [72, 76, 79, 84, 88];
            audio.chime(notes[obj.userData.type % notes.length]);
            burst(pos, obj.userData.type === 0 ? [0xff9a9d, 0xffd27a, 0xfff3dc] : [0xffd27a, 0xfff0c2, 0xff9a9d], 34, 2.4);
        } else if (kind === "star") {
            starGroup.userData.star.userData.pulse = 1;
            starGroup.userData.core.userData.pulse = 1;
            audio.chimeStar();
            burst(pos, [0xffd27a, 0xfff2c4, 0xffab4a], 110, 4.6, 1.2);
            showToast("Merry Christmas ✦");
        } else if (kind === "gift") {
            obj.userData.pulse = 1;
            audio.chime(67);
            burst(pos, [0xffd27a, 0xfff0cf, 0xff7a7a], 28, 2.0, 0.5);
        } else if (kind === "snowman") {
            audio.chime(74);
            burst(pos, [0xdff2ff, 0xffffff, 0xffd27a], 36, 2.2, 0.6);
            showToast("⛄ 你好呀");
        }
    }

    /* ============================================================
       Wishes · a blessing becomes sparks, stars and snowflakes
       ============================================================ */
    const WISH_KEY = "noel.wishes.v1";
    const WISH_ORB_CAP = 96;
    const wishTargetPoint = new THREE.Vector3(0, 10.2, 0);
    const wishTmp = new THREE.Vector3();

    const sparkColors = [
        new THREE.Color(0xfff6dc),
        new THREE.Color(0xffd98f),
        new THREE.Color(0xffb45e),
        new THREE.Color(0xff8f5a)
    ];
    const starColors = [
        new THREE.Color(0xfffdf2),
        new THREE.Color(0xffe3a8),
        new THREE.Color(0xffc76e),
        new THREE.Color(0xbfe6ff)
    ];
    const flakeColors = [
        new THREE.Color(0xe8f6ff),
        new THREE.Color(0xa9d8ff),
        new THREE.Color(0xfff4d8)
    ];

    let wishComets = [];
    let wishBursts = [];
    let wishTexts = [];
    let wishRings = [];
    let wishOrbs = null;
    let wishOrbData = [];
    let wishCount = 0;

    const wishForm = $("#wish-form");
    const wishInput = $("#wish-input");
    const wishCountEl = $("#wish-count");

    function makeStarShapeTexture(size) {
        const canvas = document.createElement("canvas");
        canvas.width = canvas.height = size;
        const ctx = canvas.getContext("2d");
        const c = size / 2;
        const halo = ctx.createRadialGradient(c, c, 0, c, c, c);
        halo.addColorStop(0, "rgba(255,252,240,0.95)");
        halo.addColorStop(0.18, "rgba(255,236,196,0.55)");
        halo.addColorStop(0.46, "rgba(255,206,132,0.16)");
        halo.addColorStop(1, "rgba(255,200,120,0)");
        ctx.fillStyle = halo;
        ctx.fillRect(0, 0, size, size);

        ctx.save();
        ctx.translate(c, c);
        ctx.globalCompositeOperation = "lighter";
        const spike = (len, waist, alpha) => {
            ctx.beginPath();
            ctx.moveTo(0, -len);
            ctx.quadraticCurveTo(waist, -waist * 1.6, len, 0);
            ctx.quadraticCurveTo(waist, waist * 1.6, 0, len);
            ctx.quadraticCurveTo(-waist, waist * 1.6, -len, 0);
            ctx.quadraticCurveTo(-waist, -waist * 1.6, 0, -len);
            ctx.closePath();
            ctx.fillStyle = "rgba(255,250,235," + alpha + ")";
            ctx.fill();
        };
        spike(c * 0.97, c * 0.115, 0.9);
        spike(c * 0.62, c * 0.075, 0.95);
        ctx.beginPath();
        ctx.arc(0, 0, c * 0.17, 0, Math.PI * 2);
        ctx.fillStyle = "rgba(255,255,255,0.98)";
        ctx.fill();
        ctx.restore();

        return new THREE.CanvasTexture(canvas);
    }

    function makeFlakeTexture(size) {
        const canvas = document.createElement("canvas");
        canvas.width = canvas.height = size;
        const ctx = canvas.getContext("2d");
        const c = size / 2;
        const halo = ctx.createRadialGradient(c, c, 0, c, c, c);
        halo.addColorStop(0, "rgba(235,248,255,0.9)");
        halo.addColorStop(0.32, "rgba(200,232,255,0.28)");
        halo.addColorStop(1, "rgba(180,220,255,0)");
        ctx.fillStyle = halo;
        ctx.fillRect(0, 0, size, size);

        ctx.save();
        ctx.translate(c, c);
        ctx.strokeStyle = "rgba(255,255,255,0.96)";
        ctx.lineWidth = Math.max(1.4, size * 0.022);
        ctx.lineCap = "round";
        ctx.shadowColor = "rgba(190,228,255,0.9)";
        ctx.shadowBlur = size * 0.08;
        for (let i = 0; i < 6; i++) {
            ctx.save();
            ctx.rotate((i * Math.PI) / 3);
            ctx.beginPath();
            ctx.moveTo(0, 0);
            ctx.lineTo(0, -c * 0.86);
            ctx.stroke();
            [0.42, 0.62].forEach((p) => {
                ctx.beginPath();
                ctx.moveTo(0, -c * p);
                ctx.lineTo(c * 0.17, -c * (p + 0.16));
                ctx.moveTo(0, -c * p);
                ctx.lineTo(-c * 0.17, -c * (p + 0.16));
                ctx.stroke();
            });
            ctx.restore();
        }
        ctx.beginPath();
        ctx.arc(0, 0, c * 0.1, 0, Math.PI * 2);
        ctx.fillStyle = "rgba(255,255,255,0.95)";
        ctx.fill();
        ctx.restore();

        return new THREE.CanvasTexture(canvas);
    }

    function makeRingTexture(size) {
        const canvas = document.createElement("canvas");
        canvas.width = canvas.height = size;
        const ctx = canvas.getContext("2d");
        const c = size / 2;
        const grad = ctx.createRadialGradient(c, c, c * 0.52, c, c, c);
        grad.addColorStop(0, "rgba(255,220,150,0)");
        grad.addColorStop(0.68, "rgba(255,226,168,0.5)");
        grad.addColorStop(0.86, "rgba(255,248,226,0.95)");
        grad.addColorStop(1, "rgba(255,214,140,0)");
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, size, size);
        return new THREE.CanvasTexture(canvas);
    }

    function makeWishTextTexture(text) {
        const font = '600 76px "Songti SC", "Noto Serif SC", "Source Han Serif SC", "STSong", "SimSun", serif';
        const probe = document.createElement("canvas").getContext("2d");
        probe.font = font;
        const measured = probe.measureText(text).width;
        const padX = 78;
        const padY = 58;
        const w = Math.min(1500, Math.ceil(measured + padX * 2));
        const h = 76 + padY * 2;
        const dpr = 2;
        const canvas = document.createElement("canvas");
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
        const ctx = canvas.getContext("2d");
        ctx.scale(dpr, dpr);
        ctx.font = font;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";

        const cx = w / 2;
        const cy = h / 2;
        const grad = ctx.createLinearGradient(0, cy - 42, 0, cy + 42);
        grad.addColorStop(0, "#fffdf7");
        grad.addColorStop(0.52, "#ffe9bf");
        grad.addColorStop(1, "#ffc678");
        ctx.shadowColor = "rgba(255, 178, 76, 0.95)";
        ctx.shadowBlur = 42;
        ctx.fillStyle = grad;
        for (let i = 0; i < 3; i++) ctx.fillText(text, cx, cy);
        ctx.shadowBlur = 0;
        ctx.fillStyle = "rgba(255, 255, 255, 0.9)";
        ctx.fillText(text, cx, cy);

        const texture = new THREE.CanvasTexture(canvas);
        texture.encoding = THREE.sRGBEncoding;
        texture.anisotropy = 4;
        return { texture, aspect: w / h };
    }

    const starShapeTexture = makeStarShapeTexture(128);
    const flakeTexture = makeFlakeTexture(128);
    const ringTexture = makeRingTexture(256);

    function wishPath(t, out) {
        const e = t * t * (3 - 2 * t);
        const angle = Math.PI * 0.42 + e * Math.PI * 2.5;
        const radius = THREE.MathUtils.lerp(4.05, 0.24, t * t);
        out.set(
            Math.cos(angle) * radius * 0.92,
            THREE.MathUtils.lerp(1.22, 10.02, e),
            Math.sin(angle) * radius * 0.92 + 1.2
        );
        return out;
    }

    function spawnWishComet(text) {
        const scale = reducedMotion ? 0.55 : 1;
        const count = Math.max(18, Math.round((isCompact ? 40 : 60) * scale));
        const positions = new Float32Array(count * 3);
        const colors = new Float32Array(count * 3);
        const lags = new Float32Array(count);
        const color = new THREE.Color();
        for (let i = 0; i < count; i++) {
            lags[i] = (i / count) * 0.36 + rand(0, 0.04);
            color.copy(sparkColors[i % sparkColors.length]).multiplyScalar(rand(0.72, 1.18));
            colors[i * 3] = color.r;
            colors[i * 3 + 1] = color.g;
            colors[i * 3 + 2] = color.b;
        }
        const geo = new THREE.BufferGeometry();
        geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
        geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
        const mat = new THREE.PointsMaterial({
            size: isCompact ? 0.46 : 0.38,
            map: glowTexture,
            vertexColors: true,
            transparent: true,
            opacity: 1,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
            sizeAttenuation: true
        });
        const points = new THREE.Points(geo, mat);
        points.frustumCulled = false;
        scene.add(points);
        wishComets.push({ points, positions, lags, count, mat, age: 0, life: 1.5, text });
    }

    function updateWishComets(dt) {
        for (let i = wishComets.length - 1; i >= 0; i--) {
            const c = wishComets[i];
            c.age += dt;
            const progress = clamp(c.age / c.life, 0, 1);
            for (let j = 0; j < c.count; j++) {
                const t = clamp(progress - c.lags[j], 0, 1);
                wishPath(t, wishTmp);
                c.positions[j * 3] = wishTmp.x + Math.sin(elapsed * 7 + j * 0.9) * 0.035;
                c.positions[j * 3 + 1] = wishTmp.y;
                c.positions[j * 3 + 2] = wishTmp.z + Math.cos(elapsed * 6 + j * 0.7) * 0.035;
            }
            c.points.geometry.attributes.position.needsUpdate = true;
            if (progress >= 1) {
                explodeWish(c.text);
                scene.remove(c.points);
                c.points.geometry.dispose();
                c.mat.dispose();
                wishComets.splice(i, 1);
            }
        }
    }

    function spawnWishBurst(opts) {
        const count = opts.count;
        const positions = new Float32Array(count * 3);
        const velocities = new Float32Array(count * 3);
        const colors = new Float32Array(count * 3);
        const phases = new Float32Array(count);
        const color = new THREE.Color();
        const origin = opts.origin;
        for (let i = 0; i < count; i++) {
            positions[i * 3] = origin.x + rand(-0.22, 0.22);
            positions[i * 3 + 1] = origin.y + rand(-0.22, 0.22);
            positions[i * 3 + 2] = origin.z + rand(-0.22, 0.22);
            const theta = rand(0, Math.PI * 2);
            const phi = Math.acos(rand(-1, 1));
            const v = opts.speed * Math.pow(Math.random(), 0.6) + 0.35;
            velocities[i * 3] = Math.sin(phi) * Math.cos(theta) * v;
            velocities[i * 3 + 1] = Math.cos(phi) * v + (opts.lift || 0);
            velocities[i * 3 + 2] = Math.sin(phi) * Math.sin(theta) * v;
            phases[i] = rand(0, Math.PI * 2);
            color.copy(opts.colors[i % opts.colors.length]).multiplyScalar(rand(0.75, 1.2));
            colors[i * 3] = color.r;
            colors[i * 3 + 1] = color.g;
            colors[i * 3 + 2] = color.b;
        }
        const geo = new THREE.BufferGeometry();
        geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
        geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
        const mat = new THREE.PointsMaterial({
            size: opts.size,
            map: opts.texture,
            vertexColors: true,
            transparent: true,
            opacity: 1,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
            sizeAttenuation: true
        });
        const points = new THREE.Points(geo, mat);
        points.frustumCulled = false;
        scene.add(points);
        wishBursts.push({
            points, positions, velocities, phases, mat,
            age: 0,
            life: opts.life,
            gravity: opts.gravity || 0,
            drag: opts.drag || 0.99,
            sway: opts.sway || 0,
            size: opts.size,
            twinkle: opts.twinkle || 0
        });
    }

    function updateWishBursts(dt) {
        for (let i = wishBursts.length - 1; i >= 0; i--) {
            const b = wishBursts[i];
            b.age += dt;
            const remain = clamp(1 - b.age / b.life, 0, 1);
            const pos = b.positions;
            for (let j = 0; j < pos.length / 3; j++) {
                b.velocities[j * 3 + 1] -= b.gravity * dt;
                b.velocities[j * 3] *= b.drag;
                b.velocities[j * 3 + 2] *= b.drag;
                pos[j * 3] += b.velocities[j * 3] * dt;
                pos[j * 3 + 2] += b.velocities[j * 3 + 2] * dt;
                pos[j * 3 + 1] += b.velocities[j * 3 + 1] * dt;
                if (b.sway) {
                    pos[j * 3] += Math.sin(elapsed * 1.5 + b.phases[j]) * b.sway * dt;
                    pos[j * 3 + 2] += Math.cos(elapsed * 1.2 + b.phases[j]) * b.sway * 0.6 * dt;
                }
            }
            b.points.geometry.attributes.position.needsUpdate = true;
            b.mat.opacity = clamp(remain * 1.8, 0, 1) * 0.95;
            const twinkle = b.twinkle ? 1 + Math.sin(elapsed * 9) * b.twinkle * 0.35 : 1;
            b.mat.size = b.size * (0.62 + remain * 0.55) * twinkle;
            if (b.age >= b.life) {
                scene.remove(b.points);
                b.points.geometry.dispose();
                b.mat.dispose();
                wishBursts.splice(i, 1);
            }
        }
    }

    function spawnWishRing() {
        const mat = new THREE.SpriteMaterial({
            map: ringTexture,
            color: 0xffd894,
            transparent: true,
            opacity: 0.85,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
            depthTest: false
        });
        const sprite = new THREE.Sprite(mat);
        sprite.position.copy(wishTargetPoint);
        sprite.scale.setScalar(0.7);
        scene.add(sprite);
        wishRings.push({ sprite, mat, age: 0, life: 1.25 });
    }

    function updateWishRings(dt) {
        for (let i = wishRings.length - 1; i >= 0; i--) {
            const r = wishRings[i];
            r.age += dt;
            const t = clamp(r.age / r.life, 0, 1);
            const e = 1 - Math.pow(1 - t, 3);
            r.sprite.scale.setScalar(0.7 + e * 10.5);
            r.mat.opacity = 0.85 * Math.pow(1 - t, 2);
            if (t >= 1) {
                scene.remove(r.sprite);
                r.mat.dispose();
                wishRings.splice(i, 1);
            }
        }
    }

    function wishScreenMetrics() {
        const target = new THREE.Vector3(0, 8.6, 0);
        const dist = camera ? camera.position.distanceTo(target) : 24;
        const fov = THREE.MathUtils.degToRad(camera ? camera.fov : 40);
        const pxPerUnit = (window.innerHeight / 2) / (Math.tan(fov / 2) * Math.max(1, dist));
        return { pxPerUnit, screenW: window.innerWidth };
    }

    function spawnWishText(text) {
        const { texture, aspect } = makeWishTextTexture(text);
        const mat = new THREE.SpriteMaterial({
            map: texture,
            transparent: true,
            opacity: 0,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
            depthTest: false
        });
        const sprite = new THREE.Sprite(mat);
        // keep the glyphs ~44px tall on desktop / ~30px on phones, and never wider than the screen
        const { pxPerUnit, screenW } = wishScreenMetrics();
        const glyphPx = isCompact ? 31 : 44;
        let height = glyphPx / (0.396 * pxPerUnit);
        const maxWidth = (screenW * 0.9) / pxPerUnit;
        height = Math.min(height, maxWidth / aspect);
        height = clamp(height, 0.6, isCompact ? 3.4 : 2.6);
        sprite.scale.set(height * aspect, height, 1);
        const stack = Math.min(wishTexts.length, 1);
        const baseY = 8.55 - stack * height * 0.82;
        sprite.position.set(0, baseY, 0.8);
        sprite.renderOrder = 3;
        scene.add(sprite);
        wishTexts.push({ sprite, mat, texture, aspect, age: 0, life: 6.2, baseY, height });
        if (wishTexts.length > 3) {
            const oldest = wishTexts[0];
            if (oldest.age < oldest.life * 0.55) oldest.age = oldest.life * 0.55;
        }
    }

    function updateWishTexts(dt) {
        for (let i = wishTexts.length - 1; i >= 0; i--) {
            const t = wishTexts[i];
            t.age += dt;
            const age = t.age;
            const pop = clamp(age / 0.55, 0, 1);
            const ease = 1 - Math.pow(1 - pop, 3);
            const bounce = 1 + Math.sin(pop * Math.PI) * (1 - pop) * 0.35;
            const breathe = 1 + Math.sin(age * 2.1) * 0.012;
            const s = (0.42 + 0.58 * ease) * bounce * breathe;
            t.sprite.scale.set(t.height * t.aspect * s, t.height * s, 1);
            t.sprite.position.y = t.baseY + Math.min(age * 0.14, 0.55) + Math.sin(age * 1.1) * 0.04;
            const fadeIn = clamp(age / 0.5, 0, 1);
            const fadeOut = clamp((t.life - age) / 1.9, 0, 1);
            t.mat.opacity = Math.min(fadeIn, fadeOut) * 0.96;
            t.mat.rotation = Math.sin(age * 0.9) * 0.014;
            if (age >= t.life) {
                scene.remove(t.sprite);
                t.mat.dispose();
                t.texture.dispose();
                wishTexts.splice(i, 1);
            }
        }
    }

    function wishConeRadius(y) {
        const t = clamp((y - 1.2) / 9.0, 0, 1);
        return 4.2 * (1 - t * 0.9);
    }

    function setupWishOrbs() {
        const geo = new THREE.BufferGeometry();
        geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(WISH_ORB_CAP * 3), 3));
        geo.setAttribute("color", new THREE.BufferAttribute(new Float32Array(WISH_ORB_CAP * 3), 3));
        const mat = new THREE.PointsMaterial({
            size: isCompact ? 0.36 : 0.32,
            map: starShapeTexture,
            vertexColors: true,
            transparent: true,
            opacity: 0.95,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
            sizeAttenuation: true
        });
        wishOrbs = new THREE.Points(geo, mat);
        wishOrbs.frustumCulled = false;
        scene.add(wishOrbs);
    }

    function addWishOrb() {
        if (!wishOrbs) setupWishOrbs();
        if (wishOrbData.length >= WISH_ORB_CAP) wishOrbData.shift();
        const y = rand(2.4, 9.35);
        wishOrbData.push({
            angle: rand(0, Math.PI * 2),
            speed: rand(0.05, 0.17) * (Math.random() < 0.5 ? 1 : -1),
            radius: wishConeRadius(y) + rand(0.08, 0.34),
            y,
            phase: rand(0, Math.PI * 2),
            color: new THREE.Color().copy(starColors[Math.floor(rand(0, starColors.length))])
        });
        const colors = wishOrbs.geometry.attributes.color;
        for (let i = 0; i < wishOrbData.length; i++) {
            const d = wishOrbData[i];
            colors.setXYZ(i, d.color.r, d.color.g, d.color.b);
        }
        colors.needsUpdate = true;
        wishOrbs.geometry.setDrawRange(0, wishOrbData.length);
    }

    function updateWishOrbs(dt) {
        if (!wishOrbs || !wishOrbData.length) return;
        const pos = wishOrbs.geometry.attributes.position;
        const colors = wishOrbs.geometry.attributes.color;
        for (let i = 0; i < wishOrbData.length; i++) {
            const d = wishOrbData[i];
            d.angle += d.speed * dt;
            const y = d.y + Math.sin(elapsed * 0.8 + d.phase) * 0.12;
            pos.setXYZ(i, Math.cos(d.angle) * d.radius, y, Math.sin(d.angle) * d.radius);
            const tw = 0.78 + 0.22 * (0.5 + 0.5 * Math.sin(elapsed * 1.9 + d.phase));
            colors.setXYZ(i, d.color.r * tw, d.color.g * tw, d.color.b * tw);
        }
        pos.needsUpdate = true;
        colors.needsUpdate = true;
        wishOrbs.geometry.setDrawRange(0, wishOrbData.length);
    }

    function explodeWish(text) {
        const origin = wishTargetPoint;
        const scale = reducedMotion ? 0.55 : 1;
        spawnWishBurst({
            origin,
            count: Math.max(20, Math.round((isCompact ? 70 : 118) * scale)),
            texture: glowTexture,
            size: isCompact ? 0.3 : 0.24,
            speed: 4.8,
            lift: 1.1,
            gravity: 2.5,
            life: 1.9,
            colors: sparkColors
        });
        spawnWishBurst({
            origin,
            count: Math.max(14, Math.round((isCompact ? 32 : 48) * scale)),
            texture: starShapeTexture,
            size: isCompact ? 0.86 : 0.72,
            speed: 3.2,
            lift: 0.55,
            gravity: 0.6,
            drag: 0.976,
            life: 2.8,
            twinkle: 0.4,
            colors: starColors
        });
        spawnWishBurst({
            origin,
            count: Math.max(16, Math.round((isCompact ? 36 : 60) * scale)),
            texture: flakeTexture,
            size: isCompact ? 0.7 : 0.52,
            speed: 2.3,
            lift: -0.15,
            gravity: -0.16,
            drag: 0.992,
            life: 4.8,
            sway: 0.55,
            colors: flakeColors
        });
        spawnWishRing();
        spawnWishText(text);
        if (starGroup) {
            starGroup.userData.star.userData.pulse = 1;
        }
        audio.chimeStar();
        addWishOrb();
        bumpWishCount(text);
    }

    function updateWishUI() {
        if (!wishCountEl) return;
        wishCountEl.textContent = wishCount > 0
            ? "已点亮 " + wishCount + " 条祝福 · 星光挂在枝头"
            : "写下祝福，它会变成星火";
    }

    function loadWishHistory() {
        try {
            const saved = JSON.parse(localStorage.getItem(WISH_KEY) || "[]");
            if (Array.isArray(saved) && saved.length) {
                wishCount = saved.length;
                saved.slice(-28).forEach(() => addWishOrb());
            }
        } catch (err) {
            /* private mode or bad data — wishes simply start empty */
        }
        updateWishUI();
    }

    function bumpWishCount(text) {
        wishCount += 1;
        updateWishUI();
        try {
            const saved = JSON.parse(localStorage.getItem(WISH_KEY) || "[]");
            saved.push({ t: text, at: Date.now() });
            localStorage.setItem(WISH_KEY, JSON.stringify(saved.slice(-80)));
        } catch (err) {
            /* ignore storage failures */
        }
    }

    function sendWish(text) {
        const clean = String(text || "").replace(/\s+/g, " ").trim().slice(0, 24);
        if (!clean) return;
        audio.chime(79);
        spawnWishComet(clean);
        if (wishForm) {
            wishForm.classList.remove("is-sending");
            void wishForm.offsetWidth;
            wishForm.classList.add("is-sending");
        }
    }

    function setupWishUI() {
        loadWishHistory();
        if (!wishForm || !wishInput) return;

        // phones: a small floating star opens the composer on demand
        const wishDock = $("#m-wish");
        const wishFab = $("#wish-fab");
        const openComposer = () => {
            if (!wishDock) return;
            wishDock.classList.add("is-open");
            if (wishFab) wishFab.setAttribute("aria-expanded", "true");
            window.setTimeout(() => {
                try { wishInput.focus(); } catch (err) { /* ignore */ }
            }, 90);
        };
        const closeComposer = (clear) => {
            if (!wishDock) return;
            wishDock.classList.remove("is-open");
            if (wishFab) wishFab.setAttribute("aria-expanded", "false");
            if (clear) wishInput.value = "";
            try { wishInput.blur(); } catch (err) { /* ignore */ }
        };
        if (wishFab) {
            wishFab.addEventListener("click", (event) => {
                event.stopPropagation();
                openComposer();
            });
            document.addEventListener("pointerdown", (event) => {
                if (!wishDock || !wishDock.classList.contains("is-open")) return;
                if (wishDock.contains(event.target)) return;
                closeComposer(false);
            }, { capture: true });
            wishInput.addEventListener("keydown", (event) => {
                if (event.key === "Escape") closeComposer(true);
            });
        }

        wishForm.addEventListener("submit", (event) => {
            event.preventDefault();
            const value = wishInput.value || "";
            if (!value.trim()) {
                wishForm.classList.remove("is-empty");
                void wishForm.offsetWidth;
                wishForm.classList.add("is-empty");
                wishInput.focus();
                return;
            }
            wishInput.value = "";
            sendWish(value);
            closeComposer(true);
        });
        // keep OrbitControls and the scene picker away from the composer
        wishForm.addEventListener("pointerdown", (event) => event.stopPropagation());
        wishForm.addEventListener("click", (event) => event.stopPropagation());
        wishForm.addEventListener("wheel", (event) => event.stopPropagation(), { passive: true });
        wishInput.addEventListener("focus", () => wishForm.classList.add("is-typing"));
        wishInput.addEventListener("blur", () => wishForm.classList.remove("is-typing"));
        // a few starter ideas live in the placeholder
        const ideas = [
            "写一句祝福，让它变成星火…",
            "愿你想念的人，都被星光找到…",
            "把心愿挂上枝头，圣诞会替你说出口…",
            "愿你今年的雪，都落在好消息上…"
        ];
        let ideaIndex = 0;
        window.setInterval(() => {
            if (document.activeElement === wishInput || wishInput.value) return;
            ideaIndex = (ideaIndex + 1) % ideas.length;
            wishInput.placeholder = ideas[ideaIndex];
        }, 5200);
    }

    function updateWishes(dt) {
        updateWishComets(dt);
        updateWishBursts(dt);
        updateWishRings(dt);
        updateWishTexts(dt);
        updateWishOrbs(dt);
    }

    /* ============================================================
       Particle bursts
       ============================================================ */
    function burst(position, colors, count, speed, lift) {
        const positions = new Float32Array(count * 3);
        const velocities = new Float32Array(count * 3);
        const colorArray = new Float32Array(count * 3);
        const color = new THREE.Color();
        for (let i = 0; i < count; i++) {
            positions[i * 3] = position.x + rand(-0.08, 0.08);
            positions[i * 3 + 1] = position.y + rand(-0.08, 0.08);
            positions[i * 3 + 2] = position.z + rand(-0.08, 0.08);
            const theta = rand(0, Math.PI * 2);
            const phi = Math.acos(rand(-1, 1));
            const v = speed * rand(0.35, 1.15);
            velocities[i * 3] = Math.sin(phi) * Math.cos(theta) * v;
            velocities[i * 3 + 1] = Math.cos(phi) * v + (lift || 0.9);
            velocities[i * 3 + 2] = Math.sin(phi) * Math.sin(theta) * v;
            color.set(colors[i % colors.length]);
            colorArray[i * 3] = color.r;
            colorArray[i * 3 + 1] = color.g;
            colorArray[i * 3 + 2] = color.b;
        }
        const geo = new THREE.BufferGeometry();
        geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
        geo.setAttribute("color", new THREE.BufferAttribute(colorArray, 3));
        const mat = new THREE.PointsMaterial({
            size: 0.2,
            map: glowTexture,
            vertexColors: true,
            transparent: true,
            opacity: 1,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
            sizeAttenuation: true
        });
        const points = new THREE.Points(geo, mat);
        points.frustumCulled = false;
        scene.add(points);
        bursts.push({ points, positions, velocities, age: 0, life: rand(1.15, 1.65), mat });
    }

    function updateBursts(dt) {
        for (let i = bursts.length - 1; i >= 0; i--) {
            const b = bursts[i];
            b.age += dt;
            const pos = b.positions;
            for (let j = 0; j < pos.length / 3; j++) {
                b.velocities[j * 3 + 1] -= 2.1 * dt;
                b.velocities[j * 3] *= 0.985;
                b.velocities[j * 3 + 2] *= 0.985;
                pos[j * 3] += b.velocities[j * 3] * dt;
                pos[j * 3 + 1] += b.velocities[j * 3 + 1] * dt;
                pos[j * 3 + 2] += b.velocities[j * 3 + 2] * dt;
            }
            b.points.geometry.attributes.position.needsUpdate = true;
            const life = 1 - b.age / b.life;
            b.mat.opacity = clamp(life, 0, 1);
            b.mat.size = 0.2 * (0.5 + life * 0.8);
            if (b.age >= b.life) {
                scene.remove(b.points);
                b.points.geometry.dispose();
                b.mat.dispose();
                bursts.splice(i, 1);
            }
        }
    }

    /* ============================================================
       UI
       ============================================================ */
    let toastTimer = 0;
    const musicToggle = $("#music-toggle");
    const musicState = $("#music-state");
    const snowBtn = $("#snow-btn");
    const lightsBtn = $("#lights-btn");
    const rotateBtn = $("#rotate-btn");
    const toastEl = $("#toast");
    const loader = $("#loader");

    function showToast(message, duration) {
        if (!toastEl) return;
        toastEl.textContent = message;
        toastEl.classList.add("is-visible");
        window.clearTimeout(toastTimer);
        toastTimer = window.setTimeout(() => {
            toastEl.classList.remove("is-visible");
        }, duration || 2100);
    }

    function setMusicUI() {
        if (musicToggle) {
            musicToggle.classList.toggle("is-playing", audio.playing);
            musicToggle.setAttribute("aria-pressed", String(audio.playing));
        }
        if (musicState) {
            musicState.textContent = audio.playing
                ? "正在播放 · NastelBom 原声"
                : (audio.bgmFailed ? "音频加载失败 · 检查 assets 文件夹" : "NastelBom 原声 · 点击播放");
        }
        const soundBtn = $("#m-sound");
        if (soundBtn) {
            soundBtn.classList.toggle("is-on", audio.playing);
            soundBtn.classList.toggle("is-hint", !audio.playing && !audio.bgmFailed);
            soundBtn.setAttribute("aria-pressed", String(audio.playing));
            soundBtn.setAttribute("aria-label", audio.playing ? "关闭背景音乐" : "播放背景音乐");
        }
    }

    async function toggleMusic() {
        if (audio.playing) {
            audio.stop();
            setMusicUI();
            showToast("音乐已暂停");
            return;
        }
        const ok = await audio.start();
        setMusicUI();
        if (!ok) {
            showToast(audio.bgmFailed ? "音频文件没有加载成功，请检查 assets 文件夹" : "声音被浏览器拦住了，再点一次试试");
            if (musicToggle) {
                musicToggle.classList.add("is-blocked");
                window.setTimeout(() => musicToggle.classList.remove("is-blocked"), 2200);
            }
        } else {
            showToast("♪ We Wish You a Merry Christmas");
        }
    }

    function toggleSnow() {
        snowOn = !snowOn;
        snowSystems.forEach((s) => { s.points.visible = snowOn; });
        snowBtn.classList.toggle("is-on", snowOn);
        snowBtn.setAttribute("aria-pressed", String(snowOn));
        showToast(snowOn ? "雪花继续落下" : "雪停了");
    }

    function cycleLights() {
        lightMode = (lightMode + 1) % 3;
        const warm = lightMode === 1;
        const off = lightMode === 2;
        const colors = lightGeometry.attributes.aColor;
        const base = warm ? warmPalette : lightPalette;
        for (let i = 0; i < colors.count; i++) {
            const c = base[i % base.length];
            colors.setXYZ(i, c.r, c.g, c.b);
        }
        colors.needsUpdate = true;
        lightMaterial.uniforms.uOpacity.value = off ? 0 : 1;
        if (ornamentAura) ornamentAura.visible = !off;
        if (starGroup) starGroup.userData.glow.material.opacity = off ? 0.45 : 0.85;
        lightsBtn.classList.toggle("is-on", !off);
        lightsBtn.setAttribute("aria-pressed", String(!off));
        showToast(off ? "灯串熄灭，只剩星光" : (warm ? "灯串：暖金" : "灯串：彩灯"));
    }

    function toggleRotate() {
        autoRotate = !autoRotate;
        controls.autoRotate = autoRotate;
        rotateBtn.classList.toggle("is-on", autoRotate);
        rotateBtn.setAttribute("aria-pressed", String(autoRotate));
        showToast(autoRotate ? "树在慢慢转" : "视角停住了");
    }

    if (musicToggle) musicToggle.addEventListener("click", toggleMusic);
    const mSound = $("#m-sound");
    if (mSound) mSound.addEventListener("click", toggleMusic);
    snowBtn.addEventListener("click", toggleSnow);
    lightsBtn.addEventListener("click", cycleLights);
    rotateBtn.addEventListener("click", toggleRotate);

    function firstGesture(e) {
        if (e && e.target && e.target.closest && e.target.closest("#music-toggle")) return;
        if (!audio.playing && !audio.bgmFailed) {
            audio.start().then((ok) => {
                setMusicUI();
                if (ok) showToast("♪ 音乐已为你响起");
            });
        }
    }

    window.addEventListener("pointerdown", firstGesture, { capture: true, once: true });
    window.addEventListener("click", firstGesture, { capture: true, once: true });
    window.addEventListener("keydown", (e) => {
        if (["m", "s", "l", "r"].includes(e.key.toLowerCase())) return;
        if (e.target && e.target.closest && e.target.closest("#music-toggle")) return;
        firstGesture(e);
    }, { capture: true, once: true });

    /* ============================================================
       Animation
       ============================================================ */
    function updateSnow(dt, time) {
        if (!snowOn) return;
        snowSystems.forEach((system, si) => {
            const pos = system.positions;
            const count = system.count;
            for (let i = 0; i < count; i++) {
                const ix = i * 3;
                pos[ix + 1] -= system.speeds[i] * dt * (si === 0 ? 1.35 : 1);
                pos[ix] += Math.sin(time * 0.55 + system.phases[i] + i * 0.07) * 0.12 * dt;
                pos[ix + 2] += Math.cos(time * 0.42 + system.phases[i]) * 0.09 * dt;
                if (pos[ix + 1] < -0.3) {
                    pos[ix] = rand(-system.area, system.area);
                    pos[ix + 1] = system.maxY + rand(0, 4);
                    pos[ix + 2] = rand(-system.area, system.area);
                    system.speeds[i] = rand(0.5, 1.35);
                }
                if (pos[ix] > system.area) pos[ix] = -system.area;
                if (pos[ix] < -system.area) pos[ix] = system.area;
                if (pos[ix + 2] > system.area) pos[ix + 2] = -system.area;
                if (pos[ix + 2] < -system.area) pos[ix + 2] = system.area;
            }
            system.points.geometry.attributes.position.needsUpdate = true;
        });
    }

    function animate() {
        requestAnimationFrame(animate);
        const dt = Math.min(clock.getDelta(), 0.05);
        elapsed += dt;
        introTime += dt;

        controls.update();
        updateSnow(dt, elapsed);
        updateBursts(dt);
        updateWishes(dt);

        if (lightMaterial) {
            lightMaterial.uniforms.uTime.value = elapsed;
        }

        // star billboard + gentle breathing
        if (starGroup) {
            starGroup.quaternion.copy(camera.quaternion);
            const star = starGroup.userData.star;
            const core = starGroup.userData.core;
            if (star.userData.pulse > 0.001) {
                star.userData.pulse *= Math.pow(0.02, dt);
                if (star.userData.pulse < 0.002) star.userData.pulse = 0;
            }
            const pulse = star.userData.pulse;
            const pulseScale = 1 + Math.sin((1 - pulse) * Math.PI) * 0.28 * (pulse > 0 ? 1 : 0);
            const breathe = (1 + Math.sin(elapsed * 1.5) * 0.035) * pulseScale;
            star.rotation.z = Math.sin(elapsed * 0.32) * 0.035;
            star.scale.setScalar(breathe);
            core.scale.setScalar(0.55 * breathe);
            const glow = starGroup.userData.glow;
            glow.material.opacity = (lightMode === 2 ? 0.35 : 0.58) + Math.sin(elapsed * 2.1) * 0.07;
            glow.scale.setScalar(4.2 + Math.sin(elapsed * 1.7) * 0.16);
            starLight.intensity = 2.1 + Math.sin(elapsed * 1.9) * 0.35;
        }

        // ornament pulses and tiny twinkle
        ornamentPulses.forEach((mesh) => {
            if (mesh.userData.pulse > 0.001) {
                mesh.userData.pulse *= Math.pow(0.018, dt);
                if (mesh.userData.pulse < 0.002) mesh.userData.pulse = 0;
            }
            const p = mesh.userData.pulse;
            const scale = 1 + Math.sin((1 - p) * Math.PI) * 0.38 * (p > 0 ? 1 : 0);
            const base = mesh.userData.baseSize || 1;
            mesh.scale.set(base * scale, base * 1.1 * scale, base * scale);
        });
        clickables.forEach((obj) => {
            if (obj.userData.kind === "gift" && obj.userData.pulse > 0) {
                obj.userData.pulse *= Math.pow(0.02, dt);
                if (obj.userData.pulse < 0.002) obj.userData.pulse = 0;
                obj.parent.rotation.z = Math.sin(elapsed * 28) * 0.022 * obj.userData.pulse;
            }
        });

        if (hoverGlow && hovered) positionHoverGlow(hovered);

        // slow breathing of the warm core
        // (kept subtle; the bloom does most of the work)
        if (lightMode !== 2 && ornamentAura) {
            ornamentAura.material.opacity = 0.36 + Math.sin(elapsed * 0.9) * 0.05;
        }

        composer.render();
    }

    function onResize() {
        if (!camera || !renderer) return;
        const w = window.innerWidth;
        const h = window.innerHeight;
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h);
        if (composer) composer.setSize(w, h);
        if (bloom) bloom.setSize(w, h);
        if (lightMaterial) {
            const fov = THREE.MathUtils.degToRad(camera.fov);
            lightMaterial.uniforms.uScale.value = renderer.domElement.height / (2 * Math.tan(fov / 2));
        }
    }

    window.addEventListener("resize", onResize);
    window.addEventListener("orientationchange", () => setTimeout(onResize, 120));

    /* ============================================================
       Boot
       ============================================================ */
    function boot() {
        try {
            initScene();
            animate();
            setTimeout(() => {
                loader.classList.add("is-hidden");
                setTimeout(() => { loader.style.display = "none"; }, 1200);
            }, 420);
            setMusicUI();
            // try to start the carol immediately; if the browser blocks it,
            // firstGesture() below picks it up on the first tap
            audio.start().then(() => setMusicUI());
            if (reducedMotion) {
                rotateBtn.classList.remove("is-on");
                rotateBtn.setAttribute("aria-pressed", "false");
            }
            renderer.domElement.style.cursor = "grab";
        } catch (err) {
            console.error(err);
            loader.querySelector(".loader-title").textContent = "THE TREE COULD NOT LIGHT UP";
            loader.querySelector(".loader-sub").textContent = "请使用支持 WebGL 的现代浏览器打开 · " + (err && err.message ? err.message : "");
        }
    }

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", boot);
    } else {
        boot();
    }
})();
