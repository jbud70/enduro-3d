// Custom WebGL2 low-res retro voxel 3D renderer for Enduro 3D
// Features:
// - Pixelated internal resolution (crisp blocky Atari VCS look with true 3D depth)
// - Banded Atari-style horizon sky shader
// - Flat-shaded voxel lighting with quantized cel steps & subtle Bayer dithering
// - Dual 3D headlight cones (essential for Enduro night & dense fog phases!)
// - Emissive material channel (glowing red taillights pierce pitch-black night & fog)

const SKY_VS = `#version 300 es
precision highp float;
const vec2 POS[3] = vec2[3](
  vec2(-1.0, -1.0),
  vec2( 3.0, -1.0),
  vec2(-1.0,  3.0)
);
out vec2 vUv;
void main() {
  vec2 p = POS[gl_VertexID];
  vUv = p * 0.5 + 0.5;
  gl_Position = vec4(p, 0.9999, 1.0);
}
`;

const SKY_FS = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 fragColor;

uniform vec3 uSkyTop;
uniform vec3 uSkyMid;
uniform vec3 uSkyHorizon;
uniform vec3 uGroundColor;
uniform float uHorizonY;
uniform float uNightFactor;
uniform float uSunX;
uniform float uSunY;
uniform float uSunVisible;
uniform vec3 uSunColor;
uniform float uPixelBands;
uniform float uTime;

// Hash for crisp Atari stars
float hash21(vec2 p) {
  p = fract(p * vec2(234.34, 435.345));
  p += dot(p, p + 34.23);
  return fract(p.x * p.y);
}

void main() {
  float y = vUv.y;
  vec3 col;

  if (y < uHorizonY) {
    // Ground below horizon (distant plane fallback behind road/terrain)
    float gy = clamp((uHorizonY - y) / max(0.001, uHorizonY), 0.0, 1.0);
    // Subtle retro horizontal scan-bands on distant ground
    float gStep = floor(gy * 10.0) / 10.0;
    col = mix(uSkyHorizon * 0.85 + uGroundColor * 0.15, uGroundColor, pow(gStep, 0.45));
  } else {
    // Classic Atari VCS stepped horizontal sky bands!
    float sy = clamp((y - uHorizonY) / max(0.001, 1.0 - uHorizonY), 0.0, 1.0);
    float bandY = floor(sy * uPixelBands) / uPixelBands;
    if (bandY < 0.36) {
      col = mix(uSkyHorizon, uSkyMid, bandY / 0.36);
    } else {
      col = mix(uSkyMid, uSkyTop, (bandY - 0.36) / 0.64);
    }

    // Blocky pixel sun / moon disk in the sky (stepped pixel circle!)
    if (uSunVisible > 0.01) {
      vec2 aspectUv = vec2(vUv.x * 1.6, vUv.y);
      vec2 sunPos = vec2(uSunX * 1.6, uSunY);
      // Quantize to chunky retro pixel grid
      vec2 grid = vec2(96.0, 60.0);
      vec2 qUv = floor(aspectUv * grid) / grid;
      vec2 qSun = floor(sunPos * grid) / grid;
      float dist = length(qUv - qSun);
      float rad = 0.062;
      if (dist < rad) {
        // Horizontal Atari stripes through lower sun at sunset
        float stripe = step(0.32, fract((vUv.y - uSunY) * 52.0));
        float lower = step(vUv.y, uSunY - 0.01);
        float mask = mix(1.0, stripe, lower * 0.42);
        col = mix(col, uSunColor, uSunVisible * mask);
      } else if (dist < rad * 1.55) {
        // Soft blocky pixel halo
        col = mix(col, uSunColor, uSunVisible * 0.18);
      }
    }

    // Crisp pixel stars during dusk/night
    if (uNightFactor > 0.15 && y > uHorizonY + 0.05) {
      vec2 starCell = floor(vec2(vUv.x * 96.0 + uSunX * 18.0, vUv.y * 54.0));
      float h = hash21(starCell);
      if (h > 0.986) {
        float twinkle = 0.65 + 0.35 * sin(uTime * 3.5 + h * 100.0);
        float starBright = smoothstep(0.15, 0.75, uNightFactor) * twinkle;
        col = mix(col, vec3(0.95, 0.97, 1.0), starBright * 0.9);
      }
    }
  }

  fragColor = vec4(col, 1.0);
}
`;

const WORLD_VS = `#version 300 es
precision highp float;

layout(location = 0) in vec3 aPosition;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in vec3 aColor;
layout(location = 3) in float aEmissive;

uniform mat4 uViewProj;
uniform mat4 uModel;
uniform vec3 uColorTint;

out vec3 vWorldPos;
out vec3 vNormal;
out vec3 vColor;
out float vEmissive;
out float vDist;

void main() {
  vec4 wp = uModel * vec4(aPosition, 1.0);
  vWorldPos = wp.xyz;
  vNormal = normalize(mat3(uModel) * aNormal);
  vColor = aColor * uColorTint;
  vEmissive = aEmissive;
  vec4 clip = uViewProj * wp;
  vDist = clip.w;
  gl_Position = clip;
}
`;

const WORLD_FS = `#version 300 es
precision highp float;

in vec3 vWorldPos;
in vec3 vNormal;
in vec3 vColor;
in float vEmissive;
in float vDist;

out vec4 fragColor;

uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uAmbientColor;
uniform vec3 uFogColor;
uniform float uFogStart;
uniform float uFogEnd;
uniform float uHeadlightPower;
uniform vec3 uCarPos;
uniform vec3 uCarForward;
uniform vec3 uCarRight;
uniform float uDitherAmount;

// 4x4 Bayer ordered dithering matrix for crisp retro shading
float bayer4(vec2 p) {
  int x = int(mod(p.x, 4.0));
  int y = int(mod(p.y, 4.0));
  int idx = y * 4 + x;
  const float m[16] = float[16](
     0.0,  8.0,  2.0, 10.0,
    12.0,  4.0, 14.0,  6.0,
     3.0, 11.0,  1.0,  9.0,
    15.0,  7.0, 13.0,  5.0
  );
  return (m[idx] / 16.0) - 0.5;
}

void main() {
  vec3 N = normalize(vNormal);
  float ndl = max(dot(N, normalize(uSunDir)), 0.0);

  // Quantized 3-step retro shading keeps the chunky Atari voxel clarity
  float qDiff = floor(ndl * 3.5 + 0.35) / 3.5;
  vec3 lit = vColor * (uAmbientColor + uSunColor * qDiff);

  // Dual 3D headlight cones cast from player car in night & fog!
  if (uHeadlightPower > 0.01) {
    vec3 headLightAdd = vec3(0.0);
    for (int i = -1; i <= 1; i += 2) {
      vec3 lampPos = uCarPos + uCarRight * (float(i) * 0.65) + vec3(0.0, 0.55, 0.0) + uCarForward * 1.1;
      vec3 toFrag = vWorldPos - lampPos;
      float d = length(toFrag);
      if (d > 0.2 && d < 58.0) {
        vec3 dir = toFrag / d;
        // Slight downward tilt so headlights illuminate the road surface well
        vec3 aim = normalize(uCarForward + vec3(0.0, -0.07, 0.0));
        float cone = dot(dir, aim);
        float spot = smoothstep(0.84, 0.965, cone);
        float atten = clamp(1.0 - d / 56.0, 0.0, 1.0);
        atten = atten * atten;
        float facing = max(0.35, dot(N, -dir) * 0.65 + 0.35);
        headLightAdd += vec3(1.0, 0.95, 0.78) * spot * atten * facing * uHeadlightPower * 1.35;
      }
    }
    lit += vColor * headLightAdd + headLightAdd * 0.08;
  }

  // Emissive surfaces (taillights, headlights, retro reflectors, neon gantry)
  // Stay bright even in pitch-black night!
  vec3 baseCol = mix(lit, vColor * (1.0 + vEmissive * 0.45), clamp(vEmissive, 0.0, 1.0));

  // Distance fog — emissive lights pierce further through fog & night just like Enduro!
  float fogStart = uFogStart;
  float fogEnd = uFogEnd;
  if (vEmissive > 0.5) {
    fogStart = uFogStart * 1.6 + 8.0;
    fogEnd = uFogEnd * 2.4 + 35.0;
  }
  float fogT = clamp((vDist - fogStart) / max(0.001, fogEnd - fogStart), 0.0, 1.0);
  // Ordered dither on fog transition for authentic retro pixel look
  float b = bayer4(gl_FragCoord.xy);
  fogT = clamp(fogT + b * 0.09 * uDitherAmount, 0.0, 1.0);
  fogT = floor(fogT * 10.0 + 0.5) / 10.0;

  vec3 finalCol = mix(baseCol, uFogColor, fogT);

  // Subtle retro color quantization (Atari 2600 punchy palette feel)
  finalCol += b * (0.018 * uDitherAmount);
  finalCol = clamp(finalCol, 0.0, 1.0);

  fragColor = vec4(finalCol, 1.0);
}
`;

function compileShader(gl, type, src) {
  const s = gl.createShader(type);
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(s);
    gl.deleteShader(s);
    throw new Error('Shader compile error: ' + log);
  }
  return s;
}

function linkProgram(gl, vsSrc, fsSrc) {
  const vs = compileShader(gl, gl.VERTEX_SHADER, vsSrc);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, fsSrc);
  const p = gl.createProgram();
  gl.attachShader(p, vs);
  gl.attachShader(p, fs);
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
    const log = gl.getProgramInfoLog(p);
    throw new Error('Program link error: ' + log);
  }
  return p;
}

export class MeshBuilder {
  constructor() {
    this.data = [];
  }

  // Add a single colored quad (a,b,c,d in CCW order) with flat normal
  addQuad(a, b, c, d, n, col, emissive = 0) {
    const push = (v) => {
      this.data.push(v[0], v[1], v[2], n[0], n[1], n[2], col[0], col[1], col[2], emissive);
    };
    push(a); push(b); push(c);
    push(a); push(c); push(d);
  }

  // Add an axis-aligned 3D voxel box centered at (cx, cy, cz) with size (sx, sy, sz)
  addBox(cx, cy, cz, sx, sy, sz, col, emissive = 0, shadeSides = true) {
    const hx = sx * 0.5, hy = sy * 0.5, hz = sz * 0.5;
    const x0 = cx - hx, x1 = cx + hx;
    const y0 = cy - hy, y1 = cy + hy;
    const z0 = cz - hz, z1 = cz + hz;

    // Slight face tint variation enhances chunky 3D block legibility
    const topCol = shadeSides ? [Math.min(1, col[0] * 1.08), Math.min(1, col[1] * 1.08), Math.min(1, col[2] * 1.08)] : col;
    const botCol = shadeSides ? [col[0] * 0.65, col[1] * 0.65, col[2] * 0.65] : col;
    const sideCol = shadeSides ? [col[0] * 0.92, col[1] * 0.92, col[2] * 0.92] : col;

    // +Y (top)
    this.addQuad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], [0, 1, 0], topCol, emissive);
    // -Y (bottom)
    this.addQuad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [0, -1, 0], botCol, emissive);
    // +Z (front/rear depending on axis)
    this.addQuad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1], col, emissive);
    // -Z
    this.addQuad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [0, 0, -1], col, emissive);
    // +X (right)
    this.addQuad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [1, 0, 0], sideCol, emissive);
    // -X (left)
    this.addQuad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [-1, 0, 0], sideCol, emissive);
  }

  // Add a box where top is slightly narrower (voxel trapezoid/wedge for cars/mountains)
  addTaperedBox(cx, cy, cz, sxBot, sxTop, sy, szBot, szTop, col, emissive = 0) {
    const hxb = sxBot * 0.5, hxt = sxTop * 0.5;
    const hy = sy * 0.5;
    const hzb = szBot * 0.5, hzt = szTop * 0.5;

    const b00 = [cx - hxb, cy - hy, cz - hzb];
    const b10 = [cx + hxb, cy - hy, cz - hzb];
    const b11 = [cx + hxb, cy - hy, cz + hzb];
    const b01 = [cx - hxb, cy - hy, cz + hzb];

    const t00 = [cx - hxt, cy + hy, cz - hzt];
    const t10 = [cx + hxt, cy + hy, cz - hzt];
    const t11 = [cx + hxt, cy + hy, cz + hzt];
    const t01 = [cx - hxt, cy + hy, cz + hzt];

    const topCol = [Math.min(1, col[0] * 1.1), Math.min(1, col[1] * 1.1), Math.min(1, col[2] * 1.1)];
    const sideCol = [col[0] * 0.9, col[1] * 0.9, col[2] * 0.9];

    this.addQuad(t01, t11, t10, t00, [0, 1, 0], topCol, emissive);
    this.addQuad(b00, b10, b11, b01, [0, -1, 0], [col[0] * 0.6, col[1] * 0.6, col[2] * 0.6], emissive);
    this.addQuad(b01, b11, t11, t01, [0, 0.35, 0.93], col, emissive);
    this.addQuad(b10, b00, t00, t10, [0, 0.35, -0.93], col, emissive);
    this.addQuad(b11, b10, t10, t11, [0.93, 0.35, 0], sideCol, emissive);
    this.addQuad(b00, b01, t01, t00, [-0.93, 0.35, 0], sideCol, emissive);
  }

  toFloat32Array() {
    return new Float32Array(this.data);
  }
}

export class RetroRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    const gl = canvas.getContext('webgl2', {
      antialias: false,
      alpha: false,
      depth: true,
      powerPreference: 'high-performance',
    });
    if (!gl) {
      throw new Error('WebGL2 is required to run Enduro 3D.');
    }
    this.gl = gl;

    // Resolution presets: [width, height, label]
    this.presets = [
      { w: 320, h: 192, label: 'ATARI LO-RES (320×192)' },
      { w: 480, h: 288, label: 'RETRO CRISP (480×288)' },
      { w: 640, h: 384, label: 'HI-VOXEL (640×384)' },
    ];
    this.presetIndex = 0; // Default to iconic blocky Atari lo-res!
    this.applyResolution();

    this.skyProg = linkProgram(gl, SKY_VS, SKY_FS);
    this.worldProg = linkProgram(gl, WORLD_VS, WORLD_FS);

    this.skyLoc = {
      uSkyTop: gl.getUniformLocation(this.skyProg, 'uSkyTop'),
      uSkyMid: gl.getUniformLocation(this.skyProg, 'uSkyMid'),
      uSkyHorizon: gl.getUniformLocation(this.skyProg, 'uSkyHorizon'),
      uGroundColor: gl.getUniformLocation(this.skyProg, 'uGroundColor'),
      uHorizonY: gl.getUniformLocation(this.skyProg, 'uHorizonY'),
      uNightFactor: gl.getUniformLocation(this.skyProg, 'uNightFactor'),
      uSunX: gl.getUniformLocation(this.skyProg, 'uSunX'),
      uSunY: gl.getUniformLocation(this.skyProg, 'uSunY'),
      uSunVisible: gl.getUniformLocation(this.skyProg, 'uSunVisible'),
      uSunColor: gl.getUniformLocation(this.skyProg, 'uSunColor'),
      uPixelBands: gl.getUniformLocation(this.skyProg, 'uPixelBands'),
      uTime: gl.getUniformLocation(this.skyProg, 'uTime'),
    };

    this.worldLoc = {
      uViewProj: gl.getUniformLocation(this.worldProg, 'uViewProj'),
      uModel: gl.getUniformLocation(this.worldProg, 'uModel'),
      uColorTint: gl.getUniformLocation(this.worldProg, 'uColorTint'),
      uSunDir: gl.getUniformLocation(this.worldProg, 'uSunDir'),
      uSunColor: gl.getUniformLocation(this.worldProg, 'uSunColor'),
      uAmbientColor: gl.getUniformLocation(this.worldProg, 'uAmbientColor'),
      uFogColor: gl.getUniformLocation(this.worldProg, 'uFogColor'),
      uFogStart: gl.getUniformLocation(this.worldProg, 'uFogStart'),
      uFogEnd: gl.getUniformLocation(this.worldProg, 'uFogEnd'),
      uHeadlightPower: gl.getUniformLocation(this.worldProg, 'uHeadlightPower'),
      uCarPos: gl.getUniformLocation(this.worldProg, 'uCarPos'),
      uCarForward: gl.getUniformLocation(this.worldProg, 'uCarForward'),
      uCarRight: gl.getUniformLocation(this.worldProg, 'uCarRight'),
      uDitherAmount: gl.getUniformLocation(this.worldProg, 'uDitherAmount'),
    };

    this.emptyVao = gl.createVertexArray();
    this.identityMat = new Float32Array([
      1, 0, 0, 0,
      0, 1, 0, 0,
      0, 0, 1, 0,
      0, 0, 0, 1,
    ]);

    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.BACK);
  }

  applyResolution() {
    const p = this.presets[this.presetIndex];
    this.canvas.width = p.w;
    this.canvas.height = p.h;
    this.gl.viewport(0, 0, p.w, p.h);
    return p;
  }

  cycleResolution() {
    this.presetIndex = (this.presetIndex + 1) % this.presets.length;
    return this.applyResolution();
  }

  createStaticMesh(floatData) {
    const gl = this.gl;
    const vao = gl.createVertexArray();
    const vbo = gl.createBuffer();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, floatData, gl.STATIC_DRAW);
    this._setupAttribs(gl);
    gl.bindVertexArray(null);
    return { vao, vbo, vertexCount: floatData.length / 10 };
  }

  createDynamicMesh(maxFloats) {
    const gl = this.gl;
    const vao = gl.createVertexArray();
    const vbo = gl.createBuffer();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, maxFloats * 4, gl.DYNAMIC_DRAW);
    this._setupAttribs(gl);
    gl.bindVertexArray(null);
    return { vao, vbo, vertexCount: 0, capacity: maxFloats };
  }

  updateDynamicMesh(mesh, floatData, floatCount) {
    const gl = this.gl;
    gl.bindBuffer(gl.ARRAY_BUFFER, mesh.vbo);
    if (floatCount > mesh.capacity) {
      mesh.capacity = Math.ceil(floatCount * 1.5);
      gl.bufferData(gl.ARRAY_BUFFER, mesh.capacity * 4, gl.DYNAMIC_DRAW);
    }
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, floatData.subarray(0, floatCount));
    mesh.vertexCount = floatCount / 10;
  }

  _setupAttribs(gl) {
    const stride = 10 * 4;
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, stride, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, stride, 3 * 4);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 3, gl.FLOAT, false, stride, 6 * 4);
    gl.enableVertexAttribArray(3);
    gl.vertexAttribPointer(3, 1, gl.FLOAT, false, stride, 9 * 4);
  }

  beginFrame(skyParams) {
    const gl = this.gl;
    gl.clearColor(skyParams.fogColor[0], skyParams.fogColor[1], skyParams.fogColor[2], 1.0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    // Draw banded Atari sky background
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    gl.useProgram(this.skyProg);
    gl.uniform3fv(this.skyLoc.uSkyTop, skyParams.skyTop);
    gl.uniform3fv(this.skyLoc.uSkyMid, skyParams.skyMid);
    gl.uniform3fv(this.skyLoc.uSkyHorizon, skyParams.skyHorizon);
    gl.uniform3fv(this.skyLoc.uGroundColor, skyParams.groundColor);
    gl.uniform1f(this.skyLoc.uHorizonY, skyParams.horizonY);
    gl.uniform1f(this.skyLoc.uNightFactor, skyParams.nightFactor);
    gl.uniform1f(this.skyLoc.uSunX, skyParams.sunX);
    gl.uniform1f(this.skyLoc.uSunY, skyParams.sunY);
    gl.uniform1f(this.skyLoc.uSunVisible, skyParams.sunVisible);
    gl.uniform3fv(this.skyLoc.uSunColor, skyParams.sunDiskColor);
    gl.uniform1f(this.skyLoc.uPixelBands, skyParams.pixelBands ?? 18.0);
    gl.uniform1f(this.skyLoc.uTime, skyParams.time);
    gl.bindVertexArray(this.emptyVao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.CULL_FACE);
  }

  beginWorldPass(viewProj, env) {
    const gl = this.gl;
    gl.useProgram(this.worldProg);
    gl.uniformMatrix4fv(this.worldLoc.uViewProj, false, viewProj);
    gl.uniform3fv(this.worldLoc.uSunDir, env.sunDir);
    gl.uniform3fv(this.worldLoc.uSunColor, env.sunColor);
    gl.uniform3fv(this.worldLoc.uAmbientColor, env.ambientColor);
    gl.uniform3fv(this.worldLoc.uFogColor, env.fogColor);
    gl.uniform1f(this.worldLoc.uFogStart, env.fogStart);
    gl.uniform1f(this.worldLoc.uFogEnd, env.fogEnd);
    gl.uniform1f(this.worldLoc.uHeadlightPower, env.headlightPower);
    gl.uniform3fv(this.worldLoc.uCarPos, env.carPos);
    gl.uniform3fv(this.worldLoc.uCarForward, env.carForward);
    gl.uniform3fv(this.worldLoc.uCarRight, env.carRight);
    gl.uniform1f(this.worldLoc.uDitherAmount, env.ditherAmount ?? 1.0);
  }

  drawMesh(mesh, modelMat = null, tint = [1, 1, 1], disableCull = false) {
    if (!mesh || mesh.vertexCount <= 0) return;
    const gl = this.gl;
    if (disableCull) gl.disable(gl.CULL_FACE);
    gl.uniformMatrix4fv(this.worldLoc.uModel, false, modelMat || this.identityMat);
    gl.uniform3fv(this.worldLoc.uColorTint, tint);
    gl.bindVertexArray(mesh.vao);
    gl.drawArrays(gl.TRIANGLES, 0, mesh.vertexCount);
    if (disableCull) gl.enable(gl.CULL_FACE);
  }
}
