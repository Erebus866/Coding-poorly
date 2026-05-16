import * as THREE from 'three';

// ============ CONSTANTS ============
const MOUSE_SENSITIVITY = 0.002;
const ROLL_SPEED = 2.5;
const BULLET_SPEED = 40;
const BULLET_LIFE = 5;
const FIRE_COOLDOWN = 0.18;
const ENEMY_BULLET_SPEED = 20;
const MAX_LIVES = 10;
const INVADER_SPACING = 4;
const INVADER_ADVANCE_BASE = 1.5;
const INVADER_ADVANCE_PER_WAVE = 0.4;

// ============ STATE ============
const state = {
    phase: 'loading', score: 0, lives: MAX_LIVES, wave: 1,
    fireCooldown: 0, keys: {}, bullets: [], enemyBullets: [],
    invaders: [], explosions: [],
    shakeTimer: 0, shakeIntensity: 0, warningTimer: 0,
    mouseDX: 0, mouseDY: 0, mouseDown: false, pointerLocked: false,
};

// ============ RENDERER / SCENE / CAMERA ============
const canvas = document.getElementById('game-canvas');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false });
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.2;

const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0x020010, 0.004);

const camera = new THREE.PerspectiveCamera(80, window.innerWidth / window.innerHeight, 0.1, 500);
const playerRig = new THREE.Group();
playerRig.position.set(0, 0, 0);
playerRig.add(camera);
camera.position.set(0, 0, 0);
camera.rotation.set(0, 0, 0);
scene.add(playerRig);

// ============ LIGHTING ============
scene.add(new THREE.AmbientLight(0x334466, 0.8));
const dirLight = new THREE.DirectionalLight(0xaaccff, 1.2);
dirLight.position.set(5, 10, -5);
scene.add(dirLight);
const pointLight = new THREE.PointLight(0x00e5ff, 1.5, 60);
pointLight.position.set(0, 0, -5);
playerRig.add(pointLight);

// ============ COCKPIT (first-person weapon barrel) ============
function buildCockpit() {
    const cockpit = new THREE.Group();
    // Gun barrels visible in FP view
    const barrelMat = new THREE.MeshStandardMaterial({ color: 0x1a3a4a, emissive: 0x001520, metalness: 0.9, roughness: 0.2 });
    const glowMat = new THREE.MeshBasicMaterial({ color: 0x00e5ff, transparent: true, opacity: 0.6 });
    for (const x of [-0.35, 0.35]) {
        const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.04, 0.8, 6), barrelMat);
        barrel.rotation.x = Math.PI / 2;
        barrel.position.set(x, -0.25, -1.0);
        cockpit.add(barrel);
        const tip = new THREE.Mesh(new THREE.SphereGeometry(0.04, 6, 6), glowMat);
        tip.position.set(x, -0.25, -1.4);
        cockpit.add(tip);
    }
    // subtle cockpit frame edges
    const frameMat = new THREE.MeshBasicMaterial({ color: 0x0a1520, transparent: true, opacity: 0.4 });
    const frameBottom = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.02, 0.5), frameMat);
    frameBottom.position.set(0, -0.45, -0.8);
    cockpit.add(frameBottom);
    camera.add(cockpit);
    return cockpit;
}

// ============ MATERIALS ============
const matPlayer = new THREE.MeshStandardMaterial({ color: 0x00e5ff, emissive: 0x004060, metalness: 0.8, roughness: 0.2 });
const matPlayerAccent = new THREE.MeshStandardMaterial({ color: 0xff2d75, emissive: 0x660020, metalness: 0.6, roughness: 0.3 });
const matBullet = new THREE.MeshBasicMaterial({ color: 0x00ffaa });
const matEnemyBullet = new THREE.MeshBasicMaterial({ color: 0xff2d75 });
const matInvaderA = new THREE.MeshStandardMaterial({ color: 0xb388ff, emissive: 0x3a1a6e, metalness: 0.5, roughness: 0.4 });
const matInvaderB = new THREE.MeshStandardMaterial({ color: 0xff6e40, emissive: 0x601a00, metalness: 0.5, roughness: 0.4 });
const matInvaderC = new THREE.MeshStandardMaterial({ color: 0xffee58, emissive: 0x604e00, metalness: 0.5, roughness: 0.4 });
const invaderMats = [matInvaderA, matInvaderB, matInvaderC];
const matExplosion = new THREE.MeshBasicMaterial({ color: 0xffaa00, transparent: true });

// ============ GEOMETRIES ============
const geoEnemyBullet = new THREE.SphereGeometry(0.3, 8, 8);
const geoExplosionPart = new THREE.BoxGeometry(0.3, 0.3, 0.3);

// ============ BULLET GLOW TEXTURE (procedural) ============
function createGlowTexture() {
    const size = 128;
    const c = document.createElement('canvas');
    c.width = size; c.height = size;
    const ctx = c.getContext('2d');
    const grad = ctx.createRadialGradient(size/2, size/2, 0, size/2, size/2, size/2);
    grad.addColorStop(0, 'rgba(200,255,255,1)');
    grad.addColorStop(0.15, 'rgba(100,220,255,0.9)');
    grad.addColorStop(0.4, 'rgba(0,150,255,0.4)');
    grad.addColorStop(1, 'rgba(0,80,255,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
    const tex = new THREE.CanvasTexture(c);
    return tex;
}
const bulletGlowTex = createGlowTexture();
const geoBulletCore = new THREE.SphereGeometry(0.5, 8, 8);
const matBulletCore = new THREE.MeshBasicMaterial({ color: 0xccffff });

// ============ STARFIELD ============
function createStarfield() {
    const count = 3000;
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
        const r = 150 + Math.random() * 200;
        const theta = Math.random() * Math.PI * 2;
        const phi = Math.acos(2 * Math.random() - 1);
        positions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
        positions[i * 3 + 1] = r * Math.sin(phi) * Math.sin(theta);
        positions[i * 3 + 2] = r * Math.cos(phi);
        const c = 0.3 + Math.random() * 0.7;
        const tint = Math.random();
        colors[i * 3] = tint > 0.8 ? c : c * 0.7;
        colors[i * 3 + 1] = tint > 0.6 ? c * 0.8 : c * 0.6;
        colors[i * 3 + 2] = c;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    const mat = new THREE.PointsMaterial({ size: 0.8, vertexColors: true, sizeAttenuation: true });
    scene.add(new THREE.Points(geo, mat));
}

// ============ GRID FLOOR (reference plane) ============
function createGrid() {
    const grid = new THREE.GridHelper(200, 40, 0x004466, 0x001a2e);
    grid.position.y = -30;
    grid.material.transparent = true;
    grid.material.opacity = 0.3;
    scene.add(grid);
}

// ============ BUILD PLAYER SHIP (not visible in first person) ============
// Ship mesh removed — we are in first-person cockpit view

// ============ BUILD INVADER ============
function buildInvader(type) {
    const g = new THREE.Group();
    const mat = invaderMats[type % 3];
    if (type === 0) {
        // octahedron type
        g.add(new THREE.Mesh(new THREE.OctahedronGeometry(3.5, 0), mat));
        const eye = new THREE.Mesh(new THREE.SphereGeometry(0.7, 8, 8), new THREE.MeshBasicMaterial({ color: 0xff0040 }));
        eye.position.z = 2.5;
        g.add(eye);
    } else if (type === 1) {
        // box type
        g.add(new THREE.Mesh(new THREE.BoxGeometry(6, 3.5, 3.5), mat));
        for (const x of [-1, 1]) {
            const arm = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.8, 4.5), mat);
            arm.position.set(x * 3.8, -0.8, 0);
            g.add(arm);
        }
    } else {
        // icosahedron type
        g.add(new THREE.Mesh(new THREE.IcosahedronGeometry(3, 0), mat));
    }
    return g;
}

// ============ SPAWN WAVE ============
function spawnWave(waveNum) {
    // Clear existing
    state.invaders.forEach(inv => scene.remove(inv.mesh));
    state.invaders = [];
    state.enemyBullets.forEach(b => scene.remove(b.mesh));
    state.enemyBullets = [];

    const count = 4 + Math.min(waveNum * 2, 12);
    const spawnRadius = 100 + waveNum * 5;
    const hp = 1 + Math.floor(waveNum / 3);

    for (let i = 0; i < count; i++) {
        const type = i % 3;
        const mesh = buildInvader(type);
        // Distribute across the upper hemisphere using golden spiral
        const phi = Math.acos(1 - (i + 0.5) / count); // 0 to ~PI/2 for upper half
        const theta = Math.PI * (1 + Math.sqrt(5)) * i; // golden angle
        // Clamp phi to upper hemisphere (y > 0)
        const usePhi = phi * 0.45 + 0.05; // keep in upper region (roughly 3°-83°)
        const px = spawnRadius * Math.sin(usePhi) * Math.cos(theta);
        const py = spawnRadius * Math.cos(usePhi); // always positive (above)
        const pz = spawnRadius * Math.sin(usePhi) * Math.sin(theta);
        mesh.position.set(px, py, pz);
        scene.add(mesh);
        state.invaders.push({
            mesh, type, hp, maxHp: hp,
            basePos: new THREE.Vector3(px, py, pz),
            dir: new THREE.Vector3(-px, -py, -pz).normalize(), // toward origin
            phase: Math.random() * Math.PI * 2,
            shootTimer: 4 + Math.random() * 5,
        });
    }
}

// ============ EXPLOSION ============
function spawnExplosion(pos, color = 0x39ff14, count = 20) {
    const parts = [];
    for (let i = 0; i < count; i++) {
        const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 1 });
        const size = 0.3 + Math.random() * 0.5;
        const mesh = new THREE.Mesh(new THREE.BoxGeometry(size, size, size), mat);
        mesh.position.copy(pos);
        const vel = new THREE.Vector3(
            (Math.random() - 0.5) * 25,
            (Math.random() - 0.5) * 25,
            (Math.random() - 0.5) * 25,
        );
        scene.add(mesh);
        parts.push({ mesh, vel, life: 1.0 + Math.random() * 0.6 });
    }
    state.explosions.push(...parts);
}

// ============ FIRE BULLET ============
function fireBullet() {
    if (state.fireCooldown > 0) return;
    state.fireCooldown = FIRE_COOLDOWN;
    const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(playerRig.quaternion).normalize();
    const spawnPos = dir.clone().multiplyScalar(3);
    const vel = dir.clone().multiplyScalar(BULLET_SPEED);

    // Create bullet group: solid bright sphere + billboard glow sprite
    const bullet = new THREE.Group();

    // Bright core sphere
    const core = new THREE.Mesh(geoBulletCore, matBulletCore.clone());
    bullet.add(core);

    // Billboard glow sprite (always faces camera)
    const spriteMat = new THREE.SpriteMaterial({
        map: bulletGlowTex,
        color: 0x44ccff,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
    });
    const sprite = new THREE.Sprite(spriteMat);
    sprite.scale.set(6, 6, 1);
    bullet.add(sprite);

    // Point light on the bullet
    const light = new THREE.PointLight(0x00ccff, 3, 15);
    bullet.add(light);

    bullet.position.copy(spawnPos);
    scene.add(bullet);
    state.bullets.push({ mesh: bullet, vel, life: BULLET_LIFE });
}

// ============ ENEMY FIRE ============
function enemyFire(invader) {
    const dir = playerRig.position.clone().sub(invader.mesh.position).normalize();
    const mesh = new THREE.Mesh(geoEnemyBullet, matEnemyBullet.clone());
    mesh.position.copy(invader.mesh.position);
    scene.add(mesh);
    const speed = ENEMY_BULLET_SPEED + state.wave * 1.5;
    state.enemyBullets.push({ mesh, vel: dir.multiplyScalar(speed), life: 4 });
}

// ============ COLLISION ============
function checkCollisions() {
    const playerPos = playerRig.position;

    // Bullets vs invaders
    for (let bi = state.bullets.length - 1; bi >= 0; bi--) {
        const b = state.bullets[bi];
        for (let ii = state.invaders.length - 1; ii >= 0; ii--) {
            const inv = state.invaders[ii];
            if (b.mesh.position.distanceTo(inv.mesh.position) < 5.0) {
                inv.hp--;
                // remove bullet
                scene.remove(b.mesh);
                state.bullets.splice(bi, 1);
                if (inv.hp <= 0) {
                    // Bright green explosion
                    spawnExplosion(inv.mesh.position.clone(), 0x39ff14, 25);
                    scene.remove(inv.mesh);
                    state.invaders.splice(ii, 1);
                    state.score += (inv.type + 1) * 10 * state.wave;
                    updateHUD();
                } else {
                    // Hit flash — small green sparks
                    spawnExplosion(b.mesh.position.clone(), 0x66ff66, 6);
                }
                break;
            }
        }
    }

    // Enemy bullets vs player
    for (let i = state.enemyBullets.length - 1; i >= 0; i--) {
        const b = state.enemyBullets[i];
        if (b.mesh.position.distanceTo(playerPos) < 2.5) {
            scene.remove(b.mesh);
            state.enemyBullets.splice(i, 1);
            state.lives--;
            state.shakeTimer = 0.4;
            state.shakeIntensity = 1.5;
            spawnExplosion(playerPos.clone(), 0x00e5ff);
            updateHUD();
            if (state.lives <= 0) {
                gameOver();
            }
        }
    }
}

// ============ HUD UPDATE ============
function updateHUD() {
    document.getElementById('hud-score').textContent = state.score;
    document.getElementById('hud-wave').textContent = state.wave;
    const pct = Math.max(0, state.lives / MAX_LIVES * 100);
    const bar = document.getElementById('lives-bar');
    bar.style.width = pct + '%';
    if (pct < 30) bar.style.background = 'linear-gradient(90deg, #ff2d75, #ff6e40)';
    else if (pct < 60) bar.style.background = 'linear-gradient(90deg, #ffee58, #ff6e40)';
    else bar.style.background = 'linear-gradient(90deg, #39ff14, #7cff5a)';
}

// ============ COMPASS ============
function drawCompass() {
    const cvs = document.getElementById('compass-canvas');
    if (!cvs) return;
    const ctx = cvs.getContext('2d');
    const w = cvs.width, h = cvs.height, cx = w / 2, cy = h / 2, r = 45;
    ctx.clearRect(0, 0, w, h);
    // ring
    ctx.strokeStyle = 'rgba(0,229,255,0.25)';
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke();
    // forward direction
    const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(playerRig.quaternion);
    const angle = Math.atan2(fwd.x, fwd.z);
    // draw pointer
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(-angle);
    ctx.fillStyle = '#00e5ff';
    ctx.beginPath();
    ctx.moveTo(0, -r + 8);
    ctx.lineTo(-6, 8);
    ctx.lineTo(6, 8);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    // draw invader blips
    state.invaders.forEach(inv => {
        const rel = inv.mesh.position.clone().sub(playerRig.position);
        const dist = rel.length();
        if (dist > 5) {
            const bx = (rel.x / dist) * (r - 5);
            const bz = (rel.z / dist) * (r - 5);
            ctx.fillStyle = dist < 40 ? '#ff2d75' : 'rgba(179,136,255,0.5)';
            ctx.fillRect(cx + bx - 1.5, cy - bz - 1.5, 3, 3);
        }
    });
}

// ============ WAVE ANNOUNCE ============
function announceWave(num) {
    const el = document.getElementById('wave-announce');
    document.getElementById('wave-num').textContent = num;
    el.style.display = 'block';
    el.style.animation = 'none';
    void el.offsetWidth;
    el.style.animation = 'waveZoom 2s ease forwards';
    setTimeout(() => el.style.display = 'none', 2200);
}

// ============ GAME FLOW ============
function startGame() {
    state.score = 0; state.lives = MAX_LIVES; state.wave = 1;
    state.fireCooldown = 0;
    state.mouseDX = 0; state.mouseDY = 0;
    state.bullets.forEach(b => scene.remove(b.mesh));
    state.enemyBullets.forEach(b => scene.remove(b.mesh));
    state.explosions.forEach(p => scene.remove(p.mesh));
    state.bullets = []; state.enemyBullets = []; state.explosions = [];
    playerRig.position.set(0, 0, 0);
    playerRig.quaternion.identity();
    updateHUD();

    document.getElementById('start-screen').style.display = 'none';
    document.getElementById('game-over-screen').style.display = 'none';
    document.getElementById('hud').style.display = 'block';

    // Request pointer lock for mouse control
    canvas.requestPointerLock();

    spawnWave(1);
    announceWave(1);
    state.phase = 'playing';
}

function gameOver() {
    state.phase = 'gameover';
    document.getElementById('hud').style.display = 'none';
    document.getElementById('final-score-value').textContent = state.score;
    document.getElementById('final-wave-value').textContent = state.wave;
    document.getElementById('game-over-screen').style.display = 'flex';
    if (document.pointerLockElement) document.exitPointerLock();
}

// ============ INPUT ============
window.addEventListener('keydown', e => {
    state.keys[e.code] = true;
    if (e.code === 'Space') e.preventDefault();
});
window.addEventListener('keyup', e => { state.keys[e.code] = false; });
window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
});

// Pointer Lock for mouse look
document.addEventListener('pointerlockchange', () => {
    state.pointerLocked = (document.pointerLockElement === canvas);
});

// Use document-level listeners so they work when pointer is locked
document.addEventListener('mousemove', e => {
    if (!state.pointerLocked) return;
    state.mouseDX += e.movementX;
    state.mouseDY += e.movementY;
});

document.addEventListener('mousedown', e => {
    if (e.button === 0 && state.phase === 'playing') {
        state.mouseDown = true;
        // Also try to get pointer lock for mouse-look if we don't have it
        if (!state.pointerLocked) {
            canvas.requestPointerLock();
        }
    }
});
document.addEventListener('mouseup', e => {
    if (e.button === 0) state.mouseDown = false;
});

// Prevent right-click menu
canvas.addEventListener('contextmenu', e => e.preventDefault());

document.getElementById('start-btn').addEventListener('click', startGame);
document.getElementById('restart-btn').addEventListener('click', startGame);

// ============ MAIN LOOP ============
const clock = new THREE.Clock();

function update() {
    requestAnimationFrame(update);
    const dt = Math.min(clock.getDelta(), 0.05);

    if (state.phase !== 'playing') {
        renderer.render(scene, camera);
        return;
    }

    // ---- Player rotation via mouse ----
    const q = new THREE.Quaternion();
    if (state.pointerLocked) {
        // Yaw (mouse X) — rotate around local Y axis
        if (state.mouseDX !== 0) {
            const yawAxis = new THREE.Vector3(0, 1, 0).applyQuaternion(playerRig.quaternion);
            q.setFromAxisAngle(yawAxis, -state.mouseDX * MOUSE_SENSITIVITY);
            playerRig.quaternion.premultiply(q);
        }
        // Pitch (mouse Y) — rotate around local X axis
        if (state.mouseDY !== 0) {
            const pitchAxis = new THREE.Vector3(1, 0, 0).applyQuaternion(playerRig.quaternion);
            q.setFromAxisAngle(pitchAxis, -state.mouseDY * MOUSE_SENSITIVITY);
            playerRig.quaternion.premultiply(q);
        }
        state.mouseDX = 0;
        state.mouseDY = 0;
    }
    // Roll (Q/E keys)
    if (state.keys['KeyQ']) { q.setFromAxisAngle(new THREE.Vector3(0, 0, 1).applyQuaternion(playerRig.quaternion), ROLL_SPEED * dt); playerRig.quaternion.premultiply(q); }
    if (state.keys['KeyE']) { q.setFromAxisAngle(new THREE.Vector3(0, 0, 1).applyQuaternion(playerRig.quaternion), -ROLL_SPEED * dt); playerRig.quaternion.premultiply(q); }
    playerRig.quaternion.normalize();

    // Player is stationary — no movement, rotation only

    // ---- Fire (left click or Space) ----
    state.fireCooldown -= dt;
    if (state.keys['Space'] || state.mouseDown) fireBullet();

    // ---- Update bullets ----
    for (let i = state.bullets.length - 1; i >= 0; i--) {
        const b = state.bullets[i];
        b.mesh.position.addScaledVector(b.vel, dt);
        b.life -= dt;
        if (b.life <= 0) { scene.remove(b.mesh); state.bullets.splice(i, 1); }
    }

    // ---- Update enemy bullets ----
    let nearMiss = false;
    for (let i = state.enemyBullets.length - 1; i >= 0; i--) {
        const b = state.enemyBullets[i];
        b.mesh.position.addScaledVector(b.vel, dt);
        b.life -= dt;
        if (b.mesh.position.distanceTo(playerRig.position) < 10) nearMiss = true;
        if (b.life <= 0) { scene.remove(b.mesh); state.enemyBullets.splice(i, 1); }
    }
    document.getElementById('hud-warning').style.display = nearMiss ? 'block' : 'none';

    // ---- Update invaders ----
    const time = clock.elapsedTime;
    const advanceSpeed = INVADER_ADVANCE_BASE + state.wave * INVADER_ADVANCE_PER_WAVE;
    for (let i = state.invaders.length - 1; i >= 0; i--) {
        const inv = state.invaders[i];
        inv.phase += dt * 0.5;

        // Advance toward origin along their direction
        inv.basePos.addScaledVector(inv.dir, advanceSpeed * dt);

        // Wobble perpendicular to approach direction
        const wobbleA = Math.sin(time * 0.5 + inv.phase) * 2;
        const wobbleB = Math.sin(time * 0.8 + inv.phase * 1.3) * 1.5;
        // Build a perpendicular offset
        const tangent = new THREE.Vector3(-inv.dir.z, 0, inv.dir.x).normalize();
        const up = new THREE.Vector3().crossVectors(inv.dir, tangent).normalize();
        inv.mesh.position.copy(inv.basePos)
            .addScaledVector(tangent, wobbleA)
            .addScaledVector(up, wobbleB);

        inv.mesh.rotation.y += dt * 0.8;
        inv.mesh.rotation.x += dt * 0.3;

        // Shooting
        inv.shootTimer -= dt;
        if (inv.shootTimer <= 0) {
            const dist = inv.mesh.position.length();
            if (dist < 100) enemyFire(inv);
            inv.shootTimer = Math.max(1, 4 - state.wave * 0.3) + Math.random() * 3;
        }

        // If an invader reaches the player, deal damage
        if (inv.mesh.position.length() < 3) {
            state.lives--;
            state.shakeTimer = 0.5;
            state.shakeIntensity = 2;
            spawnExplosion(inv.mesh.position, invaderMats[inv.type % 3].color.getHex());
            scene.remove(inv.mesh);
            state.invaders.splice(i, 1);
            updateHUD();
            if (state.lives <= 0) gameOver();
        }
    }

    // ---- Collisions ----
    checkCollisions();

    // ---- Explosions ----
    for (let i = state.explosions.length - 1; i >= 0; i--) {
        const p = state.explosions[i];
        p.mesh.position.addScaledVector(p.vel, dt);
        p.vel.multiplyScalar(0.95);
        p.life -= dt;
        p.mesh.material.opacity = Math.max(0, p.life);
        p.mesh.scale.multiplyScalar(0.97);
        if (p.life <= 0) { scene.remove(p.mesh); state.explosions.splice(i, 1); }
    }

    // ---- Camera shake (first person — offsets from origin) ----
    if (state.shakeTimer > 0) {
        state.shakeTimer -= dt;
        const s = state.shakeIntensity * (state.shakeTimer / 0.4);
        camera.position.x = (Math.random() - 0.5) * s;
        camera.position.y = (Math.random() - 0.5) * s;
    } else {
        camera.position.x = 0;
        camera.position.y = 0;
    }

    // ---- Next wave ----
    if (state.invaders.length === 0) {
        state.wave++;
        spawnWave(state.wave);
        announceWave(state.wave);
        state.lives = Math.min(state.lives + 1, MAX_LIVES);
        updateHUD();
    }

    // ---- Compass ----
    drawCompass();

    renderer.render(scene, camera);
}

// ============ INIT ============
function init() {
    createStarfield();
    createGrid();
    buildCockpit();

    // Simulate loading
    const bar = document.getElementById('loader-bar');
    let progress = 0;
    const loadInterval = setInterval(() => {
        progress += 5 + Math.random() * 10;
        if (progress >= 100) {
            progress = 100;
            clearInterval(loadInterval);
            setTimeout(() => {
                document.getElementById('loading-screen').style.display = 'none';
                document.getElementById('start-screen').style.display = 'flex';
                state.phase = 'menu';
            }, 400);
        }
        bar.style.width = progress + '%';
    }, 100);

    update();
}

init();
