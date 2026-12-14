import * as THREE from 'three';
import type { Platform } from './PlatformGenerator';
import type { PlatformGenerator } from './PlatformGenerator';
import type { InputState } from './InputManager';

export interface BallEvents {
  landed: boolean;
  landedHard: boolean;
  bounced: boolean;
  boosted: boolean;
  jumped: boolean;
}

const GRAVITY = -27;
const JUMP_VELOCITY = 12.2;
const BOUNCE_VELOCITY = 17.5;
const GROUND_ACCEL = 42;
const AIR_ACCEL = 24;
const MAX_GROUND_SPEED = 11.5;

/** Custom arcade physics: momentum, friction, coyote-time jumps, platform-type behaviour. */
export class BallController {
  vel = new THREE.Vector3();
  /** Forward cruise speed (m/s), driven by the game as distance/difficulty grows. */
  cruiseSpeed = 10.5;
  grounded = false;
  groundPlatform: Platform | null = null;
  radius = 0.5;
  coyote = 0;
  private jumpBuffer = 0;
  private prevFeetY = 0;
  private tmp = new THREE.Vector3();

  reset(pos: THREE.Vector3): void {
    this.vel.set(0, 0, 0);
    this.grounded = false;
    this.groundPlatform = null;
    this.coyote = 0;
    this.jumpBuffer = 0;
    this.prevFeetY = pos.y - this.radius;
  }

  /** Apply a knockback from an obstacle hit. */
  applyKnock(k: THREE.Vector3): void {
    this.vel.copy(k);
    this.grounded = false;
    this.groundPlatform = null;
  }

  update(
    dt: number,
    input: InputState,
    meshPos: THREE.Vector3,
    course: PlatformGenerator,
    events: BallEvents,
  ): void {
    events.landed = false; events.landedHard = false; events.bounced = false; events.boosted = false; events.jumped = false;

    // Carry the ball with moving / rotating platforms it stands on.
    if (this.grounded && this.groundPlatform) {
      const p = this.groundPlatform;
      meshPos.add(p.delta);
      if (p.kind === 'rotating' && p.angleDelta !== 0) {
        const rel = this.tmp.copy(meshPos).sub(p.group.position);
        const c = Math.cos(p.angleDelta), s = Math.sin(p.angleDelta);
        const rx = rel.x * c + rel.z * s;
        const rz = -rel.x * s + rel.z * c;
        meshPos.x = p.group.position.x + rx;
        meshPos.z = p.group.position.z + rz;
      }
      meshPos.y = course.surfaceY(p, meshPos.z) + this.radius;
    }

    const onGround = this.grounded;
    const slippery = onGround && this.groundPlatform?.kind === 'slippery';
    const accel = onGround ? GROUND_ACCEL : AIR_ACCEL;

    // Lateral steering only — forward motion is the auto-roll cruise control below.
    this.vel.x += input.axisX * accel * dt;
    if (onGround) {
      if (input.axisX === 0) this.vel.x *= Math.exp(-(slippery ? 0.35 : 3.2) * dt);
    } else {
      this.vel.x *= Math.exp(-0.12 * dt);
      this.vel.z *= Math.exp(-0.12 * dt);
    }

    // Auto-roll: the ball continuously rolls forward at cruiseSpeed (set by the game,
    // rising with distance). W/Up pushes a little faster, S/Down brakes. Boost pads
    // spike vel.z and the cruise controller eases it back to cruise speed.
    {
      let target = this.cruiseSpeed;
      if (input.axisZ < -0.5) target += 3.5;
      else if (input.axisZ > 0.5) target *= 0.45;
      const rate = onGround ? 11 : 2.5;
      const fwd = -this.vel.z;
      const step = Math.max(-rate * dt, Math.min(rate * dt, target - fwd));
      this.vel.z = -(fwd + step);
    }

    if (input.jumpQueued) this.jumpBuffer = 0.14;
    else this.jumpBuffer = Math.max(0, this.jumpBuffer - dt);
    this.coyote = onGround ? 0.12 : Math.max(0, this.coyote - dt);

    if (this.jumpBuffer > 0 && (onGround || this.coyote > 0)) {
      this.vel.y = JUMP_VELOCITY;
      this.grounded = false;
      this.groundPlatform = null;
      this.coyote = 0;
      this.jumpBuffer = 0;
      events.jumped = true;
    }

    if (!onGround || this.vel.y > 0) {
      this.vel.y = Math.max(-32, this.vel.y + GRAVITY * dt);
    } else {
      this.vel.y = 0;
    }

    this.prevFeetY = meshPos.y - this.radius;
    const fallSpeedBefore = -this.vel.y;
    meshPos.x += this.vel.x * dt;
    meshPos.y += this.vel.y * dt;
    meshPos.z += this.vel.z * dt;
    const feetY = meshPos.y - this.radius;

    const wasGrounded = this.grounded;
    this.grounded = false;
    const prevPlatform = this.groundPlatform;
    this.groundPlatform = null;

    // Find the highest track surface we crossed this step (ramps pitch, so the
    // surface height depends on where along the segment the ball is).
    let best: Platform | null = null;
    let bestTop = -Infinity;
    for (const p of course.platforms) {
      if (!p.solid) continue;
      const local = course.toLocal(p, meshPos, this.tmp);
      const rr = this.radius * 0.55;
      if (Math.abs(local.x) > p.w / 2 + rr || Math.abs(local.z) > p.d / 2 + rr + 0.3) continue;
      const h = course.surfaceY(p, meshPos.z);
      if (this.vel.y > 6 && h < feetY) continue;
      if (feetY <= h + 0.5 && this.prevFeetY >= h - 0.55 && h > bestTop) {
        bestTop = h; best = p;
      }
    }

    if (best && this.vel.y <= 0.5) {
      meshPos.y = bestTop + this.radius;
      if (best.kind === 'bouncing') {
        this.vel.y = BOUNCE_VELOCITY;
        events.bounced = true;
      } else {
        if (!wasGrounded && fallSpeedBefore > 3) {
          events.landed = true;
          events.landedHard = fallSpeedBefore > 13;
        }
        this.vel.y = 0;
        this.grounded = true;
        this.groundPlatform = best;
        if (best.kind === 'boost' && best.boostCooldown <= 0) {
          best.boostCooldown = 1.6;
          this.vel.z = -21;
          events.boosted = true;
          this.grounded = false;
          this.groundPlatform = null;
        }
      }
    }

    // Track standing time for breakable platforms.
    for (const p of course.platforms) {
      if (p === this.groundPlatform) p.stood += dt;
      else p.stood = Math.max(0, p.stood - dt * 1.5);
    }
    void prevPlatform;
  }
}

