import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { SMAAPass } from 'three/addons/postprocessing/SMAAPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { AssetFactory } from './AssetFactory';
import { AuroraController } from './christmas/AuroraController';
import { DayNightController } from './christmas/DayNightController';
import { SantaFlybyController } from './christmas/SantaFlybyController';
import { SnowfallSystem } from './christmas/SnowfallSystem';
import { AudioManager } from './AudioManager';
import { BallController, type BallEvents } from './BallController';
import { CameraController } from './CameraController';
import { InputManager } from './InputManager';
import { ParticleManager } from './ParticleManager';
import { PlatformGenerator } from './PlatformGenerator';
import { ProgressManager } from './ProgressManager';
import { SKINS, MODE_INFO, BIOMES, BIOME_LENGTH, LEVELS, biomeIndexAt, CHECKPOINT_START_TIME, CHECKPOINT_TIME_BONUS, GEM_RUSH_LIMIT, GEM_RUSH_TARGET, TIME_LIMIT, TIME_TARGET_DISTANCE, type GameMode, type GamePhase, type GraphicsQuality, type SkinDef, type WorldMode } from './types';
import { UIManager } from './UIManager';

const START = new THREE.Vector3(0, 0.5, 6);
const FALL_Y = -26;

/** Deterministic PRNG for seeded sky/env textures. */
function seededRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface Decor { group: THREE.Group; baseX: number; drift: number; phase: number; baseY: number }

export class SkyBallGame {
  private renderer: THREE.WebGLRenderer;
  private composer: EffectComposer | null = null;
  private smaapass: SMAAPass | null = null;
  private useComposer = true;
  private scene = new THREE.Scene();
  private camera: THREE.PerspectiveCamera;
  private sun: THREE.DirectionalLight;
  private clock = new THREE.Clock();
  private progress = new ProgressManager();
  private audio = new AudioManager();
  private input: InputManager;
  private ui = new UIManager();
  private assets = new AssetFactory();
  private course: PlatformGenerator;
  private particles: ParticleManager;
  private cameraCtl: CameraController;
  private ball = new BallController();
  private ballGroup = new THREE.Group();
  private ballSpin = new THREE.Group();
  private ballMesh: THREE.Mesh;

  private phase: GamePhase = 'LOADING';
  private mode: GameMode = 'classic';
  private time = 0;
  private firstFrame = true;

  private distance = 0;
  private gemPoints = 0;
  private bonusPoints = 0;
  private gemsRun = 0;
  private coinsRun = 0;
  private levelIndex = -1;
  private levelTarget = 0;
  private levelDone = false;
  private controlSens = 1;
  private settingsReturn: GamePhase = 'MAIN_MENU';
  private shopReturn: GamePhase = 'MAIN_MENU';
  private shopSpin = 0;
  private combo = 0;
  private comboTimer = 0;
  private lastGemAt = -10;
  private invuln = 0;
  private timerLeft: number | null = null;
  private respawnPos = START.clone();
  private lastSafePos = START.clone();
  private banked = true;
  private fallTimer = 0;
  private boostAmount = 0;
  private squash = 0;
  private elapsed = 0;

  private events: BallEvents = { landed: false, landedHard: false, bounced: false, boosted: false, jumped: false };
  private tmp = new THREE.Vector3();
  private tmp2 = new THREE.Vector3();
  private knock = new THREE.Vector3();
  private axisVec = new THREE.Vector3();
  private skinMaterials = new Map<string, THREE.Material>();

  private podium: THREE.Group | null = null;
  private skyDome: THREE.Mesh;
  private skyUniforms: { top: { value: THREE.Color }; mid: { value: THREE.Color }; bot: { value: THREE.Color } } | null = null;
  private hemi: THREE.HemisphereLight | null = null;
  private currentBiome = 0;
  private worldMode: WorldMode = 'classic';
  dayNight = new DayNightController();
  private snowfall!: SnowfallSystem;
  private aurora!: AuroraController;
  private santa!: SantaFlybyController;
  private christmasEnv: THREE.Group | null = null;
  private christmasIslands: Decor[] = [];
  private starsMat: THREE.PointsMaterial | null = null;
  private sunGlowMat: THREE.SpriteMaterial | null = null;
  private stars: THREE.Points | null = null;
  private moon: THREE.Sprite | null = null;
  private tmpColor = new THREE.Color();
  private sea: THREE.Mesh;
  private clouds: Decor[] = [];
  private islands: Decor[] = [];
  private mountains: Decor[] = [];
  private balloons: Decor[] = [];
  private windmills: THREE.Group[] = [];
  private waterTex: THREE.CanvasTexture | null = null;
  private blimp: THREE.Group | null = null;

  constructor(private container: HTMLElement) {
    const isCoarse = window.matchMedia('(pointer: coarse)').matches;
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, isCoarse ? 1.75 : 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    container.appendChild(this.renderer.domElement);

    this.scene.background = new THREE.Color(0x4a9eea);
    this.scene.fog = new THREE.Fog(0x86c2f2, 82, 260);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.72;

    this.camera = new THREE.PerspectiveCamera(58, 1, 0.1, 500);
    this.camera.position.set(0, 8, 12);

    // AA pipeline (max quality default): 4x MSAA render target + SMAA post pass.
    {
      const rt = new THREE.WebGLRenderTarget(2, 2, { samples: 4, type: THREE.HalfFloatType });
      this.composer = new EffectComposer(this.renderer, rt);
      this.composer.addPass(new RenderPass(this.scene, this.camera));
      this.smaapass = new SMAAPass();
      this.composer.addPass(this.smaapass);
      this.composer.addPass(new OutputPass());
    }

    const hemi = new THREE.HemisphereLight(0xbfe3ff, 0xffd7a0, 0.85);
    this.hemi = hemi;
    this.scene.add(hemi);
    this.sun = new THREE.DirectionalLight(0xfff0d0, 2.85);
    this.sun.castShadow = true;
    const shadowSize = isCoarse ? 1024 : 2048;
    this.sun.shadow.mapSize.set(shadowSize, shadowSize);
    this.sun.shadow.camera.left = -26; this.sun.shadow.camera.right = 26;
    this.sun.shadow.camera.top = 30; this.sun.shadow.camera.bottom = -22;
    this.sun.shadow.camera.near = 1; this.sun.shadow.camera.far = 90;
    this.sun.shadow.bias = -0.0004;
    this.scene.add(this.sun);
    this.scene.add(this.sun.target);

    this.skyDome = this.buildSkyDome();
    this.scene.add(this.skyDome);
    this.sea = this.buildSea();
    (this.sea.material as THREE.MeshStandardMaterial).color.setHex(0x9ecdf0);
    this.scene.add(this.sea);
    this.buildEnvironment();
    this.buildChristmasEnvironment();
    this.snowfall = new SnowfallSystem(this.scene);
    this.aurora = new AuroraController(this.scene);
    this.santa = new SantaFlybyController(this.scene, 0);
    this.santa.onBells = () => { if (this.audio.soundOn) this.audio.bells(); };
    this.santa.onSparkle = (pos) => { this.particles.burst(pos, 0xffd84d, 3, 1.2, 0.6, 0.5); };

    // Ball: outer group (position + squash) -> spin group (rolling) -> one glossy sphere.
    // Stripes/designs live in the skin canvas textures (no bolted-on torus/dots).
    this.ballMesh = new THREE.Mesh(new THREE.SphereGeometry(0.5, 48, 32), this.skinMaterial(SKINS[0]));
    this.ballMesh.castShadow = true;
    this.ballSpin.add(this.ballMesh);
    this.ballGroup.add(this.ballSpin);
    this.scene.add(this.ballGroup);

    // Display podium under the start position (menu / skin-shop preview only).
    this.podium = new THREE.Group();
    const podiumBase = new THREE.Mesh(
      this.assets.geo('podium-base', () => new THREE.LatheGeometry([
        new THREE.Vector2(0, 1.16), new THREE.Vector2(1.88, 1.16), new THREE.Vector2(1.92, 1.5),
        new THREE.Vector2(1.86, 1.72), new THREE.Vector2(1.74, 1.82), new THREE.Vector2(1.62, 1.82),
        new THREE.Vector2(1.58, 1.74), new THREE.Vector2(0, 1.74),
      ], 48)),
      this.assets.paintMat(0xefe8d8),
    );
    podiumBase.position.y = -1.42;
    podiumBase.castShadow = true; podiumBase.receiveShadow = true;
    const podiumTrim = new THREE.Mesh(
      this.assets.geo('podium-trim', () => new THREE.TorusGeometry(1.77, 0.065, 12, 56)),
      this.assets.paintMat(0xffc928, 0x6a4a00, 0.25),
    );
    podiumTrim.rotation.x = Math.PI / 2;
    podiumTrim.position.y = 0.06;
    const podiumRim = new THREE.Mesh(
      this.assets.geo('podium-rim', () => new THREE.TorusGeometry(1.62, 0.07, 12, 56)),
      new THREE.MeshStandardMaterial({ color: 0x9be9ff, emissive: 0x31dfff, emissiveIntensity: 1.4, roughness: 0.25 }),
    );
    podiumRim.rotation.x = Math.PI / 2;
    podiumRim.position.y = 0.37;
    this.podium.add(podiumBase, podiumTrim, podiumRim);
    this.podium.position.set(START.x, 0, START.z);
    this.scene.add(this.podium);

    this.course = new PlatformGenerator(this.scene, this.assets);
    this.particles = new ParticleManager(this.scene);
    this.cameraCtl = new CameraController(this.camera, container);
    this.input = new InputManager(container);

    this.audio.soundOn = this.progress.data.sound;
    this.audio.musicOn = this.progress.data.music;
    this.controlSens = this.progress.data.settings.controlSens;
    this.cameraCtl.sensitivity = this.progress.data.settings.cameraSens;
    this.applyGraphics(this.progress.data.settings.quality);
    document.addEventListener('fullscreenchange', () => this.ui.refreshToggles(this.progress.data));
    this.applySkin(this.progress.data.skin);
    this.ui.selectedSkinId = this.progress.data.skin;
    this.worldMode = this.progress.data.world;
    this.applyWorld(this.worldMode);
    (window as unknown as { __skyball: SkyBallGame }).__skyball = this;

    this.wireUI();
    this.resetCourse();
    this.resize();
    window.addEventListener('resize', this.resize);
    document.addEventListener('visibilitychange', this.onVisibility);

    this.renderer.setAnimationLoop(this.tick);
  }

  private buildSkyDome(): THREE.Mesh {
    const mat = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: {
        top: { value: new THREE.Color(0x246bce) },
        mid: { value: new THREE.Color(0x63b8ff) },
        bot: { value: new THREE.Color(0xe8f6ff) },
      },
      vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: `varying vec3 vP; uniform vec3 top; uniform vec3 mid; uniform vec3 bot;
        void main(){
          vec3 d = normalize(vP);
          float h = d.y;
          vec3 c = h > 0.08 ? mix(mid, top, smoothstep(0.08, 0.66, h)) : mix(bot, mid, smoothstep(-0.24, 0.08, h));
          // Warm horizon haze band.
          float haze = exp(-abs(h - 0.015) * 13.0);
          c = mix(c, bot, haze * 0.28);
          // Subtle sun bloom high ahead-left so the sky reads directional, not flat.
          float sun = max(dot(d, normalize(vec3(-0.36, 0.3, -0.88))), 0.0);
          c += vec3(1.0, 0.88, 0.66) * pow(sun, 9.0) * 0.18;
          gl_FragColor = vec4(c, 1.0);
        }`,
    });
    this.skyUniforms = mat.uniforms as unknown as typeof this.skyUniforms;
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(320, 20, 14), mat);
    // Soft sun glow high ahead-left, parented to the dome so it follows the ball.
    const sunTex = this.ballCanvasTexture((ctx, w, h) => {
      const g = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
      g.addColorStop(0, 'rgba(255,255,240,1)');
      g.addColorStop(0.25, 'rgba(255,244,190,0.75)');
      g.addColorStop(0.6, 'rgba(255,230,160,0.22)');
      g.addColorStop(1, 'rgba(255,230,160,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    });
    this.sunGlowMat = new THREE.SpriteMaterial({ map: sunTex, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
    const sunGlow = new THREE.Sprite(this.sunGlowMat);
    sunGlow.scale.set(120, 120, 1);
    sunGlow.position.set(-85, 70, -210);
    mesh.add(sunGlow);
    mesh.renderOrder = -10;
    mesh.frustumCulled = false;
    return mesh;
  }

  private buildSea(): THREE.Mesh {
    const seaTex = this.ballCanvasTexture((ctx, w, h) => {
      const rng = (() => { let a = 991; return () => { a = (a * 1664525 + 1013904223) >>> 0; return a / 4294967296; }; })();
      const base = ctx.createLinearGradient(0, 0, 0, h);
      base.addColorStop(0, '#9cc9ee'); base.addColorStop(0.5, '#c6e3fb'); base.addColorStop(1, '#a7d2f2');
      ctx.fillStyle = base; ctx.fillRect(0, 0, w, h);
      // Soft blue cloud shadows give the cloud-sea depth instead of a flat white wash.
      for (let i = 0; i < 26; i++) {
        const x = rng() * w, y = rng() * h, r = 24 + rng() * 46;
        const g = ctx.createRadialGradient(x, y + 8, 4, x, y + 8, r);
        g.addColorStop(0, 'rgba(104,154,204,0.34)');
        g.addColorStop(1, 'rgba(104,154,204,0)');
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y + 8, r, 0, Math.PI * 2); ctx.fill();
      }
      // Billowing sunlit cloud tops (clustered puffs, brighter on the upper edge).
      for (let c = 0; c < 12; c++) {
        const cx = rng() * w, cy = rng() * h;
        for (let i = 0; i < 7; i++) {
          const x = cx + (rng() - 0.5) * 90, y = cy + (rng() - 0.5) * 44;
          const r = 16 + rng() * 30;
          const g = ctx.createRadialGradient(x, y - r * 0.25, 1, x, y, r);
          g.addColorStop(0, 'rgba(255,255,255,0.95)');
          g.addColorStop(0.55, 'rgba(246,252,255,0.72)');
          g.addColorStop(1, 'rgba(255,255,255,0)');
          ctx.fillStyle = g;
          ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
        }
      }
    });
    seaTex.wrapS = THREE.RepeatWrapping;
    seaTex.wrapT = THREE.RepeatWrapping;
    seaTex.repeat.set(14, 14);
    const sea = new THREE.Mesh(
      new THREE.CircleGeometry(260, 48),
      new THREE.MeshStandardMaterial({ map: seaTex, color: 0xdff2ff, roughness: 1, transparent: true, opacity: 0.96 }),
    );
    sea.rotation.x = -Math.PI / 2;
    sea.position.y = -26;
    sea.receiveShadow = false;
    return sea;
  }

  /** Switch Classic/Christmas world: theme materials, environment visibility, snowfall, HUD class. */
  applyWorld(world: WorldMode): void {
    this.worldMode = world;
    this.progress.data.world = world;
    this.progress.save();
    this.course.setTheme(world);
    const xmas = world === 'christmas';
    if (this.christmasEnv) this.christmasEnv.visible = xmas;
    for (const d of this.islands) d.group.visible = !xmas;
    for (const b of this.balloons) b.group.visible = !xmas;
    if (this.blimp) this.blimp.visible = !xmas;
    if (this.snowfall) this.snowfall.points.visible = xmas;
    if (!xmas) {
      this.aurora.group.visible = false;
      this.santa.group.visible = false;
    }
    document.body.classList.toggle('christmas', xmas);
    this.ui.setWorld(world);
    if (xmas) {
      // Snap sky/lighting to the current cycle state so switching worlds never leaks the old palette.
      const s = this.dayNight.update(0);
      if (this.skyUniforms) {
        this.skyUniforms.top.value.copy(s.top);
        this.skyUniforms.mid.value.copy(s.mid);
        this.skyUniforms.bot.value.copy(s.bot);
      }
      this.scene.fog!.color.copy(s.fog);
      this.sun.color.copy(s.sunColor);
      this.sun.intensity = s.sunIntensity;
      this.renderer.toneMappingExposure = 1.12 + s.night * 0.25;
      if (this.hemi) {
        this.hemi.color.copy(s.hemiSky);
        this.hemi.groundColor.copy(s.hemiGround);
      }
      if (this.sunGlowMat) this.sunGlowMat.opacity = Math.max(0, 1 - s.night * 1.4);
    } else {
      const b = BIOMES[biomeIndexAt(this.distance)];
      if (this.skyUniforms) {
        this.skyUniforms.top.value.setHex(b.skyTop);
        this.skyUniforms.mid.value.setHex(b.skyMid);
        this.skyUniforms.bot.value.setHex(b.skyBot);
      }
      this.scene.fog!.color.setHex(b.fog);
      this.sun.color.setHex(b.sun);
      this.sun.intensity = 2.85;
      this.renderer.toneMappingExposure = 1.12;
      if (this.hemi) {
        this.hemi.color.setHex(b.skyMid);
        this.hemi.groundColor.setHex(b.sea);
      }
      if (this.sunGlowMat) this.sunGlowMat.opacity = 1;
      if (this.starsMat) this.starsMat.opacity = 0;
      if (this.moon) (this.moon.material as THREE.SpriteMaterial).opacity = 0;
    }
  }

  private applyDayNight(dt: number, ballPos: THREE.Vector3): void {
    const s = this.dayNight.update(dt);
    const k = Math.min(1, dt * 6);
    if (this.skyUniforms) {
      this.skyUniforms.top.value.lerp(s.top, k);
      this.skyUniforms.mid.value.lerp(s.mid, k);
      this.skyUniforms.bot.value.lerp(s.bot, k);
    }
    this.scene.fog!.color.lerp(s.fog, k);
    this.sun.color.lerp(s.sunColor, k);
    this.sun.intensity += (s.sunIntensity - this.sun.intensity) * k;
    this.renderer.toneMappingExposure += ((1.12 + s.night * 0.25) - this.renderer.toneMappingExposure) * k;
    if (this.hemi) {
      this.hemi.color.lerp(s.hemiSky, k);
      this.hemi.groundColor.lerp(s.hemiGround, k);
    }
    (this.sea.material as THREE.MeshStandardMaterial).color.lerp(this.tmpColor.setHex(0xd2ebff), k);
    if (this.starsMat) this.starsMat.opacity = s.night * 0.95;
    if (this.moon) (this.moon.material as THREE.SpriteMaterial).opacity = s.night * 0.95;
    if (this.sunGlowMat) this.sunGlowMat.opacity = Math.max(0, 1 - s.night * 1.4);
    (this.assets.windowGlowMat() as THREE.MeshStandardMaterial).emissiveIntensity = 0.5 + s.night * 2.4;
    this.aurora.update(dt, ballPos, s.night);
    this.snowfall.update(dt, ballPos);
    this.santa.update(dt, this.elapsed, ballPos);
  }

  private buildChristmasEnvironment(): void {
    this.christmasEnv = new THREE.Group();
    const snow = this.assets.snowMat();
    const makeXmasIsland = (variant: number, R: number) => {
      const g = this.assets.buildIslandBase(R, variant !== 2, variant + 3, snow);
      const onTop = (obj: THREE.Object3D, x: number, z: number, y = 0.42) => { obj.position.set(x, y, z); g.add(obj); };
      if (variant === 1) {
        onTop(this.assets.buildCastle(), 0, 0.3);
        onTop(this.assets.buildDecoratedTree(0.8), R * 0.6, -R * 0.4);
      } else if (variant === 2) {
        onTop(this.assets.buildStoneArch(), 0, 0);
        onTop(this.assets.buildSnowman(0.9), R * 0.45, R * 0.35);
        onTop(this.assets.buildTree('pine', 0.85), -R * 0.55, -R * 0.3);
      } else if (variant === 3) {
        // Village cluster: cabins, decorated tree, lamp, gifts
        onTop(this.assets.buildCabin(), -R * 0.35, 0.2);
        const cabin2 = this.assets.buildCabin();
        cabin2.rotation.y = 0.7;
        onTop(cabin2, R * 0.4, -R * 0.3);
        onTop(this.assets.buildDecoratedTree(0.95), 0.1, R * 0.45);
        onTop(this.assets.buildProp('lamp'), -R * 0.5, R * 0.5);
        onTop(this.assets.buildSnowman(0.75), R * 0.55, R * 0.35);
      } else {
        onTop(this.assets.buildDecoratedTree(randN(0.85, 1.15)), randN(-0.6, 0.4), randN(-0.4, 0.4));
        onTop(this.assets.buildSnowman(randN(0.7, 1.0)), R * 0.5, R * 0.3);
        if (Math.random() < 0.6) onTop(this.assets.buildProp('crystal'), -R * 0.45, R * 0.45);
        if (Math.random() < 0.5) onTop(this.assets.buildGiftBox(0.55, 0x1e9e4f), R * 0.3, -R * 0.5);
      }
      g.rotation.y = randN(0, Math.PI * 2);
      return g;
    };

    for (let i = 0; i < 9; i++) {
      const isVillage = i === 0;
      const g = makeXmasIsland(isVillage ? 3 : i % 5, isVillage ? 7 : randN(3.4, 5.4));
      const side = i % 2 === 0 ? -1 : 1;
      const x = side * randN(17, 46);
      const y = randN(-3, 3);
      g.position.set(x, y, randN(-240, 20));
      this.christmasEnv.add(g);
      this.christmasIslands.push({ group: g, baseX: x, drift: 0, phase: randN(0, 6.28), baseY: y });
    }
    this.christmasEnv.visible = false;
    this.scene.add(this.christmasEnv);

    // Stars (opacity driven by day/night)
    {
      const N = 700;
      const posArr = new Float32Array(N * 3);
      for (let i = 0; i < N; i++) {
        const v = new THREE.Vector3(randN(-1, 1), randN(0.12, 1), randN(-1, 1)).normalize().multiplyScalar(285);
        posArr[i * 3] = v.x; posArr[i * 3 + 1] = v.y; posArr[i * 3 + 2] = v.z;
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
      this.starsMat = new THREE.PointsMaterial({ color: 0xffffff, size: 1.9, sizeAttenuation: false, transparent: true, opacity: 0, depthWrite: false, fog: false });
      this.stars = new THREE.Points(geo, this.starsMat);
      this.stars.frustumCulled = false;
      this.scene.add(this.stars);
    }
    // Moon sprite
    {
      const tex = this.ballCanvasTexture((ctx, w, h) => {
        const g = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
        g.addColorStop(0, 'rgba(240,248,255,0.95)');
        g.addColorStop(0.32, 'rgba(230,242,255,0.85)');
        g.addColorStop(0.4, 'rgba(200,225,255,0.35)');
        g.addColorStop(1, 'rgba(200,225,255,0)');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = '#f7fbff';
        ctx.beginPath(); ctx.arc(w / 2, h / 2, w * 0.16, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = 'rgba(180,205,235,0.5)';
        ctx.beginPath(); ctx.arc(w * 0.46, h * 0.46, w * 0.045, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.arc(w * 0.55, h * 0.56, w * 0.035, 0, Math.PI * 2); ctx.fill();
      });
      this.moon = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, opacity: 0, depthWrite: false, fog: false }));
      this.moon.scale.set(64, 64, 1);
      this.scene.add(this.moon);
    }
  }

  private buildEnvironment(): void {
    // Sculpted cumulus clouds: shared blob geometry + soft two-tone lit material.
    const cloudMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, emissive: 0xdcefff, emissiveIntensity: 0.32 });
    const cloudShadeMat = new THREE.MeshStandardMaterial({ color: 0xc9ddf5, roughness: 1, emissive: 0x9cc2e6, emissiveIntensity: 0.2 });
    const cloudGeo = this.assets.geo('cloud-puff', () => {
      const geo = new THREE.SphereGeometry(1, 18, 14);
      const pos = geo.getAttribute('position');
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
        const n = 1 + 0.1 * Math.sin(x * 3.2 + y * 2.1) * Math.cos(z * 3.6);
        // Flatten the underside slightly so clouds sit like cumulus, not balloons.
        const yy = y < 0 ? y * 0.62 : y * n;
        pos.setXYZ(i, x * n, yy, z * n);
      }
      geo.computeVertexNormals();
      return geo;
    });
    for (let i = 0; i < 28; i++) {
      const g = new THREE.Group();
      const n = 6 + Math.floor(Math.random() * 4);
      const sc = randN(0.85, 1.45);
      // Two overlapping rows: big sunlit crowns on top, softer shaded puffs underneath.
      for (let j = 0; j < n; j++) {
        const t = j / (n - 1);
        const arch = Math.sin(t * Math.PI);
        const puff = new THREE.Mesh(cloudGeo, cloudMat);
        puff.position.set((t - 0.5) * n * 1.5 + randN(-0.4, 0.4), 0.3 + arch * randN(0.9, 1.6), randN(-1.0, 1.0));
        puff.scale.set(randN(1.7, 2.9) * sc, randN(1.5, 2.2) * sc * (0.55 + arch * 0.6), randN(1.5, 2.2) * sc);
        g.add(puff);
      }
      for (let j = 0; j < 4; j++) {
        const shade = new THREE.Mesh(cloudGeo, cloudShadeMat);
        shade.position.set(randN(-n * 0.75, n * 0.75), randN(-0.55, 0.05), randN(-1.0, 1.0));
        shade.scale.set(randN(1.8, 2.8) * sc, randN(0.9, 1.3) * sc, randN(1.5, 2.1) * sc);
        g.add(shade);
      }
      const sideSign = Math.random() < 0.5 ? -1 : 1;
      const low = i % 3 === 0;
      const x = sideSign * randN(low ? 12 : 26, low ? 80 : 95);
      const y = low ? randN(-19, -10) : randN(5, 16);
      g.position.set(x, y, randN(-240, 30));
      g.scale.setScalar(low ? 1.25 : 1);
      this.scene.add(g);
      this.clouds.push({ group: g, baseX: x, drift: randN(0.5, 1.6), phase: randN(0, 6.28), baseY: y });
    }

    // --- Detailed floating islands (smooth geometry + canvas textures, no flat shading) ---
    const envTex = (kind: 'grass' | 'rock' | 'water' | 'leaf' | 'leafpink' | 'bark' | 'mountain' | 'cloud') => {
      const tex = this.ballCanvasTexture((ctx, w, h) => {
        if (kind === 'grass') {
          ctx.fillStyle = '#58b84e'; ctx.fillRect(0, 0, w, h);
          for (let i = 0; i < 900; i++) {
            ctx.strokeStyle = `rgba(${40 + Math.random() * 60},${140 + Math.random() * 80},60,0.5)`;
            const x = Math.random() * w, y = Math.random() * h;
            ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + (Math.random() - 0.5) * 4, y - 4 - Math.random() * 5); ctx.stroke();
          }
        } else if (kind === 'rock') {
          ctx.fillStyle = '#a98a6d'; ctx.fillRect(0, 0, w, h);
          for (let i = 0; i < 60; i++) {
            ctx.fillStyle = `rgba(${110 + Math.random() * 70},${85 + Math.random() * 55},${55 + Math.random() * 40},0.35)`;
            ctx.beginPath();
            ctx.ellipse(Math.random() * w, Math.random() * h, 12 + Math.random() * 42, 6 + Math.random() * 16, Math.random() * 3, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.strokeStyle = 'rgba(80,60,40,0.25)';
          for (let i = 0; i < 14; i++) {
            ctx.beginPath();
            const y = Math.random() * h;
            ctx.moveTo(0, y); ctx.bezierCurveTo(w * 0.3, y + 8, w * 0.6, y - 8, w, y + 4); ctx.stroke();
          }
        } else if (kind === 'leaf' || kind === 'leafpink') {
          const pink = kind === 'leafpink';
          ctx.fillStyle = pink ? '#e87fa8' : '#2e8f47'; ctx.fillRect(0, 0, w, h);
          const shades = pink ? ['#f7a8c9', '#f28bb4', '#ffd3e6', '#e05b96'] : ['#57c84e', '#1f7a3c', '#8fe08a', '#2f9e4f', '#7bd88a'];
          for (let i = 0; i < 650; i++) {
            ctx.fillStyle = shades[Math.floor(Math.random() * shades.length)];
            ctx.globalAlpha = 0.5 + Math.random() * 0.5;
            ctx.beginPath();
            ctx.ellipse(Math.random() * w, Math.random() * h, 3 + Math.random() * 7, 2 + Math.random() * 4, Math.random() * 3, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.globalAlpha = 1;
        } else if (kind === 'bark') {
          ctx.fillStyle = '#7a5230'; ctx.fillRect(0, 0, w, h);
          for (let i = 0; i < 90; i++) {
            ctx.strokeStyle = Math.random() < 0.5 ? 'rgba(52,32,14,0.55)' : 'rgba(170,120,70,0.5)';
            ctx.lineWidth = 1 + Math.random() * 3;
            const x = Math.random() * w;
            ctx.beginPath(); ctx.moveTo(x, 0);
            ctx.bezierCurveTo(x + 6, h * 0.33, x - 6, h * 0.66, x + 3, h);
            ctx.stroke();
          }
        } else if (kind === 'mountain') {
          // Layered alpine rock: snow-dusted crown, blue slate flanks, warm lit ridges.
          const g = ctx.createLinearGradient(0, 0, 0, h);
          g.addColorStop(0, '#ffffff'); g.addColorStop(0.22, '#e8f3ff'); g.addColorStop(0.42, '#9fb9d8');
          g.addColorStop(0.68, '#6d88ae'); g.addColorStop(1, '#4a6288');
          ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
          const rng = seededRng(131);
          // Angular rock faces (lighter sunlit side / darker shadow side).
          for (let i = 0; i < 46; i++) {
            const x = rng() * w, y = h * 0.28 + rng() * h * 0.7;
            const ww = 10 + rng() * 34, hh = 18 + rng() * 60;
            ctx.fillStyle = rng() < 0.5 ? `rgba(226,240,255,${0.1 + rng() * 0.16})` : `rgba(34,52,84,${0.1 + rng() * 0.2})`;
            ctx.beginPath();
            ctx.moveTo(x, y); ctx.lineTo(x + ww, y + hh * 0.35); ctx.lineTo(x + ww * 0.4, y + hh); ctx.closePath();
            ctx.fill();
          }
          for (let i = 0; i < 70; i++) {
            const x = rng() * w;
            ctx.strokeStyle = rng() < 0.35 ? `rgba(255,255,255,${0.2 + rng() * 0.3})` : `rgba(34,52,84,${0.16 + rng() * 0.24})`;
            ctx.lineWidth = 1 + rng() * 2.5;
            ctx.beginPath();
            ctx.moveTo(x, h * (0.12 + rng() * 0.24));
            ctx.lineTo(x + (rng() - 0.5) * 22, h * (0.5 + rng() * 0.5));
            ctx.stroke();
          }
          // Snow streaks hugging the upper gullies.
          for (let i = 0; i < 24; i++) {
            const x = rng() * w, y = h * (0.18 + rng() * 0.28);
            ctx.strokeStyle = 'rgba(255,255,255,0.7)';
            ctx.lineWidth = 2 + rng() * 4;
            ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + (rng() - 0.5) * 16, y + 16 + rng() * 34); ctx.stroke();
          }
        } else if (kind === 'cloud') {
          ctx.clearRect(0, 0, w, h);
          for (let i = 0; i < 26; i++) {
            const x = w * 0.5 + (Math.random() - 0.5) * w * 0.62;
            const y = h * 0.55 + (Math.random() - 0.5) * h * 0.3;
            const r = 14 + Math.random() * 34;
            const g = ctx.createRadialGradient(x, y, 0, x, y, r);
            g.addColorStop(0, 'rgba(255,255,255,0.75)');
            g.addColorStop(1, 'rgba(255,255,255,0)');
            ctx.fillStyle = g;
            ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
          }
        } else {
          ctx.clearRect(0, 0, w, h);
          for (let i = 0; i < 46; i++) {
            const x = Math.random() * w;
            ctx.strokeStyle = `rgba(210,240,255,${0.35 + Math.random() * 0.5})`;
            ctx.lineWidth = 2 + Math.random() * 5;
            ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x + (Math.random() - 0.5) * 8, h); ctx.stroke();
          }
          ctx.fillStyle = 'rgba(240,252,255,0.85)';
          ctx.fillRect(0, h - 14, w, 14);
        }
      });
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      return tex;
    };
    this.waterTex = envTex('water');
    const grassMat = new THREE.MeshStandardMaterial({ map: envTex('grass'), roughness: 0.9 });
    const rockMat = new THREE.MeshStandardMaterial({ map: envTex('rock'), roughness: 0.95 });
    const waterMat = new THREE.MeshBasicMaterial({ map: this.waterTex, transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false });
    const trunkMat = new THREE.MeshStandardMaterial({ map: envTex('bark'), roughness: 0.95 });
    const leafTexMat = new THREE.MeshStandardMaterial({ map: envTex('leaf'), roughness: 0.85 });
    const leafTexMatB = new THREE.MeshStandardMaterial({ map: envTex('leaf'), color: 0xcfffc4, roughness: 0.85 });
    const cherryMat = new THREE.MeshStandardMaterial({ map: envTex('leafpink'), roughness: 0.85 });
    const stoneMat = new THREE.MeshStandardMaterial({ color: 0xd6dce8, roughness: 0.7 });
    const roofMat = new THREE.MeshStandardMaterial({ color: 0x8a6fd6, roughness: 0.6 });

        const makeTree = (parent: THREE.Group, x: number, z: number, s: number, variant: 'oak' | 'cherry' | 'autumn' | 'pine' = 'oak') => {
      const t = this.assets.buildTree(variant, s);
      t.position.set(x, 0.42, z);
      parent.add(t);
    };

    const makeIsland = (variant: number) => {
      const R = randN(3.4, 5.4);
      const g = this.assets.buildIslandBase(R, variant !== 2, variant + 2);
      const onTop = (obj: THREE.Object3D, x: number, z: number, y = 0.42) => { obj.position.set(x, y, z); g.add(obj); };
      if (variant === 1) {
        onTop(this.assets.buildCastle(), 0, 0.3);
        makeTree(g, R * 0.62, -R * 0.42, 0.85, 'oak');
      } else if (variant === 2) {
        onTop(this.assets.buildStoneArch(), 0, 0);
        makeTree(g, -R * 0.62, R * 0.3, 0.9, 'oak');
        makeTree(g, R * 0.6, -R * 0.35, 0.7, 'pine');
      } else if (variant === 3) {
        onTop(this.assets.buildTree('cherry', 1.05), R * 0.4, R * 0.25);
        onTop(this.assets.buildTree('oak', 0.8), -R * 0.5, -R * 0.3);
        onTop(this.assets.buildProp('lamp'), -R * 0.45, R * 0.45);
        onTop(this.assets.buildProp('fence'), R * 0.3, -R * 0.55);
      } else {
        makeTree(g, randN(-1, 1), randN(-0.5, 0.5), randN(1.0, 1.4), Math.random() < 0.3 ? 'autumn' : 'oak');
        makeTree(g, randN(-R * 0.6, R * 0.6), randN(-R * 0.5, R * 0.5), randN(0.6, 0.95), 'pine');
        const propKinds = ['crystal', 'crates', 'lamp', 'fence'] as const;
        onTop(this.assets.buildProp(propKinds[Math.floor(Math.random() * propKinds.length)]), R * 0.45, R * 0.4);
      }
      g.rotation.y = randN(0, Math.PI * 2);
      return g;
    };

    for (let i = 0; i < 10; i++) {
      const g = makeIsland(i % 4);
      const side = i % 2 === 0 ? -1 : 1;
      const x = side * randN(17, 46);
      const y = randN(-4, 2.5);
      g.position.set(x, y, randN(-240, 20));
      this.scene.add(g);
      this.islands.push({ group: g, baseX: x, drift: 0, phase: randN(0, 6.28), baseY: y });
    }

    // Rocky snow-capped mountains: displaced cones with jagged alpine ridges + foothills.
    const snowMat = new THREE.MeshStandardMaterial({ color: 0xf6fbff, roughness: 0.85 });
    const rockMatMtn = new THREE.MeshStandardMaterial({ map: envTex('mountain'), roughness: 0.95 });
    const rockMatFar = new THREE.MeshStandardMaterial({ map: envTex('mountain'), color: 0xc7d8ee, roughness: 0.95 });
    const displaceCone = (geo: THREE.ConeGeometry, seed: number, amp = 1) => {
      const pos = geo.getAttribute('position');
      for (let vi = 0; vi < pos.count; vi++) {
        const x = pos.getX(vi), y = pos.getY(vi), z = pos.getZ(vi);
        const ang = Math.atan2(z, x);
        const f = 1 + (0.2 * Math.sin(ang * 3 + y * 0.32 + seed) + 0.12 * Math.sin(ang * 7 - y * 0.45 + seed * 2) + 0.06 * Math.sin(ang * 13 + seed)) * amp;
        pos.setX(vi, x * f);
        pos.setZ(vi, z * f);
        // Slightly sharpen the summit so peaks look chiselled, not rounded cones.
        const hy = (y + geo.parameters.height / 2) / geo.parameters.height;
        pos.setY(vi, y + Math.pow(hy, 3) * amp * geo.parameters.height * 0.06);
      }
      geo.computeVertexNormals();
      return geo;
    };
    for (let i = 0; i < 7; i++) {
      const g = new THREE.Group();
      const h = randN(28, 46);
      const r = randN(13, 22);
      const peakGeo = displaceCone(new THREE.ConeGeometry(r, h, 44, 8), i * 1.7);
      const peak = new THREE.Mesh(peakGeo, i % 2 ? rockMatMtn : rockMatFar);
      peak.position.y = h / 2;
      // Jagged snow crown wrapping the upper third.
      const snowGeo = displaceCone(new THREE.ConeGeometry(r * 0.47, h * 0.36, 44, 4), i * 1.7 + 0.5, 1.15);
      const snow = new THREE.Mesh(snowGeo, snowMat);
      snow.position.y = h - h * 0.18;
      // Shoulder ridge gives each mountain a less symmetric silhouette.
      const shH = h * randN(0.42, 0.58), shR = r * randN(0.55, 0.72);
      const shoulder = new THREE.Mesh(displaceCone(new THREE.ConeGeometry(shR, shH, 36, 5), i * 2.3 + 4), rockMatMtn);
      shoulder.position.set(randN(-r * 0.7, r * 0.7), shH / 2, randN(-r * 0.5, r * 0.5));
      const shoulderSnow = new THREE.Mesh(displaceCone(new THREE.ConeGeometry(shR * 0.42, shH * 0.32, 32, 3), i * 2.3 + 4.4), snowMat);
      shoulderSnow.position.set(shoulder.position.x, shH - shH * 0.14, shoulder.position.z);
      g.add(peak, snow, shoulder, shoulderSnow);
      const side = i % 2 === 0 ? -1 : 1;
      const x = side * randN(75, 125);
      g.position.set(x, -24, randN(-260, 20));
      this.scene.add(g);
      this.mountains.push({ group: g, baseX: x, drift: 0, phase: 0, baseY: -24 });
    }

    // Hot-air balloons: panelled envelopes with gold trim, burner glow and woven baskets.
    const balloonPalettes: Array<[string, string]> = [['#e8402e', '#fff8ef'], ['#ff9500', '#fff3d6'], ['#14b8a6', '#ffffff'], ['#f472b6', '#ffffff'], ['#1685f9', '#ffd84d']];
    const goldMat = new THREE.MeshStandardMaterial({ color: 0xffc928, roughness: 0.35, metalness: 0.4 });
    balloonPalettes.forEach(([c1, c2], bi) => {
      const tex = this.ballCanvasTexture((ctx, w, h) => {
        const panels = 8, pw = w / panels;
        for (let p = 0; p < panels; p++) {
          ctx.fillStyle = p % 2 ? c2 : c1;
          ctx.fillRect(p * pw, 0, pw + 1, h);
          // Curved seam shading makes each gore read as a stitched fabric panel.
          const g = ctx.createLinearGradient(p * pw, 0, (p + 1) * pw, 0);
          g.addColorStop(0, 'rgba(0,0,0,0.16)');
          g.addColorStop(0.45, 'rgba(255,255,255,0.22)');
          g.addColorStop(0.55, 'rgba(255,255,255,0.14)');
          g.addColorStop(1, 'rgba(0,0,0,0.18)');
          ctx.fillStyle = g; ctx.fillRect(p * pw, 0, pw, h);
        }
        // Gold crown + skirt bands.
        ctx.fillStyle = 'rgba(255,201,40,0.92)';
        ctx.fillRect(0, h * 0.16, w, h * 0.035);
        ctx.fillRect(0, h * 0.82, w, h * 0.035);
        const shade = ctx.createLinearGradient(0, 0, 0, h);
        shade.addColorStop(0, 'rgba(255,255,255,0.25)');
        shade.addColorStop(0.5, 'rgba(255,255,255,0)');
        shade.addColorStop(1, 'rgba(0,0,0,0.28)');
        ctx.fillStyle = shade; ctx.fillRect(0, 0, w, h);
      });
      const g = new THREE.Group();
      const r = randN(1.7, 2.7);
      const env = new THREE.Mesh(new THREE.SphereGeometry(r, 28, 20), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.5 }));
      env.scale.y = 1.16;
      env.castShadow = true;
      const band = new THREE.Mesh(new THREE.TorusGeometry(r * 0.4, r * 0.065, 10, 24), goldMat);
      band.rotation.x = Math.PI / 2;
      band.position.y = -r * 1.0;
      const basket = new THREE.Mesh(new RoundedBoxGeometry(r * 0.42, r * 0.34, r * 0.42, 2, r * 0.07), trunkMat);
      basket.position.y = -r * 1.46;
      const basketRim = new THREE.Mesh(new RoundedBoxGeometry(r * 0.48, r * 0.08, r * 0.48, 2, r * 0.03), goldMat);
      basketRim.position.y = -r * 1.3;
      const burner = new THREE.Mesh(new THREE.SphereGeometry(r * 0.1, 10, 8), new THREE.MeshStandardMaterial({ color: 0xfff0b0, emissive: 0xffb02e, emissiveIntensity: 2.0, roughness: 0.4 }));
      burner.position.y = -r * 1.12;
      g.add(env, band, basket, basketRim, burner);
      for (const [rx, rz] of [[-0.3, -0.3], [0.3, -0.3], [-0.3, 0.3], [0.3, 0.3]] as const) {
        const rope = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, r * 0.5, 6), trunkMat);
        rope.position.set(rx * r * 0.42, -r * 1.14, rz * r * 0.42);
        g.add(rope);
      }
      const side = bi % 2 === 0 ? -1 : 1;
      const x = side * randN(20, 55);
      const y = randN(9, 22);
      g.position.set(x, y, randN(-240, 0));
      this.scene.add(g);
      this.balloons.push({ group: g, baseX: x, drift: randN(0.4, 1.1) * side, phase: randN(0, 6.28), baseY: y });
    });

    // One friendly sky-balloon blimp with livery, fins, gondola and spinning prop.
    {
      const g = new THREE.Group();
      const bodyTex = this.ballCanvasTexture((ctx, w, h) => {
        const base = ctx.createLinearGradient(0, 0, 0, h);
        base.addColorStop(0, '#f8fcff'); base.addColorStop(0.5, '#ffffff'); base.addColorStop(1, '#cfe2f5');
        ctx.fillStyle = base; ctx.fillRect(0, 0, w, h);
        // Blue racing stripe around the equator + thin gold companion.
        ctx.fillStyle = '#1685f9'; ctx.fillRect(0, h * 0.36, w, h * 0.14);
        ctx.fillStyle = '#ffc928'; ctx.fillRect(0, h * 0.52, w, h * 0.04);
        ctx.fillStyle = '#1685f9'; ctx.fillRect(0, h * 0.74, w, h * 0.06);
        // Rivet dots along the stripe.
        ctx.fillStyle = 'rgba(255,255,255,0.55)';
        for (let x = 8; x < w; x += 32) { ctx.beginPath(); ctx.arc(x, h * 0.43, 2, 0, Math.PI * 2); ctx.fill(); }
        // Livery roundel on both flanks.
        for (const cx of [w * 0.5, w * 0.25]) {
          ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.arc(cx, h * 0.2, 20, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = '#1685f9'; ctx.beginPath(); ctx.arc(cx, h * 0.2, 14, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = '#ffc928'; ctx.beginPath(); ctx.arc(cx, h * 0.2, 5, 0, Math.PI * 2); ctx.fill();
        }
      });
      const bodyGeo = this.assets.geo('blimp-body', () => {
        const geo = new THREE.SphereGeometry(1, 32, 22);
        const pos = geo.getAttribute('position');
        for (let i = 0; i < pos.count; i++) {
          const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
          // Taper the tail into a classic airship teardrop.
          const taper = x < 0 ? 1 - Math.pow(-x, 1.6) * 0.45 : 1;
          pos.setXYZ(i, x, y * taper, z * taper);
        }
        geo.computeVertexNormals();
        return geo;
      });
      const body = new THREE.Mesh(bodyGeo, new THREE.MeshStandardMaterial({ map: bodyTex, roughness: 0.42 }));
      body.scale.set(3.5, 1.02, 1.02);
      body.castShadow = true;
      const finMat = new THREE.MeshStandardMaterial({ color: 0x1479e8, roughness: 0.5 });
      const finGold = goldMat;
      const finV = new THREE.Mesh(new THREE.BoxGeometry(1.15, 1.15, 0.09), finMat);
      finV.position.set(-3.15, 0.5, 0); finV.rotation.z = 0.28;
      const finH = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.09, 1.25), finMat);
      finH.position.set(-3.2, 0, 0);
      const finTip = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.5, 0.11), finGold);
      finTip.position.set(-3.68, 0.66, 0); finTip.rotation.z = 0.28;
      // Gondola with lit window strip.
      const gondola = new THREE.Mesh(new RoundedBoxGeometry(1.9, 0.62, 0.86, 3, 0.2), new THREE.MeshStandardMaterial({ color: 0x1b4f91, roughness: 0.42, metalness: 0.2 }));
      gondola.position.set(0.35, -1.16, 0); gondola.castShadow = true;
      const windowStrip = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.16, 0.9), new THREE.MeshStandardMaterial({ color: 0xffe9a8, emissive: 0xffc24d, emissiveIntensity: 1.1, roughness: 0.3 }));
      windowStrip.position.set(0.35, -1.06, 0);
      const strutGeo = this.assets.geo('blimp-strut', () => new THREE.CylinderGeometry(0.03, 0.03, 0.5, 6));
      for (const sx of [-0.55, 1.25]) {
        const strut = new THREE.Mesh(strutGeo, finMat);
        strut.position.set(sx, -0.86, 0.28); strut.rotation.x = 0.35;
        const strut2 = strut.clone(); strut2.position.z = -0.28; strut2.rotation.x = -0.35;
        g.add(strut, strut2);
      }
      g.add(body, finV, finH, finTip, gondola, windowStrip);
      g.position.set(-40, 17, -130);
      this.blimp = g;
      this.scene.add(g);
    }
  }

  private updateEnvironment(dt: number, ballPos: THREE.Vector3): void {
    this.skyDome.position.set(ballPos.x, 0, ballPos.z);
    this.sea.position.set(Math.round(ballPos.x / 20) * 20, -26, Math.round(ballPos.z / 20) * 20);
    if (this.stars) this.stars.position.set(ballPos.x, 0, ballPos.z);
    if (this.moon) this.moon.position.set(ballPos.x - 125, 88, ballPos.z - 235);
    for (const c of this.clouds) {
      c.group.position.x += c.drift * dt;
      if (c.group.position.x > c.baseX + 35) c.group.position.x = c.baseX - 35;
      if (c.group.position.z > ballPos.z + 38) c.group.position.z -= 260;
      else if (c.group.position.z < ballPos.z - 230) c.group.position.z += 260;
    }
    for (const list of [this.islands, this.christmasIslands, this.mountains]) {
      for (const d of list) {
        if (d.group.position.z > ballPos.z + 45) {
          d.group.position.z -= 285;
          d.group.position.x = Math.sign(d.baseX || 1) * (list === this.mountains ? randN(78, 118) : randN(16, 46));
          d.baseX = d.group.position.x;
          if (list === this.christmasIslands) d.group.rotation.y = randN(0, Math.PI * 2);
        }
      }
    }
    // Living details: waterfall flow, windmill blades, bobbing balloons, cruising blimp.
    if (this.waterTex) this.waterTex.offset.y -= dt * 1.1;
    for (const w of this.windmills) w.rotation.z += dt * 0.9;
    for (const b of this.balloons) {
      b.group.position.y = b.baseY + Math.sin(this.elapsed * 0.45 + b.phase) * 1.3;
      b.group.position.x += b.drift * dt;
      if (b.group.position.x > 95) b.group.position.x = -95;
      if (b.group.position.x < -95) b.group.position.x = 95;
      if (b.group.position.z > ballPos.z + 38) b.group.position.z -= 280;
      else if (b.group.position.z < ballPos.z - 250) b.group.position.z += 280;
    }
    if (this.blimp) {
      this.blimp.position.x += dt * 2.4;
      if (this.blimp.position.x > 100) this.blimp.position.x = -100;
      this.blimp.position.y = 17 + Math.sin(this.elapsed * 0.3) * 1.2;
      if (this.blimp.position.z > ballPos.z + 45) this.blimp.position.z -= 300;
      else if (this.blimp.position.z < ballPos.z - 260) this.blimp.position.z += 300;
    }
    if (this.worldMode === 'christmas') {
      this.applyDayNight(dt, ballPos);
      return;
    }
    // Biome ambience: sky, fog, cloud-sea and sunlight ease into the current biome.
    const bi = biomeIndexAt(this.distance);
    if (bi !== this.currentBiome) {
      this.currentBiome = bi;
      if (this.phase === 'PLAYING' && this.distance > 60) {
        this.bonusPoints += 200;
        this.ui.banner(BIOMES[bi].name, BIOMES[bi].tagline);
        this.popupAt(ballPos, '+200', 'star');
        this.audio.checkpoint();
        this.particles.burst(ballPos, BIOMES[bi].trim, 26, 4, 0.8, 3);
      }
    }
    const b = BIOMES[bi];
    const k = 1 - Math.exp(-dt * 0.8);
    this.scene.fog!.color.lerp(this.tmpColor.setHex(b.fog), k);
    this.sun.color.lerp(this.tmpColor.setHex(b.sun), k);
    (this.sea.material as THREE.MeshStandardMaterial).color.lerp(this.tmpColor.setHex(b.sea), k);
    if (this.hemi) {
      this.hemi.color.lerp(this.tmpColor.setHex(b.skyMid), k);
      this.hemi.groundColor.lerp(this.tmpColor.setHex(b.sea), k);
    }
    if (this.skyUniforms) {
      this.skyUniforms.top.value.lerp(this.tmpColor.setHex(b.skyTop), k);
      this.skyUniforms.mid.value.lerp(this.tmpColor.setHex(b.skyMid), k);
      this.skyUniforms.bot.value.lerp(this.tmpColor.setHex(b.skyBot), k);
    }
  }

  private ballCanvasTexture(paint: (ctx: CanvasRenderingContext2D, w: number, h: number) => void): THREE.CanvasTexture {
    const c = document.createElement('canvas');
    c.width = 512; c.height = 256;
    paint(c.getContext('2d')!, 512, 256);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.anisotropy = 8;
    return tex;
  }

  private swirlTexture(base: string, band: string): THREE.CanvasTexture {
    return this.ballCanvasTexture((ctx, w, h) => {
      const g = ctx.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, base); g.addColorStop(1, base);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = band;
      for (const y of [0.44, 0.58]) {
        ctx.beginPath();
        ctx.ellipse(w / 2, h * y, w * 0.62, h * 0.055, -0.35, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = 'rgba(255,255,255,0.16)';
      ctx.beginPath();
      ctx.ellipse(w * 0.3, h * 0.28, w * 0.16, h * 0.06, -0.4, 0, Math.PI * 2);
      ctx.fill();
    });
  }

  private skinMaterial(def: SkinDef): THREE.Material {
    const cached = this.skinMaterials.get(def.id);
    if (cached) return cached;
    const physical = (opts: THREE.MeshPhysicalMaterialParameters) =>
      new THREE.MeshPhysicalMaterial({ clearcoat: 1, clearcoatRoughness: 0.12, envMapIntensity: 1.15, ...opts });
    let mat: THREE.Material;
    switch (def.id) {
      case 'soccer': {
        const tex = this.ballCanvasTexture((ctx, w, h) => {
          ctx.fillStyle = '#f4f6f8'; ctx.fillRect(0, 0, w, h);
          ctx.fillStyle = '#18202c';
          const penta = (cx: number, cy: number, r: number) => {
            ctx.beginPath();
            for (let i = 0; i < 5; i++) {
              const a = (i / 5) * Math.PI * 2 - Math.PI / 2;
              const x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r;
              if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
            }
            ctx.closePath(); ctx.fill();
          };
          for (let row = 0; row < 4; row++) for (let col = 0; col < 8; col++) {
            penta(col * 64 + (row % 2 ? 32 : 0), row * 64 + 16, 24);
          }
        });
        mat = physical({ map: tex, roughness: 0.35 });
        break;
      }
      case 'galaxy': {
        const tex = this.ballCanvasTexture((ctx, w, h) => {
          const g = ctx.createLinearGradient(0, 0, w, h);
          g.addColorStop(0, '#160b3d'); g.addColorStop(0.55, '#3b1470'); g.addColorStop(1, '#7a2fd0');
          ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
          for (let i = 0; i < 26; i++) {
            ctx.fillStyle = `rgba(${140 + Math.random() * 80},${120 + Math.random() * 80},255,${0.12 + Math.random() * 0.2})`;
            ctx.beginPath();
            ctx.ellipse(Math.random() * w, Math.random() * h, 20 + Math.random() * 55, 8 + Math.random() * 22, Math.random(), 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.fillStyle = '#ffffff';
          for (let i = 0; i < 220; i++) ctx.fillRect(Math.random() * w, Math.random() * h, 2, 2);
        });
        mat = physical({ map: tex, emissiveMap: tex, emissive: 0x8a7dff, emissiveIntensity: 0.45, roughness: 0.2 });
        break;
      }
      case 'lava': {
        const tex = this.ballCanvasTexture((ctx, w, h) => {
          ctx.fillStyle = '#2b0d08'; ctx.fillRect(0, 0, w, h);
          ctx.strokeStyle = '#ff7a1e';
          ctx.lineWidth = 5;
          for (let i = 0; i < 22; i++) {
            ctx.beginPath();
            let x = Math.random() * w, y = Math.random() * h;
            ctx.moveTo(x, y);
            for (let s = 0; s < 5; s++) { x += (Math.random() - 0.5) * 110; y += (Math.random() - 0.5) * 60; ctx.lineTo(x, y); }
            ctx.stroke();
          }
          ctx.fillStyle = 'rgba(255,122,30,0.35)';
          for (let i = 0; i < 14; i++) { ctx.beginPath(); ctx.arc(Math.random() * w, Math.random() * h, 8 + Math.random() * 22, 0, Math.PI * 2); ctx.fill(); }
        });
        mat = physical({ map: tex, emissiveMap: tex, emissive: 0xff6a00, emissiveIntensity: 1.0, roughness: 0.5 });
        break;
      }
      case 'rainbow': {
        const tex = this.ballCanvasTexture((ctx, w, h) => {
          const cols = ['#ff3b30', '#ff9500', '#ffd60a', '#32d74b', '#0a84ff', '#bf5af2'];
          cols.forEach((col, i) => { ctx.fillStyle = col; ctx.fillRect(0, (h / cols.length) * i, w, h / cols.length + 1); });
          ctx.fillStyle = 'rgba(255,255,255,0.85)';
          ctx.fillRect(0, h * 0.46, w, h * 0.08);
        });
        mat = physical({ map: tex, roughness: 0.28 });
        break;
      }
      case 'christmas': {
        const tex = this.ballCanvasTexture((ctx, w, h) => {
          ctx.fillStyle = '#fdf6ee'; ctx.fillRect(0, 0, w, h);
          // Red ribbon band with white snowflakes
          ctx.fillStyle = '#d9232e';
          ctx.fillRect(0, h * 0.4, w, h * 0.22);
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 4;
          ctx.lineCap = 'round';
          const flake = (fx: number, fy: number, r: number) => {
            for (let a = 0; a < 6; a++) {
              const ang = (a / 6) * Math.PI * 2;
              ctx.beginPath();
              ctx.moveTo(fx, fy);
              ctx.lineTo(fx + Math.cos(ang) * r, fy + Math.sin(ang) * r);
              ctx.stroke();
            }
          };
          for (let i = 0; i < 6; i++) flake(48 + i * 86, h * 0.51, 15);
          // Green + gold bauble dots
          for (let i = 0; i < 22; i++) {
            ctx.fillStyle = i % 2 ? '#1e9e4f' : '#ffc928';
            ctx.beginPath();
            ctx.arc(Math.random() * w, Math.random() * h, 5 + Math.random() * 4, 0, Math.PI * 2);
            ctx.fill();
          }
          // Small red snowflakes on white zones
          ctx.strokeStyle = '#e8303c';
          ctx.lineWidth = 3;
          for (let i = 0; i < 10; i++) flake(Math.random() * w, Math.random() * h * 0.3 + h * 0.05, 11);
        });
        mat = physical({ map: tex, roughness: 0.3, envMapIntensity: 1.3 });
        break;
      }
      case 'classic': {
        const tex = this.ballCanvasTexture((ctx, w, h) => {
          const g = ctx.createLinearGradient(0, 0, 0, h);
          g.addColorStop(0, '#37a5ff'); g.addColorStop(0.55, '#1273e6'); g.addColorStop(1, '#0d47a1');
          ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
          // One bold white diagonal sash + thin cyan companion stripe (reference ball).
          ctx.save();
          ctx.translate(w / 2, h * 0.52);
          ctx.rotate(-0.42);
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(-w * 0.75, -h * 0.085, w * 1.5, h * 0.17);
          ctx.fillStyle = '#7ce7ff';
          ctx.fillRect(-w * 0.75, h * 0.115, w * 1.5, h * 0.045);
          ctx.restore();
          ctx.fillStyle = 'rgba(255,255,255,0.35)';
          ctx.beginPath();
          ctx.ellipse(w * 0.32, h * 0.24, w * 0.13, h * 0.07, -0.5, 0, Math.PI * 2);
          ctx.fill();
        });
        mat = physical({ map: tex, roughness: 0.14, envMapIntensity: 1.4 });
        break;
      }
      case 'crimson':
        mat = physical({ map: this.swirlTexture('#c21430', '#ffd3dc'), roughness: 0.18 });
        break;
      case 'neon':
        mat = physical({ map: this.swirlTexture('#0fce62', '#d6ffe2'), emissive: 0x17c964, emissiveIntensity: 0.55, roughness: 0.25 });
        break;
      case 'crystal':
        mat = physical({ color: def.color, transparent: true, opacity: 0.5, roughness: 0.06, metalness: 0.1, envMapIntensity: 2.2, clearcoat: 1 });
        break;
      case 'gold':
      case 'silver':
        mat = physical({ color: def.color, metalness: 1, roughness: def.roughness ?? 0.25, envMapIntensity: 1.6 });
        break;
      default:
        mat = physical({ color: def.color, emissive: def.emissive ?? 0x000000, emissiveIntensity: def.emissive ? 0.7 : 0, metalness: def.metalness ?? 0.05, roughness: def.roughness ?? 0.3 });
    }
    this.skinMaterials.set(def.id, mat);
    return mat;
  }

  private applySkin(id: string): void {
    const def = SKINS.find((s) => s.id === id) ?? SKINS[0];
    this.ballMesh.material = this.skinMaterial(def);
  }

  private applyGraphics(quality: GraphicsQuality): void {
    const dpr = window.devicePixelRatio || 1;
    if (this.snowfall) this.snowfall.setCount(quality);
    if (this.aurora) this.aurora.setQuality(quality);
    // AA: High = MSAA 4x RT + SMAA pass; Medium = MSAA RT only; Low = direct render (canvas MSAA).
    this.useComposer = quality !== 'low';
    if (this.smaapass) this.smaapass.enabled = quality === 'high';
    if (quality === 'low') {
      this.renderer.setPixelRatio(1);
      this.renderer.shadowMap.enabled = false;
      this.sun.castShadow = false;
    } else {
      this.renderer.shadowMap.enabled = true;
      this.sun.castShadow = true;
      this.renderer.setPixelRatio(Math.min(dpr, quality === 'medium' ? 1.5 : 2));
      const s = quality === 'medium' ? 1024 : 2048;
      this.sun.shadow.mapSize.set(s, s);
      if (this.sun.shadow.map) { this.sun.shadow.map.dispose(); this.sun.shadow.map = null; }
    }
    this.scene.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        mats.forEach((m) => { m.needsUpdate = true; });
      }
    });
    this.resize();
  }

  private vibrate(pattern: number | number[]): void {
    if (!this.progress.data.settings.vibration) return;
    try { navigator.vibrate?.(pattern); } catch { /* unsupported */ }
  }

  private previewSkin(id: string): void {
    this.applySkin(id);
  }

  private openShop(from: GamePhase): void {
    this.shopReturn = from;
    if (from === 'PLAYING') {
      this.audio.stopMusic();
      this.audio.setRolling(0);
    }
    this.phase = 'BALL_SHOP';
    this.previewSkin(this.ui.selectedSkinId || this.progress.data.skin);
    this.ui.renderSkins(this.progress.data);
    this.ui.setSwitcherVisible('BALL_SHOP');
    this.audio.click();
  }

  private closeShop(): void {
    this.applySkin(this.progress.data.skin);
    if (this.shopReturn === 'PLAYING') {
      this.phase = 'PLAYING';
      this.ui.setSwitcherVisible('PLAYING');
      this.audio.init();
      this.audio.startMusic();
      this.audio.click();
      this.clock.getDelta();
    } else {
      this.phase = 'MAIN_MENU';
      this.ui.updateMenuStats(this.progress.data, this.mode);
      this.ui.setSwitcherVisible('MAIN_MENU');
      this.audio.click();
    }
  }

  private openSettings(from: GamePhase): void {
    this.settingsReturn = from;
    this.phase = 'SETTINGS';
    this.ui.refreshToggles(this.progress.data);
    this.ui.setSwitcherVisible('SETTINGS');
    this.audio.click();
  }

  private closeSettings(): void {
    this.phase = this.settingsReturn;
    this.ui.setSwitcherVisible(this.settingsReturn);
    this.audio.click();
    if (this.settingsReturn === 'PLAYING') {
      this.audio.init();
      this.audio.startMusic();
      this.clock.getDelta();
    }
  }

  private startLevel(levelIndex: number): void {
    if (!this.progress.levelUnlocked(levelIndex)) {
      this.ui.banner('Level locked', 'Complete the previous level first.');
      return;
    }
    this.levelIndex = levelIndex;
    this.levelTarget = LEVELS[levelIndex];
    this.startGame('classic', true);
  }

  private wireUI(): void {
    const ui = this.ui;
    ui.onPlay = (mode) => this.startGame(mode);
    ui.onPause = () => this.pauseGame();
    ui.onResume = () => this.resumeGame();
    ui.onRestart = () => this.startGame(this.mode, this.levelIndex >= 0);
    ui.onMenu = () => this.toMenu();
    ui.onToggleSound = () => {
      this.audio.init();
      this.progress.data.sound = !this.progress.data.sound;
      this.audio.setSound(this.progress.data.sound);
      this.progress.save();
      ui.refreshToggles(this.progress.data);
    };
    ui.onToggleMusic = () => {
      this.audio.init();
      this.progress.data.music = !this.progress.data.music;
      this.audio.setMusic(this.progress.data.music);
      this.progress.save();
      ui.refreshToggles(this.progress.data);
    };
    ui.onResetProgress = () => {
      this.progress.resetProgress();
      this.applySkin(this.progress.data.skin);
      ui.refreshToggles(this.progress.data);
      ui.updateMenuStats(this.progress.data, this.mode);
      ui.renderSkins(this.progress.data);
      this.audio.setSound(this.progress.data.sound);
      this.audio.setMusic(this.progress.data.music);
      ui.banner('Progress reset', 'Fresh start — good luck!');
    };
    ui.onSkinAction = (id) => {
      this.audio.init(); this.audio.click();
      const def = SKINS.find((s) => s.id === id);
      const owned = this.progress.data.unlocked.includes(id);
      if (!owned) {
        if (this.progress.buySkin(id)) {
          this.audio.star();
          this.vibrate([30, 40, 30]);
          ui.banner('Skin unlocked!', def?.name ?? '');
        } else {
          ui.banner(`Not enough ${def?.currency ?? 'gems'}`, 'Collect more in your runs.');
          return;
        }
      } else {
        this.progress.equipSkin(id);
      }
      this.applySkin(this.progress.data.skin);
      ui.renderSkins(this.progress.data);
      ui.updateMenuStats(this.progress.data, this.mode);
    };
    ui.onSkinPreview = (id) => this.previewSkin(id);
    ui.onOpenShop = () => this.openShop(this.phase === 'PLAYING' ? 'PLAYING' : 'MAIN_MENU');
    ui.onCloseShop = () => this.closeShop();
    ui.onOpenSettings = () => this.openSettings(this.phase === 'PAUSED' ? 'PAUSED' : 'MAIN_MENU');
    ui.onCloseSettings = () => this.closeSettings();
    ui.onLevelSelect = (index) => this.startLevel(index);
    ui.onWorldSelect = (world) => {
      this.audio.init();
      this.audio.click();
      this.applyWorld(world);
      this.resetCourse();
      this.phase = 'MAIN_MENU';
      this.ui.setSwitcherVisible('MAIN_MENU');
      this.ui.updateMenuStats(this.progress.data, this.mode);
    };
    ui.onQuality = (q) => {
      this.progress.data.settings.quality = q;
      this.progress.save();
      this.applyGraphics(q);
      ui.refreshToggles(this.progress.data);
    };
    ui.onCameraSens = (v) => {
      this.progress.data.settings.cameraSens = v;
      this.cameraCtl.sensitivity = v;
      this.progress.save();
    };
    ui.onControlSens = (v) => {
      this.progress.data.settings.controlSens = v;
      this.controlSens = v;
      this.progress.save();
    };
    ui.onVibration = () => {
      this.progress.data.settings.vibration = !this.progress.data.settings.vibration;
      this.progress.save();
      ui.refreshToggles(this.progress.data);
      if (this.progress.data.settings.vibration) this.vibrate(40);
    };
    ui.onFullscreen = () => {
      const on = !document.fullscreenElement;
      try {
        if (on) void document.documentElement.requestFullscreen?.();
        else void document.exitFullscreen?.();
      } catch { /* unsupported */ }
      window.setTimeout(() => ui.refreshToggles(this.progress.data), 350);
    };
    // Drag to spin the preview ball in the shop.
    let shopLastX = 0;
    let shopDragId: number | null = null;
    this.container.addEventListener('pointerdown', (e) => {
      if (this.phase !== 'BALL_SHOP') return;
      shopDragId = e.pointerId;
      shopLastX = e.clientX;
    });
    this.container.addEventListener('pointermove', (e) => {
      if (this.phase !== 'BALL_SHOP' || e.pointerId !== shopDragId) return;
      this.shopSpin += (e.clientX - shopLastX) * 0.02;
      shopLastX = e.clientX;
    });
    const shopEnd = (e: PointerEvent) => { if (e.pointerId === shopDragId) shopDragId = null; };
    this.container.addEventListener('pointerup', shopEnd);
    this.container.addEventListener('pointercancel', shopEnd);
    this.input.onPauseKey = () => {
      if (this.phase === 'PLAYING') this.pauseGame();
      else if (this.phase === 'PAUSED') this.resumeGame();
    };
    this.input.onFirstTouch = () => this.container.classList.add('touch');
  }

  private onVisibility = (): void => {
    if (document.hidden && this.phase === 'PLAYING') this.pauseGame();
  };

  private resize = (): void => {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    if (this.composer) {
      this.composer.setPixelRatio(this.renderer.getPixelRatio());
      this.composer.setSize(w, h);
    }
  };

  // ---- game flow ----

  private resetCourse(): void {
    this.course.reset();
    this.course.ensureAhead(START.z);
    this.ballGroup.position.copy(START);
    this.ballSpin.rotation.set(0, 0, 0);
    this.ballGroup.scale.setScalar(1);
    this.ball.reset(START);
    this.distance = 0;
    this.gemPoints = 0;
    this.bonusPoints = 0;
    this.gemsRun = 0;
    this.coinsRun = 0;
    this.levelDone = false;
    this.combo = 0;
    this.comboTimer = 0;
    this.invuln = 0;
    this.boostAmount = 0;
    this.squash = 0;
    this.banked = false;
    this.timerLeft = this.mode === 'time' ? TIME_LIMIT : this.mode === 'gems' ? GEM_RUSH_LIMIT : this.mode === 'checkpoint' ? CHECKPOINT_START_TIME : null;
    this.respawnPos.copy(START);
    this.currentBiome = 0;
    this.dayNight.reset();
    this.santa.resetSchedule(this.elapsed, !this.santa.hasFlown);
    this.cameraCtl.resetYaw();
    this.cameraCtl.snap(START);
  }

  private startGame(mode: GameMode, keepLevel = false): void {
    this.audio.init();
    this.mode = mode;
    this.ui.selectedMode = mode;
    this.applyWorld(this.worldMode);
    if (!keepLevel) { this.levelTarget = 0; this.levelIndex = -1; }
    this.resetCourse();
    this.phase = 'PLAYING';
    this.ui.setSwitcherVisible('PLAYING');
    this.audio.countGo();
    this.audio.startMusic();
    if (keepLevel && this.levelTarget > 0) {
      this.ui.banner(`LEVEL ${this.levelIndex + 1}`, `Reach ${this.levelTarget} m!`);
    } else if (this.worldMode === 'christmas') {
      this.ui.banner('CHRISTMAS WORLD', MODE_INFO[mode].objective);
    } else {
      this.ui.banner(MODE_INFO[mode].title, MODE_INFO[mode].objective);
    }
  }

  private pauseGame(): void {
    if (this.phase !== 'PLAYING') return;
    this.phase = 'PAUSED';
    this.ui.setSwitcherVisible('PAUSED');
    this.audio.setRolling(0);
    this.audio.stopMusic();
    this.audio.click();
  }

  private resumeGame(): void {
    if (this.phase !== 'PAUSED') return;
    this.phase = 'PLAYING';
    this.ui.setSwitcherVisible('PLAYING');
    this.audio.init();
    this.audio.startMusic();
    this.audio.click();
    this.clock.getDelta(); // discard paused duration
  }

  private bankRun(): boolean {
    if (this.banked) return false;
    this.banked = true;
    this.progress.bankRun(this.gemsRun, this.coinsRun, this.distance);
    return this.progress.recordScore(this.mode, this.currentScore());
  }

  private toMenu(): void {
    this.bankRun();
    this.audio.stopMusic();
    this.audio.setRolling(0);
    this.resetCourse();
    this.phase = 'MAIN_MENU';
    this.ui.updateMenuStats(this.progress.data, this.mode);
    this.ui.renderSkins(this.progress.data);
    this.ui.refreshToggles(this.progress.data);
    this.ui.setSwitcherVisible('MAIN_MENU');
    this.audio.click();
  }

  private gameOver(win: boolean, title: string): void {
    if (this.phase === 'GAME_OVER') return;
    if (win) this.bonusPoints += Math.max(0, Math.ceil(this.timerLeft ?? 0)) * (this.mode === 'time' ? 10 : 5);
    const newBest = this.bankRun();
    this.phase = 'GAME_OVER';
    this.audio.stopMusic();
    this.audio.setRolling(0);
    this.audio.gameOver(win);
    this.ui.showGameOver({
      win, title,
      score: this.currentScore(),
      dist: Math.floor(this.distance),
      gems: this.gemsRun,
      coins: this.coinsRun,
      best: this.progress.data.bestByMode[this.mode],
      newBest,
      mode: this.mode,
    });
    this.ui.updateMenuStats(this.progress.data, this.mode);
  }

  private currentScore(): number {
    return Math.max(0, Math.floor(this.distance) + this.gemPoints + this.bonusPoints);
  }

  private startFalling(): void {
    this.phase = 'FALLING';
    this.fallTimer = 0;
    this.ui.setSwitcherVisible('FALLING');
    this.audio.setRolling(0);
    this.audio.stopMusic();
    this.audio.fall();
  }

  private respawnAtCheckpoint(): void {
    this.ballGroup.position.copy(this.respawnPos);
    this.ball.reset(this.respawnPos);
    this.ballGroup.scale.setScalar(1);
    this.invuln = 1.2;
    this.bonusPoints -= 200;
    if (this.timerLeft !== null) this.timerLeft = Math.max(6, this.timerLeft - 5);
    this.course.ensureAhead(this.respawnPos.z);
    this.cameraCtl.snap(this.respawnPos);
    this.particles.burst(this.respawnPos, 0x2fe0a8, 22, 3.4, 0.7);
    this.audio.checkpoint();
    this.ui.banner('Back to the flag!', '-5 s');
  }

  // ---- per-frame ----

  private tick = (): void => {
    const dt = Math.min(this.clock.getDelta(), 0.05);
    this.time += dt;
    const ballPos = this.ballGroup.position;

    if (this.phase === 'LOADING') {
      this.phase = 'MAIN_MENU';
      this.ui.setSwitcherVisible('MAIN_MENU');
      this.ui.updateMenuStats(this.progress.data, this.mode);
      this.ui.renderSkins(this.progress.data);
      this.ui.refreshToggles(this.progress.data);
    }

    const frozen = this.phase === 'PAUSED' || (this.phase === 'SETTINGS' && this.settingsReturn === 'PAUSED');
    if (this.podium) this.podium.visible = this.phase === 'MAIN_MENU' || this.phase === 'BALL_SHOP';
    if (!frozen) {
      this.elapsed += dt;
      this.course.update(dt, this.elapsed, ballPos.z);
      this.particles.update(dt);
      this.updateEnvironment(dt, ballPos);

      this.sun.position.set(ballPos.x + 18, ballPos.y + 30, ballPos.z + 10);
      this.sun.target.position.copy(ballPos);
      this.sun.target.updateMatrixWorld();

      if (this.phase === 'MAIN_MENU') {
        this.ballSpin.rotation.y += dt * 0.8;
        ballPos.y = 0.86 + Math.sin(this.elapsed * 1.6) * 0.04;
        this.cameraCtl.update(dt, ballPos, 0, 0, true, this.elapsed);
      } else if (this.phase === 'BALL_SHOP') {
        ballPos.y = 0.86;
        this.ballSpin.rotation.y += dt * 0.5 + this.shopSpin;
        this.shopSpin *= Math.exp(-dt * 4);
        this.tmp.set(ballPos.x + 2.4, ballPos.y + 1.2, ballPos.z + 3.6);
        this.camera.position.lerp(this.tmp, 1 - Math.exp(-dt * 4));
        this.camera.lookAt(ballPos.x, ballPos.y + 0.15, ballPos.z);
      } else if (this.phase === 'PLAYING') {
        this.updatePlaying(dt);
      } else if (this.phase === 'FALLING') {
        this.fallTimer += dt;
        this.ball.vel.y = Math.max(-34, this.ball.vel.y - 27 * dt);
        ballPos.addScaledVector(this.ball.vel, dt);
        this.spinBall(dt);
        this.cameraCtl.update(dt, ballPos, this.ball.vel.y, 0, false, this.elapsed);
        if (this.fallTimer > 1.1 || ballPos.y < -48) this.gameOver(false, 'GAME OVER');
      } else if (this.phase === 'GAME_OVER') {
        // Orbit the last safe spot so the panel sits over the course, not the void below a fall.
        this.cameraCtl.update(dt, ballPos.y < -5 ? this.lastSafePos : ballPos, 0, 0, true, this.elapsed);
      }
      this.applySquash(dt);
    }

    if (this.useComposer && this.composer) this.composer.render();
    else this.renderer.render(this.scene, this.camera);
    if (this.firstFrame) this.firstFrame = false;
  };

  private spinBall(dt: number): void {
    const hs = Math.hypot(this.ball.vel.x, this.ball.vel.z);
    if (hs > 0.05) {
      this.axisVec.set(this.ball.vel.z / hs, 0, -this.ball.vel.x / hs);
      this.ballSpin.rotateOnWorldAxis(this.axisVec, (hs * dt) / this.ball.radius);
    }
  }

  private applySquash(dt: number): void {
    this.squash *= Math.exp(-7 * dt);
    if (Math.abs(this.squash) < 0.01) this.squash = 0;
    const sy = 1 + 0.24 * this.squash;
    const sxz = 1 - 0.13 * this.squash;
    this.ballGroup.scale.set(sxz, sy, sxz);
  }

  private updatePlaying(dt: number): void {
    const ballPos = this.ballGroup.position;
    const input = this.input.read();
    input.axisX = Math.max(-1, Math.min(1, input.axisX * this.controlSens));
    this.ball.cruiseSpeed = 10.5 + Math.min(5, this.distance / 500);

    // Physics in substeps to avoid tunnelling at boost speed.
    const steps = dt > 0.02 ? 3 : 2;
    const h = dt / steps;
    const ev = this.events;
    ev.landed = ev.landedHard = ev.bounced = ev.boosted = ev.jumped = false;
    for (let i = 0; i < steps; i++) {
      this.ball.update(h, i === 0 ? input : { ...input, jumpQueued: false }, ballPos, this.course, ev);
    }

    if (ev.jumped) {
      this.audio.jump();
      this.squash = 0.8;
      this.tmp.copy(ballPos); this.tmp.y -= this.ball.radius;
      this.particles.burst(this.tmp, 0xffffff, 8, 1.8, 0.35, 1);
    }
    if (ev.landed) {
      this.audio.land(ev.landedHard);
      this.squash = -1;
      this.tmp.copy(ballPos); this.tmp.y -= this.ball.radius;
      this.particles.burst(this.tmp, 0xdfe9f5, ev.landedHard ? 18 : 9, ev.landedHard ? 3 : 2, 0.45, 1.4);
      if (ev.landedHard) this.cameraCtl.addShake(0.18);
    }
    if (ev.bounced) {
      this.audio.bounce();
      this.squash = 1;
      this.tmp.copy(ballPos); this.tmp.y -= this.ball.radius;
      this.particles.burst(this.tmp, 0xff8a5c, 16, 3, 0.5, 2.4);
    }
    if (ev.boosted) {
      this.audio.boost();
      this.boostAmount = 1;
      this.particles.burst(ballPos, 0xffd84d, 24, 4, 0.6, 2);
      this.popupAt(ballPos, 'BOOST!', 'boost');
    }

    this.spinBall(dt);
    if (this.ball.grounded) this.lastSafePos.copy(ballPos);

    // Distance + score.
    const rawDist = Math.max(0, START.z - ballPos.z);
    this.distance = Math.max(this.distance, rawDist);

    // Checkpoint reached?
    const gp = this.ball.groundPlatform;
    if (gp && gp.kind === 'checkpoint' && !gp.checkpointHit && this.ball.grounded) {
      gp.checkpointHit = true;
      this.respawnPos.set(gp.group.position.x, this.course.surfaceY(gp, gp.group.position.z + 1.2) + this.ball.radius, gp.group.position.z + 1.2);
      this.bonusPoints += 250;
      this.audio.checkpoint();
      this.particles.burst(ballPos, 0x2fe0a8, 26, 4, 0.8, 3);
      if (this.mode === 'checkpoint' && this.timerLeft !== null) {
        this.timerLeft = Math.min(45, this.timerLeft + CHECKPOINT_TIME_BONUS);
        this.ui.banner('CHECKPOINT!', `+${CHECKPOINT_TIME_BONUS} s`);
      } else {
        this.popupAt(ballPos, 'CHECKPOINT +250', 'checkpoint');
      }
    }

    // Obstacles.
    this.invuln = Math.max(0, this.invuln - dt);
    if (this.invuln <= 0 && this.course.collideObstacles(ballPos, ballPos.y - this.ball.radius, this.knock, this.tmp2)) {
      this.ball.applyKnock(this.knock);
      this.invuln = 0.9;
      this.combo = 0; this.comboTimer = 0;
      this.audio.hit();
      this.vibrate(70);
      this.cameraCtl.addShake(0.4);
      this.particles.burst(ballPos, 0xff5a5a, 18, 3.4, 0.5, 2.4);
    }

    // Collectibles.
    this.comboTimer -= dt;
    if (this.comboTimer <= 0) this.combo = 0;
    for (const c of this.course.collectibles) {
      if (c.taken) continue;
      c.mesh.getWorldPosition(this.tmp);
      const dx = this.tmp.x - ballPos.x, dy = this.tmp.y - ballPos.y, dz = this.tmp.z - ballPos.z;
      if (dx * dx + dy * dy + dz * dz < 1.35 * 1.35) {
        c.taken = true;
        c.mesh.visible = false;
        this.combo = this.time - this.lastGemAt < 2.5 ? Math.min(this.combo + 1, 8) : 1;
        this.lastGemAt = this.time;
        this.comboTimer = 2.5;
        const mult = Math.min(this.combo, 5);
        let points: number;
        if (c.kind === 'coin') {
          this.coinsRun += c.value;
          points = 15 * mult;
          this.audio.coin();
          this.vibrate(15);
        } else if (c.kind === 'shield') {
          this.invuln = 4;
          points = 50 * mult;
          this.audio.checkpoint();
          this.vibrate(30);
        } else if (c.kind === 'lightning') {
          this.boostAmount = 1;
          this.ball.vel.z = -22;
          points = 40 * mult;
          this.audio.boost();
          this.vibrate(25);
        } else if (c.kind === 'key') {
          this.coinsRun += 5;
          points = 25 * mult;
          this.audio.coin();
          this.vibrate(20);
        } else {
          this.gemsRun += c.value;
          points = c.value * 10 * mult;
          if (c.kind === 'star') this.audio.star(); else this.audio.gem(this.combo);
          this.vibrate(12);
        }
        this.gemPoints += points;
        const color = c.kind === 'star' || c.kind === 'coin' || c.kind === 'key' ? 0xffc928 : c.kind === 'purple' ? 0xa34bff : c.kind === 'shield' ? 0x3aa0ff : c.kind === 'lightning' ? 0xffd84d : 0x3aa0ff;
        this.particles.burst(this.tmp, color, 16, 3, 0.55, 2.6);
        this.popupAt(this.tmp, `+${points}`, c.kind);
      }
    }

    // Course streaming.
    this.course.ensureAhead(ballPos.z);
    this.course.cleanup(ballPos.z);

    // Boost feel: FOV + vignette + trail particles.
    this.boostAmount = Math.max(0, this.boostAmount - dt * 0.55);
    const boosting = this.ball.vel.z < -15;
    this.ui.setBoostVignette(boosting || this.boostAmount > 0.45);
    if (boosting && Math.random() < 0.75) {
      this.tmp.copy(ballPos); this.tmp.y -= 0.2;
      this.particles.burst(this.tmp, 0xffd84d, 2, 0.7, 0.4, 0.4);
    }

    // Rolling audio follows grounded speed.
    const hs = Math.hypot(this.ball.vel.x, this.ball.vel.z);
    this.audio.setRolling(this.ball.grounded ? Math.min(1, hs / 11) : 0);

    // Mode timers & win checks.
    let timerText: string | null = null;
    let progress01 = (this.distance % 500) / 500;
    let objective = MODE_INFO[this.mode].objective;
    if (this.timerLeft !== null) {
      this.timerLeft -= dt;
      const t = Math.max(0, Math.ceil(this.timerLeft));
      timerText = `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
    }
    if (this.mode === 'time') {
      progress01 = this.distance / TIME_TARGET_DISTANCE;
      objective = `${Math.floor(this.distance)} / ${TIME_TARGET_DISTANCE} m`;
      if (this.distance >= TIME_TARGET_DISTANCE) this.gameOver(true, 'YOU WIN!');
    } else if (this.mode === 'gems') {
      progress01 = this.gemsRun / GEM_RUSH_TARGET;
      objective = `${this.gemsRun} / ${GEM_RUSH_TARGET} gems`;
      if (this.gemsRun >= GEM_RUSH_TARGET) this.gameOver(true, 'YOU WIN!');
    } else if (this.mode === 'checkpoint') {
      progress01 = (this.distance % 410) / 410;
      objective = 'Reach the next flag!';
    } else if (this.levelTarget > 0) {
      progress01 = this.distance / this.levelTarget;
      objective = `Level ${this.levelIndex + 1}: ${Math.floor(this.distance)} / ${this.levelTarget} m`;
      if (!this.levelDone && this.distance >= this.levelTarget) {
        this.levelDone = true;
        const stars = 1 + (this.gemsRun >= 12 ? 1 : 0) + (this.currentScore() >= this.levelTarget * 1.25 ? 1 : 0);
        this.progress.recordLevel(this.levelIndex, stars);
        this.bonusPoints += 500;
        this.gameOver(true, 'LEVEL COMPLETE!');
      }
    }
    if (this.phase === 'PLAYING' && this.timerLeft !== null && this.timerLeft <= 0) {
      this.gameOver(false, 'TIME UP!');
    }

    if (this.phase === 'PLAYING') {
      const biNow = biomeIndexAt(this.distance);
      const toNextBiome = Math.ceil(BIOME_LENGTH - (this.distance % BIOME_LENGTH));
      const dnT = this.dayNight.t;
      const phaseName = dnT < 50 ? 'Day' : dnT < 62 ? 'Sunset' : dnT < 132 ? 'Night · Aurora' : 'Sunrise';
      const biomeText = this.worldMode === 'christmas'
        ? `Christmas World · ${phaseName}`
        : `${BIOMES[biNow].name} · ${toNextBiome}m to ${BIOMES[(biNow + 1) % BIOMES.length].name}`;
      this.ui.updateHUD(this.currentScore(), Math.floor(this.distance), this.progress.data.totalGems + this.gemsRun, this.combo, objective, progress01, timerText, biomeText);
    }

    this.cameraCtl.update(dt, ballPos, this.ball.vel.y, Math.max(this.boostAmount, boosting ? 0.8 : 0), false, this.elapsed);

    // Falling.
    if (this.phase === 'PLAYING' && ballPos.y < FALL_Y) {
      if (this.mode === 'checkpoint') this.respawnAtCheckpoint();
      else this.startFalling();
    }
  }

  private popupAt(worldPos: THREE.Vector3, text: string, cls: string): void {
    this.tmp2.copy(worldPos).project(this.camera);
    if (this.tmp2.z > 1) return;
    const w = this.container.clientWidth, h = this.container.clientHeight;
    const x = (this.tmp2.x * 0.5 + 0.5) * w;
    const y = (-this.tmp2.y * 0.5 + 0.5) * h;
    this.ui.popup(x, y - 18, text, cls);
  }
}

function randN(a: number, b: number): number { return a + Math.random() * (b - a); }
