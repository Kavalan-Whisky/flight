import * as THREE from 'three';
import { scene, WORLD } from '../scene.js';
import { terrainHeight } from './terrain.js';

export const RUNWAY_LEN = 3000;
export const RUNWAY_WID = 45;

// Main runway 36
{
    const tarmac = new THREE.Mesh(
        new THREE.PlaneGeometry(RUNWAY_WID + 8, RUNWAY_LEN),
        new THREE.MeshStandardMaterial({ color: 0x222428, roughness: 0.95 })
    );
    tarmac.rotation.x = -Math.PI / 2;
    tarmac.position.set(0, 0.05, RUNWAY_LEN / 2 - 200);
    tarmac.receiveShadow = true;
    scene.add(tarmac);

    // Centerline dashes — instanced
    const dashCount = 60;
    const dashGeo = new THREE.PlaneGeometry(0.6, 18);
    const dashMat = new THREE.MeshStandardMaterial({ color: 0xfafafa, emissive: 0x101010, roughness: 0.6 });
    const dashInst = new THREE.InstancedMesh(dashGeo, dashMat, dashCount);
    const tmpM = new THREE.Matrix4();
    const tmpQuat = new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0));
    const tmpScale = new THREE.Vector3(1, 1, 1);
    for (let i = 0; i < dashCount; i++) {
        tmpM.compose(new THREE.Vector3(0, 0.07, -150 + i * 45), tmpQuat, tmpScale);
        dashInst.setMatrixAt(i, tmpM);
    }
    dashInst.instanceMatrix.needsUpdate = true;
    scene.add(dashInst);

    // Threshold piano keys
    for (let i = 0; i < 8; i++) {
        const key = new THREE.Mesh(new THREE.PlaneGeometry(4, 22), dashMat);
        key.rotation.x = -Math.PI / 2;
        key.position.set(-18 + i * 5, 0.07, -180);
        scene.add(key);
        const key2 = key.clone();
        key2.position.z = RUNWAY_LEN - 220;
        scene.add(key2);
    }

    // Runway edge lights
    const edgeGeo = new THREE.SphereGeometry(0.5, 6, 6);
    for (let z = -150; z < RUNWAY_LEN - 200; z += 60) {
        for (const side of [-1, 1]) {
            const mat = new THREE.MeshBasicMaterial({ color: 0xffffff });
            const l = new THREE.Mesh(edgeGeo, mat);
            l.position.set(side * (RUNWAY_WID / 2 + 1), 0.4, z);
            scene.add(l);
            WORLD.runwayEdgeLights.push(mat);
        }
    }
    for (let i = 0; i < 10; i++) {
        const mat = new THREE.MeshBasicMaterial({ color: 0x20ff20 });
        const l = new THREE.Mesh(edgeGeo, mat);
        l.position.set(-22 + i * 5, 0.4, -150);
        scene.add(l);
        WORLD.runwayEdgeLights.push(mat);
    }
    for (let i = 0; i < 10; i++) {
        const mat = new THREE.MeshBasicMaterial({ color: 0xff2020 });
        const l = new THREE.Mesh(edgeGeo, mat);
        l.position.set(-22 + i * 5, 0.4, RUNWAY_LEN - 200);
        scene.add(l);
        WORLD.runwayEdgeLights.push(mat);
    }
}

// Approach lights (ALSF-style centerline + crossbar) + PAPI
{
    const alsMat = () => new THREE.MeshBasicMaterial({ color: 0xffffff });
    for (let i = 1; i <= 24; i++) {
        const z = -150 - i * 30;
        const mat = alsMat();
        WORLD.approachLights.push(mat);
        const l = new THREE.Mesh(new THREE.SphereGeometry(0.55, 6, 6), mat);
        l.position.set(0, 0.4, z);
        scene.add(l);
        if (i === 10) {
            for (let k = -3; k <= 3; k++) {
                if (k === 0) continue;
                const m2 = alsMat();
                WORLD.approachLights.push(m2);
                const b = new THREE.Mesh(new THREE.SphereGeometry(0.45, 6, 6), m2);
                b.position.set(k * 4, 0.4, z);
                scene.add(b);
            }
        }
    }
    for (let i = 0; i < 4; i++) {
        const mat = new THREE.MeshBasicMaterial({ color: 0xffffff });
        WORLD.runwayEdgeLights.push(mat);
        const l = new THREE.Mesh(new THREE.SphereGeometry(0.5, 6, 6), mat);
        l.position.set(-RUNWAY_WID / 2 - 8, 0.6, -100 + i * 5);
        scene.add(l);
    }
}

// Parallel taxiway alpha + connecting bridges + blue edge lights
{
    const tw = new THREE.Mesh(
        new THREE.PlaneGeometry(25, RUNWAY_LEN - 100),
        new THREE.MeshStandardMaterial({ color: 0x2c2f33, roughness: 0.95 })
    );
    tw.rotation.x = -Math.PI / 2;
    tw.position.set(RUNWAY_WID / 2 + 80, 0.04, RUNWAY_LEN / 2 - 200);
    tw.receiveShadow = true;
    scene.add(tw);

    const ycMat = new THREE.MeshStandardMaterial({ color: 0xe8c200, emissive: 0x202000, roughness: 0.6 });
    {
        const z0 = -100, z1 = RUNWAY_LEN - 250, step = 8;
        const count = Math.ceil((z1 - z0) / step);
        const inst = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.5, 4), ycMat, count);
        const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0));
        const sc = new THREE.Vector3(1, 1, 1);
        const m = new THREE.Matrix4();
        for (let i = 0; i < count; i++) {
            m.compose(new THREE.Vector3(RUNWAY_WID / 2 + 80, 0.06, z0 + i * step), q, sc);
            inst.setMatrixAt(i, m);
        }
        inst.instanceMatrix.needsUpdate = true;
        scene.add(inst);
    }
    for (const z of [50, 800, 1600, 2400]) {
        const c = new THREE.Mesh(
            new THREE.PlaneGeometry(80, 25),
            new THREE.MeshStandardMaterial({ color: 0x2c2f33, roughness: 0.95 })
        );
        c.rotation.x = -Math.PI / 2;
        c.position.set(RUNWAY_WID / 2 + 40, 0.04, z);
        c.receiveShadow = true;
        scene.add(c);
    }
    for (let z = -100; z < RUNWAY_LEN - 250; z += 30) {
        for (const side of [-1, 1]) {
            const mat = new THREE.MeshBasicMaterial({ color: 0x4060ff });
            const l = new THREE.Mesh(new THREE.SphereGeometry(0.3, 6, 6), mat);
            l.position.set(RUNWAY_WID / 2 + 80 + side * 13, 0.3, z);
            scene.add(l);
            WORLD.taxiwayLights.push(mat);
        }
    }
}

// Crossing runway 08/26
{
    const crossLen = 2400, crossWid = 45;
    const tarmac2 = new THREE.Mesh(
        new THREE.PlaneGeometry(crossLen, crossWid + 8),
        new THREE.MeshStandardMaterial({ color: 0x222428, roughness: 0.95 })
    );
    tarmac2.rotation.x = -Math.PI / 2;
    tarmac2.position.set(0, 0.045, 600);
    tarmac2.receiveShadow = true;
    scene.add(tarmac2);
    const dashMat2 = new THREE.MeshStandardMaterial({ color: 0xfafafa, roughness: 0.6 });
    for (let i = 0; i < 40; i++) {
        const d = new THREE.Mesh(new THREE.PlaneGeometry(18, 0.6), dashMat2);
        d.rotation.x = -Math.PI / 2;
        d.position.set(-1100 + i * 55, 0.07, 600);
        scene.add(d);
    }
    for (let x = -1180; x < 1200; x += 60) {
        for (const sgn of [-1, 1]) {
            const mat = new THREE.MeshBasicMaterial({ color: 0xffffff });
            const l = new THREE.Mesh(new THREE.SphereGeometry(0.4, 6, 6), mat);
            l.position.set(x, 0.4, 600 + sgn * (crossWid / 2 + 1));
            scene.add(l);
            WORLD.runwayEdgeLights.push(mat);
        }
    }
}

// Terminal complex + tower + hangars
{
    const apron = new THREE.Mesh(
        new THREE.PlaneGeometry(420, 180),
        new THREE.MeshStandardMaterial({ color: 0x44464a, roughness: 0.9 })
    );
    apron.rotation.x = -Math.PI / 2;
    apron.position.set(220, 0.04, -300);
    apron.receiveShadow = true;
    scene.add(apron);

    const termMat = new THREE.MeshStandardMaterial({ color: 0xb8bdc4, roughness: 0.75 });
    const terminal = new THREE.Mesh(new THREE.BoxGeometry(380, 22, 50), termMat);
    terminal.position.set(220, 11, -400);
    terminal.castShadow = terminal.receiveShadow = true;
    scene.add(terminal);

    const roof = new THREE.Mesh(
        new THREE.CylinderGeometry(28, 28, 380, 24, 1, true, 0, Math.PI),
        new THREE.MeshStandardMaterial({ color: 0xe2e4e8, roughness: 0.5, metalness: 0.3 })
    );
    roof.rotation.z = Math.PI / 2;
    roof.position.set(220, 22, -400);
    scene.add(roof);

    const winMat = new THREE.MeshStandardMaterial({
        color: 0x223040, emissive: 0xffd97a, emissiveIntensity: 0.0, roughness: 0.4
    });
    WORLD.terminalWindows.push(winMat);
    for (let i = 0; i < 30; i++) {
        const w = new THREE.Mesh(new THREE.PlaneGeometry(8, 4), winMat);
        w.position.set(220 - 180 + i * 12, 14, -400 + 25.1);
        scene.add(w);
    }

    for (let i = 0; i < 5; i++) {
        const bridge = new THREE.Mesh(
            new THREE.BoxGeometry(4, 5, 30),
            new THREE.MeshStandardMaterial({ color: 0xcccfd4, roughness: 0.7 })
        );
        bridge.position.set(80 + i * 70, 6, -355);
        scene.add(bridge);
    }

    const towBase = new THREE.Mesh(new THREE.CylinderGeometry(4, 6, 40, 12), termMat);
    towBase.position.set(120, 20, -440);
    towBase.castShadow = true;
    scene.add(towBase);
    const towCab = new THREE.Mesh(
        new THREE.CylinderGeometry(8, 7, 6, 16),
        new THREE.MeshStandardMaterial({ color: 0x1a2538, emissive: 0xffe070, emissiveIntensity: 0.0, roughness: 0.3, metalness: 0.5 })
    );
    WORLD.terminalWindows.push(towCab.material);
    towCab.position.set(120, 43, -440);
    scene.add(towCab);
    const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.6, 8, 8), new THREE.MeshBasicMaterial({ color: 0x40ff80 }));
    beacon.position.set(120, 48, -440);
    scene.add(beacon);
    WORLD.beaconLights.push(beacon);

    for (let i = 0; i < 3; i++) {
        const hangar = new THREE.Mesh(
            new THREE.BoxGeometry(80, 28, 90),
            new THREE.MeshStandardMaterial({ color: 0x9aa3ab, roughness: 0.8 })
        );
        hangar.position.set(320 + i * 90, 14, -230);
        hangar.castShadow = hangar.receiveShadow = true;
        scene.add(hangar);
    }
}

// Distant generic buildings for scale reference
{
    const bMat = new THREE.MeshStandardMaterial({ color: 0x8a8c90, roughness: 0.8 });
    for (let i = 0; i < 40; i++) {
        const a = Math.random() * Math.PI * 2;
        const r = 1800 + Math.random() * 4000;
        const w = 20 + Math.random() * 60;
        const h = 15 + Math.random() * 70;
        const d = 20 + Math.random() * 60;
        const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), bMat);
        b.position.set(Math.cos(a) * r, terrainHeight(Math.cos(a) * r, Math.sin(a) * r) + h / 2, Math.sin(a) * r);
        b.castShadow = true; b.receiveShadow = true;
        scene.add(b);
    }
}
