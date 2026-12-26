import * as THREE from 'three';

/**
 * Planar reflection system mirroring the perspective camera below the local road plane.
 * Only renders when active wetness > 0.12 (or forced by lake visibility), keeping frame time fast
 * on dry sunny drives while preserving sharp puddle mirrors in mist and rain.
 */
export class PlanarRoadReflection {
  readonly renderTarget: THREE.WebGLRenderTarget;
  readonly mirrorCamera: THREE.PerspectiveCamera;
  readonly textureMatrix = new THREE.Matrix4();

  private scale = 0.5;
  private readonly _biasMatrix = new THREE.Matrix4().set(
    0.5, 0.0, 0.0, 0.5,
    0.0, 0.5, 0.0, 0.5,
    0.0, 0.0, 0.5, 0.5,
    0.0, 0.0, 0.0, 1.0,
  );
  private readonly _camPos = new THREE.Vector3();
  private readonly _lookDir = new THREE.Vector3();
  private readonly _target = new THREE.Vector3();
  private readonly _up = new THREE.Vector3();
  private readonly _clipPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

  constructor(width = 512, height = 512) {
    this.renderTarget = new THREE.WebGLRenderTarget(width, height, {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      type: THREE.HalfFloatType,
      depthBuffer: true,
    });
    this.mirrorCamera = new THREE.PerspectiveCamera();
  }

  setResolutionScale(scale: number, viewportWidth: number, viewportHeight: number): void {
    this.scale = Math.max(0.2, Math.min(0.8, scale));
    this.resize(viewportWidth, viewportHeight);
  }

  resize(width: number, height: number): void {
    const rw = Math.max(128, Math.floor(width * this.scale));
    const rh = Math.max(128, Math.floor(height * this.scale));
    this.renderTarget.setSize(rw, rh);
  }

  /**
   * Mirrors `mainCamera` across horizontal plane `y = planeY` and renders the reflected scene.
   * Returns true if the reflection pass actually rendered this frame.
   */
  update(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    mainCamera: THREE.PerspectiveCamera,
    planeY: number,
    hideDuringCapture: THREE.Object3D[],
    enabled: boolean,
  ): boolean {
    if (!enabled) return false;

    mainCamera.updateMatrixWorld();
    this._camPos.setFromMatrixPosition(mainCamera.matrixWorld);
    if (this._camPos.y < planeY + 0.15) return false;

    this._lookDir.set(0, 0, -1).applyQuaternion(mainCamera.quaternion);
    this._target.copy(this._camPos).addScaledVector(this._lookDir, 20.0);
    this._up.set(0, 1, 0).applyQuaternion(mainCamera.quaternion);

    const mirrorY = 2 * planeY - this._camPos.y;
    const mirrorTargetY = 2 * planeY - this._target.y;

    this.mirrorCamera.fov = mainCamera.fov;
    this.mirrorCamera.aspect = mainCamera.aspect;
    this.mirrorCamera.near = mainCamera.near;
    this.mirrorCamera.far = mainCamera.far;
    this.mirrorCamera.position.set(this._camPos.x, mirrorY, this._camPos.z);
    this.mirrorCamera.up.set(this._up.x, -this._up.y, this._up.z).normalize();
    this.mirrorCamera.lookAt(this._target.x, mirrorTargetY, this._target.z);
    this.mirrorCamera.updateMatrixWorld();
    this.mirrorCamera.updateProjectionMatrix();

    this.textureMatrix.copy(this._biasMatrix);
    this.textureMatrix.multiply(this.mirrorCamera.projectionMatrix);
    this.textureMatrix.multiply(this.mirrorCamera.matrixWorldInverse);

    this._clipPlane.set(new THREE.Vector3(0, 1, 0), -(planeY - 0.12));
    const prevTarget = renderer.getRenderTarget();
    const prevClip = renderer.clippingPlanes;
    const prevShadowAuto = renderer.shadowMap.autoUpdate;
    const prevToneMapping = renderer.toneMapping;

    const visStates = hideDuringCapture.map((obj) => obj.visible);
    for (const obj of hideDuringCapture) obj.visible = false;

    renderer.clippingPlanes = [this._clipPlane];
    renderer.shadowMap.autoUpdate = false;
    renderer.toneMapping = THREE.NoToneMapping;
    renderer.setRenderTarget(this.renderTarget);
    renderer.clear();
    renderer.render(scene, this.mirrorCamera);

    for (let i = 0; i < hideDuringCapture.length; i++) {
      hideDuringCapture[i].visible = visStates[i];
    }
    renderer.setRenderTarget(prevTarget);
    renderer.clippingPlanes = prevClip;
    renderer.shadowMap.autoUpdate = prevShadowAuto;
    renderer.toneMapping = prevToneMapping;
    return true;
  }

  dispose(): void {
    this.renderTarget.dispose();
  }
}
