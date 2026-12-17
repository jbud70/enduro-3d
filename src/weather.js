// Authentic Activision Enduro full-day weather & time-of-day cycle!
// Every day (~92 seconds) smoothly transitions through:
// 1. DAWN BREAK    - crisp golden morning over purple peaks
// 2. CLEAR DAY     - vibrant Atari blue sky, lush green/tan terrain, crisp road
// 3. SNOW BLIZZARD - icy white road, slippery drift physics, 3D falling snow blocks
// 4. DUSK / SUNSET - iconic Atari banded magenta/orange/violet sunset
// 5. DENSE FOG     - thick grey-teal mist, short visibility, taillights emerge from fog
// 6. PITCH NIGHT   - starry black sky, dark terrain, ONLY headlights + glowing red taillights!
// 7. PRE-DAWN      - glowing indigo-rose horizon building back to Sunrise!

import { hexToRgb, lerp, lerpColor, smoothstep } from './math.js';

const PHASES = [
  {
    t: 0.00,
    name: 'DAWN',
    skyTop: hexToRgb('#2a3678'),
    skyMid: hexToRgb('#c85a6e'),
    skyHorizon: hexToRgb('#ffbe58'),
    sunDiskColor: hexToRgb('#ffe888'),
    sunY: 0.56,
    sunVisible: 0.95,
    sunColor: hexToRgb('#ffcf90'),
    ambientColor: hexToRgb('#504868'),
    fogColor: hexToRgb('#d89c78'),
    fogStart: 48,
    fogEnd: 165,
    groundColor: hexToRgb('#4e6e3e'),
    groundAlt: hexToRgb('#446036'),
    roadColor: hexToRgb('#4c4c56'),
    roadAlt: hexToRgb('#42424c'),
    lineColor: hexToRgb('#f4e890'),
    curbA: hexToRgb('#e23828'),
    curbB: hexToRgb('#f2f2f0'),
    mountainTint: hexToRgb('#7a6a8e'),
    headlightPower: 0.35,
    nightFactor: 0.25,
    grip: 1.0,
    snowIntensity: 0.0,
    fogIntensity: 0.0,
    isSnowBiome: 0.0,
  },
  {
    t: 0.14,
    name: 'CLEAR DAY',
    skyTop: hexToRgb('#1c58c4'),
    skyMid: hexToRgb('#4894e8'),
    skyHorizon: hexToRgb('#9ad4ff'),
    sunDiskColor: hexToRgb('#fff4a8'),
    sunY: 0.78,
    sunVisible: 0.95,
    sunColor: hexToRgb('#fff6dc'),
    ambientColor: hexToRgb('#6c7684'),
    fogColor: hexToRgb('#94ccf4'),
    fogStart: 62,
    fogEnd: 195,
    groundColor: hexToRgb('#4a9238'),
    groundAlt: hexToRgb('#3d7f2e'),
    roadColor: hexToRgb('#565864'),
    roadAlt: hexToRgb('#4c4e5a'),
    lineColor: hexToRgb('#f8e44c'),
    curbA: hexToRgb('#e62e24'),
    curbB: hexToRgb('#f8f8f6'),
    mountainTint: hexToRgb('#6a7c9c'),
    headlightPower: 0.0,
    nightFactor: 0.0,
    grip: 1.0,
    snowIntensity: 0.0,
    fogIntensity: 0.0,
    isSnowBiome: 0.0,
  },
  {
    t: 0.30,
    name: 'ICE & SNOW',
    skyTop: hexToRgb('#647894'),
    skyMid: hexToRgb('#98aec6'),
    skyHorizon: hexToRgb('#d8e6f4'),
    sunDiskColor: hexToRgb('#eef6ff'),
    sunY: 0.72,
    sunVisible: 0.25,
    sunColor: hexToRgb('#dceaff'),
    ambientColor: hexToRgb('#7c8ca0'),
    fogColor: hexToRgb('#cddceb'),
    fogStart: 30,
    fogEnd: 112,
    groundColor: hexToRgb('#dce8f4'),
    groundAlt: hexToRgb('#c8d8e8'),
    roadColor: hexToRgb('#a8c0d8'), // Icy snow-packed highway!
    roadAlt: hexToRgb('#98b2cc'),
    lineColor: hexToRgb('#ffffff'),
    curbA: hexToRgb('#3878c8'),
    curbB: hexToRgb('#f0f6ff'),
    mountainTint: hexToRgb('#b4c8dc'),
    headlightPower: 0.40,
    nightFactor: 0.0,
    grip: 0.44, // Iconic Enduro slippery icy steering!
    snowIntensity: 1.0,
    fogIntensity: 0.2,
    isSnowBiome: 1.0,
  },
  {
    t: 0.46,
    name: 'SUNSET',
    skyTop: hexToRgb('#2a1858'),
    skyMid: hexToRgb('#b62c64'),
    skyHorizon: hexToRgb('#ff8828'),
    sunDiskColor: hexToRgb('#ffd838'),
    sunY: 0.54,
    sunVisible: 1.0,
    sunColor: hexToRgb('#ff9c50'),
    ambientColor: hexToRgb('#543456'),
    fogColor: hexToRgb('#c8644e'),
    fogStart: 46,
    fogEnd: 158,
    groundColor: hexToRgb('#745238'),
    groundAlt: hexToRgb('#62442e'),
    roadColor: hexToRgb('#48424c'),
    roadAlt: hexToRgb('#3e3842'),
    lineColor: hexToRgb('#ffc840'),
    curbA: hexToRgb('#e84020'),
    curbB: hexToRgb('#f4d8a8'),
    mountainTint: hexToRgb('#5c3258'),
    headlightPower: 0.65,
    nightFactor: 0.35,
    grip: 0.96,
    snowIntensity: 0.0,
    fogIntensity: 0.0,
    isSnowBiome: 0.0,
  },
  {
    t: 0.60,
    name: 'DENSE FOG',
    skyTop: hexToRgb('#4c5c64'),
    skyMid: hexToRgb('#6c7e84'),
    skyHorizon: hexToRgb('#8a9ca0'),
    sunDiskColor: hexToRgb('#a4b2b6'),
    sunY: 0.50,
    sunVisible: 0.0,
    sunColor: hexToRgb('#88989c'),
    ambientColor: hexToRgb('#526066'),
    fogColor: hexToRgb('#829498'),
    fogStart: 12,
    fogEnd: 54, // Dramatic Enduro low-visibility fog wall!
    groundColor: hexToRgb('#4a5c54'),
    groundAlt: hexToRgb('#42524c'),
    roadColor: hexToRgb('#4c5458'),
    roadAlt: hexToRgb('#444c50'),
    lineColor: hexToRgb('#d8dcbe'),
    curbA: hexToRgb('#c44438'),
    curbB: hexToRgb('#c8d2d0'),
    mountainTint: hexToRgb('#607276'),
    headlightPower: 1.05,
    nightFactor: 0.25,
    grip: 0.85,
    snowIntensity: 0.0,
    fogIntensity: 1.0,
    isSnowBiome: 0.0,
  },
  {
    t: 0.74,
    name: 'MIDNIGHT',
    skyTop: hexToRgb('#04050c'),
    skyMid: hexToRgb('#080b1a'),
    skyHorizon: hexToRgb('#10162c'),
    sunDiskColor: hexToRgb('#dce6ff'), // Pale blocky moon
    sunY: 0.78,
    sunVisible: 0.75,
    sunColor: hexToRgb('#1a2238'),
    ambientColor: hexToRgb('#0b0e18'), // Pitch-dark terrain so ONLY headlights & taillights shine!
    fogColor: hexToRgb('#060812'),
    fogStart: 14,
    fogEnd: 68,
    groundColor: hexToRgb('#0a0e16'),
    groundAlt: hexToRgb('#080b12'),
    roadColor: hexToRgb('#1c202a'),
    roadAlt: hexToRgb('#161a22'),
    lineColor: hexToRgb('#5a6270'),
    curbA: hexToRgb('#4a1c1c'),
    curbB: hexToRgb('#3c424e'),
    mountainTint: hexToRgb('#121828'),
    headlightPower: 1.75, // Blazing twin 3D headlight cones!
    nightFactor: 1.0,
    grip: 0.92,
    snowIntensity: 0.0,
    fogIntensity: 0.0,
    isSnowBiome: 0.0,
  },
  {
    t: 0.90,
    name: 'NIGHT',
    skyTop: hexToRgb('#080a18'),
    skyMid: hexToRgb('#161634'),
    skyHorizon: hexToRgb('#382448'),
    sunDiskColor: hexToRgb('#dce6ff'),
    sunY: 0.70,
    sunVisible: 0.55,
    sunColor: hexToRgb('#2a2444'),
    ambientColor: hexToRgb('#161428'),
    fogColor: hexToRgb('#1c142a'),
    fogStart: 22,
    fogEnd: 92,
    groundColor: hexToRgb('#181826'),
    groundAlt: hexToRgb('#141420'),
    roadColor: hexToRgb('#262634'),
    roadAlt: hexToRgb('#20202c'),
    lineColor: hexToRgb('#7a7882'),
    curbA: hexToRgb('#6a2224'),
    curbB: hexToRgb('#545260'),
    mountainTint: hexToRgb('#281c38'),
    headlightPower: 1.35,
    nightFactor: 0.85,
    grip: 0.95,
    snowIntensity: 0.0,
    fogIntensity: 0.0,
    isSnowBiome: 0.0,
  },
];

export function sampleWeather(dayProgress) {
  const p = ((dayProgress % 1) + 1) % 1;
  let i0 = PHASES.length - 1;
  let i1 = 0;

  for (let i = 0; i < PHASES.length; i++) {
    const next = (i + 1) % PHASES.length;
    const t0 = PHASES[i].t;
    const t1 = next === 0 ? 1.0 : PHASES[next].t;
    if (p >= t0 && p < t1) {
      i0 = i;
      i1 = next;
      const span = t1 - t0;
      const rawT = span > 0 ? (p - t0) / span : 0;
      // Hold each phase cleanly for a bit, then smoothly transition!
      const u = smoothstep(0.18, 0.92, rawT);
      return blendPhases(PHASES[i0], PHASES[i1], u, rawT < 0.65 ? PHASES[i0].name : PHASES[i1].name);
    }
  }
  return blendPhases(PHASES[0], PHASES[1], 0, PHASES[0].name);
}

function blendPhases(a, b, u, label) {
  return {
    name: label,
    skyTop: lerpColor(a.skyTop, b.skyTop, u),
    skyMid: lerpColor(a.skyMid, b.skyMid, u),
    skyHorizon: lerpColor(a.skyHorizon, b.skyHorizon, u),
    sunDiskColor: lerpColor(a.sunDiskColor, b.sunDiskColor, u),
    sunY: lerp(a.sunY, b.sunY, u),
    sunVisible: lerp(a.sunVisible, b.sunVisible, u),
    sunColor: lerpColor(a.sunColor, b.sunColor, u),
    ambientColor: lerpColor(a.ambientColor, b.ambientColor, u),
    fogColor: lerpColor(a.fogColor, b.fogColor, u),
    fogStart: lerp(a.fogStart, b.fogStart, u),
    fogEnd: lerp(a.fogEnd, b.fogEnd, u),
    groundColor: lerpColor(a.groundColor, b.groundColor, u),
    groundAlt: lerpColor(a.groundAlt, b.groundAlt, u),
    roadColor: lerpColor(a.roadColor, b.roadColor, u),
    roadAlt: lerpColor(a.roadAlt, b.roadAlt, u),
    lineColor: lerpColor(a.lineColor, b.lineColor, u),
    curbA: lerpColor(a.curbA, b.curbA, u),
    curbB: lerpColor(a.curbB, b.curbB, u),
    mountainTint: lerpColor(a.mountainTint, b.mountainTint, u),
    headlightPower: lerp(a.headlightPower, b.headlightPower, u),
    nightFactor: lerp(a.nightFactor, b.nightFactor, u),
    grip: lerp(a.grip, b.grip, u),
    snowIntensity: lerp(a.snowIntensity, b.snowIntensity, u),
    fogIntensity: lerp(a.fogIntensity, b.fogIntensity, u),
    isSnowBiome: lerp(a.isSnowBiome, b.isSnowBiome, u),
  };
}
