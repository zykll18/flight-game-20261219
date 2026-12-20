// Ember Skies — world constants, time-of-day palettes and the three missions.
//
// The island is 7.2 km square, sea level is y = 0 and the airfield plateau sits at
// 14 m. Headings are radians clockwise from north; positions are metres with
// x east, y up, z south.

export const WORLD = {
  size: 7200,          // island extent in metres, centred on the origin
  gridStep: 90,        // terrain mesh spacing
  seaLevel: 0,
  airfield: { x: 0, z: 1050, elevation: 14 },
  runway: { length: 940, width: 46, heading: 0 }, // heading 0 = due north
  viewDistance: 4600,  // terrain cull radius
  fogNear: 900,
  fogFar: 4300,
};

export const PLANE = {
  stallSpeed: 24,      // m/s, clean; flaps lower it
  maxSpeed: 108,       // structural limit, m/s
  cruiseSpeed: 58,
  gearHeight: 1.15,    // fuselage centre above the ground when parked
};

// One palette per time of day. Sky stops run zenith -> horizon; fog matches the
// horizon so distant terrain melts into the sky instead of ending at a hard edge.
export const PALETTES = {
  morning: {
    sky: ['#2e6bc4', '#6fa8dc', '#bcd9ef', '#c4dcec'],
    sun: '#fff3cf', sunGlow: 'rgba(255,236,180,0.55)',
    fog: [196, 220, 236], cloud: 'rgba(255,255,255,0.85)',
    water: ['#1d5f8a', '#2b7fae', '#57a8c8'],
    ambient: 1.0, sunDir: [-0.45, 0.62, -0.64],
  },
  dusk: {
    sky: ['#2c3a6e', '#7a5a9e', '#e07a4e', '#e8a478'],
    sun: '#ffd9a0', sunGlow: 'rgba(255,150,70,0.65)',
    fog: [232, 164, 120], cloud: 'rgba(255,205,180,0.8)',
    water: ['#274b73', '#3a6a94', '#c97e56'],
    ambient: 0.8, sunDir: [-0.82, 0.18, -0.35],
  },
  storm: {
    sky: ['#3d4a57', '#5d6d7a', '#8b99a3', '#9ca8ac'],
    sun: '#dfe6e6', sunGlow: 'rgba(210,220,220,0.35)',
    fog: [156, 168, 172], cloud: 'rgba(120,132,140,0.9)',
    water: ['#2c4a56', '#3d6472', '#6d929c'],
    ambient: 0.8, sunDir: [0.3, 0.7, -0.4],
  },
};

// Ring courses are lists of [x, y, z] gates flown in order; every mission ends with
// a landing on the runway. Wind is metres per second blowing toward +x / +z.
export const MISSIONS = [
  {
    id: 'ring-run',
    name: 'Ring Run',
    when: 'Morning · calm',
    brief: 'Eight rings over the island, then home.',
    palette: 'morning',
    fuel: 100,
    wind: { x: 0, z: 0, gust: 0 },
    rings: [
      [0, 150, 150], [-650, 210, -350], [-1250, 300, -1050], [-700, 380, -1750],
      [250, 330, -1950], [1150, 260, -1400], [1450, 190, -500], [800, 150, 350],
    ],
  },
  {
    id: 'dusk-delivery',
    name: 'Dusk Delivery',
    when: 'Sunset · light breeze',
    brief: 'Ten rings against the light. Low tanks.',
    palette: 'dusk',
    fuel: 78,
    wind: { x: 3.5, z: 1.2, gust: 1.5 },
    rings: [
      [0, 140, 120], [700, 190, -250], [1350, 260, -850], [1100, 360, -1600],
      [200, 420, -2050], [-800, 380, -1850], [-1500, 300, -1100], [-1650, 210, -250],
      [-1050, 160, 500], [-450, 140, 900],
    ],
  },
  {
    id: 'storm-approach',
    name: 'Storm Approach',
    when: 'Overcast · gusting',
    brief: 'Six rings in dirty air. Mind the gusts.',
    palette: 'storm',
    fuel: 92,
    wind: { x: -6, z: 3, gust: 6 },
    rings: [
      [0, 160, 100], [-800, 240, -500], [-500, 340, -1400],
      [600, 320, -1700], [1300, 230, -800], [700, 170, 250],
    ],
  },
];
