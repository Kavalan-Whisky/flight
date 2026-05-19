import * as THREE from 'three';
import { camera, aircraft } from './scene.js';
import { STATE, NOSE_LOCAL, UP_LOCAL } from './state.js';

export function updateCamera(dt) {
    if (STATE.cameraMode === 0) {
        const offset = new THREE.Vector3(0, 8, 28);
        offset.applyQuaternion(aircraft.quaternion);
        const target = aircraft.position.clone().add(offset);
        camera.position.lerp(target, Math.min(1, 4 * dt));
        camera.up.set(0, 1, 0);
        camera.lookAt(aircraft.position);
    } else if (STATE.cameraMode === 1) {
        const spec = STATE.spec;
        const offset = new THREE.Vector3(0, spec.heightM * 0.18, -spec.lengthM * 0.42);
        offset.applyQuaternion(aircraft.quaternion);
        camera.position.copy(aircraft.position).add(offset);
        const lookLocal = new THREE.Vector3(0, 0, -1);
        lookLocal.applyAxisAngle(new THREE.Vector3(1, 0, 0), STATE.lookPitch);
        lookLocal.applyAxisAngle(new THREE.Vector3(0, 1, 0), STATE.lookYaw);
        const lookWorld = lookLocal.applyQuaternion(aircraft.quaternion).multiplyScalar(80);
        camera.up.copy(UP_LOCAL).applyQuaternion(aircraft.quaternion);
        camera.lookAt(camera.position.clone().add(lookWorld));
    } else {
        camera.position.set(120, 30, -120);
        camera.up.set(0, 1, 0);
        camera.lookAt(aircraft.position);
    }
}
