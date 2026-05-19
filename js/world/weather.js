import * as THREE from 'three';
import { scene, camera } from '../scene.js';
import { STATE } from '../state.js';

function makeCloudTexture() {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const ctx = c.getContext('2d');
    const g = ctx.createRadialGradient(64, 64, 8, 64, 64, 60);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.5, 'rgba(255,255,255,0.55)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, 128, 128);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
}

const cloudTex = makeCloudTexture();
const clouds = new THREE.Group();
const cloudLayer = new THREE.Group();
{
    const cloudMat = new THREE.SpriteMaterial({
        color: 0xffffff, opacity: 0.85, transparent: true, depthWrite: false, map: cloudTex,
    });
    for (let i = 0; i < 120; i++) {
        const s = new THREE.Sprite(cloudMat);
        const r = 1500 + Math.random() * 9000;
        const a = Math.random() * Math.PI * 2;
        const scale = 200 + Math.random() * 500;
        s.scale.set(scale, scale * 0.55, 1);
        s.position.set(Math.cos(a) * r, 600 + Math.random() * 2200, Math.sin(a) * r);
        clouds.add(s);
    }
    scene.add(clouds);

    const layerMat = new THREE.SpriteMaterial({
        color: 0xffffff, opacity: 0.55, transparent: true, depthWrite: false, map: cloudTex,
    });
    for (let i = 0; i < 800; i++) {
        const s = new THREE.Sprite(layerMat);
        const r = Math.sqrt(Math.random()) * 7000;
        const a = Math.random() * Math.PI * 2;
        const scale = 80 + Math.random() * 220;
        s.scale.set(scale, scale * 0.7, 1);
        s.position.set(Math.cos(a) * r, 800 + Math.random() * 1000, Math.sin(a) * r);
        cloudLayer.add(s);
    }
    scene.add(cloudLayer);
}

const RAIN = { mesh: null, positions: null, velocities: null, count: 6000, active: false };
{
    const positions = new Float32Array(RAIN.count * 2 * 3);
    const velocities = new Float32Array(RAIN.count);
    for (let i = 0; i < RAIN.count; i++) {
        const x = (Math.random() - 0.5) * 600;
        const y = Math.random() * 200;
        const z = (Math.random() - 0.5) * 600;
        positions[i*6+0] = x; positions[i*6+1] = y;       positions[i*6+2] = z;
        positions[i*6+3] = x; positions[i*6+4] = y - 2.5; positions[i*6+5] = z;
        velocities[i] = 35 + Math.random() * 25;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.LineBasicMaterial({ color: 0xbcd0e0, transparent: true, opacity: 0.45 });
    const rainMesh = new THREE.LineSegments(geo, mat);
    rainMesh.frustumCulled = false;
    rainMesh.visible = false;
    scene.add(rainMesh);
    RAIN.mesh = rainMesh;
    RAIN.positions = positions;
    RAIN.velocities = velocities;
}

export function setWeather(mode) {
    STATE.weather = mode;
    const layerMat = cloudLayer.children[0] && cloudLayer.children[0].material;
    if (mode === 'clear') {
        cloudLayer.visible = false;
        clouds.visible = true;
        if (layerMat) layerMat.opacity = 0;
        scene.fog.density = 0.00008;
        scene.background.setHex(0x8ec5e8);
        RAIN.active = false; RAIN.mesh.visible = false;
    } else if (mode === 'scattered') {
        cloudLayer.visible = true; clouds.visible = true;
        if (layerMat) layerMat.opacity = 0.55;
        scene.fog.density = 0.00008;
        RAIN.active = false; RAIN.mesh.visible = false;
    } else if (mode === 'broken') {
        cloudLayer.visible = true; clouds.visible = true;
        if (layerMat) layerMat.opacity = 0.9;
        scene.fog.density = 0.00018;
        RAIN.active = false; RAIN.mesh.visible = false;
    } else if (mode === 'rain') {
        cloudLayer.visible = true; clouds.visible = true;
        if (layerMat) layerMat.opacity = 0.95;
        scene.fog.density = 0.00040;
        scene.background.setHex(0x4a5560);
        RAIN.active = true; RAIN.mesh.visible = true;
    }
}

export function updateRain(dt) {
    if (!RAIN.active) return;
    const pos = RAIN.positions;
    const vel = RAIN.velocities;
    const cx = camera.position.x, cy = camera.position.y, cz = camera.position.z;
    for (let i = 0; i < RAIN.count; i++) {
        let y0 = pos[i*6+1];
        let y1 = pos[i*6+4];
        const drop = vel[i] * dt;
        y0 -= drop; y1 -= drop;
        if (y0 < cy - 100) {
            const x = cx + (Math.random() - 0.5) * 500;
            const z = cz + (Math.random() - 0.5) * 500;
            y0 = cy + 150;
            y1 = y0 - 2.5;
            pos[i*6+0] = x; pos[i*6+2] = z;
            pos[i*6+3] = x; pos[i*6+5] = z;
        }
        pos[i*6+1] = y0;
        pos[i*6+4] = y1;
    }
    RAIN.mesh.geometry.attributes.position.needsUpdate = true;
}
