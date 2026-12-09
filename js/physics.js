/* ==========================================================================
   XPBD 2D Truss & Multi-Vehicle Physics Engine
   ========================================================================== */
window.BridgeLab = window.BridgeLab || {};

(function (BL) {
  const GRAVITY = 480;          // World px/s^2
  const FIXED_DT = 1 / 60;
  const SUBSTEPS = 10;
  const SOLVER_ITERS = 10;
  const NODE_DAMPING = 0.996;   // Gentle structural damping per substep
  const VEHICLE_DAMPING = 0.9985;

  function dist(ax, ay, bx, by) {
    return Math.hypot(bx - ax, by - ay);
  }

  // Closest point on segment AB to point P, returns { x, y, t, dist }
  function closestPointOnSegment(px, py, ax, ay, bx, by) {
    const abx = bx - ax;
    const aby = by - ay;
    const lenSq = abx * abx + aby * aby;
    let t = 0;
    if (lenSq > 1e-8) {
      t = ((px - ax) * abx + (py - ay) * aby) / lenSq;
      if (t < 0) t = 0;
      else if (t > 1) t = 1;
    }
    const cx = ax + abx * t;
    const cy = ay + aby * t;
    return { x: cx, y: cy, t, dist: Math.hypot(px - cx, py - cy) };
  }

  class PhysicsWorld {
    constructor(level, blueprintNodes, blueprintBeams, options = {}) {
      this.level = level;
      this.onSound = options.onSound || (() => {});
      this.time = 0;
      this.status = 'running'; // 'running' | 'win' | 'fail'
      this.failReason = null;
      this.failDetail = null;

      // Diagnostics
      this.peakStress = 0;
      this.brokenCount = 0;
      this.firstBreak = null;
      this.particles = [];
      this.splashes = [];
      this.confetti = [];

      // Clone structural nodes
      this.nodes = blueprintNodes.map((n, idx) => ({
        id: n.id,
        idx,
        x: n.x,
        y: n.y,
        px: n.x,
        py: n.y,
        vx: 0,
        vy: 0,
        fixed: !!n.fixed,
        mass: 0.15, // Base joint mass, augmented by connected beams
        invMass: 0,
        splashed: false,
      }));

      const nodeById = new Map();
      this.nodes.forEach((n) => nodeById.set(n.id, n));

      // Clone structural beams
      this.beams = [];
      for (const b of blueprintBeams) {
        const a = nodeById.get(b.a);
        const bNode = nodeById.get(b.b);
        if (!a || !bNode) continue;
        const mat = BL.MATERIALS[b.material];
        if (!mat) continue;
        const restLen = dist(a.x, a.y, bNode.x, bNode.y);
        if (restLen < 4) continue;
        const gridLen = restLen / BL.GRID;
        const beamMass = mat.density * gridLen;
        a.mass += beamMass * 0.5;
        bNode.mass += beamMass * 0.5;

        // Mild Euler buckling reduction for long slender beams in compression
        const extraLen = Math.max(0, gridLen - 1.25);
        const bucklingFactor = 1 / (1 + 0.16 * extraLen * extraLen);

        this.beams.push({
          id: b.id,
          a,
          b: bNode,
          material: b.material,
          mat,
          restLen,
          gridLen,
          maxTension: mat.maxTension,
          maxCompression: mat.maxCompression * bucklingFactor,
          broken: false,
          force: 0,           // Signed internal force (+ tension, - compression)
          stress: 0,          // Smoothed 0..1+ ratio
          rawStress: 0,
          overloadTimer: 0,
          lambda: 0,
        });
      }

      // Finalize inverse masses
      for (const n of this.nodes) {
        n.invMass = n.fixed ? 0 : 1 / Math.max(0.15, n.mass);
      }

      // Build terrain collision segments (solid ground surfaces & walls)
      this.terrainSegments = this._buildTerrainSegments(level);

      // Spawn vehicles
      this.vehicles = this._spawnVehicles(level);
    }

    _buildTerrainSegments(level) {
      const segs = [];
      const addSeg = (x1, y1, x2, y2, driveable = true, isWall = false) => {
        // Ensure left-to-right for driveable surfaces so normal points UP (0, -1)
        segs.push({ x1, y1, x2, y2, driveable, isWall });
      };

      // Left cliff top (flat approach runway extending left)
      addSeg(level.leftCliff.x - 450, level.leftCliff.y, level.leftCliff.x, level.leftCliff.y, true, false);
      // Left cliff face (wall)
      addSeg(level.leftCliff.x, level.leftCliff.y, level.leftCliff.x, level.waterY + 120, false, true);

      // Right cliff top (finish runway extending right)
      addSeg(level.rightCliff.x, level.rightCliff.y, level.rightCliff.x + 480, level.rightCliff.y, true, false);
      // Right cliff face (wall)
      addSeg(level.rightCliff.x, level.rightCliff.y, level.rightCliff.x, level.waterY + 120, false, true);

      // Optional terrain piers / rock islands
      if (level.piers) {
        for (const p of level.piers) {
          const halfW = p.width / 2;
          addSeg(p.x - halfW, p.topY, p.x + halfW, p.topY, true, false);
          addSeg(p.x - halfW, p.topY, p.x - halfW, level.waterY + 120, false, true);
          addSeg(p.x + halfW, p.topY, p.x + halfW, level.waterY + 120, false, true);
        }
      }

      return segs;
    }

    _spawnVehicles(level) {
      const list = [];
      const specs = level.vehicles || [{ type: 'buggy', delay: 0.35 }];
      specs.forEach((vSpec, idx) => {
        const def = BL.VEHICLES[vSpec.type] || BL.VEHICLES.buggy;
        const startX = level.leftCliff.x - 115 - idx * 145;
        const groundY = level.leftCliff.y;
        const r = def.wheelRadius;
        const wb = def.wheelbase;
        const h = def.chassisHeight;

        // 4-node rigid chassis frame:
        // 0: rear wheel, 1: front wheel, 2: rear roof, 3: front roof
        const wheelMass = def.mass * 0.32;
        const roofMass = def.mass * 0.18;

        const mkNode = (x, y, m) => ({
          x, y, px: x, py: y, vx: 0, vy: 0, mass: m, invMass: 1 / m,
        });

        const rearWheel = mkNode(startX - wb / 2, groundY - r, wheelMass);
        const frontWheel = mkNode(startX + wb / 2, groundY - r, wheelMass);
        const rearRoof = mkNode(startX - wb * 0.42, groundY - r - h, roofMass);
        const frontRoof = mkNode(startX + wb * 0.42, groundY - r - h, roofMass);

        const vNodes = [rearWheel, frontWheel, rearRoof, frontRoof];
        // Rigid frame distance constraints (all 6 pairs of 4 nodes = rock solid)
        const frameLinks = [];
        for (let i = 0; i < vNodes.length; i++) {
          for (let j = i + 1; j < vNodes.length; j++) {
            frameLinks.push({
              a: vNodes[i],
              b: vNodes[j],
              restLen: dist(vNodes[i].x, vNodes[i].y, vNodes[j].x, vNodes[j].y),
            });
          }
        }

        list.push({
          id: idx,
          def,
          delay: vSpec.delay !== undefined ? vSpec.delay : 0.35 + idx * 1.4,
          nodes: vNodes,
          rearWheel,
          frontWheel,
          rearRoof,
          frontRoof,
          frameLinks,
          wheelAngle: 0,
          groundedRear: false,
          groundedFront: false,
          finished: false,
          splashed: false,
          stuckTimer: 0,
          flippedTimer: 0,
          exhaustTimer: 0,
        });
      });
      return list;
    }

    step(dt = FIXED_DT) {
      this.time += dt;
      const subDt = dt / SUBSTEPS;

      for (let s = 0; s < SUBSTEPS; s++) {
        this._substep(subDt);
      }

      this._updateParticles(dt);

      if (this.status === 'running') {
        this._evaluateStatus(dt);
      }
    }

    _substep(subDt) {
      const invDt = 1 / subDt;
      const invDtSq = invDt * invDt;

      // 1. Predict positions for structural nodes
      for (const n of this.nodes) {
        if (n.fixed) continue;
        n.px = n.x;
        n.py = n.y;
        n.vy += GRAVITY * subDt;
        n.vx *= NODE_DAMPING;
        n.vy *= NODE_DAMPING;
        n.x += n.vx * subDt;
        n.y += n.vy * subDt;
      }

      // 2. Predict positions for vehicle nodes + motor drive
      for (const v of this.vehicles) {
        const active = this.time >= v.delay && !v.splashed;
        for (const vn of v.nodes) {
          vn.px = vn.x;
          vn.py = vn.y;
          vn.vy += GRAVITY * subDt;
          // Water drag if submerged
          if (vn.y > this.level.waterY) {
            vn.vx *= 0.94;
            vn.vy *= 0.92;
            vn.vy -= GRAVITY * 0.45 * subDt; // Slight buoyancy
          } else {
            vn.vx *= VEHICLE_DAMPING;
            vn.vy *= VEHICLE_DAMPING;
          }
          vn.x += vn.vx * subDt;
          vn.y += vn.vy * subDt;
        }
        v.groundedRear = false;
        v.groundedFront = false;
        v.active = active;
      }

      // Reset XPBD lambdas for this substep
      for (const b of this.beams) {
        b.lambda = 0;
      }

      // 3. Iterative XPBD constraint solver
      for (let iter = 0; iter < SOLVER_ITERS; iter++) {
        // 3a. Structural beams
        for (const b of this.beams) {
          if (b.broken) continue;
          const a = b.a;
          const bNode = b.b;
          const w = a.invMass + bNode.invMass;
          if (w === 0) continue;

          const dx = bNode.x - a.x;
          const dy = bNode.y - a.y;
          const d = Math.hypot(dx, dy);
          if (d < 1e-6) continue;

          const C = d - b.restLen;

          // Tension-only cables go completely slack in compression
          if (b.mat.tensionOnly && C <= 0) {
            continue;
          }

          const alphaTilde = b.mat.compliance * invDtSq;
          let dLambda = (-C - alphaTilde * b.lambda) / (w + alphaTilde);

          // For tension-only cables, clamp lambda <= 0 so they never push
          if (b.mat.tensionOnly && b.lambda + dLambda > 0) {
            dLambda = -b.lambda;
          }

          b.lambda += dLambda;

          const nx = dx / d;
          const ny = dy / d;

          // Move nodes: C = |b - a| - L0, grad_a C = -n, grad_b C = +n
          // Correction: x += w_i * dLambda * grad_i C
          if (!a.fixed) {
            a.x -= a.invMass * dLambda * nx;
            a.y -= a.invMass * dLambda * ny;
          }
          if (!bNode.fixed) {
            bNode.x += bNode.invMass * dLambda * nx;
            bNode.y += bNode.invMass * dLambda * ny;
          }
        }

        // 3b. Vehicle rigid frames & wheel-road / wheel-terrain contacts
        for (const v of this.vehicles) {
          // Solve rigid vehicle chassis frame
          for (const link of v.frameLinks) {
            const a = link.a;
            const bNode = link.b;
            const w = a.invMass + bNode.invMass;
            const dx = bNode.x - a.x;
            const dy = bNode.y - a.y;
            const d = Math.hypot(dx, dy);
            if (d < 1e-6) continue;
            const C = d - link.restLen;
            const corr = -C / w;
            const nx = dx / d;
            const ny = dy / d;
            a.x -= a.invMass * corr * nx;
            a.y -= a.invMass * corr * ny;
            bNode.x += bNode.invMass * corr * nx;
            bNode.y += bNode.invMass * corr * ny;
          }

          // Wheel contacts with terrain and road beams
          this._solveWheelContacts(v, v.rearWheel, 'rear', subDt, iter === SOLVER_ITERS - 1);
          this._solveWheelContacts(v, v.frontWheel, 'front', subDt, iter === SOLVER_ITERS - 1);

          // Keep vehicle roof nodes from tunneling through cliffs
          this._solveRoofTerrain(v.rearRoof);
          this._solveRoofTerrain(v.frontRoof);
        }
      }

      // 4. Derive velocities from position changes
      for (const n of this.nodes) {
        if (n.fixed) continue;
        n.vx = (n.x - n.px) * invDt;
        n.vy = (n.y - n.py) * invDt;

        // Water splash for fallen beams/nodes
        if (!n.splashed && n.y > this.level.waterY) {
          n.splashed = true;
          this._spawnSplash(n.x, this.level.waterY, 0.55);
        }
        if (n.y > this.level.waterY) {
          n.vx *= 0.94;
          n.vy *= 0.92;
        }
      }

      for (const v of this.vehicles) {
        for (const vn of v.nodes) {
          vn.vx = (vn.x - vn.px) * invDt;
          vn.vy = (vn.y - vn.py) * invDt;
        }

        // Apply motor drive torque when wheels are touching ground/road
        if (v.active && !v.finished) {
          const avgVx = (v.rearWheel.vx + v.frontWheel.vx) * 0.5;
          const speedDiff = v.def.targetSpeed - avgVx;
          if (speedDiff > -15) {
            // Tangent along vehicle wheelbase
            const wx = v.frontWheel.x - v.rearWheel.x;
            const wy = v.frontWheel.y - v.rearWheel.y;
            const wLen = Math.hypot(wx, wy) || 1;
            const tx = wx / wLen;
            const ty = wy / wLen;

            // Only drive if not upside down (tx > 0.25)
            if (tx > 0.25) {
              const throttle = Math.max(-0.2, Math.min(1.0, speedDiff / 45));
              const accelForce = v.def.driveForce * throttle;
              const wheelAccel = (accelForce * 0.5) * subDt;

              if (v.groundedRear) {
                v.rearWheel.vx += tx * wheelAccel * v.rearWheel.invMass;
                v.rearWheel.vy += ty * wheelAccel * v.rearWheel.invMass;
              }
              if (v.groundedFront) {
                v.frontWheel.vx += tx * wheelAccel * v.frontWheel.invMass;
                v.frontWheel.vy += ty * wheelAccel * v.frontWheel.invMass;
              }
              v.wheelAngle += (avgVx * subDt) / v.def.wheelRadius;
            }
          } else {
            v.wheelAngle += (avgVx * subDt) / v.def.wheelRadius;
          }
        } else if (v.finished) {
          // Gentle braking after crossing finish flag
          for (const vn of v.nodes) {
            vn.vx *= 0.985;
          }
          v.wheelAngle += ((v.rearWheel.vx + v.frontWheel.vx) * 0.5 * subDt) / v.def.wheelRadius;
        }

        // Vehicle water splash
        const centerY = (v.rearWheel.y + v.frontWheel.y) * 0.5;
        const centerX = (v.rearWheel.x + v.frontWheel.x) * 0.5;
        if (!v.splashed && centerY > this.level.waterY) {
          v.splashed = true;
          this._spawnSplash(centerX, this.level.waterY, 1.35);
          this.onSound('splash');
        }
      }

      // 5. Measure internal beam forces & check for breakage
      for (const b of this.beams) {
        if (b.broken) {
          b.force = 0;
          b.stress = 0;
          continue;
        }

        // Physical force F = -lambda / subDt^2 (+ tension, - compression)
        const force = -b.lambda * invDtSq;
        b.force = b.force * 0.72 + force * 0.28;

        let rawStress = 0;
        if (b.force > 0) {
          rawStress = b.force / b.maxTension;
        } else if (b.force < 0 && !b.mat.tensionOnly) {
          rawStress = (-b.force) / b.maxCompression;
        }

        b.rawStress = rawStress;
        // Exponential smoothing prevents 1-substep wheel-bump artifacts while keeping snap responsive
        const alpha = rawStress > b.stress ? 0.14 : 0.06;
        b.stress = b.stress + (rawStress - b.stress) * alpha;

        if (b.stress > this.peakStress && this.time > 0.06) {
          this.peakStress = b.stress;
        }

        // Break condition: sustained stress > 1.0 (or extreme spike > 1.38)
        if (this.time > 0.08) {
          if (b.stress > 1.0) {
            b.overloadTimer += subDt;
          } else {
            b.overloadTimer = Math.max(0, b.overloadTimer - subDt * 2);
          }

          if (b.overloadTimer > 0.045 || b.stress > 1.38) {
            this.peakStress = Math.max(this.peakStress, Math.max(1.0, b.stress));
            this._breakBeam(b);
          }
        }
      }
    }

    _solveWheelContacts(vehicle, wheel, side, subDt, isLastIter) {
      const r = vehicle.def.wheelRadius;
      const roadHalfThick = 5.5;

      // 1. Solid terrain segments
      for (const seg of this.terrainSegments) {
        const cp = closestPointOnSegment(wheel.x, wheel.y, seg.x1, seg.y1, seg.x2, seg.y2);
        const minDist = r;
        if (cp.dist < minDist) {
          let nx = wheel.x - cp.x;
          let ny = wheel.y - cp.y;
          let d = cp.dist;

          if (seg.driveable) {
            // Only push upward if wheel is mostly above the top surface
            if (wheel.y > seg.y1 + r * 0.8) continue;
            if (d < 1e-4) {
              nx = 0;
              ny = -1;
              d = 0;
            } else {
              nx /= d;
              ny /= d;
            }
            if (ny > 0) {
              // Wheel center drifted below flat ground — push straight up
              nx = 0;
              ny = -1;
              const pen = r + (wheel.y - cp.y);
              wheel.y -= pen;
            } else {
              const pen = minDist - d;
              wheel.x += nx * pen;
              wheel.y += ny * pen;
            }
            if (side === 'rear') vehicle.groundedRear = true;
            else vehicle.groundedFront = true;
          } else if (seg.isWall) {
            // Cliff side wall: push horizontally away from rock face
            if (wheel.y < seg.y1 + 6) continue;
            if (d < 1e-4) continue;
            nx /= d;
            ny /= d;
            const pen = minDist - d;
            wheel.x += nx * pen;
            wheel.y += ny * pen;
          }
        }
      }

      // 2. Driveable Road beams (with Newton's 3rd Law reaction force on road nodes!)
      const contactR = r + roadHalfThick;
      for (const b of this.beams) {
        if (b.broken || !b.mat.driveable) continue;

        // Broad-phase AABB check
        const minX = Math.min(b.a.x, b.b.x) - contactR;
        const maxX = Math.max(b.a.x, b.b.x) + contactR;
        if (wheel.x < minX || wheel.x > maxX) continue;
        const minY = Math.min(b.a.y, b.b.y) - contactR;
        const maxY = Math.max(b.a.y, b.b.y) + contactR;
        if (wheel.y < minY || wheel.y > maxY) continue;

        const cp = closestPointOnSegment(wheel.x, wheel.y, b.a.x, b.a.y, b.b.x, b.b.y);
        if (cp.dist >= contactR) continue;

        // Compute upward normal of road segment (ensure normal points upward, ny < 0)
        let sx = b.b.x - b.a.x;
        let sy = b.b.y - b.a.y;
        const sLen = Math.hypot(sx, sy);
        if (sLen < 1e-4) continue;
        if (sx < 0) {
          sx = -sx;
          sy = -sy;
        }
        // Upward normal for left-to-right segment in screen coords (Y down): (sy, -sx) / sLen
        const upX = sy / sLen;
        const upY = -sx / sLen;

        // Check wheel is on top side of road (allows driving under overhead decks if ever built)
        const relX = wheel.x - cp.x;
        const relY = wheel.y - cp.y;
        const sideDot = relX * upX + relY * upY;
        if (sideDot < -r * 0.65) continue;

        let nx = upX;
        let ny = upY;
        let pen = contactR - sideDot;
        if (cp.t <= 0.001 || cp.t >= 0.999) {
          // Smooth round cap at road joint so wheels never snag between adjacent segments
          const d = cp.dist;
          if (d > 1e-4) {
            nx = relX / d;
            ny = relY / d;
            pen = contactR - d;
          }
        }
        if (pen <= 0) continue;

        // Coupled XPBD contact between wheel and beam endpoints a, b weighted by (1-t) and t
        const wa = (1 - cp.t);
        const wb = cp.t;
        const denom =
          wheel.invMass +
          b.a.invMass * wa * wa +
          b.b.invMass * wb * wb;

        if (denom < 1e-8) continue;
        const corr = pen / denom;

        wheel.x += nx * corr * wheel.invMass;
        wheel.y += ny * corr * wheel.invMass;

        if (!b.a.fixed) {
          b.a.x -= nx * corr * b.a.invMass * wa;
          b.a.y -= ny * corr * b.a.invMass * wa;
        }
        if (!b.b.fixed) {
          b.b.x -= nx * corr * b.b.invMass * wb;
          b.b.y -= ny * corr * b.b.invMass * wb;
        }

        if (side === 'rear') vehicle.groundedRear = true;
        else vehicle.groundedFront = true;
      }
    }

    _solveRoofTerrain(node) {
      for (const seg of this.terrainSegments) {
        if (!seg.driveable) continue;
        const cp = closestPointOnSegment(node.x, node.y, seg.x1, seg.y1, seg.x2, seg.y2);
        if (cp.dist < 8 && node.y > seg.y1 - 8 && node.y < seg.y1 + 20) {
          node.y = seg.y1 - 8;
        }
      }
    }

    _breakBeam(b) {
      b.broken = true;
      this.brokenCount++;
      this.onSound('snap', b.material);

      const mx = (b.a.x + b.b.x) * 0.5;
      const my = (b.a.y + b.b.y) * 0.5;

      if (!this.firstBreak) {
        this.firstBreak = {
          material: b.material,
          mode: b.force >= 0 ? 'tension' : 'compression',
          x: mx,
          y: my,
          gridLen: b.gridLen,
        };
      }

      // Spawn debris particles
      const count = b.material === 'steel' ? 12 : 9;
      for (let i = 0; i < count; i++) {
        const ang = Math.random() * Math.PI * 2;
        const spd = 45 + Math.random() * 140;
        this.particles.push({
          x: mx + (Math.random() - 0.5) * 14,
          y: my + (Math.random() - 0.5) * 14,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd - 60,
          size: b.material === 'cable' ? 3 : 4 + Math.random() * 4,
          rot: Math.random() * Math.PI,
          vrot: (Math.random() - 0.5) * 12,
          color: b.material === 'steel' ? '#fbbf24' : b.mat.color,
          life: 0.7 + Math.random() * 0.5,
          maxLife: 1.2,
          gravity: 420,
        });
      }
    }

    _spawnSplash(x, y, scale = 1) {
      const count = Math.round(16 * scale);
      for (let i = 0; i < count; i++) {
        const vx = (Math.random() - 0.5) * 200 * scale;
        const vy = -(120 + Math.random() * 210) * scale;
        this.splashes.push({
          x: x + (Math.random() - 0.5) * 22 * scale,
          y: y,
          vx,
          vy,
          r: (3 + Math.random() * 4.5) * scale,
          life: 0.55 + Math.random() * 0.45,
          maxLife: 1.0,
        });
      }
    }

    _spawnConfetti(x, y) {
      const colors = ['#f59e0b', '#10b981', '#3b82f6', '#ec4899', '#8b5cf6', '#facc15'];
      for (let i = 0; i < 65; i++) {
        const ang = -Math.PI * 0.15 - Math.random() * Math.PI * 0.7;
        const spd = 140 + Math.random() * 280;
        this.confetti.push({
          x,
          y,
          vx: Math.cos(ang) * spd + (Math.random() - 0.5) * 120,
          vy: Math.sin(ang) * spd - 80,
          w: 6 + Math.random() * 5,
          h: 4 + Math.random() * 4,
          rot: Math.random() * Math.PI * 2,
          vrot: (Math.random() - 0.5) * 14,
          color: colors[i % colors.length],
          life: 2.2 + Math.random() * 1.4,
        });
      }
    }

    _updateParticles(dt) {
      // Exhaust puffs on active vehicles
      for (const v of this.vehicles) {
        if (v.active && !v.splashed && !v.finished) {
          v.exhaustTimer += dt;
          if (v.exhaustTimer > 0.14) {
            v.exhaustTimer = 0;
            this.particles.push({
              x: v.rearWheel.x - 14,
              y: v.rearWheel.y - 4,
              vx: -28 - Math.random() * 18,
              vy: -18 - Math.random() * 16,
              size: 5 + Math.random() * 4,
              rot: 0,
              vrot: 0,
              color: 'rgba(241, 245, 249, 0.75)',
              isSmoke: true,
              life: 0.55,
              maxLife: 0.55,
              gravity: -15,
            });
          }
        }
      }

      for (let i = this.particles.length - 1; i >= 0; i--) {
        const p = this.particles[i];
        p.life -= dt;
        if (p.life <= 0) {
          this.particles.splice(i, 1);
          continue;
        }
        p.vy += p.gravity * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.rot += p.vrot * dt;
      }

      for (let i = this.splashes.length - 1; i >= 0; i--) {
        const s = this.splashes[i];
        s.life -= dt;
        if (s.life <= 0) {
          this.splashes.splice(i, 1);
          continue;
        }
        s.vy += 520 * dt;
        s.x += s.vx * dt;
        s.y += s.vy * dt;
      }

      for (let i = this.confetti.length - 1; i >= 0; i--) {
        const c = this.confetti[i];
        c.life -= dt;
        if (c.life <= 0) {
          this.confetti.splice(i, 1);
          continue;
        }
        c.vy += 260 * dt;
        c.vx *= 0.99;
        c.x += c.vx * dt;
        c.y += c.vy * dt;
        c.rot += c.vrot * dt;
      }
    }

    _evaluateStatus(dt) {
      const finishX = this.level.rightCliff.x + 88;
      let allFinished = true;

      for (const v of this.vehicles) {
        const rearX = v.rearWheel.x;
        const frontX = v.frontWheel.x;
        const avgY = (v.rearWheel.y + v.frontWheel.y) * 0.5;

        // Check win per vehicle
        if (rearX >= finishX && avgY <= this.level.rightCliff.y + 10) {
          if (!v.finished) {
            v.finished = true;
          }
        } else {
          allFinished = false;
        }

        // Check water fall fail
        if (v.splashed && avgY > this.level.waterY + 26) {
          this._triggerFail('water', v);
          return;
        }

        // Check flipped upside down
        const roofY = (v.rearRoof.y + v.frontRoof.y) * 0.5;
        if (roofY > avgY + 4) {
          v.flippedTimer += dt;
          if (v.flippedTimer > 1.4) {
            this._triggerFail('flipped', v);
            return;
          }
        } else {
          v.flippedTimer = 0;
        }

        // Check stuck (not making progress once active)
        if (v.active && !v.finished) {
          const avgVx = (v.rearWheel.vx + v.frontWheel.vx) * 0.5;
          if (avgVx < 12) {
            v.stuckTimer += dt;
            if (v.stuckTimer > 3.2) {
              this._triggerFail('stuck', v);
              return;
            }
          } else {
            v.stuckTimer = Math.max(0, v.stuckTimer - dt * 2);
          }
        }
      }

      if (allFinished && this.vehicles.length > 0) {
        this.status = 'win';
        this._spawnConfetti(finishX, this.level.rightCliff.y - 60);
        this.onSound('win');
      }
    }

    _triggerFail(reason, vehicle) {
      this.status = 'fail';
      this.failReason = reason;
      this.failDetail = {
        vehicleX: (vehicle.rearWheel.x + vehicle.frontWheel.x) * 0.5,
        firstBreak: this.firstBreak,
      };
      this.onSound('fail');
    }

    // Generate kid-friendly engineering feedback for the Engineer's Report
    getDiagnosticMessage() {
      const roadCount = this.beams.filter((b) => b.material === 'road').length;

      if (this.status === 'win') {
        if (this.brokenCount > 0) {
          return 'Whoa—a beam snapped, yet your bridge still saved the day! Try reinforcing the red spot with steel or an extra triangle for a 3-star intact build.';
        }
        if (this.peakStress < 0.65) {
          return 'Rock-solid engineering! Your structure had tons of safety margin. Can you trim extra beams to beat the 3-star Par budget?';
        }
        return 'Awesome structural thinking! Your beams worked together smoothly to carry the load safely across.';
      }

      if (roadCount === 0) {
        return 'You forgot the road! Select Road Deck (1) and connect the left cliff to the right cliff so the wheels have something to drive on.';
      }

      if (this.firstBreak) {
        const matName = BL.MATERIALS[this.firstBreak.material].name;
        if (this.firstBreak.mode === 'compression') {
          return `A ${matName} got squished (Compression) and snapped first! Try splitting long beams into smaller triangles, or upgrading that beam to Steel.`;
        }
        return `A ${matName} was pulled apart (Tension) and snapped first! Add triangular trusses to share the load, or use Steel Cables for strong pulling support.`;
      }

      if (this.failReason === 'stuck') {
        return 'The vehicle got stuck! Make sure your road has no missing gaps and any uphill ramp is smooth—not too steep for the tires to climb.';
      }

      if (this.failReason === 'flipped') {
        return 'The vehicle tipped over! Keep the road deck smooth and level by supporting each road joint with triangles.';
      }

      return 'The vehicle splashed into the river! Make sure your Road Deck connects all the way across to the right cliff and is supported by triangles.';
    }
  }

  BL.PhysicsWorld = PhysicsWorld;
})(window.BridgeLab);
