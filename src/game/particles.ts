import * as THREE from 'three';

const MAX_PARTICLES = 180;

interface Particle {
  active: boolean;
  age: number;
  life: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  sizeStart: number;
  sizeEnd: number;
  color: number;
}

/**
 * Pooled InstancedMesh soft-particle emitter for subtle automotive atmosphere:
 * - Warm translucent exhaust wisps
 * - Soft tire drift smoke
 * - Fine rain mist spray behind wet wheels
 * - Dusty gravel kick-up on shoulders/grass
 */
export class ParticlePool {
  readonly mesh: THREE.InstancedMesh;
  private readonly particles: Particle[] = [];
  private readonly geo: THREE.PlaneGeometry;
  private readonly material: THREE.MeshBasicMaterial;
  private readonly dummy = new THREE.Object3D();
  private readonly color = new THREE.Color();
  private readonly hiddenMat = new THREE.Matrix4().makeTranslation(0, -1000, 0);
  private cursor = 0;

  constructor(scene: THREE.Scene, softDotTex: THREE.CanvasTexture) {
    this.geo = new THREE.PlaneGeometry(1, 1);
    this.material = new THREE.MeshBasicMaterial({
      map: softDotTex,
      color: 0xffffff,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    });

    this.mesh = new THREE.InstancedMesh(this.geo, this.material, MAX_PARTICLES);
    this.mesh.frustumCulled = false;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);

    this.color.setHex(0xffffff);
    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.particles.push({
        active: false,
        age: 0,
        life: 1,
        x: 0,
        y: -1000,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        sizeStart: 0.2,
        sizeEnd: 0.8,
        color: 0xffffff,
      });
      this.mesh.setMatrixAt(i, this.hiddenMat);
      this.mesh.setColorAt(i, this.color);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    scene.add(this.mesh);
  }

  emit(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    sizeStart: number,
    sizeEnd: number,
    life: number,
    colorHex: number,
  ): void {
    const p = this.particles[this.cursor];
    this.cursor = (this.cursor + 1) % MAX_PARTICLES;
    p.active = true;
    p.age = 0;
    p.life = Math.max(0.15, life);
    p.x = x;
    p.y = y;
    p.z = z;
    p.vx = vx;
    p.vy = vy;
    p.vz = vz;
    p.sizeStart = sizeStart;
    p.sizeEnd = sizeEnd;
    p.color = colorHex;
  }

  update(dt: number, camera: THREE.Camera, enabled: boolean): void {
    this.mesh.visible = enabled;
    if (!enabled) return;

    let anyDirty = false;
    let colorDirty = false;

    for (let i = 0; i < MAX_PARTICLES; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      anyDirty = true;
      p.age += dt;
      if (p.age >= p.life) {
        p.active = false;
        this.mesh.setMatrixAt(i, this.hiddenMat);
        continue;
      }

      const t = p.age / p.life;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.vx *= Math.exp(-1.6 * dt);
      p.vz *= Math.exp(-1.6 * dt);
      p.vy += 0.35 * dt;

      const fade = 1 - t * t;
      const scale = (p.sizeStart + (p.sizeEnd - p.sizeStart) * t) * Math.max(0.05, fade);
      this.dummy.position.set(p.x, p.y, p.z);
      this.dummy.quaternion.copy(camera.quaternion);
      this.dummy.scale.set(scale, scale, 1);
      this.dummy.updateMatrix();
      this.mesh.setMatrixAt(i, this.dummy.matrix);

      this.color.setHex(p.color).multiplyScalar(0.55 + 0.45 * fade);
      this.mesh.setColorAt(i, this.color);
      colorDirty = true;
    }

    if (anyDirty) {
      this.mesh.instanceMatrix.needsUpdate = true;
    }
    if (colorDirty && this.mesh.instanceColor) {
      this.mesh.instanceColor.needsUpdate = true;
    }
  }

  clear(): void {
    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.particles[i].active = false;
      this.mesh.setMatrixAt(i, this.hiddenMat);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    this.cursor = 0;
  }

  dispose(): void {
    this.geo.dispose();
    this.material.dispose();
  }
}
