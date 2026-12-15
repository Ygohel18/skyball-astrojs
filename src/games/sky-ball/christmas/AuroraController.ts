import * as THREE from 'three';

const VERT = `
  uniform float uTime;
  varying vec2 vUv;
  varying float vWave;
  void main() {
    vUv = uv;
    vec3 p = position;
    float w = sin(uv.x * 6.2831 * 1.5 + uTime * 0.35) * 2.6 + sin(uv.x * 12.566 + uTime * 0.22) * 1.1;
    p.y += w * (1.0 - uv.y);
    vWave = w;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
  }
`;

const FRAG = `
  uniform float uTime;
  uniform float uOpacity;
  varying vec2 vUv;
  varying float vWave;
  void main() {
    // Vertical light rays
    float rays = 0.55 + 0.45 * sin(vUv.x * 140.0 + uTime * 0.7 + sin(vUv.x * 9.0 + uTime * 0.3) * 2.0);
    rays *= 0.65 + 0.35 * sin(vUv.x * 31.0 - uTime * 0.45);
    // Fade top and bottom edges of the curtain
    float edge = smoothstep(0.0, 0.28, vUv.y) * (1.0 - smoothstep(0.55, 1.0, vUv.y));
    float sway = 0.75 + 0.25 * sin(uTime * 0.4 + vWave * 0.1);
    vec3 green = vec3(0.15, 1.0, 0.55);
    vec3 cyan = vec3(0.2, 0.85, 1.0);
    vec3 violet = vec3(0.62, 0.3, 1.0);
    vec3 col = mix(green, cyan, smoothstep(0.15, 0.55, vUv.y));
    col = mix(col, violet, smoothstep(0.5, 0.95, vUv.y));
    float a = rays * edge * sway * uOpacity;
    gl_FragColor = vec4(col, a * 0.85);
  }
`;

/** Animated Northern Lights: layered shader curtains visible at night. */
export class AuroraController {
  group = new THREE.Group();
  private uniformsList: Array<{ uTime: { value: number }; uOpacity: { value: number } }> = [];
  private ribbons: THREE.Mesh[] = [];
  private time = 0;

  constructor(scene: THREE.Scene) {
    const specs = [
      { y: 44, z: -145, w: 340, h: 52, rotY: 0.1 },
      { y: 60, z: -175, w: 380, h: 64, rotY: -0.15 },
      { y: 36, z: -130, w: 300, h: 38, rotY: 0.35 },
    ];
    for (const s of specs) {
      const uniforms = { uTime: { value: 0 }, uOpacity: { value: 0 } };
      const mat = new THREE.ShaderMaterial({
        uniforms, vertexShader: VERT, fragmentShader: FRAG,
        transparent: true, depthWrite: false, side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending, fog: false,
      });
      const geo = new THREE.PlaneGeometry(s.w, s.h, 64, 12);
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(0, s.y, s.z);
      mesh.rotation.y = s.rotY;
      mesh.renderOrder = 1;
      mesh.frustumCulled = false;
      this.group.add(mesh);
      this.ribbons.push(mesh);
      this.uniformsList.push(uniforms);
    }
    this.group.visible = false;
    scene.add(this.group);
  }

  setQuality(quality: 'low' | 'medium' | 'high'): void {
    const count = quality === 'high' ? 3 : quality === 'medium' ? 2 : 1;
    this.ribbons.forEach((r, i) => { r.visible = i < count; });
  }

  update(dt: number, ballPos: THREE.Vector3, nightFactor: number): void {
    this.time += dt;
    const opacity = Math.max(0, nightFactor) * 0.9;
    this.group.visible = opacity > 0.02;
    if (!this.group.visible) return;
    this.group.position.set(ballPos.x * 0.6, 0, ballPos.z);
    for (let i = 0; i < this.uniformsList.length; i++) {
      this.uniformsList[i].uTime.value = this.time + i * 1.7;
      this.uniformsList[i].uOpacity.value = opacity * (1 - i * 0.18);
    }
  }
}
