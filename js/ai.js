import * as THREE from 'three';
import { scene, camera, AI_TRAFFIC } from './scene.js';

function makeAiAirliner(liveryColor, stripeColor) {
    const g = new THREE.Group();
    const hull = new THREE.MeshStandardMaterial({ color: liveryColor, roughness: 0.5, metalness: 0.3 });
    const stripe = new THREE.MeshStandardMaterial({ color: stripeColor, roughness: 0.5 });
    const L = 38, FR = 2.2;
    const fuse = new THREE.Mesh(new THREE.CylinderGeometry(FR, FR, L*0.7, 20), hull);
    fuse.rotation.x = Math.PI / 2; fuse.castShadow = true; g.add(fuse);
    const nose = new THREE.Mesh(new THREE.ConeGeometry(FR, L*0.18, 18), hull);
    nose.rotation.x = -Math.PI/2; nose.position.z = -L*0.43; g.add(nose);
    const tail = new THREE.Mesh(new THREE.ConeGeometry(FR, L*0.22, 18), hull);
    tail.rotation.x = -Math.PI/2; tail.position.z = L*0.46; g.add(tail);
    const wing = new THREE.Mesh(new THREE.BoxGeometry(36, 0.4, 4.5), hull);
    wing.position.set(0, -FR*0.3, 0); wing.castShadow = true; g.add(wing);
    for (const side of [-1, 1]) {
        const n = new THREE.Mesh(new THREE.CylinderGeometry(1.0, 0.95, 3, 12), hull);
        n.rotation.x = Math.PI/2;
        n.position.set(side * 7, -FR*0.85, -1);
        g.add(n);
    }
    const vs = new THREE.Mesh(new THREE.BoxGeometry(0.3, 6, 4), hull);
    vs.position.set(0, FR + 3, L*0.34); g.add(vs);
    const vsS = new THREE.Mesh(new THREE.PlaneGeometry(3, 4), stripe);
    vsS.rotation.y = Math.PI/2; vsS.position.set(0.2, FR + 3, L*0.34); g.add(vsS);
    const hs = new THREE.Mesh(new THREE.BoxGeometry(14, 0.3, 2.5), hull);
    hs.position.set(0, FR + 0.3, L*0.4); g.add(hs);
    const rL = new THREE.Mesh(new THREE.SphereGeometry(0.4, 6, 6), new THREE.MeshBasicMaterial({ color: 0xff2020 }));
    const gL = new THREE.Mesh(new THREE.SphereGeometry(0.4, 6, 6), new THREE.MeshBasicMaterial({ color: 0x20ff20 }));
    rL.position.set(-18, -FR*0.3, 0); gL.position.set(18, -FR*0.3, 0);
    g.add(rL, gL);
    const strobe = new THREE.Mesh(new THREE.SphereGeometry(0.5, 6, 6), new THREE.MeshBasicMaterial({ color: 0xffffff }));
    strobe.position.set(0, FR + 6.5, L*0.34);
    g.add(strobe);
    g.userData.strobe = strobe;
    return g;
}

export function addAITraffic() {
    const hold = makeAiAirliner(0xeeeeee, 0xc81d2a);
    hold.userData = { type: 'hold', t: 0, strobe: hold.userData.strobe };
    scene.add(hold); AI_TRAFFIC.push(hold);

    const pattern = makeAiAirliner(0xe8eef4, 0x2d6cb4);
    pattern.userData = { type: 'pattern', t: 240, strobe: pattern.userData.strobe };
    scene.add(pattern); AI_TRAFFIC.push(pattern);

    const dep = makeAiAirliner(0xffffff, 0x2a5d3e);
    dep.userData = { type: 'depart', t: 30, strobe: dep.userData.strobe };
    scene.add(dep); AI_TRAFFIC.push(dep);
}

export function updateAITraffic(dt) {
    for (const ac of AI_TRAFFIC) {
        ac.userData.t += dt;
        const t = ac.userData.t;
        if (ac.userData.type === 'hold') {
            const radius = 1800, period = 90;
            const a = (t / period) * Math.PI * 2;
            const cx = 3500, cz = 0, alt = 2400;
            ac.position.set(cx + Math.cos(a) * radius, alt, cz + Math.sin(a) * radius);
            const dir = new THREE.Vector3(-Math.sin(a), 0, Math.cos(a));
            ac.lookAt(ac.position.clone().add(dir));
            ac.rotateY(Math.PI);
            ac.rotation.z = 0.35;
        } else if (ac.userData.type === 'pattern') {
            const period = 240;
            const phase = (t % period) / period;
            let x, z, alt = 460, hdg;
            if (phase < 0.35) {
                const u = phase / 0.35;
                x = 1200; z = 3000 - u * 4000; hdg = Math.PI;
            } else if (phase < 0.45) {
                const u = (phase - 0.35) / 0.1;
                x = 1200 - u * 1200; z = -1000; hdg = Math.PI + Math.PI/2;
            } else if (phase < 0.65) {
                const u = (phase - 0.45) / 0.2;
                x = 0; z = -1000 + u * 3500; hdg = 0;
                alt = Math.max(0, 460 * (1 - u * 2));
            } else if (phase < 0.75) {
                const u = (phase - 0.65) / 0.1;
                x = 0; z = 2500 + u * 1500; hdg = 0; alt = u * 460;
            } else if (phase < 0.85) {
                const u = (phase - 0.75) / 0.1;
                x = u * 1200; z = 4000; hdg = Math.PI/2; alt = 460;
            } else {
                const u = (phase - 0.85) / 0.15;
                x = 1200; z = 4000 - u * 1000; hdg = Math.PI; alt = 460;
            }
            ac.position.set(x, alt + 5, z);
            ac.rotation.set(0, hdg + Math.PI, 0);
        } else if (ac.userData.type === 'depart') {
            const period = 180;
            const phase = (t % period) / period;
            let x, z = 600, alt, hdg;
            if (phase < 0.25) {
                const u = phase / 0.25;
                x = -1100 + u * 2000;
                alt = Math.max(0, (u - 0.5) * 600);
                hdg = Math.PI / 2;
            } else if (phase < 0.7) {
                const u = (phase - 0.25) / 0.45;
                x = 900 + u * 4000;
                alt = 300 + u * 2400;
                hdg = Math.PI / 2;
            } else {
                const u = (phase - 0.7) / 0.3;
                x = 4900 - u * 6000;
                z = 600 + u * 3000;
                alt = 2700;
                hdg = Math.PI / 2 + u * 0.6;
            }
            ac.position.set(x, alt + 3, z);
            ac.rotation.set(0, hdg + Math.PI, 0);
        }
        ac.userData.strobe.visible = (Math.floor(t * 1.4) % 3) === 0;

        const distToCam = ac.position.distanceTo(camera.position);
        const farLod = distToCam > 3000;
        for (let ci = 0; ci < ac.children.length; ci++) {
            const child = ac.children[ci];
            if (ci >= 3) child.visible = !farLod || child === ac.userData.strobe;
        }
    }
}
