import * as THREE from 'three';

const MAX_MARKS = 520;
const MARK_LIFE_SEC = 18.0;

/**
 * Pooled ring-buffer InstancedMesh for subtle tire tracks left on grass/gravel
 * and during gentle handbrake drifts on asphalt, with age-based fade-out.
 */
export class TireTrackPool {
  readonly mesh: THREE.InstancedMesh;
  private readonly ages = new Float32Array(MAX_MARKS);
  private readonly active = new Uint8Array(MAX_MARKS);
  private readonly baseHex = new Uint32Array(MAX_MARKS);
  private readonly mat = new THREE.Matrix4();
  private readonly pos = new THREE.Vector3();
  private readonly quat = new THREE.Quaternion();
  private readonly scale = new THREE.Vector3();
  private readonly color = new THREE.Color();
  private readonly up = new THREE.Vector3(0, 1, 0);
  private readonly fwd = new THREE.Vector3();
  private readonly right = new THREE.Vector3();
  private readonly rotMat = new THREE.Matrix4();
  private readonly hiddenMat = new THREE.Matrix4().makeTranslation(0, -500, 0);
  private readonly geo: THREE.PlaneGeometry;
  private readonly material: THREE.MeshBasicMaterial;
  private cursor = 0;
  private fadeTimer = 0;

  constructor(scene: THREE.Scene) {
    this.geo = new THREE.PlaneGeometry(0.28, 0.98);
    this.geo.rotateX(-Math.PI / 2);

    this.material = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });

    this.mesh = new THREE.InstancedMesh(this.geo, this.material, MAX_MARKS);
    this.mesh.frustumCulled = false;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);

    this.color.setHex(0x2a241c);
    for (let i = 0; i < MAX_MARKS; i++) {
      this.mesh.setMatrixAt(i, this.hiddenMat);
      this.mesh.setColorAt(i, this.color);
      this.ages[i] = 0;
      this.active[i] = 0;
      this.baseHex[i] = 0x2a241c;
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    scene.add(this.mesh);
  }

  stamp(
    x: number,
    y: number,
    z: number,
    heading: number,
    normalX: number,
    normalY: number,
    normalZ: number,
    onRoad: boolean,
  ): void {
    this.up.set(normalX, normalY, normalZ).normalize();
    this.fwd.set(-Math.sin(heading), 0, -Math.cos(heading)).normalize();
    this.right.crossVectors(this.fwd, this.up).normalize();
    this.fwd.crossVectors(this.up, this.right).normalize();

    this.rotMat.makeBasis(this.right, this.up, this.fwd);
    this.quat.setFromRotationMatrix(this.rotMat);
    this.pos.set(x, y + 0.055, z);
    this.scale.set(1, 1, 1);
    this.mat.compose(this.pos, this.quat, this.scale);

    const hex = onRoad ? 0x1e1f22 : 0x4f4432;
    this.baseHex[this.cursor] = hex;
    this.ages[this.cursor] = 0;
    this.active[this.cursor] = 1;
    this.color.setHex(hex);
    this.mesh.setMatrixAt(this.cursor, this.mat);
    this.mesh.setColorAt(this.cursor, this.color);
    this.cursor = (this.cursor + 1) % MAX_MARKS;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  update(dt: number): void {
    this.fadeTimer += dt;
    if (this.fadeTimer < 0.25) return;
    const step = this.fadeTimer;
    this.fadeTimer = 0;

    let matDirty = false;
    let colDirty = false;
    for (let i = 0; i < MAX_MARKS; i++) {
      if (!this.active[i]) continue;
      this.ages[i] += step;
      if (this.ages[i] >= MARK_LIFE_SEC) {
        this.active[i] = 0;
        this.mesh.setMatrixAt(i, this.hiddenMat);
        matDirty = true;
      } else if (this.ages[i] > MARK_LIFE_SEC * 0.55) {
        const t = (this.ages[i] - MARK_LIFE_SEC * 0.55) / (MARK_LIFE_SEC * 0.45);
        this.color.setHex(this.baseHex[i]).lerp(new THREE.Color(0x6e6a62), t * 0.65);
        this.mesh.setColorAt(i, this.color);
        colDirty = true;
      }
    }
    if (matDirty) this.mesh.instanceMatrix.needsUpdate = true;
    if (colDirty && this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  clear(): void {
    for (let i = 0; i < MAX_MARKS; i++) {
      this.active[i] = 0;
      this.ages[i] = 0;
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
