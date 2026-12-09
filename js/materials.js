/* ==========================================================================
   Materials & Shared Constants
   ========================================================================== */
window.BridgeLab = window.BridgeLab || {};

(function (BL) {
  // World coordinate system: 1 grid unit = 60 world pixels
  BL.GRID = 60;

  // Material definitions tuned for XPBD truss simulation
  // maxTension & maxCompression are internal force limits (in physics Newtons)
  // compliance controls axial elasticity (smaller = stiffer)
  BL.MATERIALS = {
    road: {
      id: 'road',
      name: 'Road Deck',
      shortTag: 'Drive On',
      emoji: '🛣️',
      key: '1',
      costPerGrid: 100,
      maxGridLen: 2.35,        // Supports 1x0, 2x0, 1x1, and smooth 2x1 climbing ramps!
      minGridLen: 0.45,
      density: 0.65,           // Mass per grid unit
      compliance: 1.2e-7,
      maxTension: 6200,
      maxCompression: 6500,
      tensionOnly: false,
      driveable: true,
      thickness: 11,
      color: '#334155',
      accentColor: '#facc15',
      swatchBg: '#e2e8f0',
    },
    wood: {
      id: 'wood',
      name: 'Wood Beam',
      shortTag: 'Light & Cheap',
      emoji: '🪵',
      key: '2',
      costPerGrid: 50,
      maxGridLen: 2.35,        // Easily covers 1x1, 2x1, 1x2 diagonals
      minGridLen: 0.45,
      density: 0.30,
      compliance: 2.0e-7,
      maxTension: 5600,
      maxCompression: 5200,
      tensionOnly: false,
      driveable: false,
      thickness: 8,
      color: '#b45309',
      accentColor: '#d97706',
      swatchBg: '#fef3c7',
    },
    steel: {
      id: 'steel',
      name: 'Steel Beam',
      shortTag: 'Super Strong',
      emoji: '🔩',
      key: '3',
      costPerGrid: 130,
      maxGridLen: 3.1,
      minGridLen: 0.45,
      density: 0.85,
      compliance: 5.5e-8,
      maxTension: 14500,
      maxCompression: 14500,
      tensionOnly: false,
      driveable: false,
      thickness: 9.5,
      color: '#475569',
      accentColor: '#94a3b8',
      swatchBg: '#e2e8f0',
    },
    cable: {
      id: 'cable',
      name: 'Steel Cable',
      shortTag: 'Pull Only',
      emoji: '🧵',
      key: '4',
      costPerGrid: 45,
      maxGridLen: 6.8,         // Can span long distances from suspension towers
      minGridLen: 0.45,
      density: 0.15,
      compliance: 8.5e-8,
      maxTension: 11500,
      maxCompression: 0,       // Goes slack in compression
      tensionOnly: true,
      driveable: false,
      thickness: 4,
      color: '#1e293b',
      accentColor: '#64748b',
      swatchBg: '#f1f5f9',
    },
  };

  BL.MATERIAL_ORDER = ['road', 'wood', 'steel', 'cable'];

  // Compute integer cost of a beam given its pixel length and material
  BL.computeBeamCost = function (materialId, pixelLength) {
    const mat = BL.MATERIALS[materialId];
    if (!mat) return 0;
    const gridLen = pixelLength / BL.GRID;
    return Math.max(10, Math.round((gridLen * mat.costPerGrid) / 5) * 5);
  };

  // Vehicle specs
  BL.VEHICLES = {
    buggy: {
      id: 'buggy',
      name: 'Scout Buggy',
      badge: '🚙 Scout Buggy (Light)',
      mass: 2.2,               // Total vehicle mass (kg-scale in sim units)
      wheelbase: 52,
      wheelRadius: 13,
      chassisHeight: 24,
      targetSpeed: 128,        // px/s
      driveForce: 1900,
      bodyColor: '#ef4444',
      cabColor: '#fca5a5',
      trimColor: '#1e293b',
    },
    van: {
      id: 'van',
      name: 'Delivery Van',
      badge: '🚐 Delivery Van (Medium)',
      mass: 3.8,
      wheelbase: 66,
      wheelRadius: 14,
      chassisHeight: 34,
      targetSpeed: 118,
      driveForce: 3200,
      bodyColor: '#3b82f6',
      cabColor: '#bfdbfe',
      trimColor: '#1e3a8a',
    },
    jeep: {
      id: 'jeep',
      name: 'Mountain Jeep',
      badge: '🚙 Mountain Jeep (Climber)',
      mass: 3.3,
      wheelbase: 58,
      wheelRadius: 15,
      chassisHeight: 29,
      targetSpeed: 122,
      driveForce: 4200,        // High climbing torque for ramps
      bodyColor: '#10b981',
      cabColor: '#a7f3d0',
      trimColor: '#064e3b',
    },
    bus: {
      id: 'bus',
      name: 'School Bus',
      badge: '🚌 School Bus (Long & Heavy)',
      mass: 5.0,
      wheelbase: 92,
      wheelRadius: 15,
      chassisHeight: 38,
      targetSpeed: 110,
      driveForce: 4500,
      bodyColor: '#f59e0b',
      cabColor: '#fef3c7',
      trimColor: '#78350f',
    },
    truck: {
      id: 'truck',
      name: 'Heavy Dump Truck',
      badge: '🚛 Dump Truck (Very Heavy)',
      mass: 6.8,
      wheelbase: 84,
      wheelRadius: 17,
      chassisHeight: 42,
      targetSpeed: 102,
      driveForce: 6200,
      bodyColor: '#f97316',
      cabColor: '#fed7aa',
      trimColor: '#431407',
    },
  };
})(window.BridgeLab);
