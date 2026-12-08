// ==========================================
// SINTETIZADOR DE ÁUDIO PROCEDURAL (Web Audio)
// ==========================================
class SoundFX {
  constructor() {
    this.ctx = null;
  }

  init() {
    if (!this.ctx) {
      this.ctx = new (window.AudioContext || window.webkitAudioContext)();
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
  }

  playTone(freq, type, duration, vol = 0.15, slideTo = null) {
    if (!this.ctx) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, this.ctx.currentTime);
    if (slideTo) {
      osc.frequency.exponentialRampToValueAtTime(slideTo, this.ctx.currentTime + duration);
    }
    gain.gain.setValueAtTime(vol, this.ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + duration);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start();
    osc.stop(this.ctx.currentTime + duration);
  }

  coin() {
    this.playTone(987.77, 'sine', 0.08, 0.12);
    setTimeout(() => this.playTone(1318.51, 'sine', 0.14, 0.12), 55);
  }
  jump() {
    this.playTone(240, 'triangle', 0.18, 0.16, 560);
  }
  roll() {
    this.playTone(320, 'sawtooth', 0.15, 0.1, 110);
  }
  lane() {
    this.playTone(380, 'sine', 0.07, 0.08, 460);
  }
  powerup() {
    this.playTone(440, 'triangle', 0.1, 0.15);
    setTimeout(() => this.playTone(554, 'triangle', 0.1, 0.15), 70);
    setTimeout(() => this.playTone(659, 'triangle', 0.2, 0.15), 140);
  }
  shieldBreak() {
    this.playTone(500, 'sawtooth', 0.35, 0.22, 70);
  }
  crash() {
    this.playTone(160, 'sawtooth', 0.45, 0.25, 45);
  }
}

// ==========================================
// CONFIGURAÇÕES E CONSTANTES DO JOGO
// ==========================================
const LANE_WIDTH = 3.2;
const LANES = [-LANE_WIDTH, 0, LANE_WIDTH];
const GRAVITY = -48;
const JUMP_FORCE = 18.5;
const TRAIN_HEIGHT = 3.2;

class SubwayGame {
  constructor() {
    this.sfx = new SoundFX();
    this.container = document.getElementById('game-container');
    this.bestScore = Number(localStorage.getItem('metroDashBest') || 0);
    document.getElementById('start-best').textContent = Math.floor(this.bestScore);

    this.initThree();
    this.initLights();
    this.initEnvironment();
    this.createPlayer();
    this.bindEvents();

    this.state = 'MENU';
    this.obstacles = [];
    this.coins = [];
    this.powerups = [];
    this.particles = [];
    this.clock = new THREE.Clock();

    this.animate = this.animate.bind(this);
    requestAnimationFrame(this.animate);
  }

  initThree() {
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x7dd3fc);
    this.scene.fog = new THREE.Fog(0x7dd3fc, 45, 135);

    this.camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.1, 160);
    this.camera.position.set(0, 6.2, 10.5);
    this.camera.lookAt(0, 2.2, -12);

    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.container.appendChild(this.renderer.domElement);
  }

  initLights() {
    const ambient = new THREE.AmbientLight(0xffffff, 0.65);
    this.scene.add(ambient);

    const sun = new THREE.DirectionalLight(0xfffbeb, 0.9);
    sun.position.set(18, 35, 22);
    sun.castShadow = true;
    sun.shadow.mapSize.width = 1024;
    sun.shadow.mapSize.height = 1024;
    sun.shadow.camera.near = 5;
    sun.shadow.camera.far = 110;
    const d = 28;
    sun.shadow.camera.left = -d;
    sun.shadow.camera.right = d;
    sun.shadow.camera.top = d;
    sun.shadow.camera.bottom = -d;
    this.scene.add(sun);
  }

  initEnvironment() {
    // Chão de cascalho ferroviário
    const groundGeo = new THREE.PlaneGeometry(34, 260);
    const groundMat = new THREE.MeshLambertMaterial({ color: 0x475569 });
    const ground = new THREE.Mesh(groundGeo, groundMat);
    ground.rotation.x = -Math.PI / 2;
    ground.position.z = -90;
    ground.receiveShadow = true;
    this.scene.add(ground);

    // Muros laterais coloridos
    const wallGeo = new THREE.BoxGeometry(2, 7, 260);
    const leftWallMat = new THREE.MeshLambertMaterial({ color: 0xe11d48 });
    const rightWallMat = new THREE.MeshLambertMaterial({ color: 0x0284c7 });

    const leftWall = new THREE.Mesh(wallGeo, leftWallMat);
    leftWall.position.set(-8.2, 3.5, -90);
    this.scene.add(leftWall);

    const rightWall = new THREE.Mesh(wallGeo, rightWallMat);
    rightWall.position.set(8.2, 3.5, -90);
    this.scene.add(rightWall);

    // Trilhos metálicos das 3 pistas
    const railGeo = new THREE.BoxGeometry(0.14, 0.15, 260);
    const railMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.7, roughness: 0.3 });
    LANES.forEach((laneX) => {
      [-0.75, 0.75].forEach((offset) => {
        const rail = new THREE.Mesh(railGeo, railMat);
        rail.position.set(laneX + offset, 0.08, -90);
        this.scene.add(rail);
      });
    });

    // Dormentes de madeira animados
    this.sleepers = [];
    const sleeperGeo = new THREE.BoxGeometry(2.3, 0.1, 0.45);
    const sleeperMat = new THREE.MeshLambertMaterial({ color: 0x78350f });
    for (let z = 15; z > -150; z -= 2.5) {
      const row = new THREE.Group();
      LANES.forEach((laneX) => {
        const s = new THREE.Mesh(sleeperGeo, sleeperMat);
        s.position.set(laneX, 0.04, 0);
        row.add(s);
      });
      row.position.z = z;
      this.scene.add(row);
      this.sleepers.push(row);
    }
  }

  createPlayer() {
    this.player = new THREE.Group();

    // Corpo (Jaqueta azul estilizada)
    const bodyGeo = new THREE.BoxGeometry(0.95, 1.15, 0.6);
    const bodyMat = new THREE.MeshLambertMaterial({ color: 0x2563eb });
    this.playerBody = new THREE.Mesh(bodyGeo, bodyMat);
    this.playerBody.position.y = 1.15;
    this.playerBody.castShadow = true;
    this.player.add(this.playerBody);

    // Cabeça + Boné vermelho
    const headGeo = new THREE.BoxGeometry(0.75, 0.75, 0.75);
    const headMat = new THREE.MeshLambertMaterial({ color: 0xfed7aa });
    const head = new THREE.Mesh(headGeo, headMat);
    head.position.y = 2.15;
    head.castShadow = true;
    this.player.add(head);

    const capGeo = new THREE.BoxGeometry(0.8, 0.25, 0.9);
    const capMat = new THREE.MeshLambertMaterial({ color: 0xef4444 });
    const cap = new THREE.Mesh(capGeo, capMat);
    cap.position.set(0, 2.5, -0.08);
    this.player.add(cap);

    // Pernas
    const legGeo = new THREE.BoxGeometry(0.35, 0.65, 0.4);
    const legMat = new THREE.MeshLambertMaterial({ color: 0x1e293b });
    this.leftLeg = new THREE.Mesh(legGeo, legMat);
    this.leftLeg.position.set(-0.26, 0.35, 0);
    this.rightLeg = new THREE.Mesh(legGeo, legMat);
    this.rightLeg.position.set(0.26, 0.35, 0);
    this.player.add(this.leftLeg, this.rightLeg);

    // Hoverboard visual (invisível até ativar)
    const boardGeo = new THREE.BoxGeometry(1.35, 0.16, 2.3);
    const boardMat = new THREE.MeshStandardMaterial({
      color: 0x06b6d4,
      emissive: 0x0891b2,
      emissiveIntensity: 0.5,
    });
    this.hoverboardMesh = new THREE.Mesh(boardGeo, boardMat);
    this.hoverboardMesh.position.y = 0.12;
    this.hoverboardMesh.visible = false;
    this.player.add(this.hoverboardMesh);

    this.scene.add(this.player);
  }

  resetGame() {
    this.sfx.init();

    // Limpa entidades antigas
    [...this.obstacles, ...this.coins, ...this.powerups, ...this.particles].forEach((obj) => {
      this.scene.remove(obj.mesh);
    });
    this.obstacles = [];
    this.coins = [];
    this.powerups = [];
    this.particles = [];

    // Estado do jogador
    this.currentLane = 1; // 0 = esq, 1 = centro, 2 = dir
    this.player.position.set(0, 0, 0);
    this.player.rotation.set(0, 0, 0);
    this.player.scale.set(1, 1, 1);

    this.vy = 0;
    this.groundY = 0;
    this.isGrounded = true;
    this.isRolling = false;
    this.rollTimer = 0;

    // Métricas e Power-ups
    this.speed = 26;
    this.score = 0;
    this.coinCount = 0;
    this.spawnZ = -35;

    this.magnetTimer = 0;
    this.doubleScoreTimer = 0;
    this.boardTimer = 0;
    this.boardCooldown = 0;
    this.hoverboardMesh.visible = false;

    this.shakeTime = 0;
    this.runCycle = 0;

    // Popula pista inicial
    for (let i = 0; i < 6; i++) {
      this.spawnWave();
    }

    document.getElementById('start-screen').classList.add('hidden');
    document.getElementById('gameover-screen').classList.add('hidden');
    document.getElementById('hud').classList.remove('hidden');
    document.getElementById('board-hint').classList.remove('hidden');

    this.state = 'PLAYING';
  }

  // ==========================================
  // GERADOR PROCEDURAL DE ONDAS (TRENS/MOEDAS)
  // ==========================================
  spawnWave() {
    const zBase = this.spawnZ;
    const laneIndices = [0, 1, 2];
    // Embaralha pistas
    laneIndices.sort(() => Math.random() - 0.5);

    // Garante pelo menos 1 pista livre ou transponível
    const freeLane = laneIndices[0];
    const busyLanes = [laneIndices[1], laneIndices[2]];

    busyLanes.forEach((laneIdx, i) => {
      if (i === 1 && Math.random() < 0.35) return; // Deixa algumas ondas mais abertas

      const rollType = Math.random();
      if (rollType < 0.55) {
        // Trem (com chance de ter rampa na frente)
        const hasRamp = i === 0 && Math.random() < 0.4;
        const moving = !hasRamp && this.score > 400 && Math.random() < 0.35;
        this.createTrain(laneIdx, zBase, hasRamp, moving);
        if (hasRamp) {
          this.spawnCoinLine(laneIdx, zBase + 3, 5, TRAIN_HEIGHT + 0.8);
        }
      } else if (rollType < 0.78) {
        // Barreira baixa (Pular)
        this.createBarrier(laneIdx, zBase, 'LOW');
        this.spawnCoinArc(laneIdx, zBase);
      } else {
        // Barreira alta (Rolar por baixo)
        this.createBarrier(laneIdx, zBase, 'HIGH');
        this.spawnCoinLine(laneIdx, zBase + 2, 3, 0.7);
      }
    });

    // Moedas na pista livre
    if (Math.random() < 0.8) {
      this.spawnCoinLine(freeLane, zBase + 2, 5, 0.9);
    }

    // Chance de Power-up
    if (Math.random() < 0.16) {
      const puType = Math.random() < 0.5 ? 'MAGNET' : 'DOUBLE';
      this.createPowerup(freeLane, zBase - 6, puType);
    }

    this.spawnZ -= 24 + Math.random() * 6;
  }

  createTrain(laneIdx, z, hasRamp, isMoving) {
    const length = 14;
    const group = new THREE.Group();
    const colors = [0xef4444, 0xf59e0b, 0x10b981, 0x6366f1];
    const bodyColor = colors[Math.floor(Math.random() * colors.length)];

    // Vagão principal
    const wagonGeo = new THREE.BoxGeometry(2.35, TRAIN_HEIGHT, length);
    const wagonMat = new THREE.MeshLambertMaterial({ color: bodyColor });
    const wagon = new THREE.Mesh(wagonGeo, wagonMat);
    wagon.position.y = TRAIN_HEIGHT / 2;
    wagon.castShadow = true;
    wagon.receiveShadow = true;
    group.add(wagon);

    // Teto claro
    const roofGeo = new THREE.BoxGeometry(2.15, 0.2, length - 0.2);
    const roofMat = new THREE.MeshLambertMaterial({ color: 0xf8fafc });
    const roof = new THREE.Mesh(roofGeo, roofMat);
    roof.position.y = TRAIN_HEIGHT + 0.05;
    group.add(roof);

    // Para-brisa frontal
    const glassGeo = new THREE.BoxGeometry(1.9, 1.1, 0.1);
    const glassMat = new THREE.MeshLambertMaterial({ color: 0x0f172a });
    const glass = new THREE.Mesh(glassGeo, glassMat);
    glass.position.set(0, 2.2, length / 2 + 0.02);
    group.add(glass);

    // Faróis
    const lightGeo = new THREE.BoxGeometry(0.35, 0.25, 0.1);
    const lightMat = new THREE.MeshBasicMaterial({ color: 0xfef08a });
    const l1 = new THREE.Mesh(lightGeo, lightMat);
    l1.position.set(-0.65, 0.9, length / 2 + 0.02);
    const l2 = l1.clone();
    l2.position.x = 0.65;
    group.add(l1, l2);

    // Rampa frontal opcional
    const rampLength = 4.5;
    if (hasRamp) {
      const rampGeo = new THREE.BoxGeometry(2.2, 0.3, rampLength);
      const rampMat = new THREE.MeshLambertMaterial({ color: 0xfacc15 });
      const ramp = new THREE.Mesh(rampGeo, rampMat);
      ramp.rotation.x = Math.atan2(TRAIN_HEIGHT, rampLength);
      ramp.position.set(0, TRAIN_HEIGHT / 2 - 0.1, length / 2 + rampLength / 2 - 0.2);
      group.add(ramp);
    }

    group.position.set(LANES[laneIdx], 0, z);
    this.scene.add(group);

    this.obstacles.push({
      type: 'TRAIN',
      lane: laneIdx,
      mesh: group,
      length,
      hasRamp,
      rampLength,
      speedOffset: isMoving ? 11 : 0,
    });
  }

  createBarrier(laneIdx, z, kind) {
    const group = new THREE.Group();
    const postMat = new THREE.MeshLambertMaterial({ color: 0xe2e8f0 });
    const stripeMat = new THREE.MeshLambertMaterial({ color: 0xf97316 });

    if (kind === 'LOW') {
      // Barreira baixa (pular por cima)
      const bar = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.85, 0.35), stripeMat);
      bar.position.y = 0.65;
      bar.castShadow = true;
      group.add(bar);
    } else {
      // Barreira alta (rolar por baixo)
      const p1 = new THREE.Mesh(new THREE.BoxGeometry(0.25, 2.9, 0.35), postMat);
      p1.position.set(-1.05, 1.45, 0);
      const p2 = p1.clone();
      p2.position.x = 1.05;
      const topBar = new THREE.Mesh(new THREE.BoxGeometry(2.4, 1.15, 0.4), stripeMat);
      topBar.position.y = 2.35;
      topBar.castShadow = true;
      group.add(p1, p2, topBar);
    }

    group.position.set(LANES[laneIdx], 0, z);
    this.scene.add(group);

    this.obstacles.push({
      type: kind,
      lane: laneIdx,
      mesh: group,
      length: 0.6,
    });
  }

  spawnCoinLine(laneIdx, startZ, count, y) {
    for (let i = 0; i < count; i++) {
      this.createCoin(LANES[laneIdx], y, startZ - i * 2.3);
    }
  }

  spawnCoinArc(laneIdx, centerZ) {
    const offsets = [
      { dz: 3.2, dy: 0.9 },
      { dz: 1.6, dy: 2.0 },
      { dz: 0, dy: 2.5 },
      { dz: -1.6, dy: 2.0 },
      { dz: -3.2, dy: 0.9 },
    ];
    offsets.forEach((o) => this.createCoin(LANES[laneIdx], o.dy, centerZ + o.dz));
  }

  createCoin(x, y, z) {
    const geo = new THREE.CylinderGeometry(0.45, 0.45, 0.16, 14);
    const mat = new THREE.MeshStandardMaterial({
      color: 0xfacc15,
      emissive: 0xca8a04,
      emissiveIntensity: 0.35,
      metalness: 0.6,
      roughness: 0.2,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.rotation.x = Math.PI / 2;
    mesh.position.set(x, y, z);
    this.scene.add(mesh);
    this.coins.push({ mesh });
  }

  createPowerup(laneIdx, z, puType) {
    const color = puType === 'MAGNET' ? 0xec4899 : 0x38bdf8;
    const geo = new THREE.OctahedronGeometry(0.65, 0);
    const mat = new THREE.MeshStandardMaterial({
      color,
      emissive: color,
      emissiveIntensity: 0.45,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(LANES[laneIdx], 1.2, z);
    this.scene.add(mesh);
    this.powerups.push({ mesh, puType });
  }

  spawnExplosion(pos, color) {
    const geo = new THREE.BoxGeometry(0.35, 0.35, 0.35);
    const mat = new THREE.MeshBasicMaterial({ color });
    for (let i = 0; i < 18; i++) {
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.copy(pos);
      mesh.position.y += 1;
      this.scene.add(mesh);
      this.particles.push({
        mesh,
        vel: new THREE.Vector3(
          (Math.random() - 0.5) * 14,
          Math.random() * 12 + 3,
          (Math.random() - 0.5) * 14
        ),
        life: 0.6,
      });
    }
  }

  // ==========================================
  // CONTROLES (TECLADO + SWIPE MOBILE)
  // ==========================================
  bindEvents() {
    document.getElementById('btn-start').addEventListener('click', () => this.resetGame());
    document.getElementById('btn-restart').addEventListener('click', () => this.resetGame());

    window.addEventListener('keydown', (e) => {
      if (this.state !== 'PLAYING') {
        if (e.code === 'Space' || e.code === 'Enter') this.resetGame();
        return;
      }
      switch (e.code) {
        case 'ArrowLeft':
        case 'KeyA':
          this.moveLane(-1);
          break;
        case 'ArrowRight':
        case 'KeyD':
          this.moveLane(1);
          break;
        case 'ArrowUp':
        case 'KeyW':
          this.jump();
          break;
        case 'ArrowDown':
        case 'KeyS':
          this.roll();
          break;
        case 'Space':
          this.activateHoverboard();
          break;
      }
    });

    // Touch / Swipe + Duplo Toque
    let touchStartX = 0;
    let touchStartY = 0;
    let lastTap = 0;

    window.addEventListener('touchstart', (e) => {
      if (this.state !== 'PLAYING') return;
      const t = e.touches[0];
      touchStartX = t.clientX;
      touchStartY = t.clientY;

      const now = Date.now();
      if (now - lastTap < 280) {
        this.activateHoverboard();
      }
      lastTap = now;
    }, { passive: true });

    window.addEventListener('touchend', (e) => {
      if (this.state !== 'PLAYING') return;
      const t = e.changedTouches[0];
      const dx = t.clientX - touchStartX;
      const dy = t.clientY - touchStartY;
      if (Math.max(Math.abs(dx), Math.abs(dy)) < 25) return;

      if (Math.abs(dx) > Math.abs(dy)) {
        this.moveLane(dx > 0 ? 1 : -1);
      } else {
        dy < 0 ? this.jump() : this.roll();
      }
    }, { passive: true });

    window.addEventListener('resize', () => {
      this.camera.aspect = window.innerWidth / window.innerHeight;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(window.innerWidth, window.innerHeight);
    });
  }

  moveLane(dir) {
    const next = Math.max(0, Math.min(2, this.currentLane + dir));
    if (next !== this.currentLane) {
      this.currentLane = next;
      this.sfx.lane();
    }
  }

  jump() {
    if (this.isGrounded) {
      this.vy = JUMP_FORCE;
      this.isGrounded = false;
      this.endRoll();
      this.sfx.jump();
    }
  }

  roll() {
    if (!this.isGrounded) {
      // Jump-cancel (aterrissagem rápida)
      this.vy = -38;
    }
    this.isRolling = true;
    this.rollTimer = 0.65;
    this.player.scale.y = 0.48;
    this.sfx.roll();
  }

  endRoll() {
    this.isRolling = false;
    this.rollTimer = 0;
    this.player.scale.y = 1;
  }

  activateHoverboard() {
    if (this.boardTimer <= 0 && this.boardCooldown <= 0) {
      this.boardTimer = 15;
      this.hoverboardMesh.visible = true;
      this.sfx.powerup();
      this.spawnExplosion(this.player.position, 0x06b6d4);
    }
  }

  // ==========================================
  // LOOP PRINCIPAL E FÍSICA
  // ==========================================
  animate() {
    requestAnimationFrame(this.animate);
    const dt = Math.min(this.clock.getDelta(), 0.05);

    if (this.state === 'PLAYING') {
      this.updateGame(dt);
    }

    this.updateParticles(dt);
    this.renderer.render(this.scene, this.camera);
  }

  updateGame(dt) {
    // Aceleração progressiva
    this.speed = Math.min(54, this.speed + dt * 0.42);
    const mult = this.doubleScoreTimer > 0 ? 2 : 1;
    this.score += this.speed * dt * 2.5 * mult;

    // Timers de Power-ups
    if (this.magnetTimer > 0) this.magnetTimer -= dt;
    if (this.doubleScoreTimer > 0) this.doubleScoreTimer -= dt;
    if (this.boardCooldown > 0) this.boardCooldown -= dt;
    if (this.boardTimer > 0) {
      this.boardTimer -= dt;
      if (this.boardTimer <= 0) {
        this.hoverboardMesh.visible = false;
        this.boardCooldown = 5;
      }
    }

    // Rolamento
    if (this.isRolling) {
      this.rollTimer -= dt;
      if (this.rollTimer <= 0) this.endRoll();
    }

    // Movimento lateral suave + inclinação (game feel)
    const targetX = LANES[this.currentLane];
    const diffX = targetX - this.player.position.x;
    this.player.position.x += diffX * Math.min(1, dt * 16);
    this.player.rotation.z = -diffX * 0.14;

    // Animação de corrida
    if (this.isGrounded && !this.isRolling && this.boardTimer <= 0) {
      this.runCycle += dt * (this.speed * 0.65);
      this.leftLeg.rotation.x = Math.sin(this.runCycle) * 0.85;
      this.rightLeg.rotation.x = -Math.sin(this.runCycle) * 0.85;
      this.playerBody.position.y = 1.15 + Math.abs(Math.cos(this.runCycle)) * 0.12;
    } else {
      this.leftLeg.rotation.x = 0;
      this.rightLeg.rotation.x = 0;
    }

    // Move dormentes dos trilhos
    this.sleepers.forEach((row) => {
      row.position.z += this.speed * dt;
      if (row.position.z > 15) row.position.z -= 165;
    });

    // Atualiza obstáculos e verifica altura do chão (teto dos trens / rampas)
    let supportY = 0;
    this.spawnZ += this.speed * dt;
    while (this.spawnZ > -140) {
      this.spawnWave();
    }

    for (let i = this.obstacles.length - 1; i >= 0; i--) {
      const obs = this.obstacles[i];
      const totalSpeed = this.speed + (obs.speedOffset || 0);
      obs.mesh.position.z += totalSpeed * dt;

      const sameLane = Math.abs(this.player.position.x - LANES[obs.lane]) < 1.15;

      if (obs.type === 'TRAIN' && sameLane) {
        const halfLen = obs.length / 2;
        const frontZ = obs.mesh.position.z + halfLen;
        const backZ = obs.mesh.position.z - halfLen;

        // Verifica subida pela rampa
        if (obs.hasRamp) {
          const rampFrontZ = frontZ + obs.rampLength;
          if (this.player.position.z <= rampFrontZ && this.player.position.z >= frontZ) {
            const progress = (rampFrontZ - this.player.position.z) / obs.rampLength;
            supportY = Math.max(supportY, progress * TRAIN_HEIGHT);
          }
        }

        // Verifica se está sobre o teto do trem
        if (this.player.position.z <= frontZ + 0.4 && this.player.position.z >= backZ - 0.4) {
          if (this.player.position.y >= TRAIN_HEIGHT - 0.65) {
            supportY = Math.max(supportY, TRAIN_HEIGHT);
          } else {
            // Colisão frontal/lateral com o trem
            if (this.handleCrash(obs)) return;
          }
        }
      } else if ((obs.type === 'LOW' || obs.type === 'HIGH') && sameLane) {
        if (Math.abs(obs.mesh.position.z) < 0.75) {
          const clearedLow = obs.type === 'LOW' && this.player.position.y > 0.95;
          const clearedHigh = obs.type === 'HIGH' && this.isRolling;
          if (!clearedLow && !clearedHigh) {
            if (this.handleCrash(obs)) return;
          }
        }
      }

      if (obs.mesh.position.z > 25) {
        this.scene.remove(obs.mesh);
        this.obstacles.splice(i, 1);
      }
    }

    // Gravidade e pouso
    this.groundY = supportY;
    this.vy += GRAVITY * dt;
    this.player.position.y += this.vy * dt;

    if (this.player.position.y <= this.groundY) {
      this.player.position.y = this.groundY;
      this.vy = 0;
      this.isGrounded = true;
    } else {
      this.isGrounded = false;
    }

    // Moedas
    for (let i = this.coins.length - 1; i >= 0; i--) {
      const c = this.coins[i];
      c.mesh.position.z += this.speed * dt;
      c.mesh.rotation.z += dt * 4;

      // Efeito do ímã
      if (this.magnetTimer > 0 && c.mesh.position.z > -22 && c.mesh.position.z < 4) {
        const target = this.player.position.clone().add(new THREE.Vector3(0, 1.2, 0));
        c.mesh.position.lerp(target, dt * 12);
      }

      const dist = c.mesh.position.distanceTo(
        new THREE.Vector3(this.player.position.x, this.player.position.y + 1, 0)
      );
      if (dist < 1.35) {
        this.coinCount++;
        this.score += 15 * mult;
        this.sfx.coin();
        this.scene.remove(c.mesh);
        this.coins.splice(i, 1);
        continue;
      }

      if (c.mesh.position.z > 15) {
        this.scene.remove(c.mesh);
        this.coins.splice(i, 1);
      }
    }

    // Power-ups coletáveis
    for (let i = this.powerups.length - 1; i >= 0; i--) {
      const p = this.powerups[i];
      p.mesh.position.z += this.speed * dt;
      p.mesh.rotation.y += dt * 3;

      const dist = p.mesh.position.distanceTo(
        new THREE.Vector3(this.player.position.x, this.player.position.y + 1.2, 0)
      );
      if (dist < 1.5) {
        this.sfx.powerup();
        if (p.puType === 'MAGNET') this.magnetTimer = 12;
        if (p.puType === 'DOUBLE') this.doubleScoreTimer = 12;
        this.spawnExplosion(p.mesh.position, p.puType === 'MAGNET' ? 0xec4899 : 0x38bdf8);
        this.scene.remove(p.mesh);
        this.powerups.splice(i, 1);
        continue;
      }

      if (p.mesh.position.z > 15) {
        this.scene.remove(p.mesh);
        this.powerups.splice(i, 1);
      }
    }

    // Câmera suave + Screen Shake
    const camTargetX = this.player.position.x * 0.45;
    const camTargetY = 6.2 + this.player.position.y * 0.55;
    this.camera.position.x += (camTargetX - this.camera.position.x) * dt * 8;
    this.camera.position.y += (camTargetY - this.camera.position.y) * dt * 6;

    if (this.shakeTime > 0) {
      this.shakeTime -= dt;
      this.camera.position.x += (Math.random() - 0.5) * 0.5;
      this.camera.position.y += (Math.random() - 0.5) * 0.5;
    }

    this.updateHUD(mult);
  }

  handleCrash(hitObs) {
    // Se tiver Hoverboard ativo, consome o escudo e destrói obstáculos próximos!
    if (this.boardTimer > 0) {
      this.boardTimer = 0;
      this.boardCooldown = 5;
      this.hoverboardMesh.visible = false;
      this.shakeTime = 0.35;
      this.sfx.shieldBreak();
      this.spawnExplosion(this.player.position, 0x06b6d4);

      for (let i = this.obstacles.length - 1; i >= 0; i--) {
        if (Math.abs(this.obstacles[i].mesh.position.z) < 28) {
          this.scene.remove(this.obstacles[i].mesh);
          this.obstacles.splice(i, 1);
        }
      }
      return false;
    }

    // Game Over
    this.state = 'GAMEOVER';
    this.shakeTime = 0.45;
    this.sfx.crash();
    this.spawnExplosion(this.player.position, 0xef4444);

    const finalScore = Math.floor(this.score);
    if (finalScore > this.bestScore) {
      this.bestScore = finalScore;
      localStorage.setItem('metroDashBest', this.bestScore);
    }

    document.getElementById('hud').classList.add('hidden');
    document.getElementById('board-hint').classList.add('hidden');
    document.getElementById('final-score').textContent = finalScore;
    document.getElementById('final-coins').textContent = this.coinCount;
    document.getElementById('final-best').textContent = Math.floor(this.bestScore);
    document.getElementById('gameover-screen').classList.remove('hidden');
    return true;
  }

  updateParticles(dt) {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const pt = this.particles[i];
      pt.life -= dt;
      pt.vel.y -= 25 * dt;
      pt.mesh.position.addScaledVector(pt.vel, dt);
      pt.mesh.scale.setScalar(Math.max(0.01, pt.life));
      if (pt.life <= 0) {
        this.scene.remove(pt.mesh);
        this.particles.splice(i, 1);
      }
    }
  }

  updateHUD(mult) {
    document.getElementById('score-val').textContent = String(Math.floor(this.score)).padStart(6, '0');
    document.getElementById('coins-val').textContent = this.coinCount;
    document.getElementById('multiplier-box').textContent = `${mult}x`;

    const bars = document.getElementById('powerup-bars');
    bars.innerHTML = '';
    if (this.boardTimer > 0) {
      bars.innerHTML += `<div class="pu-pill" style="border-color:#06b6d4">🛹 Prancha: ${this.boardTimer.toFixed(1)}s</div>`;
    }
    if (this.magnetTimer > 0) {
      bars.innerHTML += `<div class="pu-pill" style="border-color:#ec4899">🧲 Ímã: ${this.magnetTimer.toFixed(1)}s</div>`;
    }
    if (this.doubleScoreTimer > 0) {
      bars.innerHTML += `<div class="pu-pill" style="border-color:#38bdf8">⭐ 2x Pontos: ${this.doubleScoreTimer.toFixed(1)}s</div>`;
    }

    const hint = document.getElementById('board-hint');
    if (this.boardTimer > 0) {
      hint.textContent = 'PRANCHA ATIVA (PROTEGIDO CONTRA BATIDAS)';
      hint.style.background = 'rgba(6, 182, 212, 0.9)';
    } else if (this.boardCooldown > 0) {
      hint.textContent = `RECARREGANDO PRANCHA (${Math.ceil(this.boardCooldown)}s)`;
      hint.style.background = 'rgba(100, 116, 139, 0.85)';
    } else {
      hint.textContent = '[ESPAÇO / 2x TOQUE] PRANCHA PRONTA';
      hint.style.background = 'rgba(14, 165, 233, 0.85)';
    }
  }
}

window.addEventListener('DOMContentLoaded', () => {
  new SubwayGame();
});