/* ==========================================================================
   Rich 2D Canvas Renderer (Environment, Blueprint Grid, Stress/Force Views, Vehicles)
   ========================================================================== */
window.BridgeLab = window.BridgeLab || {};

(function (BL) {
  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function stressToColor(stress) {
    // 0..0.45 green, 0.45..0.75 yellow-amber, 0.75..1.0+ orange-red
    const s = Math.max(0, Math.min(1.1, stress));
    if (s < 0.45) {
      const t = s / 0.45;
      const r = Math.round(lerp(34, 163, t));
      const g = Math.round(lerp(197, 230, t));
      const b = Math.round(lerp(94, 53, t));
      return `rgb(${r},${g},${b})`;
    }
    if (s < 0.78) {
      const t = (s - 0.45) / 0.33;
      const r = Math.round(lerp(163, 249, t));
      const g = Math.round(lerp(230, 115, t));
      const b = Math.round(lerp(53, 22, t));
      return `rgb(${r},${g},${b})`;
    }
    const t = Math.min(1, (s - 0.78) / 0.25);
    const r = Math.round(lerp(249, 239, t));
    const g = Math.round(lerp(115, 28, t));
    const b = Math.round(lerp(22, 38, t));
    return `rgb(${r},${g},${b})`;
  }

  class Renderer {
    constructor(canvas) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.scale = 1;
      this.offsetX = 0;
      this.offsetY = 0;
      this.width = 0;
      this.height = 0;
      this.animTime = 0;

      // Drifting clouds
      this.clouds = [
        { x: 110, y: 72, s: 1.0, speed: 6 },
        { x: 430, y: 52, s: 1.25, speed: 4.5 },
        { x: 790, y: 84, s: 0.9, speed: 7.2 },
        { x: 990, y: 48, s: 1.1, speed: 5.2 },
      ];
    }

    resize() {
      const rect = this.canvas.parentElement.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      this.width = rect.width;
      this.height = rect.height;
      this.canvas.width = Math.round(rect.width * dpr);
      this.canvas.height = Math.round(rect.height * dpr);
      this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      // Fit 1080x600 world cleanly inside canvas while leaving subtle breathing room
      const sx = this.width / BL.WORLD_WIDTH;
      const sy = this.height / BL.WORLD_HEIGHT;
      this.scale = Math.min(sx, sy);
      this.offsetX = (this.width - BL.WORLD_WIDTH * this.scale) * 0.5;
      this.offsetY = (this.height - BL.WORLD_HEIGHT * this.scale) * 0.5;
    }

    screenToWorld(sx, sy) {
      return {
        x: (sx - this.offsetX) / this.scale,
        y: (sy - this.offsetY) / this.scale,
      };
    }

    worldToScreen(wx, wy) {
      return {
        x: wx * this.scale + this.offsetX,
        y: wy * this.scale + this.offsetY,
      };
    }

    render(state, dt) {
      this.animTime += dt;
      const ctx = this.ctx;
      const level = state.level;
      if (!level) return;

      // Full-bleed sky background
      const skyGrad = ctx.createLinearGradient(0, 0, 0, this.height);
      skyGrad.addColorStop(0, '#5bc0f8');
      skyGrad.addColorStop(0.58, '#bae6fd');
      skyGrad.addColorStop(1, '#e0f2fe');
      ctx.fillStyle = skyGrad;
      ctx.fillRect(0, 0, this.width, this.height);

      ctx.save();
      ctx.translate(this.offsetX, this.offsetY);
      ctx.scale(this.scale, this.scale);

      // 1. Sky decor (sun, clouds, distant hills)
      this._drawBackground(ctx, level, dt);

      // 2. Water back layer
      this._drawWaterBack(ctx, level);

      // 3. Cliffs, piers, towers, trees, start & finish markers
      this._drawTerrain(ctx, level);

      // 4. Build-mode grid & hint blueprint ghost
      if (state.mode === 'build') {
        this._drawGrid(ctx, level);
        if (state.showHintGuide && level.hintGuide && level.hintGuide.length) {
          this._drawHintGuide(ctx, level.hintGuide);
        }
      }

      // 5. Bridge beams (sorted: cables & structural beams behind road deck)
      const activeBeams = state.mode === 'test' && state.physics ? state.physics.beams : state.beams;
      const activeNodes = state.mode === 'test' && state.physics ? state.physics.nodes : state.nodes;
      const nodeMap = state.mode === 'build' ? new Map(activeNodes.map((n) => [n.id, n])) : null;

      this._drawBeams(ctx, activeBeams, nodeMap, state);

      // 6. Drag preview beam in Build mode
      if (state.mode === 'build' && state.dragPreview) {
        this._drawDragPreview(ctx, state.dragPreview);
      }

      // 7. Nodes & anchor bolts
      this._drawNodes(ctx, activeNodes, state);

      // 8. Vehicles (preview parked vehicle in Build mode, live simulated vehicles in Test mode)
      if (state.mode === 'test' && state.physics) {
        for (const v of state.physics.vehicles) {
          this._drawVehicle(ctx, v);
        }
      } else {
        this._drawPreviewVehicles(ctx, level);
      }

      // 9. Foreground translucent water surface & particles
      this._drawWaterFront(ctx, level);

      if (state.mode === 'test' && state.physics) {
        this._drawParticles(ctx, state.physics);
      }

      ctx.restore();
    }

    _drawBackground(ctx, level, dt) {
      // Sun
      ctx.save();
      const sunX = 945;
      const sunY = 78;
      const sunGlow = ctx.createRadialGradient(sunX, sunY, 12, sunX, sunY, 90);
      sunGlow.addColorStop(0, 'rgba(254, 240, 138, 0.95)');
      sunGlow.addColorStop(0.45, 'rgba(253, 224, 71, 0.35)');
      sunGlow.addColorStop(1, 'rgba(253, 224, 71, 0)');
      ctx.fillStyle = sunGlow;
      ctx.beginPath();
      ctx.arc(sunX, sunY, 90, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#fef08a';
      ctx.beginPath();
      ctx.arc(sunX, sunY, 26, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // Clouds
      ctx.save();
      ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
      for (const c of this.clouds) {
        c.x += c.speed * dt;
        if (c.x > BL.WORLD_WIDTH + 120) c.x = -120;
        ctx.save();
        ctx.translate(c.x, c.y);
        ctx.scale(c.s, c.s);
        ctx.beginPath();
        ctx.arc(0, 0, 20, 0, Math.PI * 2);
        ctx.arc(22, -6, 24, 0, Math.PI * 2);
        ctx.arc(46, 0, 18, 0, Math.PI * 2);
        ctx.arc(22, 7, 18, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      ctx.restore();

      // Distant mountains (extended left/right so wide viewports never clip)
      ctx.save();
      ctx.fillStyle = '#93c5fd';
      ctx.beginPath();
      ctx.moveTo(-400, level.waterY);
      ctx.lineTo(-80, 270);
      ctx.lineTo(180, 355);
      ctx.lineTo(420, 235);
      ctx.lineTo(680, 345);
      ctx.lineTo(930, 250);
      ctx.lineTo(1220, 340);
      ctx.lineTo(1500, level.waterY);
      ctx.closePath();
      ctx.fill();

      // Closer soft green hills
      ctx.fillStyle = '#86efac';
      ctx.beginPath();
      ctx.moveTo(-400, level.waterY);
      ctx.quadraticCurveTo(90, 320, 340, 420);
      ctx.quadraticCurveTo(560, 360, 770, 425);
      ctx.quadraticCurveTo(1010, 315, 1480, level.waterY);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    _drawWaterBack(ctx, level) {
      const wy = level.waterY;
      const waterGrad = ctx.createLinearGradient(0, wy, 0, BL.WORLD_HEIGHT + 200);
      waterGrad.addColorStop(0, '#0ea5e9');
      waterGrad.addColorStop(0.5, '#0284c7');
      waterGrad.addColorStop(1, '#0369a1');
      ctx.fillStyle = waterGrad;
      ctx.fillRect(-500, wy, BL.WORLD_WIDTH + 1000, 320);
    }

    _drawWaterFront(ctx, level) {
      const wy = level.waterY;
      ctx.save();
      ctx.fillStyle = 'rgba(56, 189, 248, 0.34)';
      ctx.beginPath();
      ctx.moveTo(-500, wy + 250);
      for (let x = -400; x <= BL.WORLD_WIDTH + 400; x += 24) {
        const wave = Math.sin(x * 0.032 + this.animTime * 2.5) * 4.5;
        ctx.lineTo(x, wy + wave);
      }
      ctx.lineTo(BL.WORLD_WIDTH + 500, wy + 250);
      ctx.closePath();
      ctx.fill();

      // Shimmer wave highlight line
      ctx.strokeStyle = 'rgba(224, 242, 254, 0.72)';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      for (let x = -400; x <= BL.WORLD_WIDTH + 400; x += 20) {
        const wave = Math.sin(x * 0.032 + this.animTime * 2.5) * 4.5;
        if (x === -400) ctx.moveTo(x, wy + wave);
        else ctx.lineTo(x, wy + wave);
      }
      ctx.stroke();
      ctx.restore();
    }

    _drawTerrain(ctx, level) {
      const lc = level.leftCliff;
      const rc = level.rightCliff;
      const bottomY = BL.WORLD_HEIGHT + 200;

      // Helper for cliff block
      const drawCliff = (xStart, xEnd, topY, isLeft) => {
        ctx.save();
        // Rock body
        const rockGrad = ctx.createLinearGradient(0, topY, 0, bottomY);
        rockGrad.addColorStop(0, '#78716c');
        rockGrad.addColorStop(0.45, '#57534e');
        rockGrad.addColorStop(1, '#44403c');
        ctx.fillStyle = rockGrad;

        ctx.beginPath();
        ctx.moveTo(xStart, topY);
        ctx.lineTo(xEnd, topY);
        ctx.lineTo(xEnd, bottomY);
        ctx.lineTo(xStart, bottomY);
        ctx.closePath();
        ctx.fill();

        // Subtle rock strata cracks
        ctx.strokeStyle = 'rgba(28, 25, 23, 0.25)';
        ctx.lineWidth = 2;
        const edgeX = isLeft ? xEnd : xStart;
        for (let y = topY + 34; y < level.waterY + 20; y += 36) {
          ctx.beginPath();
          ctx.moveTo(edgeX, y);
          ctx.lineTo(edgeX + (isLeft ? -55 : 55), y + 8);
          ctx.stroke();
        }

        // Grassy soil overhang
        ctx.fillStyle = '#22c55e';
        ctx.fillRect(xStart, topY, xEnd - xStart, 16);
        ctx.fillStyle = '#16a34a';
        ctx.fillRect(xStart, topY + 12, xEnd - xStart, 6);

        // Asphalt approach road strip on top of cliff
        ctx.fillStyle = '#334155';
        ctx.fillRect(xStart, topY - 4, xEnd - xStart, 9);
        ctx.strokeStyle = '#facc15';
        ctx.lineWidth = 2;
        ctx.setLineDash([12, 10]);
        ctx.beginPath();
        ctx.moveTo(xStart, topY + 0.5);
        ctx.lineTo(xEnd, topY + 0.5);
        ctx.stroke();
        ctx.setLineDash([]);

        // Cliff edge concrete abutment
        ctx.fillStyle = '#94a3b8';
        ctx.fillRect(isLeft ? xEnd - 18 : xStart, topY - 4, 18, 24);
        ctx.strokeStyle = '#475569';
        ctx.lineWidth = 2;
        ctx.strokeRect(isLeft ? xEnd - 18 : xStart, topY - 4, 18, 24);

        ctx.restore();
      };

      drawCliff(-500, lc.x, lc.y, true);
      drawCliff(rc.x, BL.WORLD_WIDTH + 500, rc.y, false);

      // Cute decorative trees on outer hills
      this._drawTree(ctx, lc.x - 220, lc.y - 4, 1.0);
      this._drawTree(ctx, lc.x - 275, lc.y - 4, 0.8);
      this._drawTree(ctx, rc.x + 195, rc.y - 4, 1.05);
      this._drawTree(ctx, rc.x + 250, rc.y - 4, 0.85);

      // Checkered Finish Flag on right cliff
      this._drawFinishFlag(ctx, rc.x + 92, rc.y - 4);

      // Stone River Piers
      if (level.piers) {
        for (const p of level.piers) {
          ctx.save();
          const hw = p.width / 2;
          const pierGrad = ctx.createLinearGradient(p.x - hw, 0, p.x + hw, 0);
          pierGrad.addColorStop(0, '#94a3b8');
          pierGrad.addColorStop(0.5, '#cbd5e1');
          pierGrad.addColorStop(1, '#64748b');
          ctx.fillStyle = pierGrad;
          ctx.fillRect(p.x - hw, p.topY, p.width, bottomY - p.topY);
          ctx.strokeStyle = '#475569';
          ctx.lineWidth = 2.5;
          ctx.strokeRect(p.x - hw, p.topY, p.width, bottomY - p.topY);

          // Stone cap
          ctx.fillStyle = '#e2e8f0';
          ctx.fillRect(p.x - hw - 5, p.topY - 4, p.width + 10, 12);
          ctx.strokeRect(p.x - hw - 5, p.topY - 4, p.width + 10, 12);
          ctx.restore();
        }
      }

      // Tall Bridge Suspension Towers
      if (level.towers) {
        for (const t of level.towers) {
          ctx.save();
          const w = 18;
          ctx.fillStyle = '#dc2626';
          ctx.fillRect(t.x - w / 2, t.topY - 8, w, t.baseY - t.topY + 12);
          ctx.strokeStyle = '#991b1b';
          ctx.lineWidth = 2;
          ctx.strokeRect(t.x - w / 2, t.topY - 8, w, t.baseY - t.topY + 12);

          // Cross bracing texture inside tower
          ctx.strokeStyle = '#fca5a5';
          ctx.lineWidth = 1.5;
          for (let y = t.topY + 10; y < t.baseY - 12; y += 26) {
            ctx.beginPath();
            ctx.moveTo(t.x - w / 2 + 2, y);
            ctx.lineTo(t.x + w / 2 - 2, y + 20);
            ctx.moveTo(t.x + w / 2 - 2, y);
            ctx.lineTo(t.x - w / 2 + 2, y + 20);
            ctx.stroke();
          }

          // Top crown cap
          ctx.fillStyle = '#b91c1c';
          ctx.fillRect(t.x - 14, t.topY - 12, 28, 10);
          ctx.restore();
        }
      }
    }

    _drawTree(ctx, x, groundY, s = 1) {
      ctx.save();
      ctx.translate(x, groundY);
      ctx.scale(s, s);
      // Trunk
      ctx.fillStyle = '#78350f';
      ctx.fillRect(-5, -24, 10, 24);
      // Foliage
      ctx.fillStyle = '#15803d';
      ctx.beginPath();
      ctx.arc(0, -34, 19, 0, Math.PI * 2);
      ctx.arc(-13, -24, 14, 0, Math.PI * 2);
      ctx.arc(13, -24, 14, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#22c55e';
      ctx.beginPath();
      ctx.arc(-3, -38, 13, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    _drawFinishFlag(ctx, x, groundY) {
      ctx.save();
      // Pole
      ctx.strokeStyle = '#1e293b';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(x, groundY);
      ctx.lineTo(x, groundY - 68);
      ctx.stroke();

      // Golden finial
      ctx.fillStyle = '#facc15';
      ctx.beginPath();
      ctx.arc(x, groundY - 70, 5, 0, Math.PI * 2);
      ctx.fill();

      // Waving checkered flag
      const wave = Math.sin(this.animTime * 4.5) * 3;
      const fw = 38;
      const fh = 24;
      const cols = 4;
      const rows = 3;
      const cw = fw / cols;
      const ch = fh / rows;
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const wy = Math.sin(this.animTime * 4.5 + c * 0.9) * 2.2;
          ctx.fillStyle = (r + c) % 2 === 0 ? '#ffffff' : '#0f172a';
          ctx.fillRect(x + 2 + c * cw, groundY - 66 + r * ch + wy, cw + 0.5, ch + 0.5);
        }
      }

      // Label
      ctx.fillStyle = 'rgba(15, 23, 42, 0.8)';
      ctx.font = '800 10px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('FINISH', x + 20, groundY - 76 + wave * 0.2);
      ctx.restore();
    }

    _drawGrid(ctx, level) {
      const G = BL.GRID;
      const minX = Math.max(G, level.leftCliff.x - G);
      const maxX = Math.min(BL.WORLD_WIDTH - G, level.rightCliff.x + G);
      const minY = G;
      const maxY = level.waterY - 30;

      ctx.save();
      ctx.strokeStyle = 'rgba(15, 23, 42, 0.08)';
      ctx.lineWidth = 1;

      for (let x = minX; x <= maxX; x += G) {
        ctx.beginPath();
        ctx.moveTo(x, minY);
        ctx.lineTo(x, maxY);
        ctx.stroke();
      }
      for (let y = minY; y <= maxY; y += G) {
        ctx.beginPath();
        ctx.moveTo(minX, y);
        ctx.lineTo(maxX, y);
        ctx.stroke();
      }

      // Grid intersection dots
      ctx.fillStyle = 'rgba(30, 41, 59, 0.22)';
      for (let x = minX; x <= maxX; x += G) {
        for (let y = minY; y <= maxY; y += G) {
          // Skip dots buried underground inside cliffs
          if (x < level.leftCliff.x && y > level.leftCliff.y) continue;
          if (x > level.rightCliff.x && y > level.rightCliff.y) continue;
          ctx.beginPath();
          ctx.arc(x, y, 2.4, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.restore();
    }

    _drawHintGuide(ctx, guides) {
      ctx.save();
      ctx.lineCap = 'round';
      ctx.setLineDash([8, 7]);
      for (const g of guides) {
        const mat = BL.MATERIALS[g.material];
        ctx.strokeStyle =
          g.material === 'road'
            ? 'rgba(30, 41, 59, 0.35)'
            : g.material === 'steel'
            ? 'rgba(59, 130, 246, 0.45)'
            : g.material === 'cable'
            ? 'rgba(168, 85, 247, 0.5)'
            : 'rgba(217, 119, 6, 0.45)';
        ctx.lineWidth = mat ? Math.max(4, mat.thickness * 0.7) : 5;
        ctx.beginPath();
        ctx.moveTo(g.x1, g.y1);
        ctx.lineTo(g.x2, g.y2);
        ctx.stroke();
      }
      ctx.setLineDash([]);
      ctx.restore();
    }

    _drawBeams(ctx, beams, nodeMap, state) {
      // Draw non-road beams first, then road deck on top for crisp layering
      const sorted = [...beams].sort((a, b) => {
        const oa = a.material === 'road' ? 2 : a.material === 'cable' ? 0 : 1;
        const ob = b.material === 'road' ? 2 : b.material === 'cable' ? 0 : 1;
        return oa - ob;
      });

      for (const b of sorted) {
        if (b.broken) continue;
        const a = nodeMap ? nodeMap.get(b.a) : b.a;
        const bNode = nodeMap ? nodeMap.get(b.b) : b.b;
        if (!a || !bNode) continue;

        const mat = BL.MATERIALS[b.material];
        const isHoveredErase = state.mode === 'build' && state.hoveredBeamId === b.id;

        ctx.save();
        ctx.lineCap = 'round';

        // Determine color in Test mode (Stress or Force view) vs Build mode
        let overrideColor = null;
        if (isHoveredErase) {
          overrideColor = '#ef4444';
        } else if (state.mode === 'test') {
          if (state.forceView) {
            if (Math.abs(b.force) < 120) {
              overrideColor = '#94a3b8'; // Calm/slack
            } else if (b.force > 0) {
              overrideColor = '#e11d48'; // Tension (Pull)
            } else {
              overrideColor = '#2563eb'; // Compression (Push)
            }
          } else if (b.stress > 0.08) {
            overrideColor = stressToColor(b.stress);
          }
        }

        // Special rendering for Steel Cable (shows realistic slack droop when compressed!)
        if (b.material === 'cable') {
          const d = Math.hypot(bNode.x - a.x, bNode.y - a.y);
          const slack = state.mode === 'test' && b.restLen ? Math.max(0, b.restLen - d) : 0;
          ctx.strokeStyle = overrideColor || mat.color;
          ctx.lineWidth = isHoveredErase ? 6 : mat.thickness;
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          if (slack > 1.5) {
            const mx = (a.x + bNode.x) * 0.5;
            const my = (a.y + bNode.y) * 0.5 + Math.min(48, Math.sqrt(slack * b.restLen) * 0.45);
            ctx.quadraticCurveTo(mx, my, bNode.x, bNode.y);
          } else {
            ctx.lineTo(bNode.x, bNode.y);
          }
          ctx.stroke();

          // Subtle metallic highlight dash when taut
          if (!overrideColor && slack <= 1.5) {
            ctx.strokeStyle = 'rgba(203, 213, 225, 0.5)';
            ctx.lineWidth = 1.5;
            ctx.setLineDash([5, 5]);
            ctx.beginPath();
            ctx.moveTo(a.x, a.y);
            ctx.lineTo(bNode.x, bNode.y);
            ctx.stroke();
            ctx.setLineDash([]);
          }
        } else if (b.material === 'road') {
          // Road deck: dark asphalt + dashed yellow stripe
          ctx.strokeStyle = '#0f172a';
          ctx.lineWidth = mat.thickness + 3;
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(bNode.x, bNode.y);
          ctx.stroke();

          ctx.strokeStyle = overrideColor || mat.color;
          ctx.lineWidth = mat.thickness;
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(bNode.x, bNode.y);
          ctx.stroke();

          // Center yellow lane dashes
          ctx.strokeStyle = isHoveredErase ? '#fecaca' : '#facc15';
          ctx.lineWidth = 2;
          ctx.setLineDash([8, 8]);
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(bNode.x, bNode.y);
          ctx.stroke();
          ctx.setLineDash([]);
        } else if (b.material === 'wood') {
          // Wood plank with dark outline and warm grain center
          ctx.strokeStyle = '#78350f';
          ctx.lineWidth = mat.thickness + 2.5;
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(bNode.x, bNode.y);
          ctx.stroke();

          ctx.strokeStyle = overrideColor || '#d97706';
          ctx.lineWidth = mat.thickness;
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(bNode.x, bNode.y);
          ctx.stroke();

          if (!overrideColor) {
            ctx.strokeStyle = 'rgba(254, 243, 199, 0.35)';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(a.x, a.y);
            ctx.lineTo(bNode.x, bNode.y);
            ctx.stroke();
          }
        } else if (b.material === 'steel') {
          // Steel I-beam look
          ctx.strokeStyle = '#1e293b';
          ctx.lineWidth = mat.thickness + 3;
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(bNode.x, bNode.y);
          ctx.stroke();

          ctx.strokeStyle = overrideColor || '#64748b';
          ctx.lineWidth = mat.thickness;
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(bNode.x, bNode.y);
          ctx.stroke();

          if (!overrideColor) {
            ctx.strokeStyle = '#cbd5e1';
            ctx.lineWidth = 2.5;
            ctx.setLineDash([4, 6]);
            ctx.beginPath();
            ctx.moveTo(a.x, a.y);
            ctx.lineTo(bNode.x, bNode.y);
            ctx.stroke();
            ctx.setLineDash([]);
          }
        }

        // High-stress danger glow pulse (> 82%)
        if (state.mode === 'test' && !state.forceView && b.stress > 0.82) {
          const pulse = 0.4 + 0.4 * Math.sin(this.animTime * 22);
          ctx.strokeStyle = `rgba(239, 68, 68, ${pulse})`;
          ctx.lineWidth = mat.thickness + 8;
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(bNode.x, bNode.y);
          ctx.stroke();
        }

        // Push/Pull directional arrows in Force View
        if (state.mode === 'test' && state.forceView && Math.abs(b.force) >= 180) {
          this._drawForceArrows(ctx, a.x, a.y, bNode.x, bNode.y, b.force > 0);
        }

        // Erase refund badge on hover
        if (isHoveredErase) {
          const mx = (a.x + bNode.x) * 0.5;
          const my = (a.y + bNode.y) * 0.5 - 14;
          const cost = BL.computeBeamCost(b.material, Math.hypot(bNode.x - a.x, bNode.y - a.y));
          this._drawPillLabel(ctx, mx, my, `✕ +$${cost}`, '#dc2626', '#ffffff');
        }

        ctx.restore();
      }
    }

    _drawForceArrows(ctx, x1, y1, x2, y2, isTension) {
      const mx = (x1 + x2) * 0.5;
      const my = (y1 + y2) * 0.5;
      const ang = Math.atan2(y2 - y1, x2 - x1);
      ctx.save();
      ctx.translate(mx, my);
      ctx.rotate(ang);
      ctx.fillStyle = '#ffffff';
      const dir = isTension ? 1 : -1; // Tension pulls outward, Compression pushes inward
      // Left arrow
      ctx.beginPath();
      ctx.moveTo(-10 - dir * 5, 0);
      ctx.lineTo(-10 + dir * 3, -4);
      ctx.lineTo(-10 + dir * 3, 4);
      ctx.closePath();
      ctx.fill();
      // Right arrow
      ctx.beginPath();
      ctx.moveTo(10 + dir * 5, 0);
      ctx.lineTo(10 - dir * 3, -4);
      ctx.lineTo(10 - dir * 3, 4);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    _drawDragPreview(ctx, preview) {
      const { x1, y1, x2, y2, valid, reason, cost, material } = preview;
      const mat = BL.MATERIALS[material];
      ctx.save();
      ctx.lineCap = 'round';
      ctx.setLineDash([8, 6]);
      ctx.strokeStyle = valid ? '#10b981' : '#ef4444';
      ctx.lineWidth = mat ? mat.thickness : 6;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
      ctx.setLineDash([]);

      // Endpoint snap ring
      ctx.fillStyle = valid ? '#10b981' : '#ef4444';
      ctx.beginPath();
      ctx.arc(x2, y2, 6, 0, Math.PI * 2);
      ctx.fill();

      // Floating cost / reason pill
      const mx = (x1 + x2) * 0.5;
      const my = (y1 + y2) * 0.5 - 18;
      const text = valid ? `$${cost}` : reason;
      this._drawPillLabel(ctx, mx, my, text, valid ? '#059669' : '#dc2626', '#ffffff');
      ctx.restore();
    }

    _drawPillLabel(ctx, x, y, text, bg, fg) {
      ctx.save();
      ctx.font = '800 11.5px sans-serif';
      const padX = 8;
      const w = ctx.measureText(text).width + padX * 2;
      const h = 21;
      ctx.fillStyle = bg;
      ctx.beginPath();
      ctx.roundRect(x - w / 2, y - h / 2, w, h, 999);
      ctx.fill();
      ctx.fillStyle = fg;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, x, y + 0.5);
      ctx.restore();
    }

    _drawNodes(ctx, nodes, state) {
      for (const n of nodes) {
        ctx.save();
        const isHovered = state.mode === 'build' && state.hoveredNodeId === n.id;

        if (n.fixed) {
          // Solid orange anchor bolt
          ctx.fillStyle = isHovered ? '#fbbf24' : '#f59e0b';
          ctx.strokeStyle = '#78350f';
          ctx.lineWidth = 2.8;
          ctx.beginPath();
          ctx.arc(n.x, n.y, isHovered ? 9.5 : 8, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();

          ctx.fillStyle = '#fef3c7';
          ctx.beginPath();
          ctx.arc(n.x, n.y, 3, 0, Math.PI * 2);
          ctx.fill();
        } else {
          // Movable structural rivet joint
          ctx.fillStyle = isHovered ? '#60a5fa' : '#f8fafc';
          ctx.strokeStyle = '#1e293b';
          ctx.lineWidth = 2.4;
          ctx.beginPath();
          ctx.arc(n.x, n.y, isHovered ? 7.5 : 5.8, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }
        ctx.restore();
      }
    }

    _drawPreviewVehicles(ctx, level) {
      const specs = level.vehicles || [{ type: 'buggy' }];
      specs.forEach((vSpec, idx) => {
        const def = BL.VEHICLES[vSpec.type] || BL.VEHICLES.buggy;
        const cx = level.leftCliff.x - 115 - idx * 145;
        const groundY = level.leftCliff.y;
        const r = def.wheelRadius;
        const wb = def.wheelbase;
        const fakeVehicle = {
          def,
          rearWheel: { x: cx - wb / 2, y: groundY - r },
          frontWheel: { x: cx + wb / 2, y: groundY - r },
          wheelAngle: 0,
        };
        this._drawVehicle(ctx, fakeVehicle);
      });
    }

    _drawVehicle(ctx, v) {
      const def = v.def;
      const rw = v.rearWheel;
      const fw = v.frontWheel;
      const cx = (rw.x + fw.x) * 0.5;
      const cy = (rw.y + fw.y) * 0.5;
      const ang = Math.atan2(fw.y - rw.y, fw.x - rw.x);
      const wb = def.wheelbase;
      const r = def.wheelRadius;
      const h = def.chassisHeight;

      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(ang);

      const halfL = wb * 0.64;

      // Chassis body customized per vehicle type
      if (def.id === 'truck') {
        // Dump Truck bed + cab
        ctx.fillStyle = def.bodyColor;
        ctx.strokeStyle = def.trimColor;
        ctx.lineWidth = 2.5;
        // Dump bed
        ctx.beginPath();
        ctx.roundRect(-halfL, -h - 4, halfL * 1.15, h - 2, 5);
        ctx.fill();
        ctx.stroke();
        // Gravel load mound inside bed
        ctx.fillStyle = '#78716c';
        ctx.beginPath();
        ctx.moveTo(-halfL + 6, -h - 4);
        ctx.quadraticCurveTo(-halfL * 0.4, -h - 17, halfL * 0.12, -h - 4);
        ctx.closePath();
        ctx.fill();
        // Front cab
        ctx.fillStyle = '#ea580c';
        ctx.beginPath();
        ctx.roundRect(halfL * 0.2, -h + 4, halfL * 0.8, h - 8, [6, 10, 4, 4]);
        ctx.fill();
        ctx.stroke();
        // Windshield
        ctx.fillStyle = '#bae6fd';
        ctx.fillRect(halfL * 0.52, -h + 9, halfL * 0.36, 13);
      } else if (def.id === 'bus') {
        // School Bus
        ctx.fillStyle = def.bodyColor;
        ctx.strokeStyle = def.trimColor;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.roundRect(-halfL, -h, halfL * 2, h - 2, [8, 12, 4, 4]);
        ctx.fill();
        ctx.stroke();
        // Windows row
        ctx.fillStyle = '#e0f2fe';
        for (let wx = -halfL + 8; wx < halfL - 16; wx += 18) {
          ctx.fillRect(wx, -h + 7, 13, 12);
        }
        // Dark stripe
        ctx.fillStyle = '#1e293b';
        ctx.fillRect(-halfL + 2, -13, halfL * 2 - 4, 4);
      } else if (def.id === 'van') {
        // Delivery Van
        ctx.fillStyle = def.bodyColor;
        ctx.strokeStyle = def.trimColor;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.roundRect(-halfL, -h, halfL * 2, h - 2, [7, 14, 4, 4]);
        ctx.fill();
        ctx.stroke();
        // Windshield + cargo stripe
        ctx.fillStyle = '#e0f2fe';
        ctx.beginPath();
        ctx.roundRect(halfL * 0.25, -h + 6, halfL * 0.58, 14, 4);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(-halfL + 6, -h + 10, halfL * 1.0, 12);
      } else {
        // Buggy / Mountain Jeep
        ctx.fillStyle = def.bodyColor;
        ctx.strokeStyle = def.trimColor;
        ctx.lineWidth = 2.5;
        // Lower body
        ctx.beginPath();
        ctx.roundRect(-halfL, -h * 0.58, halfL * 2, h * 0.58, 6);
        ctx.fill();
        ctx.stroke();
        // Cabin roof
        ctx.beginPath();
        ctx.roundRect(-halfL * 0.55, -h, halfL * 1.15, h * 0.55, [8, 10, 0, 0]);
        ctx.fill();
        ctx.stroke();
        // Window
        ctx.fillStyle = '#e0f2fe';
        ctx.beginPath();
        ctx.roundRect(-halfL * 0.35, -h + 4, halfL * 0.8, h * 0.36, 4);
        ctx.fill();
      }

      // Headlight
      ctx.fillStyle = '#fef08a';
      ctx.beginPath();
      ctx.arc(halfL - 1, -10, 4, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();

      // Wheels (drawn at actual wheel node coordinates)
      this._drawWheel(ctx, rw.x, rw.y, r, v.wheelAngle);
      this._drawWheel(ctx, fw.x, fw.y, r, v.wheelAngle);
    }

    _drawWheel(ctx, x, y, r, angle) {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(angle);
      // Tire
      ctx.fillStyle = '#1e293b';
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fill();
      // Rim
      ctx.fillStyle = '#cbd5e1';
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.55, 0, Math.PI * 2);
      ctx.fill();
      // Spokes so rotation is super clear!
      ctx.strokeStyle = '#475569';
      ctx.lineWidth = 2;
      for (let i = 0; i < 3; i++) {
        const a = (i * Math.PI) / 3;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * r * 0.5, Math.sin(a) * r * 0.5);
        ctx.lineTo(-Math.cos(a) * r * 0.5, -Math.sin(a) * r * 0.5);
        ctx.stroke();
      }
      ctx.fillStyle = '#334155';
      ctx.beginPath();
      ctx.arc(0, 0, 2.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    _drawParticles(ctx, physics) {
      // Debris & exhaust smoke
      for (const p of physics.particles) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, Math.min(1, p.life / p.maxLife));
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillStyle = p.color;
        if (p.isSmoke) {
          ctx.beginPath();
          ctx.arc(0, 0, p.size, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.fillRect(-p.size / 2, -p.size / 3, p.size, p.size * 0.65);
        }
        ctx.restore();
      }

      // Water splashes
      for (const s of physics.splashes) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, Math.min(1, s.life / s.maxLife));
        ctx.fillStyle = '#e0f2fe';
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // Victory confetti
      for (const c of physics.confetti) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, Math.min(1, c.life));
        ctx.translate(c.x, c.y);
        ctx.rotate(c.rot);
        ctx.fillStyle = c.color;
        ctx.fillRect(-c.w / 2, -c.h / 2, c.w, c.h);
        ctx.restore();
      }
    }
  }

  BL.Renderer = Renderer;
})(window.BridgeLab);
