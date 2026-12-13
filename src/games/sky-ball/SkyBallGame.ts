import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { AudioManager } from './AudioManager';
import { BallController, type BallEvents } from './BallController';
import { CameraController } from './CameraController';
import { InputManager } from './InputManager';
import { ParticleManager } from './ParticleManager';
import { PlatformGenerator } from './PlatformGenerator';
import { ProgressManager } from './ProgressManager';
import { SKINS, MODE_INFO, BIOMES, BIOME_LENGTH, biomeIndexAt, CHECKPOINT_START_TIME, CHECKPOINT_TIME_BONUS, GEM_RUSH_LIMIT, GEM_RUSH_TARGET, TIME_LIMIT, TIME_TARGET_DISTANCE, type GameMode, type GamePhase, type SkinDef } from './types';
import { UIManager } from './UIManager';

const START = new THREE.Vector3(0, 0.5, 6);
const FALL_Y = -26;

interface Decor { group: THREE.Group; baseX: number; drift: number }

export class SkyBallGame {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera: THREE.PerspectiveCamera;
  private sun: THREE.DirectionalLight;
  private clock = new THREE.Clock();
  private progress = new ProgressManager();
  private audio = new AudioManager();
  private input: InputManager;
  private ui = new UIManager();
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

  private skyDome: THREE.Mesh;
  private skyUniforms: { top: { value: THREE.Color }; mid: { value: THREE.Color }; bot: { value: THREE.Color } } | null = null;
  private hemi: THREE.HemisphereLight | null = null;
  private currentBiome = 0;
  private tmpColor = new THREE.Color();
  private sea: THREE.Mesh;
  private clouds: Decor[] = [];
  private islands: Decor[] = [];
  private mountains: Decor[] = [];

  constructor(private container: HTMLElement) {
    const isCoarse = window.matchMedia('(pointer: coarse)').matches;
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, isCoarse ? 1.75 : 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    container.appendChild(this.renderer.domElement);

    this.scene.background = new THREE.Color(0x63b8ff);
    this.scene.fog = new THREE.Fog(0x9fd4ff, 55, 170);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.35;

    this.camera = new THREE.PerspectiveCamera(58, 1, 0.1, 500);
    this.camera.position.set(0, 8, 12);

    const hemi = new THREE.HemisphereLight(0xbfe3ff, 0xffe0b3, 0.85);
    this.hemi = hemi;
    this.scene.add(hemi);
    this.sun = new THREE.DirectionalLight(0xfff2d8, 2.1);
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
    this.scene.add(this.sea);
    this.buildEnvironment();

    // Ball: outer group (position + squash) -> spin group (rolling) -> sphere + markings.
    this.ballMesh = new THREE.Mesh(new THREE.SphereGeometry(0.5, 36, 26), this.skinMaterial(SKINS[0]));
    this.ballMesh.castShadow = true;
    const equator = new THREE.Mesh(
      new THREE.TorusGeometry(0.5, 0.055, 10, 36),
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.4 }),
    );
    equator.rotation.x = Math.PI / 2;
    equator.castShadow = true;
    this.ballSpin.add(this.ballMesh, equator);
    const dotMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.45 });
    for (const dir of [[0.8, 0.45, 0.35], [-0.5, 0.75, -0.4], [0.1, -0.3, 0.95]] as const) {
      const d = new THREE.Mesh(new THREE.SphereGeometry(0.13, 12, 10), dotMat);
      const v = new THREE.Vector3(...dir).normalize().multiplyScalar(0.47);
      d.position.copy(v);
      d.scale.setScalar(0.55);
      this.ballSpin.add(d);
    }
    this.ballGroup.add(this.ballSpin);
    this.scene.add(this.ballGroup);

    this.course = new PlatformGenerator(this.scene);
    this.particles = new ParticleManager(this.scene);
    this.cameraCtl = new CameraController(this.camera, container);
    this.input = new InputManager(container);

    this.audio.soundOn = this.progress.data.sound;
    this.audio.musicOn = this.progress.data.music;
    this.applySkin(this.progress.data.skin);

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
        void main(){ float h = normalize(vP).y; vec3 c = h > 0.12 ? mix(mid, top, smoothstep(0.12, 0.75, h)) : mix(bot, mid, smoothstep(-0.25, 0.12, h)); gl_FragColor = vec4(c, 1.0); }`,
    });
    this.skyUniforms = mat.uniforms as unknown as typeof this.skyUniforms;
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(320, 20, 14), mat);
    mesh.renderOrder = -10;
    mesh.frustumCulled = false;
    return mesh;
  }

  private buildSea(): THREE.Mesh {
    const sea = new THREE.Mesh(
      new THREE.CircleGeometry(260, 40),
      new THREE.MeshStandardMaterial({ color: 0xdff2ff, roughness: 1, transparent: true, opacity: 0.92 }),
    );
    sea.rotation.x = -Math.PI / 2;
    sea.position.y = -26;
    sea.receiveShadow = false;
    return sea;
  }

  private buildEnvironment(): void {
    const cloudMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, transparent: true, opacity: 0.95 });
    const puffGeo = new THREE.SphereGeometry(1, 12, 9);
    for (let i = 0; i < 30; i++) {
      const g = new THREE.Group();
      const n = 3 + Math.floor(Math.random() * 3);
      for (let j = 0; j < n; j++) {
        const puff = new THREE.Mesh(puffGeo, cloudMat);
        puff.position.set(j * 1.6 - n * 0.8 + Math.random(), Math.random() * 0.7, Math.random() * 1.4);
        puff.scale.set(randN(1.4, 2.6), randN(1.1, 1.7), randN(1.2, 2));
        g.add(puff);
      }
      let x = randN(-75, 75);
      if (Math.abs(x) < 11) x += Math.sign(x || 1) * 16;
      g.position.set(x, randN(-20, 7), randN(-220, 30));
      this.scene.add(g);
      this.clouds.push({ group: g, baseX: x, drift: randN(0.6, 1.8) });
    }

    const rockMat = new THREE.MeshStandardMaterial({ color: 0x9a7b5f, roughness: 1, flatShading: true });
    const grassMat = new THREE.MeshStandardMaterial({ color: 0x5cc86e, roughness: 0.9 });
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x7a5230, roughness: 1 });
    const leafMat = new THREE.MeshStandardMaterial({ color: 0x2f9e4f, roughness: 0.9, flatShading: true });
    const coneGeo = new THREE.ConeGeometry(1, 1, 7);
    const cylGeo = new THREE.CylinderGeometry(1, 1, 1, 10);
    for (let i = 0; i < 9; i++) {
      const g = new THREE.Group();
      const rock = new THREE.Mesh(coneGeo, rockMat);
      rock.scale.set(randN(3, 5.5), randN(4, 7), randN(3, 5.5));
      rock.rotation.x = Math.PI;
      rock.position.y = -2.4;
      const top = new THREE.Mesh(cylGeo, grassMat);
      top.scale.set(randN(3.2, 5.8), 0.9, randN(3.2, 5.8));
      top.position.y = 0;
      const trunk = new THREE.Mesh(cylGeo, trunkMat);
      trunk.scale.set(0.28, 1.8, 0.28); trunk.position.set(randN(-1.5, 1.5), 1.3, randN(-1.5, 1.5));
      const leaves = new THREE.Mesh(new THREE.IcosahedronGeometry(randN(1.1, 1.8), 0), leafMat);
      leaves.position.copy(trunk.position).add(new THREE.Vector3(0, 1.8, 0));
      g.add(rock, top, trunk, leaves);
      const side = i % 2 === 0 ? -1 : 1;
      const x = side * randN(24, 68);
      g.position.set(x, randN(-7, 3), randN(-230, 20));
      this.scene.add(g);
      this.islands.push({ group: g, baseX: x, drift: 0 });
    }

    const mountainMat = new THREE.MeshStandardMaterial({ color: 0x5b8cc0, roughness: 1, flatShading: true });
    const snowMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, flatShading: true });
    for (let i = 0; i < 7; i++) {
      const g = new THREE.Group();
      const h = randN(24, 42);
      const peak = new THREE.Mesh(new THREE.ConeGeometry(randN(11, 19), h, 6), mountainMat);
      peak.position.y = h / 2;
      const snow = new THREE.Mesh(new THREE.ConeGeometry(randN(4, 7), h * 0.28, 6), snowMat);
      snow.position.y = h - h * 0.14;
      g.add(peak, snow);
      const side = i % 2 === 0 ? -1 : 1;
      const x = side * randN(78, 118);
      g.position.set(x, -26, randN(-260, 20));
      this.scene.add(g);
      this.mountains.push({ group: g, baseX: x, drift: 0 });
    }
  }

  private updateEnvironment(dt: number, ballPos: THREE.Vector3): void {
    this.skyDome.position.set(ballPos.x, 0, ballPos.z);
    this.sea.position.set(ballPos.x, -26, ballPos.z);
    for (const c of this.clouds) {
      c.group.position.x += c.drift * dt;
      if (c.group.position.x > c.baseX + 35) c.group.position.x = c.baseX - 35;
      if (c.group.position.z > ballPos.z + 38) c.group.position.z -= 260;
      else if (c.group.position.z < ballPos.z - 230) c.group.position.z += 260;
    }
    for (const list of [this.islands, this.mountains]) {
      for (const d of list) {
        if (d.group.position.z > ballPos.z + 45) {
          d.group.position.z -= 285;
          d.group.position.x = Math.sign(d.baseX || 1) * randN(24, list === this.islands ? 68 : 118);
        }
      }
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

  private skinMaterial(def: SkinDef): THREE.Material {
    const cached = this.skinMaterials.get(def.id);
    if (cached) return cached;
    let mat: THREE.Material;
    if (def.gradient) {
      const canvas = document.createElement('canvas');
      canvas.width = 256; canvas.height = 128;
      const ctx = canvas.getContext('2d')!;
      const grad = ctx.createLinearGradient(0, 0, 256, 128);
      grad.addColorStop(0, '#2f8bff'); grad.addColorStop(0.55, '#9d71ff'); grad.addColorStop(1, '#ffd84d');
      ctx.fillStyle = grad; ctx.fillRect(0, 0, 256, 128);
      const tex = new THREE.CanvasTexture(canvas);
      tex.colorSpace = THREE.SRGBColorSpace;
      mat = new THREE.MeshStandardMaterial({ map: tex, roughness: def.roughness ?? 0.35 });
    } else {
      mat = new THREE.MeshStandardMaterial({
        color: def.color,
        emissive: def.emissive ?? 0x000000,
        emissiveIntensity: def.emissive ? 0.85 : 0,
        metalness: def.metalness ?? 0.05,
        roughness: def.roughness ?? 0.35,
      });
    }
    this.skinMaterials.set(def.id, mat);
    return mat;
  }

  private applySkin(id: string): void {
    const def = SKINS.find((s) => s.id === id) ?? SKINS[0];
    this.ballMesh.material = this.skinMaterial(def);
  }

  private wireUI(): void {
    const ui = this.ui;
    ui.onPlay = (mode) => this.startGame(mode);
    ui.onPause = () => this.pauseGame();
    ui.onResume = () => this.resumeGame();
    ui.onRestart = () => this.startGame(this.mode);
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
      const owned = this.progress.data.unlocked.includes(id);
      if (!owned) {
        if (this.progress.buySkin(id)) {
          this.audio.star();
          ui.banner('Skin unlocked!', SKINS.find((s) => s.id === id)?.name ?? '');
        } else {
          ui.banner('Not enough gems', 'Collect more gems in a run.');
          return;
        }
      } else {
        this.progress.equipSkin(id);
      }
      this.applySkin(this.progress.data.skin);
      ui.renderSkins(this.progress.data);
      ui.updateMenuStats(this.progress.data, this.mode);
    };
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
    this.combo = 0;
    this.comboTimer = 0;
    this.invuln = 0;
    this.boostAmount = 0;
    this.squash = 0;
    this.banked = false;
    this.timerLeft = this.mode === 'time' ? TIME_LIMIT : this.mode === 'gems' ? GEM_RUSH_LIMIT : this.mode === 'checkpoint' ? CHECKPOINT_START_TIME : null;
    this.respawnPos.copy(START);
    this.currentBiome = 0;
    this.cameraCtl.resetYaw();
    this.cameraCtl.snap(START);
  }

  private startGame(mode: GameMode): void {
    this.audio.init();
    this.mode = mode;
    this.ui.selectedMode = mode;
    this.resetCourse();
    this.phase = 'PLAYING';
    this.ui.setSwitcherVisible('PLAYING');
    this.audio.countGo();
    this.audio.startMusic();
    this.ui.banner(MODE_INFO[mode].title, MODE_INFO[mode].objective);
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
    this.progress.addGems(this.gemsRun);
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

    if (this.phase !== 'PAUSED') {
      this.elapsed += dt;
      this.course.update(dt, this.elapsed, ballPos.z);
      this.particles.update(dt);
      this.updateEnvironment(dt, ballPos);

      this.sun.position.set(ballPos.x + 18, ballPos.y + 30, ballPos.z + 10);
      this.sun.target.position.copy(ballPos);
      this.sun.target.updateMatrixWorld();

      if (this.phase === 'MAIN_MENU') {
        this.ballSpin.rotation.y += dt * 0.8;
        ballPos.y = START.y + Math.sin(this.elapsed * 1.6) * 0.06;
        this.cameraCtl.update(dt, ballPos, 0, 0, true, this.elapsed);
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

    this.renderer.render(this.scene, this.camera);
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
        this.gemsRun += c.value;
        this.combo = this.time - this.lastGemAt < 2.5 ? Math.min(this.combo + 1, 8) : 1;
        this.lastGemAt = this.time;
        this.comboTimer = 2.5;
        const points = c.value * 10 * Math.min(this.combo, 5);
        this.gemPoints += points;
        const color = c.kind === 'star' ? 0xffd84d : c.kind === 'purple' ? 0x9d71ff : 0x3aa0ff;
        this.particles.burst(this.tmp, color, 16, 3, 0.55, 2.6);
        if (c.kind === 'star') this.audio.star(); else this.audio.gem(this.combo);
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
    }
    if (this.phase === 'PLAYING' && this.timerLeft !== null && this.timerLeft <= 0) {
      this.gameOver(false, 'TIME UP!');
    }

    if (this.phase === 'PLAYING') {
      const biNow = biomeIndexAt(this.distance);
      const toNextBiome = Math.ceil(BIOME_LENGTH - (this.distance % BIOME_LENGTH));
      const biomeText = `${BIOMES[biNow].name} · ${toNextBiome}m to ${BIOMES[(biNow + 1) % BIOMES.length].name}`;
      this.ui.updateHUD(this.currentScore(), Math.floor(this.distance), this.gemsRun, this.combo, objective, progress01, timerText, biomeText);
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
