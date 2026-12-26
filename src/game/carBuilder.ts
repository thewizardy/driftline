import * as THREE from 'three';
import { CarModelId } from './types';

export interface CarRig {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  frontWheels: THREE.Group[];
  rearWheels: THREE.Group[];
  wheelMeshes: THREE.Object3D[];
  taillightMat: THREE.MeshStandardMaterial;
  brakeCoreMat: THREE.MeshStandardMaterial;
  headlightMat: THREE.MeshStandardMaterial;
  headlightCoreMat: THREE.MeshBasicMaterial;
  headlightSpots: THREE.SpotLight[];
  headlightCones: THREE.Mesh[];
  contactShadow: THREE.Mesh;
  setPaint: (bodyHex: number, roofHex: number) => void;
  setInteriorGlow: (nightAmount: number) => void;
  setInteriorView: (active: boolean) => void;
  updateIndependentWheels: (cFL: number, cFR: number, cRL: number, cRR: number) => void;
  updateFlames: (elapsed: number, throttleNorm: number, speedMs: number, drifting: boolean) => void;
  dispose: () => void;
}

/**
 * High-detail sculpted touring vehicle builder supporting 3 distinct silhouettes:
 * - `estate`: Classic grand-touring wagon with wooden roof rack & luggage
 * - `ev`: Clean aerodynamic fastback tourer with lightbar & zero exhaust flames
 * - `roadster`: Open-top vintage two-seater with exposed leather cockpit & chrome roll hoop
 */
export function buildTouringCar(
  shadowTex: THREE.CanvasTexture,
  softDotTex: THREE.CanvasTexture,
  modelId: CarModelId = 'estate',
  bodyHex = 0xc2542f,
  roofHex = 0xefe7d6,
): CarRig {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const disposables: Array<{ dispose: () => void }> = [];
  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  const isEV = modelId === 'ev';
  const isRoadster = modelId === 'roadster';

  // --- Materials ---
  const paintMat = track(
    new THREE.MeshPhysicalMaterial({
      color: bodyHex,
      metalness: isEV ? 0.48 : 0.34,
      roughness: isEV ? 0.22 : 0.28,
      clearcoat: 1.0,
      clearcoatRoughness: 0.05,
      ior: 1.5,
      reflectivity: 0.92,
      envMapIntensity: 1.15,
    }),
  );

  const roofPaintMat = track(
    new THREE.MeshPhysicalMaterial({
      color: roofHex,
      metalness: 0.14,
      roughness: 0.32,
      clearcoat: 1.0,
      clearcoatRoughness: 0.08,
      ior: 1.48,
      reflectivity: 0.85,
      envMapIntensity: 0.95,
    }),
  );

  const archTrimMat = track(
    new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(bodyHex).multiplyScalar(0.84),
      metalness: 0.3,
      roughness: 0.34,
      clearcoat: 0.95,
      clearcoatRoughness: 0.07,
      envMapIntensity: 0.9,
    }),
  );

  const trimChromeMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0xedf0f2,
      metalness: 0.96,
      roughness: 0.12,
      clearcoat: 0.6,
      clearcoatRoughness: 0.08,
      envMapIntensity: 1.35,
    }),
  );

  const wheelWellAoMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x0b0c0e,
      metalness: 0.05,
      roughness: 0.98,
    }),
  );

  const darkTrimMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x22252a,
      metalness: 0.22,
      roughness: 0.72,
    }),
  );

  const interiorLeatherMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x5f3c26,
      metalness: 0.02,
      roughness: 0.78,
    }),
  );

  const interiorDashMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x1b1d21,
      metalness: 0.08,
      roughness: 0.68,
    }),
  );

  const dashGlowMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x1e252e,
      emissive: isEV ? 0x76d6ff : 0xffbe6a,
      emissiveIntensity: 0.18,
      roughness: 0.25,
    }),
  );

  const glassMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0x1a2f3d,
      metalness: 0.1,
      roughness: 0.04,
      clearcoat: 1.0,
      clearcoatRoughness: 0.03,
      ior: 1.52,
      reflectivity: 0.95,
      transparent: true,
      opacity: 0.54,
      envMapIntensity: 1.35,
      side: THREE.DoubleSide,
    }),
  );

  const woodMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x8d5e37,
      metalness: 0.02,
      roughness: 0.64,
    }),
  );

  const bagMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x55664d,
      metalness: 0.0,
      roughness: 0.9,
    }),
  );

  const blanketMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xb87654,
      metalness: 0.0,
      roughness: 0.94,
    }),
  );

  const tireMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x1b1d20,
      metalness: 0.0,
      roughness: 0.92,
    }),
  );

  const rimMat = track(
    new THREE.MeshPhysicalMaterial({
      color: isEV ? 0xccd4dc : 0xe3e6ea,
      metalness: 0.9,
      roughness: 0.2,
      clearcoat: 0.85,
      clearcoatRoughness: 0.1,
      envMapIntensity: 1.2,
    }),
  );

  const rotorMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x7a7e82,
      metalness: 0.82,
      roughness: 0.36,
    }),
  );

  const caliperMat = track(
    new THREE.MeshPhysicalMaterial({
      color: isEV ? 0x3b86d6 : 0xd14328,
      metalness: 0.25,
      roughness: 0.34,
      clearcoat: 0.8,
      clearcoatRoughness: 0.12,
    }),
  );

  const headlightMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xfff8e2,
      emissive: isEV ? 0xe4f2ff : 0xffdf9a,
      emissiveIntensity: 0.85,
      roughness: 0.08,
      metalness: 0.12,
    }),
  );

  const headlightCoreMat = track(
    new THREE.MeshBasicMaterial({
      color: new THREE.Color(isEV ? 0xeaf6ff : 0xfff4cf).multiplyScalar(1.38),
      transparent: true,
      opacity: 0.9,
    }),
  );

  const taillightMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x991c18,
      emissive: 0xe6291e,
      emissiveIntensity: 0.55,
      roughness: 0.16,
      metalness: 0.1,
    }),
  );

  const brakeCoreMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xc2221c,
      emissive: 0xff2b1c,
      emissiveIntensity: 0.95,
      roughness: 0.12,
      metalness: 0.08,
    }),
  );

  const amberTurnMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xc97618,
      emissive: 0xff9224,
      emissiveIntensity: 0.28,
      roughness: 0.18,
      metalness: 0.1,
    }),
  );

  const reverseLampMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xe8ebf0,
      emissive: 0xffffff,
      emissiveIntensity: 0.12,
      roughness: 0.15,
      metalness: 0.1,
    }),
  );

  // 1. Sculpted lower body hull with wheel cutouts
  const hullShape = new THREE.Shape();
  hullShape.moveTo(-2.14, 0.29);
  hullShape.lineTo(-1.74, 0.29);
  hullShape.absarc(-1.32, 0.34, 0.44, Math.PI + 0.12, -0.12, true);
  hullShape.lineTo(0.9, 0.29);
  hullShape.absarc(1.32, 0.34, 0.44, Math.PI + 0.12, -0.12, true);
  hullShape.lineTo(2.12, 0.29);
  hullShape.lineTo(2.22, 0.52);
  hullShape.quadraticCurveTo(2.2, isEV ? 0.72 : 0.78, 2.02, isEV ? 0.8 : 0.87);
  hullShape.quadraticCurveTo(1.5, isRoadster ? 0.89 : 0.94, 0.82, isRoadster ? 0.91 : 0.96);
  hullShape.lineTo(-1.78, isRoadster ? 0.91 : 0.97);
  hullShape.quadraticCurveTo(-2.06, isRoadster ? 0.88 : 0.95, -2.14, isRoadster ? 0.78 : 0.84);
  hullShape.quadraticCurveTo(-2.22, 0.62, -2.16, 0.38);
  hullShape.closePath();

  const hullGeo = track(
    new THREE.ExtrudeGeometry(hullShape, {
      depth: 1.54,
      bevelEnabled: true,
      bevelThickness: 0.14,
      bevelSize: 0.07,
      bevelSegments: 8,
      curveSegments: 20,
    }),
  );
  hullGeo.translate(0, 0, -0.77);
  hullGeo.rotateY(Math.PI / 2);

  const hullMesh = new THREE.Mesh(hullGeo, paintMat);
  hullMesh.castShadow = true;
  hullMesh.receiveShadow = true;
  bodyGroup.add(hullMesh);

  if (!isEV) {
    const bulgeGeo = track(new THREE.SphereGeometry(0.46, 20, 14));
    bulgeGeo.scale(1.05, 0.14, 1.9);
    const bulge = new THREE.Mesh(bulgeGeo, paintMat);
    bulge.position.set(0, isRoadster ? 0.915 : 0.965, -1.4);
    bulge.rotation.x = 0.045;
    bulge.castShadow = true;
    bodyGroup.add(bulge);
  }

  // Underbody tray, rockers, rear diffuser & front splitter
  const underbodyGeo = track(new THREE.BoxGeometry(1.56, 0.11, 3.92));
  const underbody = new THREE.Mesh(underbodyGeo, wheelWellAoMat);
  underbody.position.set(0, 0.27, 0.0);
  underbody.castShadow = true;
  bodyGroup.add(underbody);

  const rockerGeo = track(new THREE.BoxGeometry(1.82, 0.08, 1.72));
  const rocker = new THREE.Mesh(rockerGeo, darkTrimMat);
  rocker.position.set(0, 0.27, 0);
  bodyGroup.add(rocker);

  const diffuserGeo = track(new THREE.BoxGeometry(1.16, 0.14, 0.16));
  const diffuser = new THREE.Mesh(diffuserGeo, wheelWellAoMat);
  diffuser.position.set(0, 0.29, 2.15);
  bodyGroup.add(diffuser);
  const finGeo = track(new THREE.BoxGeometry(0.03, 0.12, 0.22));
  for (const fx of [-0.32, -0.1, 0.1, 0.32]) {
    const fin = new THREE.Mesh(finGeo, darkTrimMat);
    fin.position.set(fx, 0.27, 2.17);
    bodyGroup.add(fin);
  }
  const splitterGeo = track(new THREE.BoxGeometry(1.66, 0.04, 0.26));
  const splitter = new THREE.Mesh(splitterGeo, darkTrimMat);
  splitter.position.set(0, 0.27, -2.18);
  bodyGroup.add(splitter);

  // 2. Flared wheel arches + AO inner wheel wells
  const flareGeo = track(new THREE.TorusGeometry(0.46, 0.055, 14, 28, Math.PI * 1.06));
  flareGeo.rotateY(Math.PI / 2);
  const wellGeo = track(new THREE.CylinderGeometry(0.44, 0.44, 0.42, 24, 1, false, 0, Math.PI));
  wellGeo.rotateZ(Math.PI / 2);
  wellGeo.rotateX(Math.PI / 2);

  for (const wz of [-1.32, 1.32]) {
    for (const side of [-1, 1]) {
      const flare = new THREE.Mesh(flareGeo, archTrimMat);
      flare.position.set(side * 0.905, 0.35, wz);
      flare.rotation.x = -0.09;
      flare.scale.set(0.82, 1.0, 1.0);
      flare.castShadow = true;
      flare.receiveShadow = true;
      bodyGroup.add(flare);

      const well = new THREE.Mesh(wellGeo, wheelWellAoMat);
      well.position.set(side * 0.72, 0.35, wz);
      bodyGroup.add(well);
    }
  }

  // 3. Detailed interior + glowing nighttime gauge cluster
  const floorGeo = track(new THREE.BoxGeometry(1.36, 0.06, 2.2));
  const floorMesh = new THREE.Mesh(floorGeo, interiorDashMat);
  floorMesh.position.set(0, 0.72, 0.22);
  bodyGroup.add(floorMesh);

  const dashGeo = track(new THREE.BoxGeometry(1.32, 0.22, 0.38));
  const dash = new THREE.Mesh(dashGeo, interiorDashMat);
  dash.position.set(0, 0.99, -0.58);
  bodyGroup.add(dash);

  const clusterGeo = track(new THREE.BoxGeometry(isEV ? 0.88 : 0.34, 0.11, 0.04));
  const cluster = new THREE.Mesh(clusterGeo, dashGlowMat);
  cluster.position.set(isEV ? 0 : -0.34, 1.08, -0.4);
  bodyGroup.add(cluster);

  const colGeo = track(new THREE.CylinderGeometry(0.025, 0.025, 0.26, 8));
  colGeo.rotateX(Math.PI / 2 - 0.32);
  const col = new THREE.Mesh(colGeo, darkTrimMat);
  col.position.set(-0.34, 1.04, -0.4);
  bodyGroup.add(col);
  const swGeo = track(new THREE.TorusGeometry(0.15, 0.018, 10, 22));
  const sw = new THREE.Mesh(swGeo, isEV ? darkTrimMat : woodMat);
  sw.position.set(-0.34, 1.08, -0.29);
  sw.rotation.x = -0.32;
  bodyGroup.add(sw);

  const seatBaseGeo = track(new THREE.BoxGeometry(0.46, 0.12, 0.44));
  const seatBackGeo = track(new THREE.BoxGeometry(0.44, 0.5, 0.11));
  const headRestGeo = track(new THREE.BoxGeometry(0.24, 0.15, 0.09));
  for (const sx of [-0.33, 0.33]) {
    const sb = new THREE.Mesh(seatBaseGeo, interiorLeatherMat);
    sb.position.set(sx, 0.81, 0.02);
    bodyGroup.add(sb);
    const back = new THREE.Mesh(seatBackGeo, interiorLeatherMat);
    back.position.set(sx, 1.06, 0.22);
    back.rotation.x = -0.18;
    bodyGroup.add(back);
    const hr = new THREE.Mesh(headRestGeo, interiorLeatherMat);
    hr.position.set(sx, 1.34, 0.27);
    hr.rotation.x = -0.12;
    bodyGroup.add(hr);
  }
  const consoleGeo = track(new THREE.BoxGeometry(0.18, 0.16, 0.92));
  const centerConsole = new THREE.Mesh(consoleGeo, interiorDashMat);
  centerConsole.position.set(0, 0.84, -0.05);
  bodyGroup.add(centerConsole);

  if (!isRoadster) {
    const rearBenchGeo = track(new THREE.BoxGeometry(1.24, 0.15, 0.42));
    const rearBench = new THREE.Mesh(rearBenchGeo, interiorLeatherMat);
    rearBench.position.set(0, 0.83, 0.95);
    bodyGroup.add(rearBench);
    const rearBackGeo = track(new THREE.BoxGeometry(1.24, 0.46, 0.12));
    const rearBack = new THREE.Mesh(rearBackGeo, interiorLeatherMat);
    rearBack.position.set(0, 1.06, 1.15);
    rearBack.rotation.x = -0.16;
    bodyGroup.add(rearBack);
  }

  // 4. Model-specific roof, greenhouse & silhouette details
  const addPillar = (x: number, y: number, z: number, sx: number, sy: number, sz: number, rx = 0) => {
    const g = track(new THREE.BoxGeometry(sx, sy, sz));
    const m = new THREE.Mesh(g, isEV ? darkTrimMat : roofPaintMat);
    m.position.set(x, y, z);
    m.rotation.x = rx;
    m.castShadow = true;
    bodyGroup.add(m);
  };

  if (isRoadster) {
    // Low raked windshield frame + chrome roll hoops behind seats
    const wsTopGeo = track(new THREE.BoxGeometry(1.34, 0.045, 0.06));
    const wsTop = new THREE.Mesh(wsTopGeo, trimChromeMat);
    wsTop.position.set(0, 1.32, -0.45);
    bodyGroup.add(wsTop);
    for (const side of [-1, 1]) {
      const aGeo = track(new THREE.BoxGeometry(0.045, 0.46, 0.055));
      const ap = new THREE.Mesh(aGeo, trimChromeMat);
      ap.position.set(side * 0.65, 1.12, -0.58);
      ap.rotation.x = -0.68;
      bodyGroup.add(ap);
    }
    const frontGlassGeo = track(new THREE.PlaneGeometry(1.26, 0.48));
    const frontGlass = new THREE.Mesh(frontGlassGeo, glassMat);
    frontGlass.position.set(0, 1.13, -0.59);
    frontGlass.rotation.x = -0.78;
    bodyGroup.add(frontGlass);

    // Dark recessed cockpit tub & warm leather bolster surround
    const tubGeo = track(new THREE.BoxGeometry(1.36, 0.08, 1.05));
    const tub = new THREE.Mesh(tubGeo, wheelWellAoMat);
    tub.position.set(0, 0.99, -0.02);
    bodyGroup.add(tub);

    const cowlGeo = track(new THREE.BoxGeometry(1.42, 0.14, 0.16));
    const rearCowl = new THREE.Mesh(cowlGeo, interiorLeatherMat);
    rearCowl.position.set(0, 1.02, 0.48);
    bodyGroup.add(rearCowl);

    // Chrome dual roll hoops
    const hoopGeo = track(new THREE.TorusGeometry(0.22, 0.028, 10, 20, Math.PI));
    for (const hx of [-0.33, 0.33]) {
      const hoop = new THREE.Mesh(hoopGeo, trimChromeMat);
      hoop.position.set(hx, 1.18, 0.44);
      bodyGroup.add(hoop);
    }
  } else if (isEV) {
    // Sleek sweeping fastback glass canopy
    const roofShape = new THREE.Shape();
    roofShape.moveTo(-1.12, 1.41);
    roofShape.quadraticCurveTo(-0.35, 1.54, 0.42, 1.44);
    roofShape.lineTo(1.24, 1.0);
    roofShape.lineTo(1.06, 1.0);
    roofShape.quadraticCurveTo(0.2, 1.41, -0.96, 1.37);
    roofShape.closePath();

    const roofGeo = track(
      new THREE.ExtrudeGeometry(roofShape, {
        depth: 1.28,
        bevelEnabled: true,
        bevelThickness: 0.07,
        bevelSize: 0.03,
        bevelSegments: 5,
        curveSegments: 16,
      }),
    );
    roofGeo.translate(0, 0, -0.64);
    roofGeo.rotateY(Math.PI / 2);
    const roofCap = new THREE.Mesh(roofGeo, glassMat);
    roofCap.castShadow = true;
    bodyGroup.add(roofCap);

    for (const side of [-1, 1]) {
      addPillar(side * 0.655, 1.18, -0.58, 0.048, 0.56, 0.068, -0.82);
      addPillar(side * 0.662, 1.18, 0.14, 0.045, 0.48, 0.068, -0.05);
      addPillar(side * 0.648, 1.15, 0.88, 0.055, 0.52, 0.08, 0.72);
    }

    const frontGlassGeo = track(new THREE.PlaneGeometry(1.28, 0.62));
    const frontGlass = new THREE.Mesh(frontGlassGeo, glassMat);
    frontGlass.position.set(0, 1.19, -0.64);
    frontGlass.rotation.x = -0.88;
    bodyGroup.add(frontGlass);
  } else {
    // Classic Estate wagon roof cap + pillars + roof rack + luggage
    const spoilerGeo = track(new THREE.BoxGeometry(1.36, 0.06, 0.22));
    const spoiler = new THREE.Mesh(spoilerGeo, roofPaintMat);
    spoiler.position.set(0, 1.535, 1.48);
    spoiler.rotation.x = 0.16;
    spoiler.castShadow = true;
    bodyGroup.add(spoiler);

    const roofShape = new THREE.Shape();
    roofShape.moveTo(-1.46, 1.44);
    roofShape.lineTo(0.38, 1.44);
    roofShape.quadraticCurveTo(0.32, 1.54, 0.16, 1.55);
    roofShape.lineTo(-1.26, 1.55);
    roofShape.quadraticCurveTo(-1.42, 1.54, -1.46, 1.44);
    roofShape.closePath();

    const roofGeo = track(
      new THREE.ExtrudeGeometry(roofShape, {
        depth: 1.32,
        bevelEnabled: true,
        bevelThickness: 0.08,
        bevelSize: 0.04,
        bevelSegments: 5,
        curveSegments: 14,
      }),
    );
    roofGeo.translate(0, 0, -0.66);
    roofGeo.rotateY(Math.PI / 2);
    const roofCap = new THREE.Mesh(roofGeo, roofPaintMat);
    roofCap.castShadow = true;
    roofCap.receiveShadow = true;
    bodyGroup.add(roofCap);

    for (const side of [-1, 1]) {
      addPillar(side * 0.655, 1.2, -0.56, 0.055, 0.56, 0.068, -0.74);
      addPillar(side * 0.668, 1.2, 0.12, 0.048, 0.5, 0.068, -0.04);
      addPillar(side * 0.665, 1.2, 0.85, 0.052, 0.5, 0.075, 0.03);
      addPillar(side * 0.645, 1.19, 1.44, 0.065, 0.52, 0.095, 0.28);
    }

    const sideGlassGeo = track(
      new THREE.ShapeGeometry(
        (() => {
          const s = new THREE.Shape();
          s.moveTo(-1.44, 0.96);
          s.lineTo(0.75, 0.96);
          s.lineTo(0.32, 1.44);
          s.lineTo(-1.32, 1.44);
          s.closePath();
          return s;
        })(),
      ),
    );
    sideGlassGeo.rotateY(Math.PI / 2);
    for (const side of [-1, 1]) {
      const sg = new THREE.Mesh(sideGlassGeo, glassMat);
      sg.position.set(side * 0.702, 0, 0);
      bodyGroup.add(sg);
    }

    const frontGlassGeo = track(new THREE.PlaneGeometry(1.28, 0.62));
    const frontGlass = new THREE.Mesh(frontGlassGeo, glassMat);
    frontGlass.position.set(0, 1.2, -0.6);
    frontGlass.rotation.x = -0.82;
    bodyGroup.add(frontGlass);

    const rearGlassGeo = track(new THREE.PlaneGeometry(1.22, 0.54));
    const rearGlass = new THREE.Mesh(rearGlassGeo, glassMat);
    rearGlass.position.set(0, 1.2, 1.54);
    rearGlass.rotation.x = -0.36;
    bodyGroup.add(rearGlass);

    // Classic wooden roof rack + strapped luggage
    const rackRailGeo = track(new THREE.CylinderGeometry(0.018, 0.018, 1.38, 10));
    rackRailGeo.rotateX(Math.PI / 2);
    for (const rx of [-0.52, 0.52]) {
      const rail = new THREE.Mesh(rackRailGeo, trimChromeMat);
      rail.position.set(rx, 1.65, 0.54);
      rail.castShadow = true;
      bodyGroup.add(rail);
    }
    const slatGeo = track(new THREE.BoxGeometry(0.98, 0.024, 0.085));
    for (const sz of [0.02, 0.28, 0.54, 0.8, 1.06]) {
      const slat = new THREE.Mesh(slatGeo, woodMat);
      slat.position.set(0, 1.62, sz);
      bodyGroup.add(slat);
    }
    const footGeo = track(new THREE.BoxGeometry(0.04, 0.09, 0.04));
    for (const fx of [-0.52, 0.52]) {
      for (const fz of [0.0, 1.08]) {
        const foot = new THREE.Mesh(footGeo, trimChromeMat);
        foot.position.set(fx, 1.585, fz);
        bodyGroup.add(foot);
      }
    }
    const bagGeo = track(new THREE.CapsuleGeometry(0.175, 0.54, 8, 16));
    bagGeo.rotateZ(Math.PI / 2);
    const bag = new THREE.Mesh(bagGeo, bagMat);
    bag.position.set(-0.08, 1.755, 0.44);
    bag.rotation.y = 0.07;
    bag.scale.set(1, 0.82, 1.05);
    bag.castShadow = true;
    bodyGroup.add(bag);

    const rollGeo = track(new THREE.CylinderGeometry(0.095, 0.095, 0.78, 14));
    rollGeo.rotateZ(Math.PI / 2);
    const blanket = new THREE.Mesh(rollGeo, blanketMat);
    blanket.position.set(0.04, 1.71, 0.86);
    blanket.rotation.y = -0.05;
    blanket.castShadow = true;
    bodyGroup.add(blanket);

    const strapGeo = track(new THREE.BoxGeometry(0.04, 0.3, 0.4));
    for (const sx of [-0.26, 0.1]) {
      const strap = new THREE.Mesh(strapGeo, woodMat);
      strap.position.set(sx, 1.755, 0.44);
      bodyGroup.add(strap);
    }
  }

  // Windshield wipers
  const wiperGeo = track(new THREE.BoxGeometry(0.42, 0.018, 0.025));
  for (const wx of [-0.26, 0.2]) {
    const wiper = new THREE.Mesh(wiperGeo, darkTrimMat);
    wiper.position.set(wx, isRoadster ? 0.94 : 0.99, -0.81);
    wiper.rotation.set(-0.35, 0.08, -0.08);
    bodyGroup.add(wiper);
  }

  // 5. Chrome bumpers, grille / EV lightbar, door handles & mirrors
  const bumperGeo = track(new THREE.BoxGeometry(1.78, 0.11, 0.17));
  const frontBumper = new THREE.Mesh(bumperGeo, isEV ? paintMat : trimChromeMat);
  frontBumper.position.set(0, 0.39, -2.26);
  frontBumper.castShadow = true;
  bodyGroup.add(frontBumper);
  const rearBumper = new THREE.Mesh(bumperGeo, isEV ? paintMat : trimChromeMat);
  rearBumper.position.set(0, 0.39, 2.26);
  rearBumper.castShadow = true;
  bodyGroup.add(rearBumper);

  if (isEV) {
    // Sleek illuminated EV rear light bar + smooth closed front nose
    const barGeo = track(new THREE.BoxGeometry(1.5, 0.048, 0.04));
    const rearBar = new THREE.Mesh(barGeo, taillightMat);
    rearBar.position.set(0, 0.76, 2.23);
    bodyGroup.add(rearBar);
    const fBarGeo = track(new THREE.BoxGeometry(1.42, 0.036, 0.04));
    const fBar = new THREE.Mesh(fBarGeo, headlightMat);
    fBar.position.set(0, 0.68, -2.225);
    bodyGroup.add(fBar);
  } else {
    const overGeo = track(new THREE.BoxGeometry(0.09, 0.19, 0.1));
    for (const side of [-0.46, 0.46]) {
      const fOv = new THREE.Mesh(overGeo, trimChromeMat);
      fOv.position.set(side, 0.41, -2.31);
      bodyGroup.add(fOv);
      const rOv = new THREE.Mesh(overGeo, trimChromeMat);
      rOv.position.set(side, 0.41, 2.31);
      bodyGroup.add(rOv);
    }

    const grilleRecessGeo = track(new THREE.BoxGeometry(0.9, 0.2, 0.08));
    const grille = new THREE.Mesh(grilleRecessGeo, wheelWellAoMat);
    grille.position.set(0, 0.62, -2.2);
    bodyGroup.add(grille);
    const grilleSlatGeo = track(new THREE.BoxGeometry(0.86, 0.018, 0.07));
    for (const gy of [0.56, 0.62, 0.68]) {
      const slat = new THREE.Mesh(grilleSlatGeo, trimChromeMat);
      slat.position.set(0, gy, -2.225);
      bodyGroup.add(slat);
    }
  }

  const plateFrameGeo = track(new THREE.BoxGeometry(0.5, 0.15, 0.035));
  const plateFrame = new THREE.Mesh(plateFrameGeo, isEV ? darkTrimMat : trimChromeMat);
  plateFrame.position.set(0, 0.62, 2.215);
  bodyGroup.add(plateFrame);
  const plateGeo = track(new THREE.BoxGeometry(0.45, 0.11, 0.03));
  const plate = new THREE.Mesh(plateGeo, roofPaintMat);
  plate.position.set(0, 0.62, 2.23);
  bodyGroup.add(plate);

  const trimStripGeo = track(new THREE.BoxGeometry(0.03, 0.035, 3.88));
  const handleGeo = track(new THREE.BoxGeometry(0.045, 0.03, 0.14));
  for (const side of [-1, 1]) {
    if (!isEV) {
      const strip = new THREE.Mesh(trimStripGeo, trimChromeMat);
      strip.position.set(side * 0.915, 0.68, -0.02);
      bodyGroup.add(strip);
    }
    const handle = new THREE.Mesh(handleGeo, isEV ? darkTrimMat : trimChromeMat);
    handle.position.set(side * 0.92, 0.85, 0.05);
    bodyGroup.add(handle);
  }

  const mirrorArmGeo = track(new THREE.BoxGeometry(0.16, 0.026, 0.03));
  const mirrorShellGeo = track(new THREE.SphereGeometry(0.068, 12, 10));
  mirrorShellGeo.scale(1.15, 0.78, 0.62);
  for (const side of [-1, 1]) {
    const arm = new THREE.Mesh(mirrorArmGeo, isEV ? paintMat : trimChromeMat);
    arm.position.set(side * 0.89, 1.0, -0.6);
    bodyGroup.add(arm);
    const shell = new THREE.Mesh(mirrorShellGeo, isEV ? paintMat : trimChromeMat);
    shell.position.set(side * 0.99, 1.02, -0.6);
    bodyGroup.add(shell);
  }

  // 6. Headlights + taillights + cones + spot
  const bezelGeo = track(new THREE.TorusGeometry(0.145, 0.024, 12, 24));
  const bowlGeo = track(new THREE.CylinderGeometry(0.135, 0.08, 0.09, 18));
  bowlGeo.rotateX(Math.PI / 2);
  const coreGeo = track(new THREE.SphereGeometry(0.055, 12, 10));
  const lensGeo = track(new THREE.SphereGeometry(0.132, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.42));
  lensGeo.rotateX(-Math.PI / 2);

  const headlightSpots: THREE.SpotLight[] = [];
  const headlightCones: THREE.Mesh[] = [];
  const coneGeo = track(new THREE.ConeGeometry(1.35, 13, 12, 1, true));
  coneGeo.translate(0, -6.5, 0);
  coneGeo.rotateX(Math.PI / 2);
  const coneMat = track(
    new THREE.MeshBasicMaterial({
      color: isEV ? 0xdbeeff : 0xffe8b5,
      transparent: true,
      opacity: 0.055,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    }),
  );

  for (const side of [-1, 1]) {
    const bezel = new THREE.Mesh(bezelGeo, isEV ? darkTrimMat : trimChromeMat);
    bezel.position.set(side * 0.62, 0.68, -2.215);
    bodyGroup.add(bezel);
    const bowl = new THREE.Mesh(bowlGeo, trimChromeMat);
    bowl.position.set(side * 0.62, 0.68, -2.17);
    bodyGroup.add(bowl);
    const core = new THREE.Mesh(coreGeo, headlightCoreMat);
    core.position.set(side * 0.62, 0.68, -2.195);
    bodyGroup.add(core);
    const lens = new THREE.Mesh(lensGeo, headlightMat);
    lens.position.set(side * 0.62, 0.68, -2.175);
    bodyGroup.add(lens);

    const cone = new THREE.Mesh(coneGeo, coneMat);
    cone.position.set(side * 0.62, 0.62, -2.28);
    cone.rotation.x = -0.11;
    cone.visible = false;
    bodyGroup.add(cone);
    headlightCones.push(cone);

    if (side === 1) {
      const spot = new THREE.SpotLight(isEV ? 0xdbeeff : 0xffe3ad, 0, 52, Math.PI * 0.24, 0.65, 1.35);
      spot.position.set(0, 0.9, -2.15);
      spot.target.position.set(0, -0.5, -24);
      bodyGroup.add(spot);
      bodyGroup.add(spot.target);
      headlightSpots.push(spot);
    }
  }

  const tailFrameGeo = track(new THREE.BoxGeometry(0.36, 0.16, 0.055));
  const tailMainGeo = track(new THREE.BoxGeometry(0.16, 0.115, 0.04));
  const tailTurnGeo = track(new THREE.BoxGeometry(0.085, 0.115, 0.04));
  const tailRevGeo = track(new THREE.BoxGeometry(0.065, 0.115, 0.04));
  const tailCoreGeo = track(new THREE.SphereGeometry(0.036, 10, 8));
  for (const side of [-1, 1]) {
    const cx = side * 0.62;
    const frame = new THREE.Mesh(tailFrameGeo, isEV ? darkTrimMat : trimChromeMat);
    frame.position.set(cx, 0.72, 2.21);
    bodyGroup.add(frame);
    const mainLamp = new THREE.Mesh(tailMainGeo, taillightMat);
    mainLamp.position.set(cx - side * 0.04, 0.72, 2.226);
    bodyGroup.add(mainLamp);
    const brakeCore = new THREE.Mesh(tailCoreGeo, brakeCoreMat);
    brakeCore.position.set(cx - side * 0.04, 0.72, 2.24);
    brakeCore.scale.set(1.5, 0.9, 0.55);
    bodyGroup.add(brakeCore);
    const turnLamp = new THREE.Mesh(tailTurnGeo, amberTurnMat);
    turnLamp.position.set(cx + side * 0.095, 0.72, 2.226);
    bodyGroup.add(turnLamp);
    const revLamp = new THREE.Mesh(tailRevGeo, reverseLampMat);
    revLamp.position.set(cx - side * 0.135, 0.72, 2.226);
    bodyGroup.add(revLamp);
  }

  // 7. Twin chrome exhaust pipes + HDR emissive flames (omitted on EV Tourer!)
  const flameGroupObj = new THREE.Group();
  bodyGroup.add(flameGroupObj);
  const flameGroups: Array<{ outer: THREE.Mesh; core: THREE.Mesh; halo: THREE.Sprite; phase: number }> = [];
  let flameOuterMat: THREE.MeshBasicMaterial | null = null;
  let flameCoreMat: THREE.MeshBasicMaterial | null = null;
  let flameHaloMat: THREE.SpriteMaterial | null = null;

  if (!isEV) {
    const pipeGeo = track(new THREE.CylinderGeometry(0.046, 0.046, 0.3, 14));
    pipeGeo.rotateX(Math.PI / 2);
    const pipeInnerGeo = track(new THREE.CylinderGeometry(0.036, 0.036, 0.06, 12));
    pipeInnerGeo.rotateX(Math.PI / 2);

    const flameOuterGeo = track(new THREE.ConeGeometry(0.056, 0.42, 12, 1, true));
    flameOuterGeo.rotateX(Math.PI / 2);
    flameOuterGeo.translate(0, 0, 0.21);
    flameOuterMat = track(
      new THREE.MeshBasicMaterial({
        color: new THREE.Color(0xff6b1a).multiplyScalar(2.6),
        transparent: true,
        opacity: 0.85,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );

    const flameCoreGeo = track(new THREE.ConeGeometry(0.028, 0.26, 10, 1, true));
    flameCoreGeo.rotateX(Math.PI / 2);
    flameCoreGeo.translate(0, 0, 0.13);
    flameCoreMat = track(
      new THREE.MeshBasicMaterial({
        color: new THREE.Color(0xcceaff).multiplyScalar(4.2),
        transparent: true,
        opacity: 0.92,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );

    flameHaloMat = track(
      new THREE.SpriteMaterial({
        map: softDotTex,
        color: new THREE.Color(0xff8c2b).multiplyScalar(2.2),
        transparent: true,
        opacity: 0.55,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );

    for (const [idx, px] of ([-0.56, 0.56] as const).entries()) {
      const pipe = new THREE.Mesh(pipeGeo, trimChromeMat);
      pipe.position.set(px, 0.28, 2.22);
      bodyGroup.add(pipe);
      const pipeHole = new THREE.Mesh(pipeInnerGeo, wheelWellAoMat);
      pipeHole.position.set(px, 0.28, 2.345);
      bodyGroup.add(pipeHole);

      const outer = new THREE.Mesh(flameOuterGeo, flameOuterMat);
      outer.position.set(px, 0.28, 2.35);
      flameGroupObj.add(outer);
      const core = new THREE.Mesh(flameCoreGeo, flameCoreMat);
      core.position.set(px, 0.28, 2.35);
      flameGroupObj.add(core);
      const halo = new THREE.Sprite(flameHaloMat);
      halo.position.set(px, 0.28, 2.43);
      halo.scale.set(0.32, 0.32, 1);
      flameGroupObj.add(halo);
      flameGroups.push({ outer, core, halo, phase: idx * 2.13 });
    }
  }

  // 8. Detailed separate wheels
  const tireProfile = [
    new THREE.Vector2(0.215, -0.105),
    new THREE.Vector2(0.265, -0.125),
    new THREE.Vector2(0.325, -0.122),
    new THREE.Vector2(0.36, -0.095),
    new THREE.Vector2(0.365, -0.045),
    new THREE.Vector2(0.365, 0.045),
    new THREE.Vector2(0.36, 0.095),
    new THREE.Vector2(0.325, 0.122),
    new THREE.Vector2(0.265, 0.125),
    new THREE.Vector2(0.215, 0.105),
  ];
  const tireGeo = track(new THREE.LatheGeometry(tireProfile, 28));
  tireGeo.rotateZ(Math.PI / 2);

  const rimProfile = [
    new THREE.Vector2(0.06, -0.095),
    new THREE.Vector2(0.21, -0.095),
    new THREE.Vector2(0.22, -0.075),
    new THREE.Vector2(0.21, 0.06),
    new THREE.Vector2(0.225, 0.105),
    new THREE.Vector2(0.185, 0.108),
    new THREE.Vector2(0.165, 0.07),
    new THREE.Vector2(0.06, 0.08),
  ];
  const rimGeo = track(new THREE.LatheGeometry(rimProfile, 24));
  rimGeo.rotateZ(Math.PI / 2);

  const hubGeo = track(new THREE.CylinderGeometry(0.068, 0.078, 0.25, 16));
  hubGeo.rotateZ(Math.PI / 2);
  const spokeGeo = track(new THREE.BoxGeometry(0.028, 0.155, 0.028));
  const rotorGeo = track(new THREE.CylinderGeometry(0.165, 0.165, 0.036, 20));
  rotorGeo.rotateZ(Math.PI / 2);
  const caliperGeo = track(new THREE.BoxGeometry(0.065, 0.105, 0.075));

  const frontWheels: THREE.Group[] = [];
  const rearWheels: THREE.Group[] = [];
  const wheelMeshes: THREE.Object3D[] = [];
  const wheelPositions: Array<[number, number, number, boolean, number]> = [
    [-0.86, 0.36, -1.32, true, -1],
    [0.86, 0.36, -1.32, true, 1],
    [-0.86, 0.36, 1.32, false, -1],
    [0.86, 0.36, 1.32, false, 1],
  ];

  for (const [wx, wy, wz, isFront, side] of wheelPositions) {
    const pivot = new THREE.Group();
    pivot.position.set(wx, wy, wz);
    const caliper = new THREE.Mesh(caliperGeo, caliperMat);
    caliper.position.set(-side * 0.015, 0.06, isFront ? 0.125 : -0.125);
    pivot.add(caliper);

    const spinGroup = new THREE.Group();
    const tire = new THREE.Mesh(tireGeo, tireMat);
    tire.castShadow = true;
    tire.receiveShadow = true;
    spinGroup.add(tire);

    const rim = new THREE.Mesh(rimGeo, rimMat);
    if (side === -1) rim.rotation.y = Math.PI;
    spinGroup.add(rim);

    spinGroup.add(new THREE.Mesh(hubGeo, trimChromeMat));
    const rotor = new THREE.Mesh(rotorGeo, rotorMat);
    rotor.position.set(-side * 0.025, 0, 0);
    spinGroup.add(rotor);

    const spokeCount = isEV ? 5 : 10;
    for (let s = 0; s < spokeCount; s++) {
      const ang = (s / spokeCount) * Math.PI * 2;
      const spoke = new THREE.Mesh(spokeGeo, rimMat);
      spoke.position.set(side * 0.088, Math.cos(ang) * 0.118, Math.sin(ang) * 0.118);
      spoke.rotation.x = ang;
      spinGroup.add(spoke);
    }

    pivot.add(spinGroup);
    root.add(pivot);
    wheelMeshes.push(spinGroup);
    if (isFront) frontWheels.push(pivot);
    else rearWheels.push(pivot);
  }

  // 9. Grounded soft radial contact shadow
  const shadowGeo = track(new THREE.PlaneGeometry(2.82, 5.38));
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowMat = track(
    new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      opacity: 0.84,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    }),
  );
  const contactShadow = new THREE.Mesh(shadowGeo, shadowMat);
  contactShadow.position.set(0, 0.035, 0);
  root.add(contactShadow);

  const setPaint = (newBody: number, newRoof: number): void => {
    paintMat.color.setHex(newBody);
    archTrimMat.color.setHex(newBody).multiplyScalar(0.84);
    roofPaintMat.color.setHex(newRoof);
  };

  const setInteriorGlow = (nightAmount: number): void => {
    dashGlowMat.emissiveIntensity = 0.18 + nightAmount * 1.45;
  };

  const setInteriorView = (active: boolean): void => {
    contactShadow.visible = !active;
    flameGroupObj.visible = !active;
  };

  const updateIndependentWheels = (cFL: number, cFR: number, cRL: number, cRR: number): void => {
    const clampW = (v: number) => Math.max(-0.075, Math.min(0.075, v * 0.45));
    frontWheels[0].position.y = 0.36 + clampW(cFL);
    frontWheels[1].position.y = 0.36 + clampW(cFR);
    rearWheels[0].position.y = 0.36 + clampW(cRL);
    rearWheels[1].position.y = 0.36 + clampW(cRR);
  };

  const updateFlames = (elapsed: number, throttleNorm: number, speedMs: number, drifting: boolean): void => {
    if (isEV || !flameOuterMat || !flameCoreMat || !flameHaloMat) return;
    const speedFactor = Math.min(Math.abs(speedMs) / 28, 1);
    const intensity = Math.min(1.65, 0.34 + throttleNorm * 0.78 + speedFactor * 0.26 + (drifting ? 0.38 : 0));
    for (const fg of flameGroups) {
      const flicker =
        0.82 +
        0.18 * Math.sin(elapsed * 37.0 + fg.phase) +
        0.12 * Math.sin(elapsed * 63.0 + fg.phase * 1.7);
      const len = intensity * flicker;
      fg.outer.scale.set(0.8 + intensity * 0.28, 0.8 + intensity * 0.28, len);
      fg.core.scale.set(0.75 + intensity * 0.22, 0.75 + intensity * 0.22, len * 0.92);
      const hSize = 0.2 + intensity * 0.24 * flicker;
      fg.halo.scale.set(hSize, hSize, 1);
    }
    flameOuterMat.opacity = Math.min(0.95, 0.48 + intensity * 0.35);
    flameCoreMat.opacity = Math.min(1.0, 0.65 + intensity * 0.3);
    flameHaloMat.opacity = Math.min(0.85, 0.28 + intensity * 0.32);
  };

  return {
    root,
    bodyGroup,
    frontWheels,
    rearWheels,
    wheelMeshes,
    taillightMat,
    brakeCoreMat,
    headlightMat,
    headlightCoreMat,
    headlightSpots,
    headlightCones,
    contactShadow,
    setPaint,
    setInteriorGlow,
    setInteriorView,
    updateIndependentWheels,
    updateFlames,
    dispose: () => {
      for (const d of disposables) d.dispose();
    },
  };
}
