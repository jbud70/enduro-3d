// Procedural chunky 3D voxel models for Enduro 3D
import { MeshBuilder } from './webgl.js';
import { hexToRgb } from './math.js';

const C_BLACK = hexToRgb('#16161d');
const C_TIRE = hexToRgb('#22222c');
const C_TIRE_RIM = hexToRgb('#8a92a4');
const C_DARK_GRAY = hexToRgb('#3f4352');
const C_LIGHT_GRAY = hexToRgb('#d8dde8');
const C_WHITE = hexToRgb('#f6f8ff');
const C_RED_LIGHT = hexToRgb('#ff2020');
const C_HEADLIGHT = hexToRgb('#fff4b8');
const C_AMBER = hexToRgb('#ffaa18');
const C_VISOR = hexToRgb('#1e2438');

// Helper: add chunky voxel wheel at (x, y, z)
function addVoxelWheel(mb, x, y, z, width, height, depth) {
  mb.addBox(x, y, z, width, height, depth, C_TIRE);
  // Hubcap pixel on outer face
  const sideSign = x >= 0 ? 1 : -1;
  mb.addBox(x + sideSign * (width * 0.42), y, z, width * 0.25, height * 0.45, depth * 0.45, C_TIRE_RIM);
}

// Player's iconic Activision Enduro open-wheel Indy race car (faces -Z forward!)
// Note: in our world coords, camera looks down -Z (road extends along -Z).
export function createPlayerCarMesh(renderer) {
  const mb = new MeshBuilder();
  const body = hexToRgb('#e6ebf5');
  const stripeRed = hexToRgb('#e83828');
  const stripeGold = hexToRgb('#f8b820');
  const stripeBlue = hexToRgb('#2478e8');

  // Undertray / floor plank
  mb.addBox(0, 0.24, 0.05, 1.35, 0.16, 2.9, C_DARK_GRAY);

  // Main nose & fuselage (tapered toward front -Z)
  mb.addBox(0, 0.48, -0.85, 0.68, 0.34, 1.35, body);
  // Nose cone tip
  mb.addBox(0, 0.40, -1.62, 0.44, 0.22, 0.42, stripeRed);
  // Front wing
  mb.addBox(0, 0.24, -1.65, 1.56, 0.12, 0.36, body);
  mb.addBox(-0.76, 0.32, -1.65, 0.10, 0.26, 0.42, stripeRed);
  mb.addBox(0.76, 0.32, -1.65, 0.10, 0.26, 0.42, stripeRed);

  // Sidepods (iconic blocky Enduro shoulder silhouette)
  mb.addBox(-0.64, 0.46, 0.12, 0.44, 0.36, 1.32, body);
  mb.addBox(0.64, 0.46, 0.12, 0.44, 0.36, 1.32, body);
  // Activision-inspired racing stripes on sidepods
  mb.addBox(-0.87, 0.48, 0.12, 0.06, 0.12, 1.24, stripeRed);
  mb.addBox(0.87, 0.48, 0.12, 0.06, 0.12, 1.24, stripeRed);
  mb.addBox(-0.87, 0.36, 0.12, 0.06, 0.09, 1.24, stripeGold);
  mb.addBox(0.87, 0.36, 0.12, 0.06, 0.09, 1.24, stripeGold);

  // Engine cover & cockpit surround
  mb.addBox(0, 0.62, 0.38, 0.78, 0.42, 1.35, body);
  mb.addBox(0, 0.85, 0.50, 0.50, 0.24, 0.88, stripeBlue);
  // Center hood stripe
  mb.addBox(0, 0.67, -0.78, 0.22, 0.06, 1.28, stripeRed);

  // Cockpit recess + blocky driver helmet!
  mb.addBox(0, 0.66, -0.15, 0.54, 0.18, 0.64, C_BLACK);
  mb.addBox(0, 0.88, -0.10, 0.36, 0.34, 0.36, stripeGold); // Helmet
  mb.addBox(0, 0.88, -0.26, 0.32, 0.14, 0.10, C_VISOR);    // Visor
  // Roll hoop behind helmet
  mb.addBox(0, 1.02, 0.18, 0.42, 0.20, 0.12, C_LIGHT_GRAY);

  // Rear diffuser & exhaust pipes
  mb.addBox(0, 0.34, 1.48, 0.92, 0.26, 0.24, C_BLACK);
  mb.addBox(-0.24, 0.36, 1.60, 0.14, 0.14, 0.14, C_TIRE_RIM);
  mb.addBox(0.24, 0.36, 1.60, 0.14, 0.14, 0.14, C_TIRE_RIM);

  // Chunky Rear Wing (the classic silhouette players stare at in Enduro!)
  mb.addBox(-0.34, 0.86, 1.32, 0.10, 0.38, 0.18, C_DARK_GRAY);
  mb.addBox(0.34, 0.86, 1.32, 0.10, 0.38, 0.18, C_DARK_GRAY);
  mb.addBox(0, 1.04, 1.38, 1.68, 0.16, 0.42, stripeRed);
  mb.addBox(-0.84, 0.98, 1.38, 0.10, 0.42, 0.50, body);
  mb.addBox(0.84, 0.98, 1.38, 0.10, 0.42, 0.50, body);

  // Front headlights (emissive pixel blocks)
  mb.addBox(-0.44, 0.48, -1.46, 0.20, 0.14, 0.10, C_HEADLIGHT, 1.0, false);
  mb.addBox(0.44, 0.48, -1.46, 0.20, 0.14, 0.10, C_HEADLIGHT, 1.0, false);

  // Rear rain/tail lamps (emissive red blocks!)
  mb.addBox(-0.56, 0.52, 1.54, 0.24, 0.16, 0.10, C_RED_LIGHT, 1.0, false);
  mb.addBox(0.56, 0.52, 1.54, 0.24, 0.16, 0.10, C_RED_LIGHT, 1.0, false);

  // Iconic WIDE rear racing slicks & front open wheels
  addVoxelWheel(mb, -0.96, 0.42, 1.06, 0.48, 0.84, 0.88);
  addVoxelWheel(mb,  0.96, 0.42, 1.06, 0.48, 0.84, 0.88);
  addVoxelWheel(mb, -0.86, 0.34, -1.04, 0.34, 0.68, 0.72);
  addVoxelWheel(mb,  0.86, 0.34, -1.04, 0.34, 0.68, 0.72);

  // Suspension arms
  mb.addBox(0, 0.36, -1.04, 1.60, 0.08, 0.14, C_DARK_GRAY);
  mb.addBox(0, 0.40, 1.06, 1.72, 0.10, 0.18, C_DARK_GRAY);

  return renderer.createStaticMesh(mb.toFloat32Array());
}

// Rival car mesh (white-tinted base body so uColorTint paints each rival in vibrant Atari colors!)
// Wait: taillights should ALWAYS stay glowing red regardless of body tint!
// So we return TWO meshes per car style: { bodyMesh, lightsMesh }!
export function createRivalCarMeshes(renderer, variant = 0) {
  const bodyMb = new MeshBuilder();
  const detailMb = new MeshBuilder();

  if (variant === 0) {
    // Classic Atari Enduro Open-Wheel Racer
    bodyMb.addBox(0, 0.44, 0.05, 1.28, 0.36, 2.35, C_WHITE);
    bodyMb.addBox(0, 0.40, -1.35, 0.64, 0.26, 0.66, C_WHITE);
    bodyMb.addBox(0, 0.70, 0.36, 0.78, 0.34, 1.24, C_WHITE);
    bodyMb.addBox(0, 1.00, 1.28, 1.56, 0.14, 0.36, C_WHITE); // Rear wing
    bodyMb.addBox(-0.78, 0.94, 1.28, 0.10, 0.38, 0.44, C_WHITE);
    bodyMb.addBox(0.78, 0.94, 1.28, 0.10, 0.38, 0.44, C_WHITE);

    // Non-tinted details (cockpit, wheels, glowing taillights!)
    detailMb.addBox(0, 0.68, -0.15, 0.56, 0.22, 0.62, C_BLACK);
    detailMb.addBox(0, 0.88, -0.12, 0.34, 0.30, 0.34, C_LIGHT_GRAY);
    detailMb.addBox(0, 0.30, 1.28, 0.96, 0.24, 0.24, C_DARK_GRAY);
    detailMb.addBox(-0.34, 0.82, 1.24, 0.10, 0.34, 0.14, C_DARK_GRAY);
    detailMb.addBox(0.34, 0.82, 1.24, 0.10, 0.34, 0.14, C_DARK_GRAY);
    addVoxelWheel(detailMb, -0.90, 0.40, 0.96, 0.44, 0.80, 0.82);
    addVoxelWheel(detailMb,  0.90, 0.40, 0.96, 0.44, 0.80, 0.82);
    addVoxelWheel(detailMb, -0.82, 0.34, -0.96, 0.32, 0.66, 0.68);
    addVoxelWheel(detailMb,  0.82, 0.34, -0.96, 0.32, 0.66, 0.68);

    // ICONIC ENDURO EMISSIVE TWIN RED TAILLIGHTS (pierce pitch-black night & fog!)
    detailMb.addBox(-0.58, 0.54, 1.38, 0.30, 0.22, 0.14, C_RED_LIGHT, 1.0, false);
    detailMb.addBox( 0.58, 0.54, 1.38, 0.30, 0.22, 0.14, C_RED_LIGHT, 1.0, false);
    // Subtle front headlights
    detailMb.addBox(-0.38, 0.44, -1.68, 0.18, 0.14, 0.08, C_HEADLIGHT, 0.9, false);
    detailMb.addBox( 0.38, 0.44, -1.68, 0.18, 0.14, 0.08, C_HEADLIGHT, 0.9, false);
  } else {
    // Boxy 80s Endurance GT / Turbo Wedge
    bodyMb.addBox(0, 0.46, 0.0, 1.72, 0.46, 3.05, C_WHITE);
    bodyMb.addTaperedBox(0, 0.86, 0.12, 1.46, 1.18, 0.42, 1.65, 1.12, C_WHITE);
    bodyMb.addBox(0, 0.94, 1.34, 1.74, 0.12, 0.32, C_WHITE); // GT Spoiler

    // Dark windshield / rear glass / bumper
    detailMb.addBox(0, 0.86, -0.58, 1.24, 0.30, 0.14, C_VISOR);
    detailMb.addBox(0, 0.86, 0.82, 1.18, 0.28, 0.16, C_VISOR);
    detailMb.addBox(0, 0.30, 1.54, 1.66, 0.20, 0.14, C_DARK_GRAY);
    detailMb.addBox(-0.68, 0.78, 1.34, 0.10, 0.28, 0.18, C_DARK_GRAY);
    detailMb.addBox( 0.68, 0.78, 1.34, 0.10, 0.28, 0.18, C_DARK_GRAY);

    addVoxelWheel(detailMb, -0.88, 0.36, 0.92, 0.36, 0.72, 0.76);
    addVoxelWheel(detailMb,  0.88, 0.36, 0.92, 0.36, 0.72, 0.76);
    addVoxelWheel(detailMb, -0.88, 0.36, -0.96, 0.34, 0.70, 0.74);
    addVoxelWheel(detailMb,  0.88, 0.36, -0.96, 0.34, 0.70, 0.74);

    // ICONIC ENDURO EMISSIVE TWIN RED TAILLIGHTS
    detailMb.addBox(-0.62, 0.56, 1.58, 0.34, 0.22, 0.12, C_RED_LIGHT, 1.0, false);
    detailMb.addBox( 0.62, 0.56, 1.58, 0.34, 0.22, 0.12, C_RED_LIGHT, 1.0, false);
    detailMb.addBox(-0.56, 0.52, -1.56, 0.24, 0.16, 0.08, C_HEADLIGHT, 0.9, false);
    detailMb.addBox( 0.56, 0.52, -1.56, 0.24, 0.16, 0.08, C_HEADLIGHT, 0.9, false);
  }

  return {
    body: renderer.createStaticMesh(bodyMb.toFloat32Array()),
    detail: renderer.createStaticMesh(detailMb.toFloat32Array()),
  };
}

// Blocky voxel pine tree (tinted dynamically for green / snow / dusk)
export function createPineTreeMesh(renderer) {
  const mb = new MeshBuilder();
  const trunk = hexToRgb('#5c3c22');
  const leafDark = hexToRgb('#246834');
  const leafMid = hexToRgb('#308840');
  const leafTop = hexToRgb('#44a652');

  mb.addBox(0, 0.85, 0, 0.65, 1.7, 0.65, trunk);
  mb.addBox(0, 2.2, 0, 2.8, 1.3, 2.8, leafDark);
  mb.addBox(0, 3.4, 0, 2.1, 1.3, 2.1, leafMid);
  mb.addBox(0, 4.5, 0, 1.35, 1.1, 1.35, leafTop);
  mb.addBox(0, 5.3, 0, 0.65, 0.7, 0.65, leafTop);
  return renderer.createStaticMesh(mb.toFloat32Array());
}

// Snow-capped voxel pine tree for Blizzard phase!
export function createSnowPineMesh(renderer) {
  const mb = new MeshBuilder();
  const trunk = hexToRgb('#4a3428');
  const pine = hexToRgb('#2e5852');
  const snow = hexToRgb('#eef6ff');

  mb.addBox(0, 0.85, 0, 0.65, 1.7, 0.65, trunk);
  mb.addBox(0, 2.1, 0, 2.8, 1.1, 2.8, pine);
  mb.addBox(0, 2.75, 0, 2.6, 0.35, 2.6, snow);
  mb.addBox(0, 3.4, 0, 2.0, 1.0, 2.0, pine);
  mb.addBox(0, 4.0, 0, 1.85, 0.35, 1.85, snow);
  mb.addBox(0, 4.65, 0, 1.15, 0.9, 1.15, snow);
  return renderer.createStaticMesh(mb.toFloat32Array());
}

// Roadside reflector post (helps trace curves in pitch-black Night & Fog!)
export function createReflectorPostMesh(renderer) {
  const mb = new MeshBuilder();
  mb.addBox(0, 0.65, 0, 0.24, 1.3, 0.24, C_LIGHT_GRAY);
  mb.addBox(0, 1.08, 0.04, 0.28, 0.26, 0.28, C_AMBER, 0.95, false);
  return renderer.createStaticMesh(mb.toFloat32Array());
}

// Curve chevron sign (high-contrast retro warning on sharp bends)
export function createChevronSignMesh(renderer) {
  const mb = new MeshBuilder();
  const yellow = hexToRgb('#ffd018');
  mb.addBox(0, 0.9, 0, 0.22, 1.8, 0.22, C_DARK_GRAY);
  mb.addBox(0, 1.9, 0, 1.35, 1.25, 0.20, yellow, 0.45);
  mb.addBox(0, 1.9, 0.09, 0.65, 0.26, 0.08, C_BLACK);
  mb.addBox(0, 2.18, 0.09, 0.35, 0.24, 0.08, C_BLACK);
  mb.addBox(0, 1.62, 0.09, 0.35, 0.24, 0.08, C_BLACK);
  return renderer.createStaticMesh(mb.toFloat32Array());
}

// Blocky rock / desert mesa boulder
export function createRockMesh(renderer) {
  const mb = new MeshBuilder();
  const rock1 = hexToRgb('#8a7662');
  const rock2 = hexToRgb('#a48c72');
  mb.addBox(0, 0.7, 0, 2.2, 1.4, 1.8, rock1);
  mb.addBox(0.45, 1.5, -0.15, 1.3, 0.85, 1.2, rock2);
  return renderer.createStaticMesh(mb.toFloat32Array());
}

// Day Checkpoint / Start Checkered Arch Gantry spanning the whole highway!
export function createGantryMesh(renderer) {
  const mb = new MeshBuilder();
  const pillarCol = hexToRgb('#d8dce6');
  const red = hexToRgb('#e62e24');
  const gold = hexToRgb('#f8c020');

  // Left and right support towers (road half-width is ~7.5)
  mb.addBox(-9.4, 3.8, 0, 1.1, 7.6, 1.1, pillarCol);
  mb.addBox( 9.4, 3.8, 0, 1.1, 7.6, 1.1, pillarCol);
  mb.addBox(-9.4, 0.7, 0, 1.7, 1.4, 1.7, red);
  mb.addBox( 9.4, 0.7, 0, 1.7, 1.4, 1.7, red);

  // Overhead truss beam with Atari checkered pixel blocks!
  mb.addBox(0, 7.2, 0, 19.9, 1.5, 1.1, C_BLACK);
  const cols = 16;
  const tileW = 18.4 / cols;
  for (let i = 0; i < cols; i++) {
    const x = -9.2 + (i + 0.5) * tileW;
    const isWhiteTop = i % 2 === 0;
    mb.addBox(x, 7.55, 0.56, tileW * 0.96, 0.52, 0.14, isWhiteTop ? C_WHITE : C_BLACK, isWhiteTop ? 0.65 : 0);
    mb.addBox(x, 6.95, 0.56, tileW * 0.96, 0.52, 0.14, isWhiteTop ? C_BLACK : C_WHITE, isWhiteTop ? 0 : 0.65);
  }
  // Glowing top beacon strip
  mb.addBox(0, 8.12, 0, 18.8, 0.28, 0.5, gold, 0.85);
  return renderer.createStaticMesh(mb.toFloat32Array());
}

// Iconic Atari Enduro stepped 3D voxel mountain range!
// Built as a wide blocky stepped ridge that sits on the distant horizon and wraps/parallaxes in 3D!
export function createMountainPeakMesh(renderer, seed = 0) {
  const mb = new MeshBuilder();
  const base = hexToRgb('#8a8c98'); // Tinted by weather/daylight!
  const snowCap = hexToRgb('#f4f7ff');

  // Stepped voxel pyramid tiers (chunky Atari pixel mountain silhouette in 3D!)
  const tiers = 6 + (seed % 3);
  const maxW = 28 + (seed % 4) * 6;
  const maxD = 22 + (seed % 3) * 5;
  const stepH = 4.6 + (seed % 2) * 1.1;

  for (let i = 0; i < tiers; i++) {
    const t = i / tiers;
    const w = maxW * (1 - t * 0.84);
    const d = maxD * (1 - t * 0.80);
    const y = i * stepH + stepH * 0.5;
    const isSnow = i >= tiers - 2;
    const col = isSnow ? snowCap : [base[0] * (0.78 + t * 0.28), base[1] * (0.78 + t * 0.28), base[2] * (0.82 + t * 0.26)];
    mb.addBox(0, y, 0, w, stepH, d, col);
  }

  // Secondary shoulder sub-peak (classic Enduro jagged twin-ridge silhouette!)
  const side = seed % 2 === 0 ? 1 : -1;
  const subX = side * maxW * 0.42;
  const subTiers = Math.max(3, tiers - 2);
  for (let i = 0; i < subTiers; i++) {
    const t = i / subTiers;
    const w = maxW * 0.55 * (1 - t * 0.82);
    const d = maxD * 0.55 * (1 - t * 0.80);
    const y = i * (stepH * 0.82) + stepH * 0.41;
    const isSnow = i === subTiers - 1;
    const col = isSnow ? snowCap : [base[0] * (0.72 + t * 0.24), base[1] * (0.72 + t * 0.24), base[2] * (0.78 + t * 0.24)];
    mb.addBox(subX, y, 2.0, w, stepH * 0.82, d, col);
  }

  return renderer.createStaticMesh(mb.toFloat32Array());
}

// Single unit voxel cube (used for blocky particles: sparks, snow, exhaust, dirt spray)
export function createCubeMesh(renderer, emissive = 0) {
  const mb = new MeshBuilder();
  mb.addBox(0, 0, 0, 1, 1, 1, C_WHITE, emissive, emissive < 0.5);
  return renderer.createStaticMesh(mb.toFloat32Array());
}
