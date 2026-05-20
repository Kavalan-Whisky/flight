import * as THREE from 'three';
import { aircraft, gearGroup, flapGroups, SURFACES } from './scene.js';
import { STATE, AIRCRAFT, makeLiveryTexture } from './state.js';

export function wheelClearance(spec) {
    return spec.lengthM * 0.085;
}

export function buildAircraft(typeKey) {
    const spec = AIRCRAFT[typeKey];

    while (aircraft.children.length) aircraft.remove(aircraft.children[0]);
    gearGroup.clear();
    flapGroups.length = 0;
    SURFACES.aileronL = SURFACES.aileronR = null;
    SURFACES.elevL = SURFACES.elevR = SURFACES.rudder = null;
    SURFACES.spoilers.length = 0;
    SURFACES.fans.length = 0;
    aircraft.add(gearGroup);

    const liveryTex = makeLiveryTexture(spec);
    const hull = new THREE.MeshStandardMaterial({ color: spec.liveryColor, roughness: 0.45, metalness: 0.35 });
    const fuseMat = new THREE.MeshStandardMaterial({ map: liveryTex, roughness: 0.45, metalness: 0.35 });
    const stripe = new THREE.MeshStandardMaterial({ color: spec.stripeColor, roughness: 0.4, metalness: 0.3 });
    const dark = new THREE.MeshStandardMaterial({ color: 0x1a1d22, roughness: 0.55, metalness: 0.4 });
    const glass = new THREE.MeshStandardMaterial({ color: 0x101820, roughness: 0.05, metalness: 0.9 });
    const tyre = new THREE.MeshStandardMaterial({ color: 0x0a0a0a, roughness: 0.9 });
    const chrome = new THREE.MeshStandardMaterial({ color: 0xbfc4c8, roughness: 0.25, metalness: 0.95 });

    const L = spec.lengthM;
    const B = spec.wingspanM;
    const FR = L * 0.063;

    // Fuselage
    const fuse = new THREE.Mesh(new THREE.CylinderGeometry(FR, FR, L * 0.72, 32, 1, false), fuseMat);
    fuse.rotation.x = Math.PI / 2;
    fuse.rotation.y = -Math.PI / 2;
    fuse.castShadow = fuse.receiveShadow = true;
    aircraft.add(fuse);

    const nose = new THREE.Mesh(new THREE.SphereGeometry(FR, 28, 16, 0, Math.PI * 2, 0, Math.PI * 0.55), hull);
    nose.rotation.x = -Math.PI / 2;
    nose.position.z = -L * 0.36 - FR * 0.05;
    nose.scale.z = 1.8;
    nose.castShadow = true;
    aircraft.add(nose);

    const tailCone = new THREE.Mesh(new THREE.ConeGeometry(FR, L * 0.22, 24), hull);
    tailCone.rotation.x = -Math.PI / 2;
    tailCone.position.z = L * 0.36 + L * 0.11;
    tailCone.castShadow = true;
    aircraft.add(tailCone);

    const cockpit = new THREE.Mesh(new THREE.SphereGeometry(FR * 0.95, 24, 12, 0, Math.PI * 2, 0, Math.PI * 0.35), glass);
    cockpit.rotation.x = -Math.PI / 2;
    cockpit.position.set(0, FR * 0.15, -L * 0.36);
    cockpit.scale.set(1, 0.55, 1.5);
    aircraft.add(cockpit);

    const windowMat = new THREE.MeshBasicMaterial({ color: 0x223040 });
    const winCount = Math.floor(L * 0.45);
    const winGeo = new THREE.PlaneGeometry(0.35, 0.22);
    for (let i = 0; i < winCount; i++) {
        for (const side of [-1, 1]) {
            const w = new THREE.Mesh(winGeo, windowMat);
            const z = -L * 0.28 + i * 0.55;
            w.position.set(side * FR * 0.98, FR * 0.15, z);
            w.rotation.y = side > 0 ? -Math.PI / 2 : Math.PI / 2;
            aircraft.add(w);
        }
    }

    if (spec.hasUpperDeck) {
        const ud = new THREE.Mesh(
            new THREE.CylinderGeometry(FR * 0.75, FR * 0.75, L * 0.28, 24, 1, false, 0, Math.PI),
            hull
        );
        ud.rotation.x = Math.PI / 2;
        ud.rotation.z = Math.PI;
        ud.position.set(0, FR * 0.8, -L * 0.18);
        aircraft.add(ud);
    }

    // Wings + flaps + ailerons + spoilers + engines
    const wingChordRoot = L * 0.18;
    const wingChordTip  = wingChordRoot * 0.35;
    const halfSpan = B / 2;
    const sweep = halfSpan * 0.35;

    for (const side of [-1, 1]) {
        const wingShape = new THREE.Shape();
        wingShape.moveTo(0, 0);
        wingShape.lineTo(side * halfSpan, sweep);
        wingShape.lineTo(side * halfSpan, sweep + wingChordTip);
        wingShape.lineTo(0, wingChordRoot);
        wingShape.lineTo(0, 0);
        const wingGeo = new THREE.ExtrudeGeometry(wingShape, { depth: 0.4, bevelEnabled: true, bevelSize: 0.25, bevelThickness: 0.15, bevelSegments: 2 });
        const wing = new THREE.Mesh(wingGeo, hull);
        wing.rotation.x = -Math.PI / 2;
        wing.position.set(0, -FR * 0.3, -wingChordRoot * 0.2);
        wing.castShadow = wing.receiveShadow = true;
        aircraft.add(wing);

        const wingletGeo = new THREE.BoxGeometry(0.3, FR * 1.2, wingChordTip * 0.8);
        const winglet = new THREE.Mesh(wingletGeo, hull);
        winglet.position.set(side * halfSpan, -FR * 0.3 + FR * 0.5, -wingChordRoot * 0.2 + sweep + wingChordTip * 0.5);
        winglet.rotation.z = side * -0.15;
        aircraft.add(winglet);

        const flapHinge = new THREE.Group();
        const flapHingeZ = -wingChordRoot * 0.2 + sweep * 0.45 + wingChordRoot * 0.7;
        flapHinge.position.set(side * halfSpan * 0.35, -FR * 0.3, flapHingeZ);
        const flap = new THREE.Mesh(new THREE.BoxGeometry(halfSpan * 0.55, 0.15, wingChordRoot * 0.22), dark);
        flap.position.z = wingChordRoot * 0.11;
        flapHinge.add(flap);
        aircraft.add(flapHinge);
        flapGroups.push(flapHinge);

        const ailHinge = new THREE.Group();
        const ailX = side * halfSpan * 0.78;
        const ailZ = -wingChordRoot * 0.2 + (Math.abs(ailX) / halfSpan) * sweep + wingChordTip * 0.6;
        ailHinge.position.set(ailX, -FR * 0.28, ailZ);
        const ail = new THREE.Mesh(new THREE.BoxGeometry(halfSpan * 0.22, 0.1, wingChordTip * 0.45), dark);
        ail.position.z = wingChordTip * 0.22;
        ailHinge.add(ail);
        aircraft.add(ailHinge);
        if (side < 0) SURFACES.aileronL = ailHinge; else SURFACES.aileronR = ailHinge;

        const spoilHinge = new THREE.Group();
        spoilHinge.position.set(side * halfSpan * 0.4, -FR * 0.18, flapHingeZ - wingChordRoot * 0.18);
        const spoil = new THREE.Mesh(new THREE.BoxGeometry(halfSpan * 0.4, 0.08, wingChordRoot * 0.12), dark);
        spoil.position.z = wingChordRoot * 0.06;
        spoilHinge.add(spoil);
        aircraft.add(spoilHinge);
        SURFACES.spoilers.push(spoilHinge);

        const engCount = spec.engines === 4 ? 2 : 1;
        for (let e = 0; e < engCount; e++) {
            const ex = side * halfSpan * (engCount === 2 ? (e === 0 ? 0.32 : 0.62) : 0.36);
            const ez = -wingChordRoot * 0.1 + (halfSpan === 0 ? 0 : (Math.abs(ex) / halfSpan) * sweep) - wingChordRoot * 0.35;
            const nacelle = new THREE.Mesh(new THREE.CylinderGeometry(FR * 0.35, FR * 0.32, L * 0.085, 18), hull);
            nacelle.rotation.x = Math.PI / 2;
            nacelle.position.set(ex, -FR * 0.7, ez);
            nacelle.castShadow = true;
            aircraft.add(nacelle);

            const fanFace = new THREE.Mesh(new THREE.CircleGeometry(FR * 0.32, 18), dark);
            fanFace.position.copy(nacelle.position);
            fanFace.position.z -= L * 0.045;
            fanFace.lookAt(fanFace.position.x, fanFace.position.y, fanFace.position.z - 1);
            aircraft.add(fanFace);

            const fanSpin = new THREE.Group();
            fanSpin.position.copy(fanFace.position);
            fanSpin.position.z -= 0.02;
            const hub = new THREE.Mesh(new THREE.SphereGeometry(FR * 0.07, 10, 8), chrome);
            fanSpin.add(hub);
            const bladeMat = new THREE.MeshStandardMaterial({ color: 0x9aa0a6, roughness: 0.4, metalness: 0.7 });
            const bladeCount = 6;
            for (let bi = 0; bi < bladeCount; bi++) {
                const blade = new THREE.Mesh(new THREE.BoxGeometry(FR * 0.06, FR * 0.55, 0.04), bladeMat);
                blade.position.y = FR * 0.18;
                const wrap = new THREE.Group();
                wrap.rotation.z = (bi / bladeCount) * Math.PI * 2;
                wrap.add(blade);
                fanSpin.add(wrap);
            }
            aircraft.add(fanSpin);
            SURFACES.fans.push(fanSpin);

            const lip = new THREE.Mesh(new THREE.TorusGeometry(FR * 0.34, 0.08, 8, 24), chrome);
            lip.position.copy(fanFace.position);
            aircraft.add(lip);

            const pylon = new THREE.Mesh(new THREE.BoxGeometry(0.25, FR * 0.45, L * 0.06), hull);
            pylon.position.set(ex, -FR * 0.45, ez + L * 0.005);
            aircraft.add(pylon);
        }
    }

    // Empennage
    const tailZ = L * 0.34;
    const hsSpan = B * 0.36;
    for (const side of [-1, 1]) {
        const hsShape = new THREE.Shape();
        hsShape.moveTo(0, 0);
        hsShape.lineTo(side * hsSpan / 2, hsSpan * 0.25);
        hsShape.lineTo(side * hsSpan / 2, hsSpan * 0.25 + L * 0.06);
        hsShape.lineTo(0, L * 0.1);
        hsShape.lineTo(0, 0);
        const hsGeo = new THREE.ExtrudeGeometry(hsShape, { depth: 0.25, bevelEnabled: true, bevelSize: 0.15, bevelThickness: 0.1, bevelSegments: 1 });
        const hs = new THREE.Mesh(hsGeo, hull);
        hs.rotation.x = -Math.PI / 2;
        hs.position.set(0, FR * 0.4, tailZ);
        hs.castShadow = true;
        aircraft.add(hs);

        const elevHinge = new THREE.Group();
        const elevX = side * hsSpan * 0.28;
        const elevZ = tailZ + (Math.abs(elevX) / (hsSpan / 2)) * (hsSpan * 0.25) + L * 0.045;
        elevHinge.position.set(elevX, FR * 0.42, elevZ);
        const elev = new THREE.Mesh(new THREE.BoxGeometry(hsSpan * 0.42, 0.1, L * 0.025), dark);
        elev.position.z = L * 0.013;
        elevHinge.add(elev);
        aircraft.add(elevHinge);
        if (side < 0) SURFACES.elevL = elevHinge; else SURFACES.elevR = elevHinge;
    }

    const vsShape = new THREE.Shape();
    vsShape.moveTo(0, 0);
    vsShape.lineTo(0, L * 0.22);
    vsShape.lineTo(L * 0.05, L * 0.22);
    vsShape.lineTo(L * 0.12, 0);
    vsShape.lineTo(0, 0);
    const vsGeo = new THREE.ExtrudeGeometry(vsShape, { depth: 0.3, bevelEnabled: true, bevelSize: 0.15, bevelThickness: 0.1, bevelSegments: 1 });
    const vs = new THREE.Mesh(vsGeo, hull);
    vs.position.set(-0.15, FR * 0.3, tailZ - L * 0.04);
    vs.castShadow = true;
    aircraft.add(vs);
    const vsStripe = new THREE.Mesh(new THREE.PlaneGeometry(L * 0.08, L * 0.18), stripe);
    vsStripe.position.set(0.16, FR * 0.3 + L * 0.11, tailZ - L * 0.005);
    vsStripe.rotation.y = Math.PI / 2;
    aircraft.add(vsStripe);

    const rudderHinge = new THREE.Group();
    rudderHinge.position.set(0, FR * 0.3 + L * 0.05, tailZ + L * 0.05);
    const rudder = new THREE.Mesh(new THREE.BoxGeometry(0.12, L * 0.18, L * 0.04), dark);
    rudder.position.z = L * 0.02;
    rudderHinge.add(rudder);
    aircraft.add(rudderHinge);
    SURFACES.rudder = rudderHinge;

    // Landing gear
    const noseStrut = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, FR * 1.1, 8), chrome);
    noseStrut.position.set(0, -FR * 0.55, -L * 0.28);
    gearGroup.add(noseStrut);
    const noseWheel = new THREE.Mesh(new THREE.CylinderGeometry(FR * 0.18, FR * 0.18, 0.45, 18), tyre);
    noseWheel.rotation.z = Math.PI / 2;
    noseWheel.position.set(0, -FR * 1.05, -L * 0.28);
    gearGroup.add(noseWheel);

    for (const side of [-1, 1]) {
        const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, FR * 1.2, 8), chrome);
        strut.position.set(side * FR * 0.9, -FR * 0.6, wingChordRoot * 0.35);
        gearGroup.add(strut);
        for (let k = -1; k <= 1; k += 2) {
            const w = new THREE.Mesh(new THREE.CylinderGeometry(FR * 0.22, FR * 0.22, 0.5, 18), tyre);
            w.rotation.z = Math.PI / 2;
            w.position.set(side * FR * 0.9 + k * 0.35, -FR * 1.15, wingChordRoot * 0.35);
            gearGroup.add(w);
        }
    }

    const navRed   = new THREE.Mesh(new THREE.SphereGeometry(0.25, 8, 8), new THREE.MeshBasicMaterial({ color: 0xff2020 }));
    const navGreen = new THREE.Mesh(new THREE.SphereGeometry(0.25, 8, 8), new THREE.MeshBasicMaterial({ color: 0x20ff20 }));
    const navWhite = new THREE.Mesh(new THREE.SphereGeometry(0.25, 8, 8), new THREE.MeshBasicMaterial({ color: 0xffffff }));
    navRed.position.set(-halfSpan, -FR * 0.25, sweep - wingChordRoot * 0.2 + wingChordTip * 0.5);
    navGreen.position.set(halfSpan, -FR * 0.25, sweep - wingChordRoot * 0.2 + wingChordTip * 0.5);
    navWhite.position.set(0, FR * 0.3 + L * 0.22, tailZ - L * 0.04);
    aircraft.add(navRed, navGreen, navWhite);
}

export function resetAircraft() {
    const spec = AIRCRAFT[STATE.type];
    STATE.velocity.set(0, 0, 0);
    STATE.throttle = 0;
    STATE.n1 = 0.21;
    STATE.flapsNotch = 0;
    STATE.gearDown = true;
    STATE.brakes = true;
    STATE.crashed = false;
    STATE.damage = 0;
    STATE.fuelStartKg = spec.fuelCapKg * 0.7;
    STATE.fuelKg = STATE.fuelStartKg;
    restoreEngines();
    aircraft.position.set(0, wheelClearance(spec), -100);
    aircraft.rotation.set(0, Math.PI, 0);
}

export function setAircraftType(typeKey) {
    STATE.type = typeKey;
    STATE.spec = AIRCRAFT[typeKey];
    buildAircraft(typeKey);
    resetAircraft();
    const el = document.getElementById('hud-model');
    if (el) el.innerText = STATE.spec.name;
}

export function engineLayout(spec) {
    const halfSpan = spec.wingspanM / 2;
    if (spec.engines === 4) {
        return [-halfSpan * 0.62, -halfSpan * 0.32, halfSpan * 0.32, halfSpan * 0.62];
    }
    return [-halfSpan * 0.36, halfSpan * 0.36];
}

export function failEngine(idx) {
    if (idx < 0 || idx >= STATE.spec.engines) return;
    STATE.engineFail[idx] = true;
}

export function restoreEngines() {
    STATE.engineFail = [false, false, false, false];
    STATE.engineN1 = [0.21, 0.21, 0.21, 0.21];
}
