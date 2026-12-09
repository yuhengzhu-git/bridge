/* ==========================================================================
   Main Game Controller: Editor Interaction, Simulation Loop, Progress & UI
   ========================================================================== */
window.BridgeLab = window.BridgeLab || {};

(function (BL) {
  const STORAGE_KEY = 'bridge_builders_lab_v1';
  const SNAP_NODE_RADIUS = 22;
  const SNAP_NODE_TOUCH_RADIUS = 32;
  const HOVER_BEAM_DIST = 13;
  const HOVER_BEAM_TOUCH_DIST = 24;

  class BridgeGame {
    constructor() {
      this.canvas = document.getElementById('game-canvas');
      this.renderer = new BL.Renderer(this.canvas);

      // Core state
      this.levelIndex = 0;
      this.level = null;
      this.mode = 'build'; // 'build' | 'test'
      this.tool = 'build'; // 'build' | 'erase'
      this.selectedMaterial = 'road';
      this.simSpeed = 1.0;
      this.forceView = false;
      this.showHintGuide = false;
      this.hintStage = 0;

      // Blueprint graph
      this.nodes = [];
      this.beams = [];
      this.nextNodeId = 1;
      this.nextBeamId = 1;
      this.undoStack = [];
      this.redoStack = [];

      // Live physics world (during 'test' mode)
      this.physics = null;
      this.resultShown = false;

      // Pointer / drag state
      this.isDragging = false;
      this.dragStartNode = null;
      this.dragStartPos = null;
      this.dragPreview = null;
      this.hoveredNodeId = null;
      this.hoveredBeamId = null;

      // Toast timer
      this.toastTimer = null;

      // Progress saved in localStorage
      this.progress = this._loadProgress();

      this._bindUI();
      this._bindCanvasEvents();
      this._bindKeyboard();

      window.addEventListener('resize', () => this.renderer.resize());
      this.renderer.resize();

      this.loadLevel(0);

      // Start animation loop
      this.lastFrameTime = performance.now();
      requestAnimationFrame((t) => this._loop(t));
    }

    // -----------------------------------------------------------------------
    // Persistence
    // -----------------------------------------------------------------------
    _loadProgress() {
      try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (raw) return JSON.parse(raw);
      } catch (_) {}
      return { stars: {}, bestCost: {}, blueprints: {} };
    }

    _saveProgress() {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(this.progress));
      } catch (_) {}
    }

    _saveCurrentBlueprint() {
      if (!this.level || this.level.isSandbox) return;
      this.progress.blueprints[this.level.id] = {
        nodes: this.nodes.map((n) => ({ id: n.id, x: n.x, y: n.y, fixed: n.fixed })),
        beams: this.beams.map((b) => ({ id: b.id, a: b.a, b: b.b, material: b.material })),
      };
      this._saveProgress();
    }

    // -----------------------------------------------------------------------
    // Level Loading
    // -----------------------------------------------------------------------
    loadLevel(index) {
      this.stopTest(false);
      this.levelIndex = Math.max(0, Math.min(BL.LEVELS.length - 1, index));
      this.level = BL.LEVELS[this.levelIndex];
      this._setupLevelState();
    }

    loadSandbox(opts) {
      this.stopTest(false);
      this.level = BL.createSandboxLevel(opts);
      this._setupLevelState();
    }

    _setupLevelState() {
      this.mode = 'build';
      this.tool = 'build';
      this.hintStage = 0;
      this.showHintGuide = false;
      this.undoStack = [];
      this.redoStack = [];
      this.dragPreview = null;
      this.hoveredBeamId = null;
      this.hoveredNodeId = null;

      // Ensure selected material is unlocked
      if (!this.level.unlockedMaterials.includes(this.selectedMaterial)) {
        this.selectedMaterial = 'road';
      }

      // Restore saved blueprint if available for campaign levels
      const saved = !this.level.isSandbox ? this.progress.blueprints[this.level.id] : null;
      if (saved && saved.nodes && saved.nodes.length >= this.level.anchors.length) {
        this.nodes = saved.nodes.map((n) => ({ ...n }));
        this.beams = saved.beams.map((b) => ({ ...b }));
        this.nextNodeId = Math.max(1, ...this.nodes.map((n) => n.id)) + 1;
        this.nextBeamId = Math.max(1, ...this.beams.map((b) => b.id)) + 1;
      } else {
        this._resetToAnchorsOnly();
      }

      this._updateAllUI();
      this._showMissionCard(true);
    }

    _resetToAnchorsOnly() {
      this.nodes = [];
      this.beams = [];
      this.nextNodeId = 1;
      this.nextBeamId = 1;
      for (const a of this.level.anchors) {
        this.nodes.push({
          id: this.nextNodeId++,
          x: a.x,
          y: a.y,
          fixed: true,
        });
      }
    }

    // -----------------------------------------------------------------------
    // Blueprint Editing & History
    // -----------------------------------------------------------------------
    _pushUndo() {
      const snap = JSON.stringify({
        nodes: this.nodes,
        beams: this.beams,
        nextNodeId: this.nextNodeId,
        nextBeamId: this.nextBeamId,
      });
      this.undoStack.push(snap);
      if (this.undoStack.length > 45) this.undoStack.shift();
      this.redoStack = [];
      this._updateUndoRedoButtons();
    }

    undo() {
      if (this.mode !== 'build' || this.undoStack.length === 0) return;
      const cur = JSON.stringify({
        nodes: this.nodes,
        beams: this.beams,
        nextNodeId: this.nextNodeId,
        nextBeamId: this.nextBeamId,
      });
      this.redoStack.push(cur);
      const prev = JSON.parse(this.undoStack.pop());
      this.nodes = prev.nodes;
      this.beams = prev.beams;
      this.nextNodeId = prev.nextNodeId;
      this.nextBeamId = prev.nextBeamId;
      BL.Audio.playClick();
      this._saveCurrentBlueprint();
      this._updateBudgetUI();
      this._updateUndoRedoButtons();
    }

    redo() {
      if (this.mode !== 'build' || this.redoStack.length === 0) return;
      const cur = JSON.stringify({
        nodes: this.nodes,
        beams: this.beams,
        nextNodeId: this.nextNodeId,
        nextBeamId: this.nextBeamId,
      });
      this.undoStack.push(cur);
      const next = JSON.parse(this.redoStack.pop());
      this.nodes = next.nodes;
      this.beams = next.beams;
      this.nextNodeId = next.nextNodeId;
      this.nextBeamId = next.nextBeamId;
      BL.Audio.playClick();
      this._saveCurrentBlueprint();
      this._updateBudgetUI();
      this._updateUndoRedoButtons();
    }

    clearBridge() {
      if (this.mode !== 'build' || this.beams.length === 0) return;
      this._pushUndo();
      this._resetToAnchorsOnly();
      BL.Audio.playErase();
      this._saveCurrentBlueprint();
      this._updateBudgetUI();
    }

    getTotalCost() {
      const nodeMap = new Map(this.nodes.map((n) => [n.id, n]));
      let total = 0;
      for (const b of this.beams) {
        const a = nodeMap.get(b.a);
        const bNode = nodeMap.get(b.b);
        if (!a || !bNode) continue;
        total += BL.computeBeamCost(b.material, Math.hypot(bNode.x - a.x, bNode.y - a.y));
      }
      return total;
    }

    _findNearestNode(wx, wy, maxRadius = SNAP_NODE_RADIUS) {
      let best = null;
      let bestDist = maxRadius;
      for (const n of this.nodes) {
        const d = Math.hypot(n.x - wx, n.y - wy);
        if (d < bestDist) {
          bestDist = d;
          best = n;
        }
      }
      return best;
    }

    _findNearestBeam(wx, wy, maxDist = HOVER_BEAM_DIST) {
      const nodeMap = new Map(this.nodes.map((n) => [n.id, n]));
      let best = null;
      let bestDist = maxDist;
      for (const b of this.beams) {
        const a = nodeMap.get(b.a);
        const bNode = nodeMap.get(b.b);
        if (!a || !bNode) continue;
        const d = this._pointToSegmentDist(wx, wy, a.x, a.y, bNode.x, bNode.y);
        if (d < bestDist) {
          bestDist = d;
          best = b;
        }
      }
      return best;
    }

    _pointToSegmentDist(px, py, ax, ay, bx, by) {
      const abx = bx - ax;
      const aby = by - ay;
      const lenSq = abx * abx + aby * aby;
      let t = lenSq > 1e-6 ? ((px - ax) * abx + (py - ay) * aby) / lenSq : 0;
      t = Math.max(0, Math.min(1, t));
      return Math.hypot(px - (ax + abx * t), py - (ay + aby * t));
    }

    _snapPoint(wx, wy, isTouch = false) {
      // Prioritize snapping to existing nodes/anchors (generous hit radius for finger touch)
      const near = this._findNearestNode(wx, wy, isTouch ? SNAP_NODE_TOUCH_RADIUS : SNAP_NODE_RADIUS);
      if (near) return { x: near.x, y: near.y, node: near };

      // Snap to 60px grid intersections
      const G = BL.GRID;
      let gx = Math.round(wx / G) * G;
      let gy = Math.round(wy / G) * G;

      // Clamp to playable canvas space above water
      gx = Math.max(G, Math.min(BL.WORLD_WIDTH - G, gx));
      gy = Math.max(G, Math.min(this.level.waterY - 30, gy));

      // Check if an existing node already sits at that exact snapped grid point
      const exact = this._findNearestNode(gx, gy, 4);
      if (exact) return { x: exact.x, y: exact.y, node: exact };

      return { x: gx, y: gy, node: null };
    }

    _isInsideSolidTerrain(x, y) {
      // Allow points ON the cliff edge/top, disallow deep inside rock
      if (x < this.level.leftCliff.x - 4 && y > this.level.leftCliff.y + 4) return true;
      if (x > this.level.rightCliff.x + 4 && y > this.level.rightCliff.y + 4) return true;
      return false;
    }

    _validateDraftBeam(p1, p2, materialId) {
      const mat = BL.MATERIALS[materialId];
      const len = Math.hypot(p2.x - p1.x, p2.y - p1.y);
      const gridLen = len / BL.GRID;

      if (gridLen < mat.minGridLen) {
        return { valid: false, reason: 'Drag further', cost: 0 };
      }
      if (gridLen > mat.maxGridLen + 0.04) {
        return { valid: false, reason: `Too long! (Max ${mat.maxGridLen.toFixed(1)} sq)`, cost: 0 };
      }
      if (this._isInsideSolidTerrain(p2.x, p2.y) || this._isInsideSolidTerrain(p1.x, p1.y)) {
        return { valid: false, reason: 'Inside rock!', cost: 0 };
      }

      const cost = BL.computeBeamCost(materialId, len);

      // Check if replacing an existing beam between the same two nodes
      let existingBeam = null;
      if (p1.node && p2.node) {
        existingBeam = this.beams.find(
          (b) =>
            (b.a === p1.node.id && b.b === p2.node.id) ||
            (b.a === p2.node.id && b.b === p1.node.id)
        );
      }

      if (existingBeam && existingBeam.material === materialId) {
        return { valid: false, reason: 'Already built', cost: 0 };
      }

      const existingCost = existingBeam ? BL.computeBeamCost(existingBeam.material, len) : 0;
      const netDelta = cost - existingCost;
      if (!this.level.isSandbox && this.getTotalCost() + netDelta > this.level.budget) {
        return { valid: false, reason: `Over budget ($${cost})`, cost };
      }

      return { valid: true, reason: '', cost, existingBeam };
    }

    _commitBeam(p1, p2, materialId) {
      const check = this._validateDraftBeam(p1, p2, materialId);
      if (!check.valid) {
        if (check.reason && check.reason !== 'Drag further') {
          this.showToast('⚠️', check.reason, 1800);
        }
        return false;
      }

      this._pushUndo();

      let n1 = p1.node;
      if (!n1) {
        n1 = { id: this.nextNodeId++, x: p1.x, y: p1.y, fixed: false };
        this.nodes.push(n1);
      }
      let n2 = p2.node;
      if (!n2) {
        n2 = { id: this.nextNodeId++, x: p2.x, y: p2.y, fixed: false };
        this.nodes.push(n2);
      }

      if (check.existingBeam) {
        check.existingBeam.material = materialId;
      } else {
        this.beams.push({
          id: this.nextBeamId++,
          a: n1.id,
          b: n2.id,
          material: materialId,
        });
      }

      BL.Audio.playPlace(materialId);
      this._saveCurrentBlueprint();
      this._updateBudgetUI();
      return true;
    }

    _eraseBeam(beam) {
      if (!beam) return;
      this._pushUndo();
      this.beams = this.beams.filter((b) => b.id !== beam.id);
      this._pruneOrphanNodes();
      BL.Audio.playErase();
      this._saveCurrentBlueprint();
      this._updateBudgetUI();
    }

    _pruneOrphanNodes() {
      const connected = new Set();
      for (const b of this.beams) {
        connected.add(b.a);
        connected.add(b.b);
      }
      this.nodes = this.nodes.filter((n) => n.fixed || connected.has(n.id));
    }

    // -----------------------------------------------------------------------
    // Simulation Lifecycle (Build <-> Test)
    // -----------------------------------------------------------------------
    startTest() {
      if (this.mode === 'test') return;
      if (this.beams.length === 0) {
        this.showToast('🛠️', 'Build your bridge first! Drag from an orange cliff bolt to place Road Deck.', 2600);
        return;
      }

      this.mode = 'test';
      this.resultShown = false;
      this.dragPreview = null;
      this.hoveredBeamId = null;
      this.hoveredNodeId = null;
      this._hideModal('modal-result');
      this._showMissionCard(false);

      this.physics = new BL.PhysicsWorld(this.level, this.nodes, this.beams, {
        onSound: (type, arg) => {
          if (type === 'snap') BL.Audio.playSnap(arg);
          else if (type === 'splash') BL.Audio.playSplash();
          else if (type === 'win') BL.Audio.playWin();
          else if (type === 'fail') BL.Audio.playFail();
        },
      });

      BL.Audio.playStart();
      this._updateModeUI();
    }

    stopTest(showSound = true) {
      if (this.mode === 'build' && !this.physics) return;
      this.mode = 'build';
      this.physics = null;
      this.resultShown = false;
      this._hideModal('modal-result');
      if (showSound) BL.Audio.playClick();
      this._updateModeUI();
    }

    _handleSimulationEnd() {
      this.resultShown = true;
      const phys = this.physics;
      const isWin = phys.status === 'win';
      const cost = this.getTotalCost();
      const peakPct = Math.min(999, Math.round(phys.peakStress * 100));

      let stars = 0;
      if (isWin) {
        stars = 1;
        if (phys.brokenCount === 0 || cost <= this.level.parBudget) stars = 2;
        if (phys.brokenCount === 0 && (this.level.isSandbox || cost <= this.level.parBudget)) {
          stars = 3;
        }

        if (!this.level.isSandbox) {
          const prev = this.progress.stars[this.level.id] || 0;
          if (stars > prev) this.progress.stars[this.level.id] = stars;
          const prevCost = this.progress.bestCost[this.level.id];
          if (prevCost === undefined || cost < prevCost) {
            this.progress.bestCost[this.level.id] = cost;
          }
          this._saveProgress();
          this._updateHeaderStars();
        }
      }

      // Populate Result Modal
      const banner = document.getElementById('result-banner');
      banner.className = 'result-banner ' + (isWin ? 'win' : 'fail');
      document.getElementById('result-emoji').textContent = isWin ? '🏆' : '💥';
      document.getElementById('result-title').textContent = isWin
        ? this.level.isSandbox
          ? 'Bridge Held Strong!'
          : 'Bridge Complete!'
        : 'Bridge Collapsed!';

      const starStr = isWin ? '★'.repeat(stars) + '☆'.repeat(3 - stars) : '☆☆☆';
      document.getElementById('result-stars').textContent = this.level.isSandbox
        ? isWin
          ? '★★★'
          : ''
        : starStr;

      document.getElementById('stat-cost').textContent = `$${cost.toLocaleString()}`;
      document.getElementById('stat-stress').textContent = `${peakPct}%`;
      document.getElementById('stat-broken').textContent = `${phys.brokenCount}`;

      const diagBox = document.getElementById('diagnostic-box');
      diagBox.className = 'diagnostic-box' + (isWin ? '' : ' fail');
      document.getElementById('diagnostic-title').textContent = isWin
        ? '🔬 Engineer\'s Note'
        : '💡 Why Did It Fail?';
      document.getElementById('diagnostic-text').textContent = phys.getDiagnosticMessage();

      const nextBtn = document.getElementById('btn-result-next');
      const hasNext = !this.level.isSandbox && this.levelIndex < BL.LEVELS.length - 1;
      nextBtn.classList.toggle('hidden', !isWin || !hasNext);

      this._showModal('modal-result');
    }

    // -----------------------------------------------------------------------
    // Main Loop
    // -----------------------------------------------------------------------
    _loop(now) {
      const dt = Math.min(0.05, (now - this.lastFrameTime) / 1000);
      this.lastFrameTime = now;

      if (this.mode === 'test' && this.physics) {
        // Step physics with fixed 1/60s steps scaled by simSpeed
        const steps = this.simSpeed >= 1.7 ? 2 : 1;
        const stepDt = (1 / 60) * (this.simSpeed < 0.8 ? this.simSpeed : 1);
        for (let i = 0; i < steps; i++) {
          this.physics.step(stepDt);
        }

        // Update live Stress HUD
        const pct = Math.min(100, Math.round(this.physics.peakStress * 100));
        document.getElementById('hud-stress-pct').textContent = `${pct}%`;
        const fill = document.getElementById('stress-bar-fill');
        fill.style.width = `${pct}%`;
        fill.className = 'stress-bar-fill' + (pct >= 80 ? ' over' : pct >= 55 ? ' warn' : '');

        // Show Win/Fail modal after a short dramatic beat so kids see the splash/confetti
        if (!this.resultShown && this.physics.status !== 'running') {
          if (!this._endDelayTimer) this._endDelayTimer = 0;
          this._endDelayTimer += dt;
          if (this._endDelayTimer > 0.85) {
            this._endDelayTimer = 0;
            this._handleSimulationEnd();
          }
        } else {
          this._endDelayTimer = 0;
        }
      }

      this.renderer.render(
        {
          level: this.level,
          mode: this.mode,
          nodes: this.nodes,
          beams: this.beams,
          physics: this.physics,
          forceView: this.forceView,
          showHintGuide: this.showHintGuide,
          dragPreview: this.dragPreview,
          hoveredNodeId: this.hoveredNodeId,
          hoveredBeamId: this.hoveredBeamId,
        },
        dt
      );

      requestAnimationFrame((t) => this._loop(t));
    }

    // -----------------------------------------------------------------------
    // Canvas Pointer Events
    // -----------------------------------------------------------------------
    _getWorldPosFromEvent(e) {
      const rect = this.canvas.getBoundingClientRect();
      return this.renderer.screenToWorld(e.clientX - rect.left, e.clientY - rect.top);
    }

    _bindCanvasEvents() {
      // Disable context menu on canvas so right-click cleanly erases
      this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());
      // Prevent iOS Safari bounce/scroll gestures while dragging beams on the canvas
      this.canvas.addEventListener('touchstart', (e) => e.preventDefault(), { passive: false });
      this.canvas.addEventListener('touchmove', (e) => e.preventDefault(), { passive: false });

      this.canvas.addEventListener('pointerdown', (e) => {
        if (this.mode !== 'build') return;
        this.canvas.setPointerCapture(e.pointerId);
        const isTouch = e.pointerType === 'touch';
        const pos = this._getWorldPosFromEvent(e);

        // Right-click OR Erase tool -> erase beam
        if (e.button === 2 || this.tool === 'erase') {
          const beam = this._findNearestBeam(pos.x, pos.y, isTouch ? HOVER_BEAM_TOUCH_DIST : HOVER_BEAM_DIST);
          if (beam) {
            this._eraseBeam(beam);
            this.hoveredBeamId = null;
          }
          return;
        }

        // Start dragging a new beam from snapped start point
        const start = this._snapPoint(pos.x, pos.y, isTouch);
        if (this._isInsideSolidTerrain(start.x, start.y)) return;

        this.isDragging = true;
        this.dragStartPos = start;
        this.dragPreview = null;
      });

      this.canvas.addEventListener('pointermove', (e) => {
        if (this.mode !== 'build') return;
        const isTouch = e.pointerType === 'touch';
        const pos = this._getWorldPosFromEvent(e);

        if (this.isDragging && this.dragStartPos) {
          const end = this._snapPoint(pos.x, pos.y, isTouch);
          const check = this._validateDraftBeam(this.dragStartPos, end, this.selectedMaterial);
          this.dragPreview = {
            x1: this.dragStartPos.x,
            y1: this.dragStartPos.y,
            x2: end.x,
            y2: end.y,
            valid: check.valid,
            reason: check.reason,
            cost: check.cost,
            material: this.selectedMaterial,
          };
          this.hoveredNodeId = end.node ? end.node.id : null;
          this.hoveredBeamId = null;
          return;
        }

        // Hover feedback
        if (this.tool === 'erase') {
          const b = this._findNearestBeam(pos.x, pos.y, isTouch ? HOVER_BEAM_TOUCH_DIST : HOVER_BEAM_DIST);
          this.hoveredBeamId = b ? b.id : null;
          this.hoveredNodeId = null;
          this.canvas.style.cursor = b ? 'pointer' : 'not-allowed';
        } else {
          const n = this._findNearestNode(pos.x, pos.y, isTouch ? SNAP_NODE_TOUCH_RADIUS : SNAP_NODE_RADIUS);
          this.hoveredNodeId = n ? n.id : null;
          this.hoveredBeamId = null;
          this.canvas.style.cursor = 'crosshair';
        }
      });

      const finishDrag = (e) => {
        if (!this.isDragging || !this.dragStartPos) return;
        const isTouch = e.pointerType === 'touch';
        const pos = this._getWorldPosFromEvent(e);
        const end = this._snapPoint(pos.x, pos.y, isTouch);
        this._commitBeam(this.dragStartPos, end, this.selectedMaterial);
        this.isDragging = false;
        this.dragStartPos = null;
        this.dragPreview = null;
      };

      this.canvas.addEventListener('pointerup', finishDrag);
      this.canvas.addEventListener('pointercancel', () => {
        this.isDragging = false;
        this.dragStartPos = null;
        this.dragPreview = null;
      });
    }

    // -----------------------------------------------------------------------
    // UI Bindings & Updates
    // -----------------------------------------------------------------------
    _bindUI() {
      // Test / Back to Build button
      document.getElementById('btn-test').addEventListener('click', () => {
        if (this.mode === 'build') this.startTest();
        else this.stopTest();
      });

      // Speed buttons
      document.querySelectorAll('#sim-speed-group .seg-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          document.querySelectorAll('#sim-speed-group .seg-btn').forEach((b) => b.classList.remove('active'));
          btn.classList.add('active');
          this.simSpeed = parseFloat(btn.dataset.speed) || 1;
          BL.Audio.playClick();
        });
      });

      // Force view toggle
      document.getElementById('btn-force-view').addEventListener('click', () => {
        this.forceView = !this.forceView;
        document.getElementById('btn-force-view').classList.toggle('active', this.forceView);
        document.getElementById('force-legend').classList.toggle('hidden', !this.forceView || this.mode !== 'test');
        BL.Audio.playClick();
      });

      // Sound toggle
      document.getElementById('btn-sound').addEventListener('click', () => {
        const on = BL.Audio.toggle();
        document.getElementById('btn-sound').textContent = on ? '🔊' : '🔇';
      });

      // Level Select Modal
      document.getElementById('btn-levels').addEventListener('click', () => {
        this._renderLevelGrid();
        this._showModal('modal-levels');
        BL.Audio.playClick();
      });

      document.getElementById('btn-open-sandbox').addEventListener('click', () => {
        this._hideModal('modal-levels');
        this.loadSandbox(this._getSandboxOptions());
        BL.Audio.playClick();
      });

      document.getElementById('btn-sb-apply').addEventListener('click', () => {
        this.loadSandbox(this._getSandboxOptions());
        BL.Audio.playClick();
      });

      // Guide Modal
      document.getElementById('btn-guide').addEventListener('click', () => {
        this._showModal('modal-guide');
        BL.Audio.playClick();
      });

      // Modal close buttons & backdrop click
      document.querySelectorAll('[data-close]').forEach((btn) => {
        btn.addEventListener('click', () => this._hideModal(btn.dataset.close));
      });
      document.querySelectorAll('.modal-backdrop').forEach((bg) => {
        bg.addEventListener('click', (e) => {
          if (e.target === bg && bg.id !== 'modal-result') this._hideModal(bg.id);
        });
      });

      // Mission card dismiss
      document.getElementById('btn-close-mission').addEventListener('click', () => {
        this._showMissionCard(false);
      });

      // Edit tools
      document.getElementById('tool-erase').addEventListener('click', () => {
        this.tool = this.tool === 'erase' ? 'build' : 'erase';
        this._updateMaterialTrayUI();
        BL.Audio.playClick();
      });

      document.getElementById('btn-undo').addEventListener('click', () => this.undo());
      document.getElementById('btn-redo').addEventListener('click', () => this.redo());
      document.getElementById('btn-clear').addEventListener('click', () => this.clearBridge());

      // Progressive Hint button
      document.getElementById('btn-hint').addEventListener('click', () => {
        BL.Audio.playClick();
        if (this.level.isSandbox || !this.level.hintGuide.length) {
          this.showToast('💡', this.level.hintText, 5500);
          return;
        }
        if (this.hintStage === 0) {
          this.hintStage = 1;
          this.showToast('💡', `${this.level.hintText} (Click Hint again for a blueprint guide!)`, 6500);
        } else {
          this.showHintGuide = !this.showHintGuide;
          this.showToast(
            '📐',
            this.showHintGuide
              ? 'Blueprint Guide ON! Try tracing the dashed shapes—or invent your own design!'
              : 'Blueprint Guide hidden.',
            3800
          );
        }
      });

      // Result modal actions
      document.getElementById('btn-result-edit').addEventListener('click', () => {
        this.stopTest();
      });
      document.getElementById('btn-result-replay').addEventListener('click', () => {
        this.stopTest(false);
        this.startTest();
      });
      document.getElementById('btn-result-next').addEventListener('click', () => {
        this._hideModal('modal-result');
        this.loadLevel(this.levelIndex + 1);
      });
    }

    _bindKeyboard() {
      window.addEventListener('keydown', (e) => {
        if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') return;

        if (e.code === 'Space') {
          e.preventDefault();
          if (this.mode === 'build') this.startTest();
          else this.stopTest();
          return;
        }

        if (this.mode !== 'build') return;

        if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
          e.preventDefault();
          if (e.shiftKey) this.redo();
          else this.undo();
          return;
        }
        if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'y') {
          e.preventDefault();
          this.redo();
          return;
        }

        const key = e.key.toLowerCase();
        if (key === 'e') {
          this.tool = this.tool === 'erase' ? 'build' : 'erase';
          this._updateMaterialTrayUI();
        } else if (['1', '2', '3', '4'].includes(key)) {
          const matId = BL.MATERIAL_ORDER[parseInt(key, 10) - 1];
          if (this.level.unlockedMaterials.includes(matId)) {
            this.selectedMaterial = matId;
            this.tool = 'build';
            this._updateMaterialTrayUI();
            BL.Audio.playClick();
          }
        }
      });
    }

    _getSandboxOptions() {
      return {
        gap: parseInt(document.getElementById('sb-gap').value, 10) || 6,
        anchorStyle: document.getElementById('sb-anchors').value || 'cliff',
        vehicleMode: document.getElementById('sb-vehicle').value || 'truck',
      };
    }

    _updateAllUI() {
      const lvl = this.level;
      document.getElementById('hud-level-name').textContent = lvl.isSandbox
        ? '🧪 Sandbox Lab'
        : `Level ${lvl.id}: ${lvl.name}`;

      document.getElementById('mission-concept').textContent = `CONCEPT: ${lvl.concept}`;
      document.getElementById('mission-desc').textContent = lvl.description;

      const vBadges = lvl.vehicles.map((v) => BL.VEHICLES[v.type].badge);
      document.getElementById('mission-vehicle-badge').textContent =
        vBadges.length > 1 ? `🚗 Convoy (${vBadges.length} vehicles)` : vBadges[0];

      const parBadge = document.getElementById('mission-par-badge');
      parBadge.classList.toggle('hidden', !!lvl.isSandbox);
      parBadge.textContent = `★3 Par: $${lvl.parBudget.toLocaleString()}`;

      document.getElementById('sandbox-panel').classList.toggle('hidden', !lvl.isSandbox);

      this._updateHeaderStars();
      this._updateBudgetUI();
      this._renderMaterialTray();
      this._updateUndoRedoButtons();
      this._updateModeUI();
    }

    _updateHeaderStars() {
      const el = document.getElementById('hud-stars-display');
      if (this.level.isSandbox) {
        el.textContent = '🧪';
        return;
      }
      const s = this.progress.stars[this.level.id] || 0;
      el.textContent = '★'.repeat(s) + '☆'.repeat(3 - s);
    }

    _updateBudgetUI() {
      const cost = this.getTotalCost();
      const costEl = document.getElementById('hud-cost');
      const budgetEl = document.getElementById('hud-budget');
      const fill = document.getElementById('budget-bar-fill');
      const parMarker = document.getElementById('budget-par-marker');

      costEl.textContent = `$${cost.toLocaleString()}`;
      if (this.level.isSandbox) {
        budgetEl.textContent = '∞';
        fill.style.width = '18%';
        fill.className = 'budget-bar-fill';
        parMarker.classList.add('hidden');
        return;
      }

      budgetEl.textContent = `$${this.level.budget.toLocaleString()}`;
      const pct = Math.min(100, (cost / this.level.budget) * 100);
      fill.style.width = `${pct}%`;
      fill.className =
        'budget-bar-fill' +
        (cost > this.level.budget ? ' over' : cost > this.level.parBudget ? ' warn' : '');

      parMarker.classList.remove('hidden');
      const parPct = Math.min(96, (this.level.parBudget / this.level.budget) * 100);
      parMarker.style.left = `${parPct}%`;
      parMarker.title = `3-Star Par Target: $${this.level.parBudget}`;
    }

    _renderMaterialTray() {
      const tray = document.getElementById('materials-tray');
      tray.innerHTML = '';

      for (const matId of BL.MATERIAL_ORDER) {
        const mat = BL.MATERIALS[matId];
        const unlocked = this.level.unlockedMaterials.includes(matId);
        const card = document.createElement('button');
        card.className = 'mat-card' + (!unlocked ? ' locked' : '');
        card.dataset.mat = matId;
        card.innerHTML = `
          <span class="mat-key">${mat.key}</span>
          <div class="mat-swatch" style="background:${mat.swatchBg}">${unlocked ? mat.emoji : '🔒'}</div>
          <div class="mat-info">
            <span class="mat-name">${mat.name}</span>
            <span class="mat-meta">${unlocked ? `$${mat.costPerGrid}/sq · ${mat.shortTag}` : 'Unlocks later'}</span>
          </div>
        `;
        if (unlocked) {
          card.addEventListener('click', () => {
            this.selectedMaterial = matId;
            this.tool = 'build';
            this._updateMaterialTrayUI();
            BL.Audio.playClick();
          });
        }
        tray.appendChild(card);
      }

      this._updateMaterialTrayUI();
    }

    _updateMaterialTrayUI() {
      document.querySelectorAll('.mat-card').forEach((el) => {
        el.classList.toggle('selected', this.tool === 'build' && el.dataset.mat === this.selectedMaterial);
      });
      document.getElementById('tool-erase').classList.toggle('selected', this.tool === 'erase');
    }

    _updateUndoRedoButtons() {
      document.getElementById('btn-undo').disabled = this.undoStack.length === 0;
      document.getElementById('btn-redo').disabled = this.redoStack.length === 0;
    }

    _updateModeUI() {
      const isTest = this.mode === 'test';
      const testBtn = document.getElementById('btn-test');
      testBtn.classList.toggle('testing', isTest);
      document.getElementById('btn-test-icon').textContent = isTest ? '↺' : '▶';
      document.getElementById('btn-test-label').textContent = isTest ? 'BACK TO BUILD' : 'TEST BRIDGE';

      document.getElementById('bottom-bar').classList.toggle('disabled', isTest);
      document.getElementById('budget-widget').classList.toggle('hidden', isTest);
      document.getElementById('stress-widget').classList.toggle('hidden', !isTest);
      document.getElementById('sim-speed-group').classList.toggle('hidden', !isTest);
      document.getElementById('btn-force-view').classList.toggle('hidden', !isTest);
      document.getElementById('force-legend').classList.toggle('hidden', !isTest || !this.forceView);
    }

    _renderLevelGrid() {
      const grid = document.getElementById('level-grid');
      grid.innerHTML = '';
      BL.LEVELS.forEach((lvl, idx) => {
        const stars = this.progress.stars[lvl.id] || 0;
        const tile = document.createElement('button');
        tile.className = 'level-tile' + (!this.level.isSandbox && this.levelIndex === idx ? ' current' : '');
        tile.innerHTML = `
          <span class="level-num">Level ${lvl.id}</span>
          <span class="level-title">${lvl.name}</span>
          <span class="level-concept">${lvl.concept}</span>
          <span class="level-stars">${'★'.repeat(stars)}${'☆'.repeat(3 - stars)}</span>
        `;
        tile.addEventListener('click', () => {
          this._hideModal('modal-levels');
          this.loadLevel(idx);
          BL.Audio.playClick();
        });
        grid.appendChild(tile);
      });
    }

    _showMissionCard(visible) {
      document.getElementById('mission-card').classList.toggle('hidden', !visible);
    }

    _showModal(id) {
      document.getElementById(id).classList.remove('hidden');
    }

    _hideModal(id) {
      document.getElementById(id).classList.add('hidden');
    }

    showToast(icon, text, durationMs = 3000) {
      const banner = document.getElementById('toast-banner');
      document.getElementById('toast-icon').textContent = icon;
      document.getElementById('toast-text').textContent = text;
      banner.classList.remove('hidden');
      if (this.toastTimer) clearTimeout(this.toastTimer);
      this.toastTimer = setTimeout(() => banner.classList.add('hidden'), durationMs);
    }
  }

  // Boot game on DOM ready & register offline service worker when hosted over HTTP/HTTPS
  window.addEventListener('DOMContentLoaded', () => {
    window.game = new BridgeGame();

    if ('serviceWorker' in navigator && (location.protocol === 'http:' || location.protocol === 'https:')) {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    }
  });
})(window.BridgeLab);
