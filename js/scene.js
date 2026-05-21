import * as THREE from 'three';

export const scene = new THREE.Scene();
scene.background = new THREE.Color(0x8ec5e8);
scene.fog = new THREE.FogExp2(0xa8c8e0, 0.00008);

export const camera = new THREE.PerspectiveCamera(65, innerWidth / innerHeight, 0.5, 50000);

export const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setSize(innerWidth, innerHeight);
renderer.setPixelRatio(Math.min(1.5, devicePixelRatio));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
document.body.appendChild(renderer.domElement);

const sunDir = new THREE.Vector3(0.6, 1.0, 0.3).normalize();
export const sun = new THREE.DirectionalLight(0xfff2d0, 2.4);
sun.position.copy(sunDir).multiplyScalar(1000);
sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024);
sun.shadow.camera.near = 100;
sun.shadow.camera.far = 2500;
sun.shadow.camera.left = -400;
sun.shadow.camera.right = 400;
sun.shadow.camera.top = 400;
sun.shadow.camera.bottom = -400;
scene.add(sun);
scene.add(new THREE.HemisphereLight(0xbcdcff, 0x4a6b3a, 0.55));

// Aircraft container and its surface refs
export const aircraft = new THREE.Group();
scene.add(aircraft);

export const gearGroup = new THREE.Group();
aircraft.add(gearGroup);

export const flapGroups = [];

export const SURFACES = {
    aileronL: null, aileronR: null,
    elevL: null,    elevR: null,
    rudder: null,
    spoilers: [],
    fans: [],
};

// World illumination refs (lights/windows we dim with day/night)
export const WORLD = {
    runwayEdgeLights: [],
    approachLights: [],
    terminalWindows: [],
    beaconLights: [],
    taxiwayLights: [],
    buildingMat: null,
};

// AI traffic container (populated by ai.js)
export const AI_TRAFFIC = [];

addEventListener('resize', () => {
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(innerWidth, innerHeight);
});
