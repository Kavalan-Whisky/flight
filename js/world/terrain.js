import * as THREE from 'three';
import { scene } from '../scene.js';

function hash2(x, y) {
    const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
    return s - Math.floor(s);
}
function valueNoise(x, y) {
    const xi = Math.floor(x), yi = Math.floor(y);
    const xf = x - xi,        yf = y - yi;
    const u = xf * xf * (3 - 2 * xf);
    const v = yf * yf * (3 - 2 * yf);
    const a = hash2(xi, yi),     b = hash2(xi + 1, yi);
    const c = hash2(xi, yi + 1), d = hash2(xi + 1, yi + 1);
    return THREE.MathUtils.lerp(
        THREE.MathUtils.lerp(a, b, u),
        THREE.MathUtils.lerp(c, d, u),
        v
    );
}
// Distance from a point to an axis-aligned rectangle (0 when inside).
function distToBox(px, pz, minX, maxX, minZ, maxZ) {
    const dx = Math.max(minX - px, 0, px - maxX);
    const dz = Math.max(minZ - pz, 0, pz - maxZ);
    return Math.sqrt(dx * dx + dz * dz);
}

export function terrainHeight(x, z) {
    // Flatten the whole airport footprint — main runway 36, the crossing
    // runway 08/26, and the terminal corridor — then ramp up into hills so
    // the mountains never poke through the strips.
    const dMain  = distToBox(x, z, -220, 520, -560, 2960); // rwy 36 + terminal/taxiway
    const dCross = distToBox(x, z, -1320, 1320, 440, 760);  // rwy 08/26
    const pad = THREE.MathUtils.smoothstep(Math.min(dMain, dCross), 0, 700);
    let h = 0;
    h += valueNoise(x * 0.0012, z * 0.0012) * 220;
    h += valueNoise(x * 0.005,  z * 0.005)  * 35;
    h += valueNoise(x * 0.02,   z * 0.02)   * 6;
    return (h - 40) * pad;
}

const TERRAIN_SIZE = 16000;
const TERRAIN_SEG = 220;
const terrainGeo = new THREE.PlaneGeometry(TERRAIN_SIZE, TERRAIN_SIZE, TERRAIN_SEG, TERRAIN_SEG);
terrainGeo.rotateX(-Math.PI / 2);
{
    const pos = terrainGeo.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    const grass = new THREE.Color(0x4a7a3a);
    const dirt  = new THREE.Color(0x6e5a3a);
    const rock  = new THREE.Color(0x8a8a86);
    for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i), z = pos.getZ(i);
        const h = terrainHeight(x, z);
        pos.setY(i, h);
        const t = THREE.MathUtils.clamp(h / 220, 0, 1);
        const c = grass.clone().lerp(dirt, THREE.MathUtils.smoothstep(t, 0.15, 0.55))
                               .lerp(rock, THREE.MathUtils.smoothstep(t, 0.6, 1.0));
        const j = (hash2(x * 0.1, z * 0.1) - 0.5) * 0.08;
        colors[3*i]   = THREE.MathUtils.clamp(c.r + j, 0, 1);
        colors[3*i+1] = THREE.MathUtils.clamp(c.g + j, 0, 1);
        colors[3*i+2] = THREE.MathUtils.clamp(c.b + j, 0, 1);
    }
    terrainGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    terrainGeo.computeVertexNormals();
}
const terrain = new THREE.Mesh(
    terrainGeo,
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0 })
);
terrain.receiveShadow = true;
scene.add(terrain);
