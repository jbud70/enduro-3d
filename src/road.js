// Procedural 3D curved & undulating highway generator for Enduro 3D
// Road progresses infinitely along track distance `s` (in meters).
// At any distance `s`, we compute deterministic smooth curve rate (yaw curvature)
// and gentle vertical hills/crests, then project a 3D ribbon mesh directly
// relative to the player's current track position!

import { clamp, lerp } from './math.js';

export const ROAD_HALF_WIDTH = 7.4; // Wide enough for 3-4 lanes of blocky arcade racing!
export const SEG_LEN = 2.6;         // Chunky segment length gives awesome speed sensation!
export const DRAW_SEGS = 86;        // ~223 meters of visible 3D highway ahead

export class RoadTrack {
  constructor() {
    this.sections = [];
    this.totalLen = 0;
    this.seed = 1337;
    this.reset();
  }

  _rand() {
    this.seed = (this.seed * 1664525 + 1013904223) >>> 0;
    return this.seed / 4294967296;
  }

  reset() {
    this.sections = [];
    this.totalLen = 0;
    this.seed = 1983; // Activision Enduro release year!
    // Opening straightaway so player eases into the race
    this._pushSection(160, 0, 0);
    this.ensureLength(2400);
  }

  _pushSection(length, curve, hill) {
    this.sections.push({
      start: this.totalLen,
      end: this.totalLen + length,
      length,
      curve, // radians per meter of road heading change (small, e.g. -0.008..+0.008)
      hill,  // vertical slope amplitude
    });
    this.totalLen += length;
  }

  ensureLength(minDist) {
    while (this.totalLen < minDist) {
      const r = this._rand();
      const difficulty = clamp(this.totalLen / 9000, 0, 1);

      if (r < 0.24) {
        // Fast straight or gentle crest
        const len = 110 + this._rand() * 140;
        const hill = (this._rand() - 0.5) * 0.16;
        this._pushSection(len, 0, hill);
      } else if (r < 0.72) {
        // Sweeping Enduro bend (left or right) + rolling hill
        const len = 150 + this._rand() * 210;
        const dir = this._rand() < 0.5 ? -1 : 1;
        const curve = dir * (0.0022 + this._rand() * (0.0038 + difficulty * 0.0022));
        const hill = (this._rand() - 0.5) * 0.20;
        this._pushSection(len, curve, hill);
      } else {
        // Exciting S-curve chicane!
        const len = 120 + this._rand() * 100;
        const dir = this._rand() < 0.5 ? -1 : 1;
        const mag = 0.0035 + this._rand() * (0.0035 + difficulty * 0.0018);
        const hill = (this._rand() - 0.5) * 0.14;
        this._pushSection(len, dir * mag, hill);
        this._pushSection(len * 0.9, -dir * mag, -hill * 0.7);
      }
    }
  }

  // Smoothly sample curvature & elevation slope at any distance s
  sampleAt(s) {
    if (s < 0) s = 0;
    this.ensureLength(s + 900);

    // Binary search section
    let lo = 0, hi = this.sections.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (this.sections[mid].end <= s) lo = mid + 1;
      else hi = mid;
    }
    const sec = this.sections[lo];
    const u = clamp((s - sec.start) / sec.length, 0, 1);

    // Smooth ease-in/out envelope so transitions between curves & hills never jerk
    const env = Math.sin(u * Math.PI);
    const smoothEnv = Math.pow(env, 0.75);

    const curve = sec.curve * smoothEnv;
    const slope = sec.hill * Math.sin(u * Math.PI * 2.0) * 0.5;
    return { curve, slope, secIndex: lo };
  }

  // Build frame-local 3D spine nodes starting slightly behind playerS up to DRAW_SEGS ahead.
  // Returns array of nodes: { s, segIdx, x, y, z, yaw, pitch, curve, slope }
  // Coordinate system: player is at z=0, road advances along -Z!
  buildVisibleSpine(playerS) {
    const baseSeg = Math.floor(playerS / SEG_LEN) - 4;
    const nodes = [];

    let x = 0;
    let y = 0;
    let z = (baseSeg * SEG_LEN) - playerS; // positive Z is behind camera, negative Z is ahead!
    // We integrate forward from playerS (index 4) and backward from playerS so player's exact
    // road slice sits cleanly at (x=0, y=0, z=0, yaw=0)!

    const count = DRAW_SEGS + 6;
    const playerLocalIdx = 4;
    const fracOffset = playerS - Math.floor(playerS / SEG_LEN) * SEG_LEN;

    // Pre-allocate
    for (let i = 0; i < count; i++) {
      nodes.push({ s: (baseSeg + i) * SEG_LEN, segIdx: baseSeg + i, x: 0, y: 0, z: 0, yaw: 0, pitch: 0, curve: 0, slope: 0 });
    }

    // Anchor node at playerLocalIdx using fractional offset
    const anchorSample = this.sampleAt(playerS);
    nodes[playerLocalIdx].x = 0;
    nodes[playerLocalIdx].y = -anchorSample.slope * fracOffset;
    nodes[playerLocalIdx].z = fracOffset;
    nodes[playerLocalIdx].yaw = 0;
    nodes[playerLocalIdx].pitch = Math.atan(anchorSample.slope);
    nodes[playerLocalIdx].curve = anchorSample.curve;
    nodes[playerLocalIdx].slope = anchorSample.slope;

    // Integrate forward (toward -Z)
    let fx = nodes[playerLocalIdx].x;
    let fy = nodes[playerLocalIdx].y;
    let fz = nodes[playerLocalIdx].z;
    let fyaw = 0;
    for (let i = playerLocalIdx + 1; i < count; i++) {
      const s = nodes[i].s;
      const smp = this.sampleAt(s);
      fyaw += smp.curve * SEG_LEN;
      const dx = Math.sin(fyaw) * SEG_LEN;
      const dz = -Math.cos(fyaw) * SEG_LEN;
      const dy = smp.slope * SEG_LEN;
      fx += dx;
      fy += dy;
      fz += dz;
      nodes[i].x = fx;
      nodes[i].y = fy;
      nodes[i].z = fz;
      nodes[i].yaw = fyaw;
      nodes[i].pitch = Math.atan(smp.slope);
      nodes[i].curve = smp.curve;
      nodes[i].slope = smp.slope;
    }

    // Integrate backward (toward +Z behind camera)
    let bx = nodes[playerLocalIdx].x;
    let by = nodes[playerLocalIdx].y;
    let bz = nodes[playerLocalIdx].z;
    let byaw = 0;
    for (let i = playerLocalIdx - 1; i >= 0; i--) {
      const s = nodes[i].s;
      const smp = this.sampleAt(s);
      byaw -= smp.curve * SEG_LEN;
      bx -= Math.sin(byaw) * SEG_LEN;
      bz += Math.cos(byaw) * SEG_LEN;
      by -= smp.slope * SEG_LEN;
      nodes[i].x = bx;
      nodes[i].y = by;
      nodes[i].z = bz;
      nodes[i].yaw = byaw;
      nodes[i].pitch = Math.atan(smp.slope);
      nodes[i].curve = smp.curve;
      nodes[i].slope = smp.slope;
    }

    return { nodes, baseSeg, playerLocalIdx };
  }

  // Convert any track coordinate (s, lateralOffset) into the current frame's 3D world position & orientation
  projectToWorld(spine, targetS, lateralOffset) {
    const fIdx = targetS / SEG_LEN - spine.baseSeg;
    const i0 = Math.floor(fIdx);
    if (i0 < 0 || i0 >= spine.nodes.length - 1) return null;
    const t = fIdx - i0;
    const a = spine.nodes[i0];
    const b = spine.nodes[i0 + 1];

    const cx = lerp(a.x, b.x, t);
    const cy = lerp(a.y, b.y, t);
    const cz = lerp(a.z, b.z, t);
    const yaw = lerp(a.yaw, b.yaw, t);
    const pitch = lerp(a.pitch, b.pitch, t);
    const curve = lerp(a.curve, b.curve, t);

    // Right vector perpendicular to road tangent
    const rx = Math.cos(yaw);
    const rz = Math.sin(yaw);

    return {
      x: cx + rx * lateralOffset,
      y: cy,
      z: cz + rz * lateralOffset,
      yaw,
      pitch,
      curve,
    };
  }
}

// Fast reusable float buffer builder for the 3D road + terrain + curbs + lane markings!
export class RoadMeshBuilder {
  constructor() {
    this.buf = new Float32Array(260000);
    this.idx = 0;
  }

  _quad(a, b, c, d, n, col, emissive = 0) {
    let i = this.idx;
    const buf = this.buf;
    // Triangle 1: a, b, c
    buf[i++] = a[0]; buf[i++] = a[1]; buf[i++] = a[2];
    buf[i++] = n[0]; buf[i++] = n[1]; buf[i++] = n[2];
    buf[i++] = col[0]; buf[i++] = col[1]; buf[i++] = col[2]; buf[i++] = emissive;

    buf[i++] = b[0]; buf[i++] = b[1]; buf[i++] = b[2];
    buf[i++] = n[0]; buf[i++] = n[1]; buf[i++] = n[2];
    buf[i++] = col[0]; buf[i++] = col[1]; buf[i++] = col[2]; buf[i++] = emissive;

    buf[i++] = c[0]; buf[i++] = c[1]; buf[i++] = c[2];
    buf[i++] = n[0]; buf[i++] = n[1]; buf[i++] = n[2];
    buf[i++] = col[0]; buf[i++] = col[1]; buf[i++] = col[2]; buf[i++] = emissive;

    // Triangle 2: a, c, d
    buf[i++] = a[0]; buf[i++] = a[1]; buf[i++] = a[2];
    buf[i++] = n[0]; buf[i++] = n[1]; buf[i++] = n[2];
    buf[i++] = col[0]; buf[i++] = col[1]; buf[i++] = col[2]; buf[i++] = emissive;

    buf[i++] = c[0]; buf[i++] = c[1]; buf[i++] = c[2];
    buf[i++] = n[0]; buf[i++] = n[1]; buf[i++] = n[2];
    buf[i++] = col[0]; buf[i++] = col[1]; buf[i++] = col[2]; buf[i++] = emissive;

    buf[i++] = d[0]; buf[i++] = d[1]; buf[i++] = d[2];
    buf[i++] = n[0]; buf[i++] = n[1]; buf[i++] = n[2];
    buf[i++] = col[0]; buf[i++] = col[1]; buf[i++] = col[2]; buf[i++] = emissive;

    this.idx = i;
  }

  build(spine, weather) {
    this.idx = 0;
    const nodes = spine.nodes;
    const hw = ROAD_HALF_WIDTH;
    const curbW = 0.72;
    const groundSpan = 125.0;
    const edgeGlow = weather.nightFactor > 0.35 ? 0.55 * weather.nightFactor : 0.0;

    for (let i = 0; i < nodes.length - 1; i++) {
      const a = nodes[i];
      const b = nodes[i + 1];

      const rxA = Math.cos(a.yaw), rzA = Math.sin(a.yaw);
      const rxB = Math.cos(b.yaw), rzB = Math.sin(b.yaw);

      // Compute upward normal tilted slightly by road slope
      const ny = Math.cos(a.pitch);
      const nz = Math.sin(a.pitch);
      const n = [0, ny, nz];

      const band = ((a.segIdx >> 1) & 1) === 0;
      const groundCol = band ? weather.groundColor : weather.groundAlt;
      const roadCol = band ? weather.roadColor : weather.roadAlt;
      const curbCol = band ? weather.curbA : weather.curbB;

      // Helper point at offset along right vector
      const pA = (off, dy = 0) => [a.x + rxA * off, a.y + dy, a.z + rzA * off];
      const pB = (off, dy = 0) => [b.x + rxB * off, b.y + dy, b.z + rzB * off];

      // Wide blocky terrain plains left & right (stepped slightly below road surface!)
      const gY = -0.14;
      this._quad(pA(-groundSpan, gY), pA(-hw - curbW, gY), pB(-hw - curbW, gY), pB(-groundSpan, gY), n, groundCol);
      this._quad(pA(hw + curbW, gY), pA(groundSpan, gY), pB(groundSpan, gY), pB(hw + curbW, gY), n, groundCol);

      // Raised chunky 3D roadside rumble curbs (adds tactile 3D depth!)
      const cY = 0.08;
      this._quad(pA(-hw - curbW, cY), pA(-hw, cY), pB(-hw, cY), pB(-hw - curbW, cY), n, curbCol, edgeGlow);
      this._quad(pA(hw, cY), pA(hw + curbW, cY), pB(hw + curbW, cY), pB(hw, cY), n, curbCol, edgeGlow);

      // Main highway asphalt / ice deck
      this._quad(pA(-hw, 0), pA(hw, 0), pB(hw, 0), pB(-hw, 0), n, roadCol);

      // Crisp white/reflector edge stripes (subtle emissive glow at night like Atari Enduro!)
      const eW = 0.24;
      this._quad(pA(-hw + 0.12, 0.02), pA(-hw + 0.12 + eW, 0.02), pB(-hw + 0.12 + eW, 0.02), pB(-hw + 0.12, 0.02), n, weather.lineColor, edgeGlow * 0.9);
      this._quad(pA(hw - 0.12 - eW, 0.02), pA(hw - 0.12, 0.02), pB(hw - 0.12, 0.02), pB(hw - 0.12 - eW, 0.02), n, weather.lineColor, edgeGlow * 0.9);

      // Dashed center/lane dividers (2 dividers = 3 classic wide racing lanes!)
      if ((a.segIdx & 3) < 2) {
        const dW = 0.18;
        const laneX = hw * 0.34;
        this._quad(pA(-laneX - dW, 0.02), pA(-laneX + dW, 0.02), pB(-laneX + dW, 0.02), pB(-laneX - dW, 0.02), n, weather.lineColor, edgeGlow * 0.4);
        this._quad(pA(laneX - dW, 0.02), pA(laneX + dW, 0.02), pB(laneX + dW, 0.02), pB(laneX - dW, 0.02), n, weather.lineColor, edgeGlow * 0.4);
      }
    }

    return this.idx;
  }
}
