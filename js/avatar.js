import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// Model in centimetres, facing -Z. Batch the surfaces of each moving
// part into a single mesh so costume detail doesn't cost extra draw calls.
const point = (p) => new T.Vector3(...p);
function joint(parent, x, y, z) {
  const node = new T.Group();
  parent.add(node);
  node.position.set(x, y, z);
  return node;
}

function atelier(material) {
  const batches = new Map();
  function add(parent, color, geo) {
    const mesh = geo.index ? geo.toNonIndexed() : geo;
    mesh.deleteAttribute('uv');
    const rgb = new T.Color(color);
    const values = new T.BufferAttribute(new Float32Array(mesh.attributes.position.count * 3), 3);
    for (let i = 0; i < values.count; i++) values.setXYZ(i, rgb.r, rgb.g, rgb.b);
    mesh.setAttribute('color', values);
    if (!batches.has(parent)) batches.set(parent, []);
    batches.get(parent).push(mesh);
  }

  // Cross sections run from bottom to top [height, half width, depth, x, z].
  function loft(parent, color, rows, count = 20) {
    const positions = [], indices = [];
    rows.forEach(([y, w, d, x = 0, z = 0], j) => {
      for (let i = 0; i < count; i++) {
        const a = 2 * Math.PI * i / count;
        positions.push(x + w * Math.sin(a), y, z - d * Math.cos(a));
        const k = j * count + i, next = j * count + (i + 1) % count;
        if (j) indices.push(k - count, k, next, k - count, next, next - count);
      }
    });
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
    g.setIndex(indices);
    g.computeVertexNormals();
    add(parent, color, g);
  }

  function seam(parent, color, radius, ...points) {
    const path = new T.CatmullRomCurve3(points.map(point));
    add(parent, color, new T.TubeGeometry(path, points.length * 2, radius, 6));
  }

  function patch(parent, color, center, edge) {
    const g = new T.BufferGeometry().setFromPoints([center, ...edge].map(point));
    g.setIndex(edge.flatMap((_, i) => [0, i + 1, (i + 1) % edge.length + 1]));
    g.computeVertexNormals();
    add(parent, color, g);
  }

  function finish() {
    batches.forEach((parts, parent) => parent.add(new T.Mesh(mergeGeometries(parts), material)));
  }
  return { loft, seam, patch, finish };
}

export function avatar(character) {
  const nova = character === 'Nova';
  const jacket = nova ? '#a44c62' : '#344766';
  const rib = nova ? '#763447' : '#24324d';
  const trim = nova ? '#ffb999' : '#94d8db';
  const skin = nova ? '#ffc194' : '#d9986e';
  const hair = nova ? '#452435' : '#222132';
  const shine = nova ? '#73374f' : '#3b3e58';
  const pants = nova ? '#473846' : '#313142';
  const ink = '#211825', ivory = '#fff1da', gold = '#ffc457';
  const group = new T.Group();
  group.scale.setScalar(nova ? .009 : .00945);
  // Consistent cel shading in both rooms, including beneath the spotlights.
  const surface = new T.ShaderMaterial({
    vertexColors: true, side: T.DoubleSide,
    vertexShader: `
      varying vec3 tint, n, eye;
      void main(){
        tint = color;
        n = normalMatrix * normal;
        vec4 p = modelViewMatrix * vec4(position, 1.);
        eye = -p.xyz;
        gl_Position = projectionMatrix * p;
      }`,
    fragmentShader: `
      varying vec3 tint, n, eye;
      void main(){
        vec3 N = normalize(n) * (gl_FrontFacing ? 1. : -1.);
        float key = dot(N, normalize(vec3(-.5,.78,.52)));
        float light = .51 + .33*smoothstep(-.12,.02,key) + .28*max(key,0.);
        float rim = pow(1. - abs(dot(N, normalize(eye))), 3.);
        gl_FragColor = vec4(tint*light + vec3(.16,.11,.09)*rim*max(key,0.),1.);
        #include <colorspace_fragment>
      }`
  });
  const { loft, seam, patch, finish } = atelier(surface);
  function star(parent, x, y, z, size, sign) {
    const tips = Array.from({length: 8}, (_, i) => {
      const a = i * Math.PI / 4, r = i % 2 ? size * .35 : size;
      return [x + Math.sin(a)*r*.83, y + Math.cos(a)*r, z];
    });
    patch(parent, gold, [x,y,z + sign*.95], tips);
  }

  const width = nova ? 17 : 20;
  loft(group, skin, [[124,6,6],[136,5,5],[145,5.5,5.5]]);
  loft(group, pants, [[79,0,0],[81,14,9],[88,16,10],[98,14,9],[99,0,0]]);
  loft(group, jacket, [[92,14,9],[95,16,10],[99,17,11],[108,16,10],
    [118,width,11],[127,width,9],[130,15,8],[133,7,6],[133,0,0]]);
  loft(group, rib, [[91,15,10],[96,16.7,10.8]]);
  loft(group, trim, [[92,15.6,10.4],[93,16,10.6]]);
  loft(group, rib, [[129,10,8],[nova ? 134 : 137,9,7],[nova ? 134 : 137,5,5]]);
  loft(group, trim, [[nova ? 133 : 136,9.5,7.5],[nova ? 134 : 137,9.4,7.4]]);
  const opening = [[92,7,10.8],[99,6,11.5],[108,5,10.5],[118,5,11.5],[127,6,10.2],[132,7,8.9]];
  const lapel = s => opening.map(([y,x,d]) => [s*x,y,-d]);
  patch(group, ivory, [0,117,-13.1], [...lapel(1), ...lapel(-1).reverse()]);
  seam(group, trim, .78, [-7,132,-9.2],[0,129,-10.5],[7,132,-9.2]);
  star(group,0,119,11.35,5,1);
  const arms = [], legs = [];
  for (const s of [-1,1]) {
    seam(group, rib, .68, ...lapel(s));
    seam(group, trim, .26, ...lapel(s).map(([x,y,z])=>[x+s*.5,y,z-.44]));
    seam(group, trim, .56, [s*9,130,6.7],[s*14,126,7.2],[s*width,122,4.6]);
    seam(group, trim, .55, [s*10,98,-9.2],[s*14,105,-6.2]);
    seam(group, rib, .38, [s*10,96,8.7],[s*14,102,6],[s*15,105,4]);
    seam(group, rib, .32, [s*15,120,6],[s*12,124,7.7],[s*9,128,7.3]);
    const arm = joint(group, s*width, 124, 0);
    arms.push(arm);
    loft(arm, jacket, [[-44,4,4,6*s],[-40,6,6,6*s],[-36,7,7,7*s],[-32,6,6,7*s],
      [-30,6.9,7,7*s,1],[-28,6.8,7,7*s,1],[-25,6,6,6*s,2],[-12,6.8,7,4*s],[-3,7,8,2*s],[1,6.8,7,1*s],[4,5,5,-1*s],[6,2,3,-3*s],[6.3,0,0,-4*s]]);
    seam(arm, rib, .32, [s*11,-33,4],[s*7,-31,6.8],[s*4,-29,7.3]);
    seam(arm, rib, .29, [s*10,-38,5],[s*7,-37,6.8],[s*4,-37,6.2]);
    loft(arm,rib,[[-46,4.4,4.4,6*s],[-41,5.8,5.8,6*s]]);
    loft(arm,trim,[[-45,4.9,4.9,6*s],[-44,5.2,5.2,6*s]]);
    loft(arm,skin,[[-59,0,0,4*s,-2],[-58,1.7,2,5*s,-1],[-56,2,3,6*s,-1],[-52,2.6,4,6*s],[-45,3,3,6*s]],12);
    seam(arm,skin,1.2,[6*s,-48,-2],[5*s,-51,-4],[5*s,-54,-4]);
    const hip = joint(group, s*8, 86, 0);
    const knee = joint(hip, 0,-41,0);
    legs.push({hip,knee});
    loft(hip,pants,[[-46,0,0],[-42,6,6.6],[-38,6.5,7],[-33,6.3,7],[-12,8,9],[0,8.3,9],[7,0,0]]);
    loft(knee,pants,[[-35,5,5],[-34,5.7,6],[-31,5.4,5.5],[-15,6.5,7,0,1],[-4,6,6.7],[1,6.2,6.6],[6,0,0]]);
    seam(hip,ink,.23,[s*8.3,-1,0],[s*7.7,-16,0],[s*6.1,-40,0]);
    loft(knee,ivory,[[-45,0,0,0,-5],[-45,6,12,0,-5],[-42,6.2,12.4,0,-5],[-39,6,11,0,-5],[-36,5.5,7,0,-1],[-33,5,5]]);
    loft(knee,trim,[[-42,6.4,12.6,0,-5],[-40.5,6.3,12.3,0,-5],[-39,6.1,11.2,0,-5]]);
    loft(knee,trim,[[-39,5.6,5,0,2],[-35,4.9,4.4,0,2],[-34,4.6,4.3,0,2]]);
    for(let i=0;i<3;i++) seam(knee,ivory,.4,[-3,-37-i,-8-i*2],[0,-35.8-i,-8-i*2],[3,-37-i,-8-i*2]);
  }

  const head = joint(group,0,149,0);
  loft(head,skin,[[-13,0,0,0,-6],[-11,5,5,0,-4],[-7,9,8,0,-2.3],
    [-3,10.5,10,0,-1],[3,11,10.8],[9,9,9],[12,0,0]],32);
  for (const s of [-1,1]) {
    loft(head,skin,[[-6,0,0,10*s],[-4,1.9,1.6,10*s],[0,1.6,1.6,10*s],[1,0,0,10*s]],10);
    const eye = joint(head,4.6*s,-2,-10.25);
    eye.rotation.y = -s*.43;
    eye.scale.set(s,nova ? 1 : .76,1);
    const outline = [[-3,0,0],[-1.6,1.5,-.4],[.5,1.8,-.4],[3,1,0],[2,-1,0],[0,-1.65,-.5],[-2,-1,-.2]];
    patch(eye,'#fff9ed',[0,0,-.65],outline);
    function disk(x,y,z,r,color) {
      patch(eye,color,[x,y,z],Array.from({length:16},(_,i)=>[x+r*Math.cos(i*.393),y+1.2*r*Math.sin(i*.393),z]));
    }
    disk(0,0,-.7,1.48,ink);
    disk(0,-.15,-.77,1.21,nova ? '#aa65ac' : '#42bdbd');
    disk(0,.4,-.83,.85,ink);
    disk(.58,.69,-.91,.35,'#ffffff');
    seam(eye,ink,.31,[-3,0,-.2],[-1,1.65,-.9],[.6,1.85,-.9],[2.5,1.4,-.4],[3.55,1.85,0]);
    seam(eye,hair,nova ? .31 : .46,[-2.8,3.45,-.4],[.5,4.5,-.45],[3,4,0]);
  }
  patch(head,'#df8d62',[0,-5.5,-11.5],[[0,-3,-11],[-.9,-5.7,-10.8],[.6,-6,-10.7]]);
  seam(head,'#983f41',.18,[-1.95,-8,-10.05],[0,-8.45,-10],[1.95,-7.8,-10.08]);

  // Swept locks taper to individual tips around the crown and fringe.
  loft(head,hair,[[-10,0,0,0,6],[-7,9,6,0,5],[-2,12,8,0,4],
    [5,12.6,11,0,1],[10,11,10],[14,6,6],[15,0,0]]);
  if(nova) loft(head,hair,[[-23,0,0,0,7],[-19,12,5,0,7],[-7,13,7,0,6],[3,12,9,0,4]]);
  for (let i=-6; i<=6; i++) {
    const a = i*.29, x = Math.sin(a), z = Math.cos(a);
    const tip = nova ? -22 + Math.sin(i*4)*2 : -6 + Math.sin(i*4)*2;
    const wave = Math.sin(2*i+1);
    loft(head,i%4===1 || i===-3 ? shine : hair,[
      [tip,0,0,12*x+wave*4,12*z],
      [tip+4,2.7,2.6,12*x+wave*1.8,11*z],
      [nova ? -9 : 2,3.6,3.4,11*x-wave*1.9,11.7*z],
      [7,3.7,3.7,10.4*x+wave,10.1*z],
      [12,3.3,3.5,7*x+1.5,7*z],
      [15,2,2,3*x+1,3*z],[16,0,0,1,0]],10);
  }
  for (const s of [-1,1]) {
    loft(head,hair,[[nova ? -20 : -5,0,0,s*8,-7],[nova ? -14 : 1,1.9,3,s*10,-6],[nova ? -6 : 3,2.4,3,s*11.7,-5],
      [6,3,4,10*s,-6],[11,3.5,4,8*s,-4],[15,0,0,2,-2]]);
    if (!nova) {
      for(let j=0;j<3;j++) loft(head,j===1 ? shine : hair,[
        [1+j*4,0,0,7*s,2],[4+j*3,4,4,10*s,-1],[6+j*3,2,2,(12-j)*s,-1],[7+j*3,0,0,(15-j)*s,-1]],10);
    }
  }
  for(let i=-2;i<=2;i++) {
    const x = i*4.3, offset = i<1 ? 1 : -1;
    const end = nova ? 3.2-i*.85 : 2.5+Math.cos(i*3)*2;
    loft(head,i===-1 ? shine : hair,[
      [end,0,0,x-offset*2.3,-12+Math.abs(i)*1.25],
      [6.5,2.6,1.9,x,-11.6+Math.abs(i)*1.35],
      [10,3.6,2.6,x*.86+offset*2,-9.3+Math.abs(i)],
      [14,3.2,3,x*.57+2,-5],[15.9,1.8,2,x*.38+1,-2],[16.1,0,0,x*.32+1,-1]],12);
  }
  if (!nova) {
    loft(head, hair, [[9,0,0,1,0],[13,6,4,2,-1],[16,4,3,4,-2],[17,2,2,7,-2],[16,0,0,11,-1]]);
    seam(head, shine, .46, [-2,14,-3],[2,17,-3],[6,17.6,-3],[9,15,-3]);
  }
  if (nova) star(head,9,6,-11.6,3.3,-1);
  finish();
  return {group, legs, arms, head};
}
