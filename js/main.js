import { scene, camera, renderer } from './scene.js';
import { STATE } from './state.js';
import './world/terrain.js';
import './world/airport.js';
import { updateRain } from './world/weather.js';
import { setAircraftType } from './aircraft.js';
import { addAITraffic, updateAITraffic } from './ai.js';
import { physicsStep } from './physics.js';
import { autopilotStep } from './autopilot.js';
import { updateAudio, gpwsStep } from './audio.js';
import { updateHUD, updateSky } from './hud.js';
import { updateCamera } from './camera.js';
import { rebuildEngineButtons } from './input.js';

// Boot: instantiate aircraft, AI traffic, engine UI
setAircraftType('737');
rebuildEngineButtons();
addAITraffic();

// Main loop — fixed-step physics (60Hz), variable-rate rendering
const FIXED_DT = 1 / 60;
let physicsAccum = 0;
let lastT = performance.now();
let fpsFrames = 0;
let fpsLastT = performance.now();
const fpsEl = document.getElementById('fps-num');

function loop(t) {
    requestAnimationFrame(loop);
    const realDt = Math.min(0.1, (t - lastT) / 1000);
    lastT = t;

    physicsAccum += realDt;
    let steps = 0;
    while (physicsAccum >= FIXED_DT && steps < 4) {
        if (!STATE.crashed) {
            autopilotStep(FIXED_DT);
            physicsStep(FIXED_DT);
            gpwsStep(FIXED_DT);
        } else {
            STATE.velocity.multiplyScalar(Math.pow(0.5, FIXED_DT));
        }
        physicsAccum -= FIXED_DT;
        steps++;
    }
    if (steps === 4) physicsAccum = 0;

    updateAITraffic(realDt);
    updateSky(realDt);
    updateRain(realDt);
    if (STATE.timeScale > 0) {
        const slider = document.getElementById('tod-slider');
        if (slider) slider.value = STATE.timeOfDay;
    }
    updateCamera(realDt);
    updateHUD(realDt);
    updateAudio();
    renderer.render(scene, camera);

    fpsFrames++;
    if (t - fpsLastT > 500) {
        const fpsValue = Math.round((fpsFrames * 1000) / (t - fpsLastT));
        if (fpsEl) fpsEl.innerText = fpsValue;
        fpsFrames = 0;
        fpsLastT = t;
    }
}
requestAnimationFrame((t) => { lastT = t; fpsLastT = t; loop(t); });
