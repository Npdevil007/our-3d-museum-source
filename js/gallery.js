import * as T from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const material = (color, options = {}) => new T.MeshStandardMaterial({ color, roughness: .82, ...options });
const vector = (x, y, z) => new T.Vector3(x, y, z);
const palettes = {
  amber: { wall: '#e6d3b5', partition: '#e5cdb1', floor: '#b88559', bronze: '#915133', light: '#fff0d6' },
  sage: { wall: '#bbc4aa', partition: '#aab599', floor: '#a27e57', bronze: '#795b39', light: '#fff0d5' },
};

const frame = (position, angle, width = 2.3, height = 1.68, tilt = 0) => ({ position, angle, width, height, tilt });
const side = Math.PI / 2;
const easel = { x: 3.57, y: .92, z: -2.21, length: 1.91, tilt: .32, thickness: .10 };
const spread = Math.sin(easel.tilt) * easel.length / 2;
const easelFrameY = easel.y + .20 * Math.cos(easel.tilt) + .055 * Math.sin(easel.tilt);
const easelFrameZ = spread - .20 * Math.sin(easel.tilt) + .055 * Math.cos(easel.tilt);
const entrance = { x: -7.92, z: -5.57 };
const pedestalX = -4.15;
const pedestalAngle = z => Math.atan2(entrance.x - pedestalX, entrance.z - z);
function pedestalFrame(z) {
  const angle = pedestalAngle(z);
  return {
    ...frame([pedestalX - .08 * Math.sin(angle), 1.34, z - .08 * Math.cos(angle)],
      angle, 1.04, .585, -Math.PI / 4),
    landscape: true,
  };
}
const placements = [
  frame([-7.92, 1.94, -2.9], side),
  frame([-7.92, 1.94, 2.2], side),
  pedestalFrame(-2.45),
  pedestalFrame(3.25),
  frame([-.321, 1.94, -4.55], -side),
  frame([-.321, 1.94, -.28], -side),
  frame([-3.98, 1.94, 7.92], Math.PI),
  frame([2.61, 1.94, 7.92], Math.PI),
  frame([.321, 1.94, -4.55], side),
  frame([.321, 1.94, -.28], side),
  frame([easel.x, easelFrameY, easel.z + easelFrameZ], 0, 1.05, .96, -easel.tilt),
  frame([easel.x, easelFrameY, easel.z - easelFrameZ], Math.PI, 1.05, .96, -easel.tilt),
  frame([3.09, 1.94, -7.92], 0),
  frame([7.92, 1.94, 2.22], -side),
  frame([7.92, 1.94, -3.13], -side),
];
const benchAt = { x: 3.63, z: 3.76, halfLength: 1.27 };

function perimeter(radius = 1.85, extent = 8.22) {
  const edge = extent - radius;
  const points = [[-extent, -6.42]];
  const turn = (x, z, from) => {
    for (let i = 0; i <= 14; i++) {
      const angle = from + i * Math.PI / 28;
      points.push([x + Math.cos(angle) * radius, z + Math.sin(angle) * radius]);
    }
  };
  turn(-edge, -edge, Math.PI);
  turn(edge, -edge, Math.PI * 1.5);
  turn(edge, edge, 0);
  turn(-edge, edge, Math.PI / 2);
  points.push([-extent, -4.71]);
  return points;
}

function horizontalShape(points) {
  return new T.Shape(points.map(([x, z]) => new T.Vector2(x, -z)));
}

function floorOutline() {
  return horizontalShape(perimeter());
}

function wallRun(scene, surface, outside, height) {
  const inside = perimeter(1.58, 7.93).reverse();
  const shape = horizontalShape([...outside, ...inside]);
  const wall = new T.Mesh(new T.ExtrudeGeometry(shape, {
    depth: height, bevelEnabled: true, bevelSize: .055, bevelThickness: .055, bevelSegments: 3,
  }), surface);
  wall.rotation.x = -Math.PI / 2;
  scene.add(wall);
}

function oakFloor() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 1024;
  const ctx = canvas.getContext('2d');
  let seed = 2572;
  const random = () => {
    seed = (1664525 * seed + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let y = 0; y < 1024; y += 23) {
    for (let x = -random() * 180; x < 1024;) {
      const width = 110 + random() * 142;
      ctx.fillStyle = `hsl(32 48% ${64 + random() * 17}%)`;
      ctx.fillRect(x, y, width + 1, 23);
      ctx.fillStyle = '#50361f3f';
      ctx.fillRect(x, y, width + 1, 1);
      ctx.fillRect(x, y, 1, 23);
      for (let grain = 0; grain < 18; grain++) {
        const offset = random() * width;
        ctx.fillStyle = grain % 2 ? '#fff5db22' : '#5d30181d';
        ctx.fillRect(x + offset, y + random() * 21 + 1, Math.min(width - offset, 8 + random() * 110), .65);
      }
      x += width;
    }
  }
  const texture = new T.CanvasTexture(canvas);
  texture.colorSpace = T.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

function frameLabel(slot, video) {
  const canvas = document.createElement('canvas');
  canvas.width = 120;
  canvas.height = 72;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ede1c6';
  ctx.fillRect(0, 0, 120, 72);
  ctx.font = 'bold 43px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#183b38';
  ctx.fillText(String(slot), video ? 48 : 60, 39);
  if (video) {
    ctx.beginPath();
    ctx.moveTo(87, 27);
    ctx.lineTo(105, 37);
    ctx.lineTo(87, 47);
    ctx.fill();
  }
  const texture = new T.CanvasTexture(canvas);
  texture.colorSpace = T.SRGBColorSpace;
  return texture;
}

function art(index) {
  const colors = [
    ['#deb48e', '#402723', '#8b4637', '#edcfa2'],
    ['#a1ad98', '#263c39', '#4e6a63', '#d9ad75'],
    ['#e6c78f', '#4b3436', '#ad654f', '#ffd89a'],
    ['#b6a8ad', '#2c3443', '#6b6675', '#fbdbab'],
    ['#e4bd85', '#3b5149', '#83916b', '#f1e7c8'],
  ][index % 5];
  const canvas = document.createElement('canvas');
  canvas.width = 480;
  canvas.height = index % 2 ? 400 : 580;
  const ctx = canvas.getContext('2d');
  const { width, height } = canvas;
  const sunset = ctx.createLinearGradient(0, 0, 0, height);
  sunset.addColorStop(0, colors[0]);
  sunset.addColorStop(1, colors[2]);
  ctx.fillStyle = sunset;
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = colors[3];
  ctx.beginPath();
  ctx.arc(width * (.28 + index % 3 * .2), height * .33, 74, 0, Math.PI * 2);
  ctx.fill();
  for (let layer = 0; layer < 5; layer++) {
    ctx.fillStyle = colors[layer % 2 ? 1 : 2];
    ctx.globalAlpha = .45 + layer * .1;
    ctx.beginPath();
    ctx.moveTo(0, height);
    for (let x = 0; x <= width; x += 4) {
      ctx.lineTo(x, height * (.53 + .086 * layer) + Math.sin(x * .012 + index + layer) * (47 - layer * 4));
    }
    ctx.lineTo(width, height);
    ctx.fill();
  }
  const texture = new T.CanvasTexture(canvas);
  texture.colorSpace = T.SRGBColorSpace;
  return texture;
}

function box(scene, size, at, surface, radius = 0) {
  const geometry = radius ? new RoundedBoxGeometry(...size, 3, radius) : new T.BoxGeometry(...size);
  const mesh = new T.Mesh(geometry, surface);
  mesh.position.set(...at);
  scene.add(mesh);
  return mesh;
}

function cylinder(scene, at, top, bottom, height, surface) {
  const mesh = new T.Mesh(new T.CylinderGeometry(top, bottom, height, 32), surface);
  mesh.position.set(...at);
  scene.add(mesh);
  return mesh;
}

function rod(scene, start, end, radius, surface) {
  const from = vector(...start);
  const to = vector(...end);
  const direction = to.clone().sub(from);
  const rodMesh = cylinder(scene, from.lerp(to, .5).toArray(), radius, radius, direction.length(), surface);
  rodMesh.quaternion.setFromUnitVectors(vector(0, 1, 0), direction.normalize());
}

function exhibitFrame(group, placement, finish, video) {
  const screen = new T.Mesh(new T.PlaneGeometry(1, 1), new T.MeshBasicMaterial({
    color: '#ffffff',
    toneMapped: false,
  }));
  const depth = placement.width <= 1.1 ? .63 : 1;
  const reveal = video ? .015 : .037;
  const matWidth = video ? .024 : .115;
  const moulding = video ? .075 : .109;
  const outer = reveal + matWidth + moulding;

  // Stacked bevels expose the material around each inner layer.
  const layers = [
    { margin: outer + .013, z: .015, thickness: .032, surface: finish.shadow },
    { margin: outer, z: .054, thickness: .097, surface: finish.outer },
    { margin: reveal + matWidth + .048, z: .103, thickness: .036, surface: finish.edge },
    { margin: reveal + matWidth + .021, z: .122, thickness: .027, surface: finish.mat },
    { margin: reveal, z: .139, thickness: .015, surface: finish.lip },
  ].map(({ margin, z, thickness, surface }) => ({
    margin: margin * depth,
    mesh: box(group, [1, 1, thickness * depth], [0, 0, z * depth], surface, thickness * depth * .24),
  }));

  screen.position.z = .149 * depth;
  group.add(screen);

  return {
    screen,
    fit(width, height) {
      const scale = Math.min(placement.width / width, placement.height / height);
      const fittedWidth = width * scale;
      const fittedHeight = height * scale;
      screen.scale.set(fittedWidth, fittedHeight, 1);
      const mountWidth = placement.landscape ? placement.width : fittedWidth;
      const mountHeight = placement.landscape ? placement.height : fittedHeight;
      for (const { margin, mesh } of layers) {
        mesh.scale.set(mountWidth + margin * 2, mountHeight + margin * 2, 1);
      }
      return { mountWidth, mountHeight };
    },
  };
}

function avatar(character) {
  const nova = character === 'Nova';
  const group = new T.Group();
  const jacket = material(nova ? '#a44868' : '#294d74');
  const trim = material(nova ? '#f2bdad' : '#8fd1dd');
  const shirt = material('#e8e2d9');
  const skin = material(nova ? '#e9ae98' : '#d6a285');
  const hair = material(nova ? '#42283e' : '#202639', { roughness: .54 });
  const hairAccent = material(nova ? '#65405d' : '#344465', { roughness: .54 });
  const trousers = material(nova ? '#393045' : '#222b3b');
  const sole = material('#171a24');
  const ink = new T.MeshBasicMaterial({ color: '#201b2a' });
  const white = new T.MeshBasicMaterial({ color: '#fff7ee' });
  const iris = new T.MeshBasicMaterial({ color: nova ? '#9658a7' : '#408394' });

  function oval(parent, surface, position, dimensions, tilt = 0) {
    const mesh = new T.Mesh(new T.SphereGeometry(1, 16, 12), surface);
    mesh.position.set(...position);
    mesh.scale.set(...dimensions);
    mesh.rotation.z = tilt;
    parent.add(mesh);
    return mesh;
  }

  oval(group, trousers, [0, .59, 0], [.17, .13, .108]);
  oval(group, jacket, [0, .83, 0], [nova ? .185 : .213, .26, .127]);
  oval(group, shirt, [0, .925, -.109], [.077, .137, .026]);
  oval(group, trim, [0, .67, -.103], [.13, .031, .031]);
  oval(group, skin, [0, 1.079, 0], [.075, .111, .074]);
  for (const sign of [-1, 1]) {
    oval(group, trim, [sign * .082, .968, -.116], [.029, .121, .022], sign * .32);
  }

  const head = new T.Group();
  head.position.y = 1.31;
  group.add(head);
  oval(head, skin, [0, -.036, -.013], [.176, .198, .161]);
  oval(head, skin, [0, -.14, -.041], [.118, .099, .113]);
  for (const side of [-1, 1]) {
    oval(head, skin, [side * .167, -.041, .004], [.037, .061, .039]);
    oval(head, ink, [side * .077, -.046, -.161], [.059, .037, .016], side * .12);
    oval(head, white, [side * .077, -.053, -.173], [.051, .028, .013], side * .12);
    oval(head, iris, [side * .074, -.051, -.184], [.024, .027, .008]);
    oval(head, ink, [side * .074, -.05, -.191], [.013, .022, .005]);
    oval(head, white, [side * .074 - .008, -.041, -.196], [.007, .008, .004]);
    oval(head, hair, [side * .083, .016, -.158], [.044, .009, .009], side * .15);
  }
  oval(head, skin, [0, -.094, -.163], [.024, .031, .028]);
  oval(head, material('#8e5158'), [0, -.149, -.156], [.033, .007, .008]);

  // The avatars face -Z. Layer the fringe in front of the hair cap.
  oval(head, hair, [0, .063, .039], [.193, .188, .174]);
  if (nova) {
    oval(head, hair, [0, -.088, .115], [.179, .282, .101]);
    for (const side of [-1, 1]) {
      oval(head, hair, [side * .158, -.061, -.005], [.064, .229, .114], side * -.12);
      oval(head, hairAccent, [side * .177, -.046, -.06], [.029, .174, .041], side * -.16);
    }
    oval(head, trim, [.164, .073, -.113], [.017, .058, .011], -.49);
  } else {
    for (const index of [-1, 0, 1]) {
      oval(head, index === 0 ? hairAccent : hair, [index * .071, .194 - Math.abs(index) * .016, .009],
        [.061, .103, .102], -.39 + index * .14);
    }
  }
  for (const index of [-1, 0, 1]) {
    oval(head, index === 0 ? hairAccent : hair, [index * .076, .085 + index * .013, -.108],
      [.065, nova ? .109 : .093, .073], nova ? -.57 : -.73);
  }

  const legs = [-.099, .099].map(x => {
    const hip = new T.Group();
    hip.position.set(x, .579, 0);
    group.add(hip);
    oval(hip, trousers, [0, -.133, 0], [.082, .176, .081]);
    const knee = new T.Group();
    knee.position.y = -.257;
    hip.add(knee);
    oval(knee, trousers, [0, -.12, 0], [.067, .147, .068]);
    oval(knee, sole, [0, -.274, -.044], [.074, .048, .121]);
    oval(knee, trim, [0, -.25, -.059], [.061, .039, .072]);
    return { hip, knee };
  });

  const arms = [-1, 1].map(side => {
    const arm = new T.Group();
    arm.position.set(side * (nova ? .174 : .204), 1.008, 0);
    oval(arm, jacket, [side * .037, -.142, 0], [.066, .182, .069], side * .17);
    oval(arm, trim, [side * .062, -.285, 0], [.053, .049, .051]);
    oval(arm, skin, [side * .071, -.347, -.006], [.047, .066, .045]);
    group.add(arm);
    return arm;
  });
  return { group, legs, arms };
}

export function createGallery(container, { museum, demo = false, interactive = true, loadClip, onCaption, onClipStatus, onClipPlaying, onBench }) {
  const style = palettes[museum?.theme] ?? palettes.amber;
  const scene = new T.Scene();
  scene.background = new T.Color('#524937');
  scene.fog = new T.FogExp2('#655246', .012);
  const renderer = new T.WebGLRenderer({ antialias: true, powerPreference: 'low-power' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.6));
  renderer.outputColorSpace = T.SRGBColorSpace;
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.25;
  container.append(renderer.domElement);

  const camera = new T.PerspectiveCamera(62, 1, .1, 75);
  const observer = new ResizeObserver(() => {
    const { clientWidth, clientHeight } = container;
    if (!clientWidth || !clientHeight) return;
    camera.aspect = clientWidth / clientHeight;
    camera.fov = interactive ? 62 : (camera.aspect < 1 ? 75 : 53);
    camera.updateProjectionMatrix();
    renderer.setSize(clientWidth, clientHeight, false);
  });
  observer.observe(container);
  scene.add(new T.HemisphereLight('#fff3db', '#755b48', 2.15));
  const wall = material(style.wall);
  const partition = material(style.partition);
  const floor = material(style.floor, { map: oakFloor() });
  const band = material(style.bronze, { metalness: .14 });
  const plinth = material('#dfc6a4');
  const wood = material('#a86e43');
  const darkWood = material('#68452e');

  const deck = new T.Mesh(new T.ShapeGeometry(floorOutline()), floor);
  deck.rotation.x = -Math.PI / 2;
  const uv = deck.geometry.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) + 8.3) / 16.6, (uv.getY(i) + 8.3) / 16.6);
  scene.add(deck);
  wallRun(scene, wall, perimeter(), 3.45);
  box(scene, [.63, 3.25, 11.05], [0, 1.625, -2.11], partition, .29);

  for (const z of [-2.45, 3.25]) {
    cylinder(scene, [-4.15, .43, z], .4, .47, .86, plinth);
    cylinder(scene, [-4.15, .92, z], .82, .8, .15, plinth);
    const angle = pedestalAngle(z);
    const support = box(scene, [.92, .062, .18],
      [pedestalX + .22 * Math.sin(angle), 1.02, z + .22 * Math.cos(angle)], darkWood, .023);
    support.rotation.y = angle;
  }
  for (const facing of [1, -1]) {
    const side = new T.Group();
    side.position.set(easel.x, easel.y, easel.z + facing * spread);
    side.rotation.y = facing === 1 ? 0 : Math.PI;
    side.rotateX(-easel.tilt);
    scene.add(side);

    box(side, [1.47, 1.34, easel.thickness], [0, .20, 0], wood, .034);
    for (const x of [-.68, .68]) {
      box(side, [.11, easel.length, .105], [x, 0, -.028], darkWood, .026);
    }
    box(side, [1.40, .088, .14], [0, -.48, .055], darkWood, .019);
  }
  for (const xOffset of [-.52, .52]) {
    box(scene, [.17, .068, .18],
      [easel.x + xOffset, easel.y + easel.length * Math.cos(easel.tilt) / 2, easel.z], band, .018);
  }

  const roof = new T.Group();
  roof.visible = false;
  scene.add(roof);
  const ceiling = new T.Mesh(new T.ShapeGeometry(floorOutline()),
    material('#e9dfd1', { side: T.DoubleSide }));
  ceiling.rotation.x = -Math.PI / 2;
  ceiling.position.y = 3.45;
  roof.add(ceiling);
  const ceilingTrim = material('#48362d');
  const diffuser = new T.MeshBasicMaterial({ color: style.light });
  for (const x of [-4, 4]) {
    box(roof, [2.2, .09, 11.4], [x, 3.40, 0], ceilingTrim);
    for (const offset of [-.94, .94]) {
      box(roof, [.045, .025, 10.95], [x + offset, 3.343, 0], diffuser);
    }
    for (const z of [-4, 3]) {
      cylinder(roof, [x, 3.31, z], .37, .37, .075, ceilingTrim);
      cylinder(roof, [x, 3.264, z], .29, .29, .024, diffuser);
      const roomLight = new T.PointLight(style.light, 39, 12, 2);
      roomLight.position.set(x, 3.18, z);
      scene.add(roomLight);
    }
  }
  const benchWood = material('#8b542f', { roughness: .64 });
  for (const offset of [-.205, 0, .205]) {
    box(scene, [.185, .11, benchAt.halfLength * 2], [benchAt.x + offset, .46, benchAt.z], benchWood, .04);
  }
  for (const offset of [-.91, .91]) {
    box(scene, [.59, .42, .12], [benchAt.x, .21, benchAt.z + offset], darkWood, .04);
  }
  box(scene, [.42, .035, 1.64], [entrance.x, .02, entrance.z], band, .016);

  const photoFinish = {
    shadow: material('#30231a'),
    outer: material('#593724', { roughness: .62 }),
    edge: material('#b99055', { metalness: .2, roughness: .52 }),
    mat: material('#f0e6d0', { roughness: 1 }),
    lip: material('#8c755b', { roughness: .94 }),
  };
  const clipFinish = {
    shadow: material('#232226'),
    outer: material('#303637', { metalness: .16, roughness: .46 }),
    edge: material('#b69b6c', { metalness: .25, roughness: .43 }),
    mat: material('#41494b', { roughness: .7 }),
    lip: material('#24292b'),
  };
  const frames = [];
  const textureLoader = new T.TextureLoader();
  let disposed = false;
  for (let slot = 1; slot <= 15; slot++) {
    const placement = placements[slot - 1];
    const group = new T.Group();
    group.position.set(...placement.position);
    group.rotation.y = placement.angle;
    group.rotateX(placement.tilt);
    scene.add(group);
    const item = museum?.items.find(row => row.slot === slot);
    const video = item?.kind === 'video';
    const frame = exhibitFrame(group, placement, video ? clipFinish : photoFinish, video);
    const { screen } = frame;
    screen.material.color.set('#675747');
    const entry = { item, group, screen, poster: null, animation: null };
    frames.push(entry);

    const label = new T.Mesh(
      new T.PlaneGeometry(.3, .18),
      new T.MeshBasicMaterial({ map: frameLabel(slot, video), toneMapped: false }),
    );
    group.add(label);
    const fit = (width, height) => {
      const { mountWidth, mountHeight } = frame.fit(width, height);
      if (placement.landscape) {
        label.scale.setScalar(.67);
        label.position.set(mountWidth / 2 - .075, -mountHeight / 2 - .103, .099);
      } else {
        label.position.set(mountWidth / 2 - .15, -mountHeight / 2 - .36, .155);
      }
    };
    fit(placement.width, placement.height);

    const apply = texture => {
      if (disposed) { texture.dispose(); return; }
      texture.colorSpace = T.SRGBColorSpace;
      texture.anisotropy = Math.min(12, renderer.capabilities.getMaxAnisotropy());
      fit(texture.image.width, texture.image.height);
      entry.poster = texture;
      if (!entry.animation) {
        screen.material.color.set('#ffffff');
        screen.material.map = texture;
        screen.material.needsUpdate = true;
      }
    };
    if (item) textureLoader.load(item.image, apply, undefined, () => {});
    else if (demo) apply(art(slot));
  }

  const player = vector(-7.38, 0, -5.57);
  let character;
  let yaw = -Math.PI / 2;
  let pitch = .02;
  let walking = false;
  let muted = true;
  let seated = false;
  let nearBench = false;
  let focused;
  let currentClip;
  let phase = 0;
  const pressed = new Set();
  const movement = new T.Vector2();
  const inputKeys = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'];
  const validPosition = (x, z) => {
    const cornerX = Math.max(Math.abs(x) - 6.24, 0);
    const cornerZ = Math.max(Math.abs(z) - 6.24, 0);
    if (Math.hypot(cornerX, cornerZ) > 1.46) return false;
    if (Math.abs(x) < .53 && z < 3.58) return false;
    if ([-2.45, 3.25].some(at => Math.hypot(x + 4.15, z - at) < 1.02)) return false;
    if (Math.abs(x - easel.x) < 1.05 && Math.abs(z - easel.z) < .79) return false;
    return !(Math.abs(x - benchAt.x) < .54 && Math.abs(z - benchAt.z) < benchAt.halfLength + .18);
  };

  function releaseClip() {
    if (!currentClip) return;
    const { frame, video, texture, playing } = currentClip;
    currentClip = undefined;
    if (playing) onClipPlaying?.(false);
    frame.animation = null;
    frame.screen.material.map = frame.poster;
    frame.screen.material.needsUpdate = true;
    if (video) {
      video.pause();
      video.removeAttribute('src');
      video.load();
    }
    texture?.dispose();
    onClipStatus?.('');
  }

  async function approach(frame) {
    const clip = { frame, playing: false };
    currentClip = clip;
    const setPlaying = playing => {
      if (currentClip !== clip || playing === clip.playing) return;
      clip.playing = playing;
      onClipPlaying?.(playing);
    };
    try {
      const url = await loadClip(frame.item);
      if (currentClip !== clip) return;
      const video = document.createElement('video');
      clip.video = video;
      video.crossOrigin = 'anonymous';
      video.playsInline = true;
      video.muted = muted;
      video.loop = true;
      video.addEventListener('playing', () => setPlaying(true));
      video.addEventListener('pause', () => setPlaying(false));
      video.addEventListener('ended', () => setPlaying(false));
      video.addEventListener('error', () => {
        setPlaying(false);
        if (currentClip === clip) onClipStatus?.('This clip could not be loaded.');
      });
      video.src = url;
      await video.play();
      if (currentClip !== clip) return;
      if (!video.paused) setPlaying(true);
      clip.texture = new T.VideoTexture(video);
      clip.texture.colorSpace = T.SRGBColorSpace;
      frame.animation = clip.texture;
      frame.screen.material.color.set('#ffffff');
      frame.screen.material.map = clip.texture;
      frame.screen.material.needsUpdate = true;
    } catch {
      setPlaying(false);
      if (currentClip === clip) onClipStatus?.('This clip could not be played. Walk away and return to retry.');
    }
  }

  function updateNearest() {
    const sight = vector(-Math.sin(yaw), 0, -Math.cos(yaw));
    const ranked = frames.filter(f => f.item).flatMap(frame => {
      const offset = frame.group.position.clone().sub(player);
      const distance = Math.hypot(offset.x, offset.z);
      const outward = vector(0, 0, 1).applyQuaternion(frame.group.quaternion);
      if (outward.x * offset.x + outward.z * offset.z > .04) return [];
      const alignment = sight.dot(vector(offset.x, 0, offset.z).normalize());
      const lookHeight = 1.34 + pitch * 4;
      const score = distance + (1 - alignment) * .65 + Math.abs(lookHeight - frame.group.position.y) * .48;
      return [{ frame, distance, score }];
    }).sort((a, b) => a.score - b.score);
    const nearest = ranked[0];
    const next = nearest && nearest.distance < 2.55 ? nearest.frame : null;
    if (focused !== next) {
      focused = next;
      onCaption?.(next ? `Frame ${next.item.slot}${next.item.caption ? ' · ' + next.item.caption : ''}` : '');
    }
    const sameClip = ranked.find(row => row.frame === currentClip?.frame);
    if (sameClip && sameClip.distance <= 2.95 && (!next || next === sameClip.frame)) return;
    releaseClip();
    if (next?.item.kind === 'video') approach(next);
  }

  function keydown(event) {
    if (!walking || event.target.closest?.('input,button,select,textarea')) return;
    if (event.code === 'KeyE' && !event.repeat && (nearBench || seated)) {
      event.preventDefault();
      toggleSeat();
      return;
    }
    if (!inputKeys.includes(event.code)) return;
    event.preventDefault();
    pressed.add(event.code);
  }
  const keyup = event => pressed.delete(event.code);
  const blur = () => { pressed.clear(); movement.set(0, 0); };
  let pointer;
  const pointerDown = event => {
    if (!walking || pointer) return;
    pointer = { id: event.pointerId, x: event.clientX, y: event.clientY };
    renderer.domElement.setPointerCapture(event.pointerId);
  };
  const pointerMove = event => {
    if (pointer?.id !== event.pointerId) return;
    yaw -= (event.clientX - pointer.x) * .006;
    pitch = T.MathUtils.clamp(pitch + (event.clientY - pointer.y) * .004, -.57, .57);
    Object.assign(pointer, { x: event.clientX, y: event.clientY });
  };
  const pointerUp = event => { if (pointer?.id === event.pointerId) pointer = undefined; };
  const events = new AbortController();
  const options = { signal: events.signal };
  if (interactive) {
    addEventListener('keydown', keydown, options);
    addEventListener('keyup', keyup, options);
    addEventListener('blur', blur, options);
    renderer.domElement.addEventListener('pointerdown', pointerDown, options);
    renderer.domElement.addEventListener('pointermove', pointerMove, options);
    renderer.domElement.addEventListener('lostpointercapture', pointerUp, options);
  }

  function benchDistance() {
    const offset = Math.max(0, Math.abs(player.z - benchAt.z) - benchAt.halfLength);
    return Math.hypot(player.x - benchAt.x, offset);
  }

  function toggleSeat() {
    if (!walking || (!seated && benchDistance() > 1.32)) return false;
    seated = !seated;
    pressed.clear();
    if (seated) {
      player.set(benchAt.x, 0, T.MathUtils.clamp(player.z, benchAt.z - .8, benchAt.z + .8));
      yaw = -Math.PI / 2;
      pitch = 0;
    } else {
      player.x = benchAt.x + .84;
    }
    nearBench = true;
    onBench?.(true, seated);
    return true;
  }

  let previous = performance.now();
  let aimTimer = 0;
  renderer.setAnimationLoop(now => {
    const dt = Math.min((now - previous) / 1000, .05);
    previous = now;
    if (walking) {
      yaw += ((pressed.has('ArrowLeft') ? 1 : 0) - (pressed.has('ArrowRight') ? 1 : 0)) * 1.9 * dt;
      pitch = T.MathUtils.clamp(pitch + ((pressed.has('ArrowUp') ? 1 : 0) - (pressed.has('ArrowDown') ? 1 : 0)) * dt, -.57, .57);
      const forward = movement.y + Number(pressed.has('KeyW')) - Number(pressed.has('KeyS'));
      const strafe = movement.x + Number(pressed.has('KeyD')) - Number(pressed.has('KeyA'));
      const moving = !seated && Boolean(forward || strafe);
      const speed = 3.2 * dt / Math.max(1, Math.hypot(forward, strafe));
      const dx = (strafe * Math.cos(yaw) - forward * Math.sin(yaw)) * speed;
      const dz = (-forward * Math.cos(yaw) - strafe * Math.sin(yaw)) * speed;
      if (moving && validPosition(player.x + dx, player.z)) player.x += dx;
      if (moving && validPosition(player.x, player.z + dz)) player.z += dz;
      character.group.position.copy(player);
      character.group.position.y = seated ? -.095 : 0;
      character.group.rotation.y = seated ? -Math.PI / 2 : moving ? Math.atan2(-dx, -dz) : yaw;
      phase += moving ? dt * 12 : 0;
      for (const [i, { hip, knee }] of character.legs.entries()) {
        hip.rotation.x = seated ? Math.PI / 2 : moving ? Math.sin(phase + i * Math.PI) * .52 : 0;
        knee.rotation.x = seated ? -Math.PI / 2 : 0;
        character.arms[i].rotation.x = seated ? .16 : -hip.rotation.x;
      }
      const benchReachable = seated || benchDistance() <= 1.32;
      if (benchReachable !== nearBench) {
        nearBench = benchReachable;
        onBench?.(nearBench, seated);
      }
      const back = vector(Math.sin(yaw), 0, Math.cos(yaw));
      let distance = 2.45;
      while (distance > .55 && !validPosition(player.x + back.x * distance, player.z + back.z * distance)) distance -= .15;
      camera.position.copy(player).addScaledVector(back, distance);
      camera.position.y = seated ? 1.66 : 1.86;
      camera.lookAt(player.x - back.x * 2.6, (seated ? 1.23 : 1.34) + pitch * 4, player.z - back.z * 2.6);
      aimTimer += dt;
      if (aimTimer > .2) { updateNearest(); aimTimer = 0; }
    } else {
      camera.position.set(0, 23, 18);
      camera.lookAt(0, .4, -.7);
    }
    roof.visible = walking;
    renderer.render(scene, camera);
  });

  function free(root) {
    const resources = new Set();
    root.traverse(node => {
      if (node.geometry) resources.add(node.geometry);
      if (node.material) {
        if (node.material.map) resources.add(node.material.map);
        resources.add(node.material);
      }
    });
    for (const resource of resources) resource.dispose();
  }

  return {
    enter(choice) {
      if (character) { scene.remove(character.group); free(character.group); }
      character = avatar(choice);
      scene.add(character.group);
      player.set(-7.38, 0, -5.57);
      yaw = -Math.PI / 2;
      pitch = .02;
      walking = true;
    },
    leave() {
      walking = false;
      seated = false;
      nearBench = false;
      onBench?.(false, false);
      blur();
      if (character) { scene.remove(character.group); free(character.group); character = undefined; }
      releaseClip();
      focused = undefined;
      onCaption?.('');
    },
    toggleSeat,
    move(x, y) { movement.set(x, y); },
    sound(value) {
      muted = !value;
      if (currentClip?.video) currentClip.video.muted = muted;
    },
    dispose() {
      releaseClip();
      disposed = true;
      events.abort();
      observer.disconnect();
      renderer.setAnimationLoop(null);
      free(scene);
      renderer.dispose();
      renderer.domElement.remove();
    },
  };
}
