// ENDURO 3D — Core Arcade Game Engine
// Faithful to Activision's 1983 Atari VCS classic, reimagined in chunky low-res 3D voxels!

import {
  clamp,
  hexToRgb,
  lerp,
  mat4Create,
  mat4FromTRS,
  mat4LookAt,
  mat4Multiply,
  mat4Perspective,
} from './math.js';
import { RetroRenderer } from './webgl.js';
import {
  createChevronSignMesh,
  createCubeMesh,
  createGantryMesh,
  createMountainPeakMesh,
  createPineTreeMesh,
  createPlayerCarMesh,
  createReflectorPostMesh,
  createRivalCarMeshes,
  createRockMesh,
  createSnowPineMesh,
} from './models.js';
import { ROAD_HALF_WIDTH, RoadMeshBuilder, RoadTrack, SEG_LEN } from './road.js';
import { sampleWeather } from './weather.js';
import { RetroAudio } from './audio.js';

// Classic vibrant Atari 2600 rival car palette!
const RIVAL_COLORS = [
  hexToRgb('#ffd820'), // Atari yellow
  hexToRgb('#ff4c2c'), // Bright vermilion
  hexToRgb('#28d8f0'), // Electric cyan
  hexToRgb('#50e848'), // Lime green
  hexToRgb('#f058d8'), // Hot magenta
  hexToRgb('#ff8c18'), // Vivid orange
  hexToRgb('#6490ff'), // Sky blue
  hexToRgb('#e8e8ff'), // Silver-white
];

const DAY_DURATION_SEC = 100.0; // Full 24h cycle: Dawn -> Day -> Snow -> Sunset -> Fog -> Midnight -> Dawn!
const MAX_SPEED = 94.0;         // m/s (~210 MPH retro display!)
const LANE_X = [-4.75, 0.0, 4.75]; // 3 wide, crisp lanes matching the highway's dashed dividers!

const CAMERA_MODES = [
  { name: 'CLASSIC CHASE', back: 6.4, height: 3.55, lookAhead: 26.0, lookY: 0.85, fov: 60 },
  { name: 'HIGH CHASE',    back: 8.2, height: 5.20, lookAhead: 30.0, lookY: 0.55, fov: 58 },
  { name: 'HOOD / COCKPIT',back: 0.25, height: 1.60, lookAhead: 28.0, lookY: 1.00, fov: 66 },
];

export class EnduroGame {
  constructor(canvas, ui) {
    this.canvas = canvas;
    this.ui = ui;
    this.renderer = new RetroRenderer(canvas);
    this.audio = new RetroAudio();
    this.track = new RoadTrack();
    this.roadBuilder = new RoadMeshBuilder();
    this.roadMesh = this.renderer.createDynamicMesh(260000);

    // Build all chunky 3D voxel meshes
    this.meshes = {
      playerCar: createPlayerCarMesh(this.renderer),
      rivals: [
        createRivalCarMeshes(this.renderer, 0),
        createRivalCarMeshes(this.renderer, 1),
      ],
      pine: createPineTreeMesh(this.renderer),
      snowPine: createSnowPineMesh(this.renderer),
      post: createReflectorPostMesh(this.renderer),
      chevron: createChevronSignMesh(this.renderer),
      rock: createRockMesh(this.renderer),
      gantry: createGantryMesh(this.renderer),
      mountains: [
        createMountainPeakMesh(this.renderer, 0),
        createMountainPeakMesh(this.renderer, 1),
        createMountainPeakMesh(this.renderer, 2),
        createMountainPeakMesh(this.renderer, 3),
      ],
      cube: createCubeMesh(this.renderer, 0.0),
      glowCube: createCubeMesh(this.renderer, 1.0),
    };

    // Horizon 3D mountain ring placements (wrap infinitely as you curve!)
    this.mountainDefs = [];
    for (let i = 0; i < 16; i++) {
      const ang = (i / 16) * Math.PI * 2;
      this.mountainDefs.push({
        angle: ang,
        dist: 142 + (i % 3) * 16,
        meshIdx: i % this.meshes.mountains.length,
        scaleY: 0.85 + ((i * 7) % 5) * 0.22,
        scaleX: 0.95 + ((i * 3) % 4) * 0.22,
      });
    }

    // Reusable matrices
    this.projMat = mat4Create();
    this.viewMat = mat4Create();
    this.viewProjMat = mat4Create();
    this.modelMat = mat4Create();

    // State
    this.mode = 'title'; // 'title' | 'playing' | 'paused' | 'gameover'
    this.cameraModeIdx = 0;
    this.crtEnabled = true;
    this.settingsOpen = false;
    this.pausedBySettings = false;
    this.keys = {};
    this.time = 0;
    this.lastFrameTs = 0;
    this.bannerTimer = 0;
    this.bannerText = '';
    this.bannerSub = '';
    this.highScoreDays = Number(localStorage.getItem('enduro3d_best_day') || 1);
    this.highScoreKm = Number(localStorage.getItem('enduro3d_best_km') || 0);

    // Entities
    this.rivals = [];
    this.particles = [];
    this.snowflakes = [];
    this.gantryS = 0;

    this._initSnowflakes();
    this._resetRun(true);
    this._bindInputs();
    this._syncSettingsUI();
  }

  _initSnowflakes() {
    this.snowflakes = [];
    for (let i = 0; i < 95; i++) {
      this.snowflakes.push({
        x: (Math.random() - 0.5) * 34,
        y: Math.random() * 14 + 0.3,
        z: -Math.random() * 52 - 2,
        vy: 3.5 + Math.random() * 3.5,
        vx: (Math.random() - 0.5) * 3.2,
        size: 0.14 + Math.random() * 0.14,
      });
    }
  }

  _resetRun(forTitle = false) {
    this.track.reset();
    this.player = {
      s: 20,
      x: 0,
      vx: 0,
      speed: forTitle ? 64 : 0,
      steerVisual: 0,
      pitchVisual: 0,
      rollVisual: 0,
      shake: 0,
      crashCooldown: 0,
      offRoad: false,
      skidding: 0,
      headingAccum: 0, // Accumulated road yaw for mountain/sun horizon parallax!
      gear: 1,
    };

    this.day = 1;
    this.dayTime = forTitle ? 0.14 : 0.05; // Start right as bright dawn rises!
    this.dayQuota = 150;
    this.carsToPass = this.dayQuota;
    this.totalPassed = 0;
    this.odometerKm = 0;
    this.qualified = false;
    this.nextSpawnS = 68;
    this.gantryS = 44; // Start line checkered arch right ahead!
    this.rivals = [];
    this.particles = [];
    this.bannerTimer = 0;

    // Seed clean, well-spaced initial traffic down the 3-lane highway
    for (let i = 0; i < 6; i++) {
      this._spawnTrafficWave(true);
    }
  }

  startGame() {
    this.audio.unlock();
    this.settingsOpen = false;
    this.pausedBySettings = false;
    this._syncFlyoutUI();
    this._resetRun(false);
    this.mode = 'playing';
    this._showBanner('DAY 1 — START!', 'PASS 150 CARS BEFORE DAWN');
    this.audio.playFanfare('day');
    this._updateOverlays();
  }

  togglePause() {
    if (this.settingsOpen) {
      this.closeSettings();
      return;
    }
    if (this.mode === 'playing') {
      this.mode = 'paused';
      this.pausedBySettings = false;
      this.audio.updateEngine(0, 1, false, 0, false, 0);
      this._updateOverlays();
    } else if (this.mode === 'paused') {
      this.mode = 'playing';
      this._updateOverlays();
    }
  }

  openSettings() {
    if (this.settingsOpen) return;
    this.settingsOpen = true;
    if (this.mode === 'playing') {
      this.mode = 'paused';
      this.pausedBySettings = true;
      this.audio.updateEngine(0, 1, false, 0, false, 0);
    } else {
      this.pausedBySettings = false;
    }
    this._syncFlyoutUI();
    this._updateOverlays();
  }

  closeSettings() {
    if (!this.settingsOpen) return;
    this.settingsOpen = false;
    if (this.pausedBySettings && this.mode === 'paused') {
      this.mode = 'playing';
    }
    this.pausedBySettings = false;
    this._syncFlyoutUI();
    this._updateOverlays();
  }

  toggleSettings() {
    if (this.settingsOpen) this.closeSettings();
    else this.openSettings();
  }

  _syncFlyoutUI() {
    if (this.ui.settingsFlyout) {
      this.ui.settingsFlyout.classList.toggle('open', this.settingsOpen);
      this.ui.settingsFlyout.setAttribute('aria-hidden', String(!this.settingsOpen));
    }
    if (this.ui.settingsBackdrop) {
      this.ui.settingsBackdrop.classList.toggle('hidden', !this.settingsOpen);
    }
    if (this.ui.btnSettings) {
      this.ui.btnSettings.setAttribute('aria-expanded', String(this.settingsOpen));
    }
    if (this.ui.flyoutStatus) {
      this.ui.flyoutStatus.textContent =
        this.mode === 'paused' ? 'GAME PAUSED' : 'OPTIONS';
    }
    if (this.ui.btnFlyoutResume) {
      this.ui.btnFlyoutResume.textContent =
        this.pausedBySettings ? 'RESUME RACE' : 'CLOSE';
    }
  }

  cycleCamera() {
    this.cameraModeIdx = (this.cameraModeIdx + 1) % CAMERA_MODES.length;
    this._syncSettingsUI();
  }

  cycleResolution() {
    const p = this.renderer.cycleResolution();
    this._syncSettingsUI();
    return p;
  }

  toggleCRT() {
    this.crtEnabled = !this.crtEnabled;
    document.body.classList.toggle('crt-off', !this.crtEnabled);
    this._syncSettingsUI();
  }

  toggleMute() {
    this.audio.unlock();
    this.audio.toggleMute();
    this._syncSettingsUI();
  }

  // Optional debug/preview jump to next weather phase (handy via HUD button or key 'N')
  jumpWeatherPhase() {
    const steps = [0.02, 0.16, 0.32, 0.48, 0.62, 0.76];
    let next = steps[0];
    for (const s of steps) {
      if (s > this.dayTime + 0.04) {
        next = s;
        break;
      }
    }
    this.dayTime = next;
    const w = sampleWeather(this.dayTime);
    this._showBanner(w.name, 'WEATHER PHASE PREVIEW');
  }

  _syncSettingsUI() {
    if (this.ui.valCam) this.ui.valCam.textContent = CAMERA_MODES[this.cameraModeIdx].name.split(' ')[0];
    if (this.ui.valRes) {
      const p = this.renderer.presets[this.renderer.presetIndex];
      this.ui.valRes.textContent = `${p.w}×${p.h}`;
    }
    if (this.ui.valCrt) this.ui.valCrt.textContent = this.crtEnabled ? 'ON' : 'OFF';
    if (this.ui.valMute) this.ui.valMute.textContent = this.audio.muted ? 'OFF' : 'ON';
  }

  _updateOverlays() {
    this.ui.titleOverlay.classList.toggle('hidden', this.mode !== 'title');
    this.ui.pauseOverlay.classList.toggle('hidden', this.mode !== 'paused' || this.settingsOpen);
    this.ui.gameoverOverlay.classList.toggle('hidden', this.mode !== 'gameover');
  }

  _showBanner(title, sub = '', duration = 2.6) {
    this.bannerText = title;
    this.bannerSub = sub;
    this.bannerTimer = duration;
  }

  _bindInputs() {
    window.addEventListener('keydown', (e) => {
      const code = e.code;
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(code)) {
        e.preventDefault();
      }
      this.keys[code] = true;

      if (code === 'Enter' || (code === 'Space' && this.mode === 'title')) {
        if (this.settingsOpen) {
          this.closeSettings();
        } else if (this.mode === 'title' || this.mode === 'gameover') {
          this.startGame();
        } else if (this.mode === 'paused') {
          this.togglePause();
        }
      } else if (code === 'Escape') {
        if (this.settingsOpen) this.closeSettings();
        else if (this.mode === 'playing' || this.mode === 'paused') this.togglePause();
      } else if (code === 'KeyP') {
        if (this.mode === 'playing' || this.mode === 'paused') this.togglePause();
      } else if (code === 'KeyC') {
        this.cycleCamera();
      } else if (code === 'KeyR') {
        this.cycleResolution();
      } else if (code === 'KeyV') {
        this.toggleCRT();
      } else if (code === 'KeyM') {
        this.toggleMute();
      }
    });

    window.addEventListener('keyup', (e) => {
      this.keys[e.code] = false;
    });

    // Touch / pointer steering buttons if user clicks on mobile or tablet
    const bindHold = (el, keyName) => {
      if (!el) return;
      const down = (e) => { e.preventDefault(); this.audio.unlock(); this.keys[keyName] = true; };
      const up = (e) => { e.preventDefault(); this.keys[keyName] = false; };
      el.addEventListener('pointerdown', down);
      el.addEventListener('pointerup', up);
      el.addEventListener('pointerleave', up);
      el.addEventListener('pointercancel', up);
    };
    bindHold(this.ui.touchLeft, 'TouchLeft');
    bindHold(this.ui.touchRight, 'TouchRight');
    bindHold(this.ui.touchGas, 'TouchGas');
    bindHold(this.ui.touchBrake, 'TouchBrake');
  }

  _getInput() {
    // Support both Keyboard and Gamepad!
    let steer = 0;
    let accel = false;
    let brake = false;

    if (this.keys.ArrowLeft || this.keys.KeyA || this.keys.TouchLeft) steer -= 1;
    if (this.keys.ArrowRight || this.keys.KeyD || this.keys.TouchRight) steer += 1;
    if (this.keys.ArrowUp || this.keys.KeyW || this.keys.Space || this.keys.TouchGas) accel = true;
    if (this.keys.ArrowDown || this.keys.KeyS || this.keys.TouchBrake) brake = true;

    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    for (const gp of pads) {
      if (!gp) continue;
      if (Math.abs(gp.axes[0]) > 0.18) steer = clamp(steer + gp.axes[0], -1, 1);
      if (gp.buttons[14]?.pressed) steer -= 1;
      if (gp.buttons[15]?.pressed) steer += 1;
      if (gp.buttons[0]?.pressed || gp.buttons[7]?.pressed) accel = true;
      if (gp.buttons[1]?.pressed || gp.buttons[6]?.pressed) brake = true;
    }

    return { steer: clamp(steer, -1, 1), accel, brake };
  }

  _spawnTrafficWave(initialSeed = false) {
    // Fair Atari Enduro 3-lane traffic:
    // - Generous spacing between waves so cars never bunch into walls
    // - At most 2 cars side-by-side (ALWAYS leaving at least 1 full 4.75m open lane!)
    // - Uniform cruising speed band so rear waves never pile into front waves
    const dayProgressScale = clamp((this.day - 1) * 0.22, 0, 1);
    const spacing = lerp(31.0, 23.0, dayProgressScale) + Math.random() * 10.0;
    if (initialSeed) {
      this.nextSpawnS += spacing;
    } else {
      const farthestS = this.rivals.reduce((m, r) => Math.max(m, r.s), this.player.s + 135);
      this.nextSpawnS = Math.max(this.nextSpawnS + spacing, farthestS + spacing * 0.85, this.player.s + 160);
    }

    // Mostly single cars (76% on Day 1) with occasional 2-car staggered pairs (never 3!)
    const twoCars = Math.random() < (0.24 + Math.min(0.18, (this.day - 1) * 0.05));
    const lanes = [0, 1, 2];
    for (let i = lanes.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [lanes[i], lanes[j]] = [lanes[j], lanes[i]];
    }

    const waveBaseSpeed = (37 + (this.day - 1) * 1.8) + (Math.random() - 0.5) * 3.0;
    const count = twoCars ? 2 : 1;
    for (let k = 0; k < count; k++) {
      const laneIdx = lanes[k];
      const baseX = LANE_X[laneIdx];
      this.rivals.push({
        s: this.nextSpawnS + k * (4.5 + Math.random() * 4.5), // Slight stagger makes pairs feel natural!
        laneIdx,
        x: baseX,
        targetX: baseX,
        laneTimer: 3.0 + Math.random() * 4.0,
        speed: waveBaseSpeed,
        variant: Math.random() < 0.65 ? 0 : 1,
        color: RIVAL_COLORS[Math.floor(Math.random() * RIVAL_COLORS.length)],
        passed: false,
      });
    }
  }

  _spawnParticles(x, y, z, count, color, speedScale = 1, emissive = false, life = 0.45) {
    for (let i = 0; i < count; i++) {
      if (this.particles.length > 160) this.particles.shift();
      this.particles.push({
        x: x + (Math.random() - 0.5) * 0.6,
        y: y + Math.random() * 0.4,
        z: z + (Math.random() - 0.5) * 0.6,
        vx: (Math.random() - 0.5) * 7.5 * speedScale,
        vy: (2.2 + Math.random() * 5.2) * speedScale,
        vz: (Math.random() - 0.3) * 8.0 * speedScale,
        size: 0.16 + Math.random() * 0.22,
        color,
        emissive,
        life,
        maxLife: life,
      });
    }
  }

  _update(dt) {
    this.time += dt;
    if (this.bannerTimer > 0) this.bannerTimer = Math.max(0, this.bannerTimer - dt);

    const isTitle = this.mode === 'title';
    const isPlaying = this.mode === 'playing';
    if (!isTitle && !isPlaying) return;

    // Advance 24-hour Enduro day cycle
    const cycleRate = isTitle ? 1 / 46.0 : 1 / DAY_DURATION_SEC;
    const prevDayTime = this.dayTime;
    this.dayTime += dt * cycleRate;

    // Check Dawn Break -> End of Day evaluation!
    if (this.dayTime >= 1.0) {
      this.dayTime -= 1.0;
      if (isPlaying) {
        if (this.qualified || this.carsToPass <= 0) {
          // Advance to Next Day!
          this.day += 1;
          this.dayQuota = this.day === 2 ? 200 : 250;
          this.carsToPass = this.dayQuota;
          this.qualified = false;
          this.gantryS = this.player.s + 145;
          if (this.day > this.highScoreDays) {
            this.highScoreDays = this.day;
            localStorage.setItem('enduro3d_best_day', String(this.highScoreDays));
          }
          this._showBanner(`DAWN — DAY ${this.day}!`, `PASS ${this.carsToPass} CARS TO QUALIFY`, 3.4);
          this.audio.playFanfare('day');
        } else {
          // Did not pass enough cars before dawn -> GAME OVER!
          this.mode = 'gameover';
          this.audio.updateEngine(0, 1, false, 0, false, 0);
          this.audio.playFanfare('gameover');
          this._finishGameOver();
          return;
        }
      }
    }

    const weather = sampleWeather(this.dayTime);
    const p = this.player;
    const roadSample = this.track.sampleAt(p.s);

    // Determine controls (Auto-pilot during Title Attract Mode!)
    let input;
    if (isTitle) {
      // Smooth demo autopilot dodging rivals
      let desiredX = Math.sin(this.time * 0.45) * 3.2;
      for (const r of this.rivals) {
        const dz = r.s - p.s;
        if (dz > 2 && dz < 36 && Math.abs(r.x - p.x) < 2.5) {
          desiredX = r.x > 0 ? -4.2 : 4.2;
          break;
        }
      }
      input = {
        steer: clamp((desiredX - p.x) * 0.55, -1, 1),
        accel: p.speed < 72,
        brake: false,
      };
    } else {
      input = this._getInput();
    }

    // Acceleration, braking & off-road drag
    const grip = weather.grip; // ~1.0 clear, ~0.44 icy snow!
    p.offRoad = Math.abs(p.x) > ROAD_HALF_WIDTH - 0.55;
    const maxSpd = p.offRoad ? MAX_SPEED * 0.54 : MAX_SPEED;

    if (p.crashCooldown > 0) {
      p.crashCooldown = Math.max(0, p.crashCooldown - dt);
    }

    // Original Atari VCS Enduro speed-hold throttle:
    // Hold Up to accelerate; release to hold that exact speed.
    // Hold Down to decelerate; release to hold that exact speed.
    if (input.brake) {
      p.speed -= (68 * (0.45 + grip * 0.55)) * dt;
    } else if (input.accel) {
      const accelForce = p.speed < 36 ? 48 : p.speed < 70 ? 31 : 19;
      p.speed += accelForce * (0.7 + grip * 0.3) * dt;
    }
    // No coasting drag when neither Up nor Down is pressed — speed stays where you set it!

    if (p.offRoad && p.speed > maxSpd) {
      p.speed -= 42 * dt;
    }
    p.speed = clamp(p.speed, 0, MAX_SPEED);

    // Virtual 4-speed gearbox for HUD & classic Atari engine pitch!
    const spdRatio = p.speed / MAX_SPEED;
    p.gear = spdRatio < 0.25 ? 1 : spdRatio < 0.52 ? 2 : spdRatio < 0.78 ? 3 : 4;

    // Lateral steering + centrifugal curve pull + icy snow drift physics!
    const steerAuthority = 13.8 * (0.35 + 0.65 * clamp(p.speed / 28, 0, 1));
    const targetVx = input.steer * steerAuthority;

    // In clear weather, lateral velocity snaps crisply; in snow/ice, momentum slides!
    const lateralResponse = lerp(2.2, 13.5, grip);
    p.vx = lerp(p.vx, targetVx, 1 - Math.exp(-lateralResponse * dt));

    // Centrifugal force pushes car outward on curves at high speed (true Enduro feel!)
    const centrifugal = -roadSample.curve * p.speed * p.speed * 0.52;
    p.x += (p.vx + centrifugal) * dt;

    // Hard guardrail shoulder boundary
    const maxLateral = ROAD_HALF_WIDTH + 3.2;
    if (Math.abs(p.x) > maxLateral) {
      p.x = Math.sign(p.x) * maxLateral;
      p.vx *= -0.25;
      p.speed *= 0.94;
    }

    // Track skid intensity (ice slides, hard turns, braking)
    const slip = Math.abs(targetVx - p.vx) / 10 + (input.brake && p.speed > 25 ? 0.55 : 0);
    p.skidding = clamp(slip * (1.25 - grip * 0.65), 0, 1);

    // Advance along road & accumulate heading for horizon mountain parallax!
    const ds = p.speed * dt;
    p.s += ds;
    p.headingAccum += roadSample.curve * ds;
    if (isPlaying) {
      this.odometerKm += ds / 1000;
      if (this.odometerKm > this.highScoreKm) {
        this.highScoreKm = this.odometerKm;
        localStorage.setItem('enduro3d_best_km', this.highScoreKm.toFixed(1));
      }
    }

    // Visual body lean, pitch & shake
    p.steerVisual = lerp(p.steerVisual, input.steer * 0.22 + (p.vx - targetVx) * 0.015, 1 - Math.exp(-12 * dt));
    p.rollVisual = lerp(p.rollVisual, -input.steer * 0.065 * clamp(spdRatio, 0.2, 1), 1 - Math.exp(-10 * dt));
    const gainingSpeed = input.accel && !input.brake && p.speed < maxSpd - 1.5;
    p.pitchVisual = lerp(p.pitchVisual, (gainingSpeed ? -0.025 : input.brake ? 0.045 : 0), 1 - Math.exp(-10 * dt));
    p.shake = Math.max(0, p.shake - dt * 2.6);

    // Emit subtle voxel tire spray / exhaust cubes
    if (p.speed > 18 && Math.random() < (p.offRoad ? 0.85 : p.skidding > 0.25 ? 0.65 : 0.22)) {
      const sprayCol = weather.isSnowBiome > 0.5
        ? [0.92, 0.96, 1.0]
        : p.offRoad
        ? [0.58, 0.48, 0.34]
        : [0.75, 0.78, 0.84];
      this._spawnParticles(p.x + (Math.random() < 0.5 ? -0.95 : 0.95), 0.15, 1.4, 1, sprayCol, 0.45, false, 0.28);
    }

    // Spawn ahead traffic waves continuously (capped cleanly so track never floods)
    while (this.nextSpawnS < p.s + 245 && this.rivals.length < 18) {
      this._spawnTrafficWave();
    }

    // Update rival cars, anti-bunching wall prevention, passing counter, and fair collisions!
    for (let i = this.rivals.length - 1; i >= 0; i--) {
      const r = this.rivals[i];

      // Anti-bunching rule: never let a faster rival pile up into a slower wave ahead!
      let effectiveSpeed = r.speed;
      for (let j = 0; j < this.rivals.length; j++) {
        if (i === j) continue;
        const other = this.rivals[j];
        const gap = other.s - r.s;
        if (gap > 0 && gap < 26) {
          // Match slower car's speed if in same lane OR if 2 cars already occupy the band ahead
          const sameLane = Math.abs(other.targetX - r.targetX) < 2.5;
          if (sameLane || gap < 22) {
            effectiveSpeed = Math.min(effectiveSpeed, other.speed - (gap < 14 ? 4.0 : 0.5));
          }
        }
      }
      r.s += Math.max(24, effectiveSpeed) * dt;

      // Occasional gentle lane changes ONLY far ahead (>65m) and NEVER sealing all 3 lanes!
      r.laneTimer -= dt;
      if (r.laneTimer <= 0 && r.s > p.s + 65) {
        r.laneTimer = 3.2 + Math.random() * 4.5;
        if (Math.random() < 0.25) {
          const newLaneIdx = Math.floor(Math.random() * LANE_X.length);
          const newLane = LANE_X[newLaneIdx];
          const nearby = this.rivals.filter((o) => o !== r && Math.abs(o.s - r.s) < 28);
          // Require target lane empty AND at most 1 other car in this 28m longitudinal band!
          const laneOccupied = nearby.some((o) => Math.abs(o.targetX - newLane) < 2.6);
          if (!laneOccupied && nearby.length < 2) {
            r.laneIdx = newLaneIdx;
            r.targetX = newLane;
          }
        }
      }
      r.x = lerp(r.x, r.targetX, 1 - Math.exp(-3.0 * dt));

      // Overtake & Re-pass detection (Iconic Atari Enduro mechanic!)
      if (!r.passed && r.s < p.s - 1.2) {
        r.passed = true;
        if (isPlaying) {
          this.totalPassed += 1;
          if (this.carsToPass > 0) {
            this.carsToPass -= 1;
            this.audio.playPass(true);
            if (this.carsToPass === 0 && !this.qualified) {
              this.qualified = true;
              this._showBanner('CHECKERED FLAG!', 'QUOTA MET — SURVIVE TO DAWN!', 3.2);
              this.audio.playFanfare('quota');
            }
          } else {
            this.audio.playPass(true);
          }
        }
      } else if (r.passed && r.s > p.s + 1.5) {
        // A rival passed YOU back after you slowed down or crashed!
        r.passed = false;
        if (isPlaying && !this.qualified) {
          this.carsToPass += 1;
          this.audio.playPass(false);
        }
      }

      // Collision check (crisp, fair arcade hitbox so close overtakes feel awesome!)
      const dsCar = r.s - p.s;
      const dxCar = r.x - p.x;
      if (Math.abs(dsCar) < 2.65 && Math.abs(dxCar) < 1.65 && p.crashCooldown <= 0 && isPlaying) {
        p.crashCooldown = 0.42;
        p.shake = 1.0;
        // Knock player speed down & bounce sideways cleanly (classic Enduro recovery!)
        p.speed = Math.max(12, Math.min(p.speed * 0.42, r.speed * 0.78));
        const pushDir = dxCar >= 0 ? -1 : 1;
        p.vx = pushDir * 11.5;
        p.x += pushDir * 0.55;
        // Nudge rival ahead slightly so you don't get stuck inside it
        r.s = Math.max(r.s, p.s + 3.2);
        this.audio.playCrash();
        this._spawnParticles(
          (p.x + r.x) * 0.5,
          0.65,
          -dsCar * 0.5,
          14,
          [1.0, 0.72, 0.16],
          1.35,
          true,
          0.52
        );
      }

      // Prune far-behind cars
      if (r.s < p.s - 45) {
        this.rivals.splice(i, 1);
      }
    }

    // Update 3D particles
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const pt = this.particles[i];
      pt.life -= dt;
      if (pt.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.z += (pt.vz + p.speed * 0.55) * dt;
      pt.vy -= 14.5 * dt;
      if (pt.y < 0.08) {
        pt.y = 0.08;
        pt.vy *= -0.35;
      }
    }

    // Update 3D blizzard snow blocks streaming at camera!
    if (weather.snowIntensity > 0.05) {
      const windSpeed = p.speed * 0.82 + 12;
      for (const fl of this.snowflakes) {
        fl.z += windSpeed * dt;
        fl.y -= fl.vy * dt;
        fl.x += (fl.vx - roadSample.curve * p.speed * 1.4) * dt;
        if (fl.z > 4 || fl.y < 0) {
          fl.z = -52 - Math.random() * 14;
          fl.y = 2.0 + Math.random() * 12;
          fl.x = p.x + (Math.random() - 0.5) * 38;
        }
      }
    }

    // Update Atari engine & skid audio
    this.audio.updateEngine(spdRatio, p.gear, isPlaying, p.skidding, p.offRoad, weather.snowIntensity);

    // Notify phase changes cleanly on major weather shifts
    if (isPlaying) {
      const prevW = sampleWeather(prevDayTime);
      if (prevW.name !== weather.name && this.bannerTimer <= 0) {
        const subMap = {
          'ICE & SNOW': 'WATCH FOR SLIPPERY ICE!',
          'SUNSET': 'NIGHT IS FALLING...',
          'DENSE FOG': 'LOW VISIBILITY — WATCH TAILLIGHTS!',
          'MIDNIGHT': 'HEADLIGHTS ON — FOLLOW THE RED LIGHTS!',
        };
        if (subMap[weather.name]) {
          this._showBanner(weather.name, subMap[weather.name], 2.5);
        }
      }
    }
  }

  _finishGameOver() {
    this._updateOverlays();
    if (this.ui.goDay) this.ui.goDay.textContent = String(this.day);
    if (this.ui.goPassed) this.ui.goPassed.textContent = String(this.totalPassed);
    if (this.ui.goKm) this.ui.goKm.textContent = `${this.odometerKm.toFixed(1)} KM`;
    if (this.ui.goLeft) this.ui.goLeft.textContent = String(this.carsToPass);
    if (this.ui.goBest) this.ui.goBest.textContent = `DAY ${this.highScoreDays} / ${this.highScoreKm.toFixed(1)} KM`;
  }

  _render() {
    const p = this.player;
    const weather = sampleWeather(this.dayTime);
    const spine = this.track.buildVisibleSpine(p.s);

    // Rebuild curved/hilly 3D road mesh for this frame
    const roadFloatCount = this.roadBuilder.build(spine, weather);
    this.renderer.updateDynamicMesh(this.roadMesh, this.roadBuilder.buf, roadFloatCount);

    // Compute camera transform
    const camCfg = CAMERA_MODES[this.cameraModeIdx];
    const roadAhead = this.track.projectToWorld(spine, p.s + camCfg.lookAhead, p.x * 0.42);
    const shakeX = p.shake > 0 ? (Math.random() - 0.5) * 0.45 * p.shake : 0;
    const shakeY = p.shake > 0 ? (Math.random() - 0.5) * 0.35 * p.shake : 0;

    const camPos = [
      p.x * (this.cameraModeIdx === 2 ? 1.0 : 0.78) + shakeX,
      camCfg.height + (p.offRoad ? Math.sin(this.time * 42) * 0.06 : 0) + shakeY,
      camCfg.back,
    ];
    const lookTarget = roadAhead
      ? [roadAhead.x, roadAhead.y + camCfg.lookY, roadAhead.z]
      : [p.x * 0.5, camCfg.lookY, -24];

    const aspect = this.canvas.width / this.canvas.height;
    const fovRad = (camCfg.fov * Math.PI) / 180;
    mat4Perspective(this.projMat, fovRad, aspect, 0.25, 290);
    mat4LookAt(this.viewMat, camPos, lookTarget, [p.rollVisual * 0.65, 1, 0]);
    mat4Multiply(this.viewProjMat, this.projMat, this.viewMat);

    // Compute exact screen-space horizon Y & sun/moon X position from camera pitch and road yaw!
    const pitchDelta = lookTarget[1] - camPos[1];
    const distDelta = Math.max(1, camPos[2] - lookTarget[2]);
    const horizonY = clamp(0.50 + (-pitchDelta / distDelta) / (2 * Math.tan(fovRad * 0.5)), 0.42, 0.72);
    const sunX = (((0.52 - p.headingAccum * 0.22) % 1) + 1) % 1;

    // 1. Sky pass (Atari horizontal color bands + blocky pixel sun/moon + twinkling stars)
    this.renderer.beginFrame({
      skyTop: weather.skyTop,
      skyMid: weather.skyMid,
      skyHorizon: weather.skyHorizon,
      groundColor: weather.groundColor,
      horizonY,
      nightFactor: weather.nightFactor,
      sunX,
      sunY: Math.max(horizonY + 0.04, weather.sunY),
      sunVisible: weather.sunVisible,
      sunDiskColor: weather.sunDiskColor,
      fogColor: weather.fogColor,
      pixelBands: 16.0,
      time: this.time,
    });

    // 2. World 3D voxel pass
    const sunAngle = this.dayTime * Math.PI * 2;
    const sunDir = [Math.cos(sunAngle) * 0.65, Math.max(0.25, Math.sin(sunAngle) * 0.85 + 0.35), 0.45];

    this.renderer.beginWorldPass(this.viewProjMat, {
      sunDir,
      sunColor: weather.sunColor,
      ambientColor: weather.ambientColor,
      fogColor: weather.fogColor,
      fogStart: weather.fogStart,
      fogEnd: weather.fogEnd,
      headlightPower: weather.headlightPower,
      carPos: [p.x, 0.1, 0],
      carForward: [Math.sin(p.steerVisual * 0.6), 0, -Math.cos(p.steerVisual * 0.6)],
      carRight: [Math.cos(p.steerVisual * 0.6), 0, Math.sin(p.steerVisual * 0.6)],
      ditherAmount: 1.0,
    });

    // Draw distant 3D voxel mountain range wrapping the horizon!
    // Rotates smoothly with p.headingAccum just like Atari Enduro's iconic sliding peaks!
    const mtnMeshCount = this.mountainDefs.length;
    for (let i = 0; i < mtnMeshCount; i++) {
      const m = this.mountainDefs[i];
      const relAng = m.angle - p.headingAccum;
      const mx = Math.sin(relAng) * m.dist + camPos[0];
      const mz = -Math.cos(relAng) * m.dist;
      if (mz > 15) continue; // Behind camera
      mat4FromTRS(this.modelMat, [mx, -2.5, mz], -relAng, 0, 0, m.scaleX, m.scaleY, m.scaleX);
      this.renderer.drawMesh(this.meshes.mountains[m.meshIdx], this.modelMat, weather.mountainTint);
    }

    // Draw dynamic 3D curved & hilly road + curbs + terrain
    this.renderer.drawMesh(this.roadMesh);

    // Draw 3D roadside voxel scenery (trees, snow pines, reflector posts, curve chevrons, rocks)
    const nodes = spine.nodes;
    const treeMesh = weather.isSnowBiome > 0.5 ? this.meshes.snowPine : this.meshes.pine;
    for (let i = 3; i < nodes.length - 2; i++) {
      const n = nodes[i];
      const seg = n.segIdx;
      const rx = Math.cos(n.yaw);
      const rz = Math.sin(n.yaw);

      // Reflector mile-posts every 8 segments on both sides (guides curves cleanly at midnight!)
      if ((seg & 7) === 0) {
        for (const side of [-1, 1]) {
          const off = side * (ROAD_HALF_WIDTH + 1.35);
          mat4FromTRS(this.modelMat, [n.x + rx * off, n.y, n.z + rz * off], -n.yaw, 0, 0);
          this.renderer.drawMesh(this.meshes.post, this.modelMat);
        }
      }

      // High-contrast Chevron signs on the OUTSIDE of sharp turns!
      if (Math.abs(n.curve) > 0.0036 && (seg % 6) === 0) {
        const outside = n.curve > 0 ? -1 : 1;
        const off = outside * (ROAD_HALF_WIDTH + 2.3);
        mat4FromTRS(this.modelMat, [n.x + rx * off, n.y, n.z + rz * off], -n.yaw + (outside > 0 ? -0.3 : 0.3), 0, 0);
        this.renderer.drawMesh(this.meshes.chevron, this.modelMat);
      }

      // Procedural deterministic trees & boulders along the plains
      const h1 = ((seg * 2654435761) >>> 0) % 997;
      if (h1 < 220) {
        const side = (seg & 1) === 0 ? -1 : 1;
        const distOut = ROAD_HALF_WIDTH + 4.8 + (h1 % 19) * 1.45;
        const sc = 0.85 + (h1 % 7) * 0.14;
        mat4FromTRS(this.modelMat, [n.x + rx * side * distOut, n.y - 0.1, n.z + rz * side * distOut], (h1 % 6), 0, 0, sc, sc, sc);
        this.renderer.drawMesh(h1 < 175 ? treeMesh : this.meshes.rock, this.modelMat);
      }
      const h2 = (((seg + 53) * 1597334677) >>> 0) % 997;
      if (h2 < 170) {
        const side = (seg & 1) === 0 ? 1 : -1;
        const distOut = ROAD_HALF_WIDTH + 6.5 + (h2 % 22) * 1.5;
        const sc = 0.9 + (h2 % 5) * 0.16;
        mat4FromTRS(this.modelMat, [n.x + rx * side * distOut, n.y - 0.1, n.z + rz * side * distOut], (h2 % 6), 0, 0, sc, sc, sc);
        this.renderer.drawMesh(treeMesh, this.modelMat);
      }
    }

    // Draw Start / Day-Gate Checkered Gantry if in view!
    if (this.gantryS > p.s - 8 && this.gantryS < p.s + 210) {
      const gp = this.track.projectToWorld(spine, this.gantryS, 0);
      if (gp) {
        mat4FromTRS(this.modelMat, [gp.x, gp.y, gp.z], -gp.yaw, 0, 0);
        this.renderer.drawMesh(this.meshes.gantry, this.modelMat);
      }
    }

    // Draw Rival 3D Voxel Cars!
    for (const r of this.rivals) {
      if (r.s < p.s - 10 || r.s > p.s + 215) continue;
      const pos = this.track.projectToWorld(spine, r.s, r.x);
      if (!pos) continue;
      const bankYaw = -pos.yaw + clamp((r.targetX - r.x) * 0.08, -0.18, 0.18);
      mat4FromTRS(this.modelMat, [pos.x, pos.y + 0.02, pos.z], bankYaw, pos.pitch, 0);
      const pair = this.meshes.rivals[r.variant];
      this.renderer.drawMesh(pair.body, this.modelMat, r.color);
      this.renderer.drawMesh(pair.detail, this.modelMat);
    }

    // Draw Player Car (hidden or nose-only in Hood/Cockpit camera)
    if (this.cameraModeIdx !== 2) {
      const bumpY = p.offRoad ? Math.abs(Math.sin(this.time * 48)) * 0.09 : Math.sin(this.time * 24) * 0.012 * (p.speed / MAX_SPEED);
      mat4FromTRS(
        this.modelMat,
        [p.x, 0.02 + bumpY, 0],
        -p.steerVisual,
        p.pitchVisual,
        p.rollVisual
      );
      this.renderer.drawMesh(this.meshes.playerCar, this.modelMat);
    }

    // Draw Blocky 3D Particles (sparks, snow/dirt spray) — clip before camera lens
    for (const pt of this.particles) {
      if (pt.z > camPos[2] - 1.6) continue;
      const t = pt.life / pt.maxLife;
      const s = pt.size * (0.35 + t * 0.65);
      mat4FromTRS(this.modelMat, [pt.x, pt.y, pt.z], this.time * 4, this.time * 3, 0, s, s, s);
      this.renderer.drawMesh(pt.emissive ? this.meshes.glowCube : this.meshes.cube, this.modelMat, pt.color);
    }

    // Draw 3D Falling Blizzard Snow Blocks! (clip before camera lens)
    if (weather.snowIntensity > 0.08) {
      const count = Math.floor(this.snowflakes.length * weather.snowIntensity);
      for (let i = 0; i < count; i++) {
        const fl = this.snowflakes[i];
        if (fl.z > camPos[2] - 4.2) continue;
        mat4FromTRS(this.modelMat, [fl.x, fl.y, fl.z], 0, 0, 0, fl.size, fl.size, fl.size);
        this.renderer.drawMesh(this.meshes.glowCube, this.modelMat, [0.94, 0.98, 1.0]);
      }
    }

    // 3. Update Atari-style Bottom Dashboard HUD!
    this._updateHUD(weather);
  }

  _updateHUD(weather) {
    const p = this.player;
    const mph = Math.round(p.speed * 2.237);
    const speedFrac = clamp(mph / 220, 0, 1);
    const speedAngle = -130 + speedFrac * 260;

    // Left circular speedometer needle, arc, speed readout, gear & odometer
    if (this.ui.hudSpeedNeedle) {
      this.ui.hudSpeedNeedle.setAttribute('transform', `rotate(${speedAngle.toFixed(1)} 70 70)`);
    }
    if (this.ui.hudSpeedArc) {
      this.ui.hudSpeedArc.setAttribute('stroke-dasharray', `${(speedFrac * 236).toFixed(1)} 327`);
    }
    if (this.ui.hudSpeed) this.ui.hudSpeed.textContent = String(mph).padStart(3, '0');
    if (this.ui.hudGear) this.ui.hudGear.textContent = `G${p.gear}`;
    if (this.ui.hudOdo) {
      this.ui.hudOdo.textContent = this.odometerKm.toFixed(1).padStart(6, '0');
    }

    // Right circular race-progress gauge (Day, Cars-to-Pass, quota sweep needle & arc)
    const isQual = this.qualified || this.carsToPass <= 0;
    const passFrac = isQual ? 1 : clamp(1 - this.carsToPass / this.dayQuota, 0, 1);
    const passAngle = -130 + passFrac * 260;
    if (this.ui.hudDay) this.ui.hudDay.textContent = String(this.day);
    if (this.ui.hudCars) {
      this.ui.hudCars.textContent = isQual ? 'FLAG!' : String(this.carsToPass).padStart(3, '0');
      this.ui.hudCars.classList.toggle('qualified', isQual);
    }
    if (this.ui.hudPassNeedle) {
      this.ui.hudPassNeedle.setAttribute('transform', `rotate(${passAngle.toFixed(1)} 70 70)`);
    }
    if (this.ui.hudPassArc) {
      this.ui.hudPassArc.setAttribute('stroke-dasharray', `${(passFrac * 236).toFixed(1)} 327`);
      this.ui.hudPassArc.classList.toggle('qualified', isQual);
    }

    // Simple day progress bar (no condition text labels)
    if (this.ui.hudTimeFill) {
      this.ui.hudTimeFill.style.width = `${(this.dayTime * 100).toFixed(1)}%`;
    }

    // Ice / Off-road dashboard warning lamps
    if (this.ui.hudIceWarn) {
      this.ui.hudIceWarn.classList.toggle('active', weather.grip < 0.72);
    }
    if (this.ui.hudOffroadWarn) {
      this.ui.hudOffroadWarn.classList.toggle('active', p.offRoad && this.mode === 'playing');
    }

    // Dynamic center banner (Day start, Snow warning, Checkered Flag!)
    if (this.ui.banner) {
      const show = this.bannerTimer > 0 && this.mode === 'playing';
      this.ui.banner.classList.toggle('visible', show);
      if (show) {
        this.ui.bannerTitle.textContent = this.bannerText;
        this.ui.bannerSub.textContent = this.bannerSub;
      }
    }
  }

  startLoop() {
    this._updateOverlays();
    const tick = (ts) => {
      if (!this.lastFrameTs) this.lastFrameTs = ts;
      const dt = Math.min(0.05, Math.max(0.001, (ts - this.lastFrameTs) / 1000));
      this.lastFrameTs = ts;

      this._update(dt);
      this._render();
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }
}
