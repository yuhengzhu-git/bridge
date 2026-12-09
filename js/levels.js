/* ==========================================================================
   8 Progressive Engineering Levels + Sandbox Terrain Generator
   All coordinates are aligned to BL.GRID (60px) on a 1080x600 world stage.
   ========================================================================== */
window.BridgeLab = window.BridgeLab || {};

(function (BL) {
  const G = BL.GRID;

  function anchor(gx, gy, label = '') {
    return { x: gx * G, y: gy * G, fixed: true, label };
  }

  function guide(gx1, gy1, gx2, gy2, material) {
    return { x1: gx1 * G, y1: gy1 * G, x2: gx2 * G, y2: gy2 * G, material };
  }

  BL.WORLD_WIDTH = 1080;
  BL.WORLD_HEIGHT = 600;

  BL.LEVELS = [
    // -----------------------------------------------------------------------
    // LEVEL 1: First Crossing (3-unit gap, Basic Support & Triangles)
    // -----------------------------------------------------------------------
    {
      id: 1,
      name: 'First Crossing',
      concept: 'SUPPORT & TRIANGLES',
      description:
        'Connect the left and right cliffs with a Road Deck, then brace it with Wood Beams so it does not sag and snap!',
      unlockedMaterials: ['road', 'wood'],
      budget: 950,
      parBudget: 660,
      waterY: 510,
      leftCliff: { x: 7 * G, y: 6 * G },
      rightCliff: { x: 10 * G, y: 6 * G },
      anchors: [
        anchor(7, 6),
        anchor(10, 6),
        anchor(7, 7),
        anchor(10, 7),
      ],
      piers: [],
      towers: [],
      vehicles: [{ type: 'buggy', delay: 0.3 }],
      hintText:
        'A flat road bends like a rope! Add diagonal Wood Beams from the lower cliff bolts up to the road joints to form rigid triangles.',
      hintGuide: [
        guide(7, 6, 8, 6, 'road'),
        guide(8, 6, 9, 6, 'road'),
        guide(9, 6, 10, 6, 'road'),
        guide(7, 7, 8, 6, 'wood'),
        guide(10, 7, 9, 6, 'wood'),
        guide(8, 6, 8.5, 5, 'wood'), // wait — keep all guides on integer grid!
      ],
    },

    // -----------------------------------------------------------------------
    // LEVEL 2: Power of Triangles (5-unit gap, Classic Truss Bridge)
    // -----------------------------------------------------------------------
    {
      id: 2,
      name: 'Power of Triangles',
      concept: 'TRUSS ENGINEERING',
      description:
        'The river is wider and the Delivery Van is heavier! Build a row of connected Wood triangles above the road to make a Truss Bridge.',
      unlockedMaterials: ['road', 'wood'],
      budget: 1850,
      parBudget: 1350,
      waterY: 510,
      leftCliff: { x: 6 * G, y: 6 * G },
      rightCliff: { x: 11 * G, y: 6 * G },
      anchors: [
        anchor(6, 6),
        anchor(11, 6),
        anchor(6, 7),
        anchor(11, 7),
      ],
      piers: [],
      towers: [],
      vehicles: [{ type: 'van', delay: 0.35 }],
      hintText:
        'Build a roof of Wood Beams one square above the road, then connect diagonals to turn every square into triangles!',
      hintGuide: [
        guide(6, 6, 7, 6, 'road'),
        guide(7, 6, 8, 6, 'road'),
        guide(8, 6, 9, 6, 'road'),
        guide(9, 6, 10, 6, 'road'),
        guide(10, 6, 11, 6, 'road'),
        guide(6, 6, 7, 5, 'wood'),
        guide(7, 5, 8, 5, 'wood'),
        guide(8, 5, 9, 5, 'wood'),
        guide(9, 5, 10, 5, 'wood'),
        guide(10, 5, 11, 6, 'wood'),
        guide(7, 5, 7, 6, 'wood'),
        guide(8, 5, 8, 6, 'wood'),
        guide(9, 5, 9, 6, 'wood'),
        guide(10, 5, 10, 6, 'wood'),
        guide(7, 5, 8, 6, 'wood'),
        guide(9, 6, 10, 5, 'wood'),
        guide(8, 5, 9, 6, 'wood'),
      ],
    },

    // -----------------------------------------------------------------------
    // LEVEL 3: The River Pier (8-unit gap with center stone island pier)
    // -----------------------------------------------------------------------
    {
      id: 3,
      name: 'The River Pier',
      concept: 'LOAD DISTRIBUTION',
      description:
        'A long School Bus needs to cross a wide river. Use the solid stone pillar in the middle so your bridge acts like two shorter bridges!',
      unlockedMaterials: ['road', 'wood'],
      budget: 2350,
      parBudget: 1750,
      waterY: 510,
      leftCliff: { x: 5 * G, y: 6 * G },
      rightCliff: { x: 13 * G, y: 6 * G },
      anchors: [
        anchor(5, 6),
        anchor(13, 6),
        anchor(5, 7),
        anchor(13, 7),
        anchor(9, 7),
      ],
      piers: [
        { x: 9 * G, topY: 7 * G, width: 64 },
      ],
      towers: [],
      vehicles: [{ type: 'bus', delay: 0.35 }],
      hintText:
        'Build diagonal wood struts fanning out from the center stone pillar up to the road, plus small trusses over each half!',
      hintGuide: [
        guide(5, 6, 6, 6, 'road'),
        guide(6, 6, 7, 6, 'road'),
        guide(7, 6, 8, 6, 'road'),
        guide(8, 6, 9, 6, 'road'),
        guide(9, 6, 10, 6, 'road'),
        guide(10, 6, 11, 6, 'road'),
        guide(11, 6, 12, 6, 'road'),
        guide(12, 6, 13, 6, 'road'),
        // Support V from center pier
        guide(9, 7, 8, 6, 'wood'),
        guide(9, 7, 9, 6, 'wood'),
        guide(9, 7, 10, 6, 'wood'),
        // Left & right cliff braces
        guide(5, 7, 6, 6, 'wood'),
        guide(13, 7, 12, 6, 'wood'),
        // Left sub-truss
        guide(6, 6, 7, 5, 'wood'),
        guide(7, 5, 8, 6, 'wood'),
        guide(7, 5, 7, 6, 'wood'),
        guide(5, 6, 7, 5, 'wood'),
        // Right sub-truss
        guide(10, 6, 11, 5, 'wood'),
        guide(11, 5, 12, 6, 'wood'),
        guide(11, 5, 11, 6, 'wood'),
        guide(13, 6, 11, 5, 'wood'),
      ],
    },

    // -----------------------------------------------------------------------
    // LEVEL 4: Uphill Climb (Slope ramp + Steel unlocked!)
    // -----------------------------------------------------------------------
    {
      id: 4,
      name: 'Uphill Climb',
      concept: 'SLOPES & STEEL',
      description:
        'The right cliff is higher! Build a smooth climbing ramp for the Mountain Jeep. You just unlocked Steel Beams—heavy, pricey, and super strong!',
      unlockedMaterials: ['road', 'wood', 'steel'],
      budget: 2800,
      parBudget: 2300,
      waterY: 510,
      leftCliff: { x: 6 * G, y: 7 * G },
      rightCliff: { x: 11 * G, y: 5 * G },
      anchors: [
        anchor(6, 7),
        anchor(6, 8),
        anchor(11, 5),
        anchor(11, 7),
      ],
      piers: [],
      towers: [],
      vehicles: [{ type: 'jeep', delay: 0.35 }],
      hintText:
        'Keep the ramp gradual so the Jeep can climb smoothly, and build a sturdy row of Wood and Steel triangles underneath to the cliff bolts!',
      hintGuide: [
        guide(6, 7, 8, 6, 'road'),
        guide(8, 6, 10, 5, 'road'),
        guide(10, 5, 11, 5, 'road'),
        // Lower horizontal chord + cliff anchor braces
        guide(6, 8, 8, 7, 'wood'),
        guide(6, 7, 8, 7, 'wood'),
        guide(8, 7, 10, 7, 'steel'),
        guide(10, 7, 11, 7, 'steel'),
        // Triangulated web supporting the smooth 2:1 ramp
        guide(8, 6, 8, 7, 'wood'),
        guide(8, 6, 10, 7, 'steel'),
        guide(10, 5, 10, 7, 'steel'),
        guide(10, 5, 11, 7, 'steel'),
        guide(8, 6, 10, 6, 'wood'),
        guide(10, 6, 11, 5, 'wood'),
        guide(10, 6, 11, 7, 'wood'),
      ],
    },

    // -----------------------------------------------------------------------
    // LEVEL 5: Arch Canyon (Deep gorge, Compression Arch)
    // -----------------------------------------------------------------------
    {
      id: 5,
      name: 'Arch Canyon',
      concept: 'COMPRESSION ARCH',
      description:
        'A Heavy Dump Truck must cross a deep canyon! Build a strong Steel Arch curving down to the canyon wall bolts to push the weight into the rock.',
      unlockedMaterials: ['road', 'wood', 'steel'],
      budget: 3300,
      parBudget: 2700,
      waterY: 510,
      leftCliff: { x: 6 * G, y: 5 * G },
      rightCliff: { x: 12 * G, y: 5 * G },
      anchors: [
        anchor(6, 5),
        anchor(12, 5),
        anchor(6, 7),
        anchor(12, 7),
      ],
      piers: [],
      towers: [],
      vehicles: [{ type: 'truck', delay: 0.35 }],
      hintText:
        'Curve a Steel Arch from the lower cliff bolts up to the middle of the road, then connect the road down to the arch with vertical and diagonal struts!',
      hintGuide: [
        guide(6, 5, 7, 5, 'road'),
        guide(7, 5, 8, 5, 'road'),
        guide(8, 5, 9, 5, 'road'),
        guide(9, 5, 10, 5, 'road'),
        guide(10, 5, 11, 5, 'road'),
        guide(11, 5, 12, 5, 'road'),
        // Steel compression arch
        guide(6, 7, 7, 6, 'steel'),
        guide(7, 6, 9, 5, 'steel'),
        guide(9, 5, 11, 6, 'steel'),
        guide(11, 6, 12, 7, 'steel'),
        // Spandrel bracing
        guide(7, 6, 7, 5, 'wood'),
        guide(7, 6, 8, 5, 'wood'),
        guide(6, 5, 7, 6, 'wood'),
        guide(11, 6, 11, 5, 'wood'),
        guide(11, 6, 10, 5, 'wood'),
        guide(12, 5, 11, 6, 'wood'),
        guide(8, 5, 9, 6, 'wood'),
        guide(10, 5, 9, 6, 'wood'),
        guide(7, 6, 9, 6, 'steel'),
        guide(9, 6, 11, 6, 'steel'),
        guide(9, 5, 9, 6, 'wood'),
      ],
    },

    // -----------------------------------------------------------------------
    // LEVEL 6: Hang Tight! (Steel Cables unlocked — Suspension / Cable-Stayed)
    // -----------------------------------------------------------------------
    {
      id: 6,
      name: 'Hang Tight!',
      concept: 'TENSION & CABLES',
      description:
        'You unlocked Steel Cables! Cables are cheap, light, and super strong when PULLED—hang your bridge deck from the tall tower bolts above!',
      unlockedMaterials: ['road', 'wood', 'steel', 'cable'],
      budget: 2800,
      parBudget: 2200,
      waterY: 510,
      leftCliff: { x: 5 * G, y: 6 * G },
      rightCliff: { x: 12 * G, y: 6 * G },
      anchors: [
        anchor(5, 6),
        anchor(12, 6),
        anchor(5, 3),
        anchor(12, 3),
      ],
      piers: [],
      towers: [
        { x: 5 * G, topY: 3 * G, baseY: 6 * G },
        { x: 12 * G, topY: 3 * G, baseY: 6 * G },
      ],
      vehicles: [
        { type: 'buggy', delay: 0.3 },
        { type: 'van', delay: 2.0 },
      ],
      hintText:
        'String Steel Cables directly from the tall tower bolts down to the road joints! Remember: cables only pull—they cannot push, so keep your road connected cleanly.',
      hintGuide: [
        guide(5, 6, 6, 6, 'road'),
        guide(6, 6, 7, 6, 'road'),
        guide(7, 6, 8, 6, 'road'),
        guide(8, 6, 9, 6, 'road'),
        guide(9, 6, 10, 6, 'road'),
        guide(10, 6, 11, 6, 'road'),
        guide(11, 6, 12, 6, 'road'),
        // Cable stays from left tower
        guide(5, 3, 6, 6, 'cable'),
        guide(5, 3, 7, 6, 'cable'),
        guide(5, 3, 8, 6, 'cable'),
        guide(5, 3, 9, 6, 'cable'),
        // Cable stays from right tower
        guide(12, 3, 11, 6, 'cable'),
        guide(12, 3, 10, 6, 'cable'),
        guide(12, 3, 9, 6, 'cable'),
        guide(12, 3, 8, 6, 'cable'),
      ],
    },

    // -----------------------------------------------------------------------
    // LEVEL 7: Canyon Hauler (8-unit span + deep center boulder + Heavy Truck)
    // -----------------------------------------------------------------------
    {
      id: 7,
      name: 'Canyon Hauler',
      concept: 'HYBRID DESIGN',
      description:
        'An 8-unit canyon with a heavy Dump Truck! Combine Steel compression legs onto the deep rock anchor with Wood triangles to stay under budget.',
      unlockedMaterials: ['road', 'wood', 'steel', 'cable'],
      budget: 4100,
      parBudget: 3500,
      waterY: 510,
      leftCliff: { x: 5 * G, y: 5 * G },
      rightCliff: { x: 13 * G, y: 5 * G },
      anchors: [
        anchor(5, 5),
        anchor(13, 5),
        anchor(5, 7),
        anchor(13, 7),
        anchor(9, 8),
      ],
      piers: [
        { x: 9 * G, topY: 8 * G, width: 58 },
      ],
      towers: [],
      vehicles: [{ type: 'truck', delay: 0.35 }],
      hintText:
        'Build a giant Steel V-tower rising from the center rock anchor up to the middle of the bridge, then truss both sides with Wood!',
      hintGuide: [
        guide(5, 5, 6, 5, 'road'),
        guide(6, 5, 7, 5, 'road'),
        guide(7, 5, 8, 5, 'road'),
        guide(8, 5, 9, 5, 'road'),
        guide(9, 5, 10, 5, 'road'),
        guide(10, 5, 11, 5, 'road'),
        guide(11, 5, 12, 5, 'road'),
        guide(12, 5, 13, 5, 'road'),
        // Center V-frame from rock anchor (9,8)
        guide(9, 8, 8, 6, 'steel'),
        guide(9, 8, 10, 6, 'steel'),
        guide(8, 6, 10, 6, 'steel'),
        guide(8, 6, 8, 5, 'steel'),
        guide(8, 6, 9, 5, 'wood'),
        guide(10, 6, 9, 5, 'wood'),
        guide(10, 6, 10, 5, 'steel'),
        // Left half arch/truss
        guide(5, 7, 6, 6, 'steel'),
        guide(6, 6, 8, 6, 'steel'),
        guide(6, 6, 6, 5, 'wood'),
        guide(6, 6, 7, 5, 'wood'),
        guide(7, 5, 8, 6, 'wood'),
        guide(5, 5, 6, 6, 'wood'),
        // Right half arch/truss
        guide(13, 7, 12, 6, 'steel'),
        guide(12, 6, 10, 6, 'steel'),
        guide(12, 6, 12, 5, 'wood'),
        guide(12, 6, 11, 5, 'wood'),
        guide(11, 5, 10, 6, 'wood'),
        guide(13, 5, 12, 6, 'wood'),
      ],
    },

    // -----------------------------------------------------------------------
    // LEVEL 8: Grand Master Bridge (Wide 8-unit span + Towers + Twin Heavy Convoy)
    // -----------------------------------------------------------------------
    {
      id: 8,
      name: 'Grand Master Bridge',
      concept: 'MASTER ENGINEER',
      description:
        'Final Challenge! A Bus AND a Heavy Dump Truck are crossing together! Combine Suspension Cables, Steel Arches, and Wood Trusses like a pro!',
      unlockedMaterials: ['road', 'wood', 'steel', 'cable'],
      budget: 5200,
      parBudget: 4550,
      waterY: 510,
      leftCliff: { x: 5 * G, y: 5 * G },
      rightCliff: { x: 13 * G, y: 5 * G },
      anchors: [
        anchor(5, 5),
        anchor(13, 5),
        anchor(5, 2),
        anchor(13, 2),
        anchor(5, 7),
        anchor(13, 7),
      ],
      piers: [],
      towers: [
        { x: 5 * G, topY: 2 * G, baseY: 5 * G },
        { x: 13 * G, topY: 2 * G, baseY: 5 * G },
      ],
      vehicles: [
        { type: 'bus', delay: 0.3 },
        { type: 'truck', delay: 2.5 },
      ],
      hintText:
        'Use Steel Cables from the tall towers to hold the middle of the deck, and Steel braces from the lower canyon walls to support the ends!',
      hintGuide: [
        guide(5, 5, 6, 5, 'road'),
        guide(6, 5, 7, 5, 'road'),
        guide(7, 5, 8, 5, 'road'),
        guide(8, 5, 9, 5, 'road'),
        guide(9, 5, 10, 5, 'road'),
        guide(10, 5, 11, 5, 'road'),
        guide(11, 5, 12, 5, 'road'),
        guide(12, 5, 13, 5, 'road'),
        // Lower steel end braces
        guide(5, 7, 6, 5, 'steel'),
        guide(5, 7, 7, 5, 'steel'),
        guide(13, 7, 12, 5, 'steel'),
        guide(13, 7, 11, 5, 'steel'),
        // Suspension cables from towers
        guide(5, 2, 7, 5, 'cable'),
        guide(5, 2, 8, 5, 'cable'),
        guide(5, 2, 9, 5, 'cable'),
        guide(5, 2, 10, 5, 'cable'),
        guide(13, 2, 11, 5, 'cable'),
        guide(13, 2, 10, 5, 'cable'),
        guide(13, 2, 9, 5, 'cable'),
        guide(13, 2, 8, 5, 'cable'),
        // Mid-span deck stiffener truss
        guide(7, 5, 8, 6, 'wood'),
        guide(8, 6, 9, 6, 'steel'),
        guide(9, 6, 10, 6, 'steel'),
        guide(10, 6, 11, 5, 'wood'),
        guide(8, 5, 8, 6, 'wood'),
        guide(9, 5, 9, 6, 'wood'),
        guide(10, 5, 10, 6, 'wood'),
        guide(8, 6, 9, 5, 'wood'),
        guide(9, 5, 10, 6, 'wood'),
      ],
    },
  ];

  // Clean up Level 1 hintGuide to strictly use integer grid coordinates!
  BL.LEVELS[0].hintGuide = [
    guide(7, 6, 8, 6, 'road'),
    guide(8, 6, 9, 6, 'road'),
    guide(9, 6, 10, 6, 'road'),
    guide(7, 6, 8, 5, 'wood'),
    guide(8, 5, 9, 5, 'wood'),
    guide(9, 5, 10, 6, 'wood'),
    guide(8, 5, 8, 6, 'wood'),
    guide(9, 5, 9, 6, 'wood'),
    guide(8, 5, 9, 6, 'wood'),
  ];

  // Sandbox Level Generator
  BL.createSandboxLevel = function ({ gap = 6, anchorStyle = 'cliff', vehicleMode = 'truck' } = {}) {
    const halfLeft = Math.floor(gap / 2);
    const halfRight = gap - halfLeft;
    const centerCol = 9;
    const leftCol = centerCol - halfLeft;
    const rightCol = centerCol + halfRight;
    const roadRow = 5;

    const anchors = [anchor(leftCol, roadRow), anchor(rightCol, roadRow)];
    const piers = [];
    const towers = [];

    if (anchorStyle === 'cliff' || anchorStyle === 'all') {
      anchors.push(anchor(leftCol, roadRow + 2));
      anchors.push(anchor(rightCol, roadRow + 2));
    }
    if (anchorStyle === 'pier' || anchorStyle === 'all') {
      anchors.push(anchor(centerCol, roadRow + 2));
      piers.push({ x: centerCol * G, topY: (roadRow + 2) * G, width: 64 });
    }
    if (anchorStyle === 'towers' || anchorStyle === 'all') {
      anchors.push(anchor(leftCol, roadRow - 3));
      anchors.push(anchor(rightCol, roadRow - 3));
      towers.push({ x: leftCol * G, topY: (roadRow - 3) * G, baseY: roadRow * G });
      towers.push({ x: rightCol * G, topY: (roadRow - 3) * G, baseY: roadRow * G });
    }

    let vehicles = [{ type: vehicleMode, delay: 0.3 }];
    if (vehicleMode === 'convoy') {
      vehicles = [
        { type: 'van', delay: 0.3 },
        { type: 'truck', delay: 2.3 },
      ];
    }

    return {
      id: 'sandbox',
      isSandbox: true,
      name: 'Sandbox Lab',
      concept: 'FREE EXPERIMENT',
      description:
        'Unlimited budget! Experiment with trusses, arches, cables, and heavy trucks to see how structures behave.',
      unlockedMaterials: ['road', 'wood', 'steel', 'cable'],
      budget: 999999,
      parBudget: 999999,
      waterY: 510,
      leftCliff: { x: leftCol * G, y: roadRow * G },
      rightCliff: { x: rightCol * G, y: roadRow * G },
      anchors,
      piers,
      towers,
      vehicles,
      hintText: 'Try toggling ⚡ Forces during a test to watch Compression (Blue) and Tension (Red) in real time!',
      hintGuide: [],
    };
  };
})(window.BridgeLab);
