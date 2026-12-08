'use strict';

const canvas = document.querySelector('#robot');
const ctx = canvas.getContext('2d');
const stage = document.querySelector('.stage');
const keyLabel = document.querySelector('#active-key');
const moveLabel = document.querySelector('#active-move');
const soundButton = document.querySelector('#sound');
const buttons = new Map([...document.querySelectorAll('[data-code]')].map(button => [button.dataset.code, button]));
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const tau = Math.PI * 2;
const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
const direction = (angle, length, depth = 0) => [Math.sin(angle) * length, Math.cos(angle) * length, depth];
const plus = (a, b) => a.map((value, index) => value + b[index]);

const moves = {
  KeyQ:       { duration: 850, pitch: 330 },
  KeyW:       { duration: 570, pitch: 196 },
  KeyE:       { duration: 950, pitch: 440 },
  KeyR:       { duration: 780, pitch: 262 },
  ArrowLeft:  { duration: 430, pitch: 175 },
  ArrowUp:    { duration: 430, pitch: 294 },
  ArrowDown:  { duration: 430, pitch: 220 },
  ArrowRight: { duration: 430, pitch: 247 },
  Space:      { duration: 880, pitch: 392 }
};

const activeMoves = new Map();
const heldKeys = new Set();
const heldPointers = new Map();
const steps = {
  ArrowLeft: [-62, 0], ArrowRight: [62, 0],
  ArrowUp: [0, 70], ArrowDown: [0, -70]
};

let width, height, scale, sound, audio;
const position = { x: 0, z: 0, targetX: 0, targetZ: 0, pendingX: 0, pendingZ: 0 };
let lastFrame = performance.now();

function resize() {
  const bounds = canvas.getBoundingClientRect();
  const ratio = Math.min(devicePixelRatio || 1, 2);
  width = bounds.width;
  height = bounds.height;
  scale = Math.min(height / 475, width / 480);
  canvas.width = Math.round(width * ratio);
  canvas.height = Math.round(height * ratio);
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
}
new ResizeObserver(resize).observe(canvas);
resize();

function playNote(pitch) {
  if (!sound || !audio || audio.state !== 'running') return;
  const time = audio.currentTime;
  const wave = audio.createOscillator();
  const volume = audio.createGain();
  wave.type = 'triangle';
  wave.frequency.setValueAtTime(pitch, time);
  wave.frequency.exponentialRampToValueAtTime(pitch / 1.6, time + .19);
  volume.gain.setValueAtTime(.001, time);
  volume.gain.exponentialRampToValueAtTime(.17, time + .012);
  volume.gain.exponentialRampToValueAtTime(.001, time + .22);
  wave.connect(volume).connect(audio.destination);
  wave.start();
  wave.stop(time + .23);
}

soundButton.addEventListener('click', async () => {
  if (!sound) {
    const Audio = window.AudioContext || window.webkitAudioContext;
    if (!Audio) return;
    audio ??= new Audio();
    try { await audio.resume(); } catch { return; }
  }
  sound = !sound;
  soundButton.setAttribute('aria-pressed', String(sound));
  soundButton.querySelector('strong').textContent = sound ? 'ON' : 'OFF';
  playNote(330);
});

function updateControls() {
  const playing = [...activeMoves.keys()].map(code => buttons.get(code));
  keyLabel.textContent = playing.map(button => button.querySelector('kbd').textContent).join(' + ') || '—';
  moveLabel.textContent = playing.map(button => button.querySelector('span').textContent).join(' · ') || '대기 중';
  stage.toggleAttribute('data-dancing', playing.length > 0);
}

function playCycle(code, time) {
  const isNew = !activeMoves.has(code);
  activeMoves.set(code, time);
  if (isNew) {
    buttons.get(code).classList.add('playing');
    updateControls();
  }
  const step = steps[code];
  if (step) {
    position.pendingX += step[0];
    position.pendingZ += step[1];
  }
  playNote(moves[code].pitch);
}

function isHeld(code) {
  return heldKeys.has(code) || [...heldPointers.values()].includes(code);
}

for (const [code, button] of buttons) {
  button.addEventListener('pointerdown', event => {
    if (event.button !== 0) return;
    const alreadyHeld = isHeld(code);
    heldPointers.set(event.pointerId, code);
    button.setPointerCapture(event.pointerId);
    if (!alreadyHeld) playCycle(code, performance.now());
  });
  for (const eventName of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    button.addEventListener(eventName, event => heldPointers.delete(event.pointerId));
  }
  button.addEventListener('contextmenu', event => event.preventDefault());
  button.addEventListener('click', event => {
    if (event.detail === 0 && !event.pointerType) playCycle(code, performance.now());
  });
}

addEventListener('keydown', event => {
  const { code } = event;
  if (event.metaKey || event.ctrlKey || event.altKey || !moves[code]) return;
  if (code === 'Space' && event.target === soundButton && !heldKeys.has(code)) return;
  event.preventDefault();
  if (event.repeat || heldKeys.has(code)) return;
  const alreadyHeld = isHeld(code);
  heldKeys.add(code);
  if (!alreadyHeld) playCycle(code, performance.now());
});

addEventListener('keyup', event => heldKeys.delete(event.code));

function releaseInputs() {
  heldKeys.clear();
  heldPointers.clear();
}
addEventListener('blur', releaseInputs);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) releaseInputs();
});

function updateMoves(time) {
  let changed = false;
  for (const [code, start] of activeMoves) {
    if (time - start < moves[code].duration) continue;
    if (isHeld(code)) {
      playCycle(code, time);
    } else {
      activeMoves.delete(code);
      buttons.get(code).classList.remove('playing');
      changed = true;
    }
  }
  if (changed) updateControls();
}

function bend(limbs, firstLeft, secondLeft, firstRight, secondRight) {
  limbs[0][0] += firstLeft;
  limbs[0][1] += secondLeft;
  limbs[1][0] += firstRight;
  limbs[1][1] += secondRight;
}

function addMove(pose, code, p) {
  const beat = Math.sin(p * Math.PI);
  const wave = Math.sin(p * tau);
  switch (code) {
    case 'KeyQ':
      pose.lean += wave * .2;
      bend(pose.arms, -beat * 1.42, wave * .83, beat * 1.56, -Math.cos(p * tau) * beat);
      pose.head -= .28 * wave;
      break;
    case 'KeyW': {
      const hit = Math.abs(Math.sin(p * Math.PI * 3)) * beat;
      pose.drop += hit * 17;
      bend(pose.arms, -hit * .95, -hit * 1.65, hit * .95, hit * 1.65);
      bend(pose.legs, -hit * .25, hit * .22, hit * .25, -hit * .22);
      pose.head += hit * .14;
      break;
    }
    case 'KeyE':
      pose.yaw += tau * (p * p * (3 - 2 * p));
      bend(pose.arms, -beat * .43, beat * .48, beat * .43, -beat * .48);
      pose.jump += 13 * beat;
      break;
    case 'KeyR':
      pose.lean -= .26 * beat;
      pose.head -= .37 * beat;
      bend(pose.arms, -1.94 * beat, -.2 * beat, 1.12 * beat, 2.65 * beat);
      break;
    case 'Space':
      pose.jump += 79 * beat ** 1.5;
      bend(pose.arms, -beat * 2.43, -.3 * beat, beat * 2.43, .3 * beat);
      bend(pose.legs, -beat * .42, beat * .84, beat * .42, -beat * .84);
      break;
    default: {
      const [x, z] = steps[code];
      const side = Math.sign(x);
      const forward = Math.sign(z);
      pose.lean -= .14 * side * beat;
      pose.yaw += side * .43 * beat;
      pose.jump += 7 * beat;
      pose.reach += forward * wave;
      bend(pose.arms, -.33 * beat, .32 * wave, .33 * beat, -.32 * wave);
      bend(pose.legs, side * beat * .45, side * beat * .21, side * beat * .45, side * beat * .21);
    }
  }
}

function poseAt(time) {
  const resting = reducedMotion.matches ? 0 : Math.sin(time / 410);
  const pose = {
    lean: resting * .023, yaw: -.11 + resting * .045, jump: 0,
    drop: resting * 2, reach: 0, head: resting * .04,
    arms: [[-.24,-.08],[.26,.13]], legs: [[-.13,.08],[.14,-.08]]
  };

  for (const [code, start] of activeMoves) {
    addMove(pose, code, clamp((time - start) / moves[code].duration, 0, 1));
  }
  pose.jump = Math.min(pose.jump, 88);
  for (const [index, arm] of pose.arms.entries()) {
    const side = index === 0 ? -1 : 1;
    arm[0] = side * clamp(side * arm[0], -.35, 2.9);
    arm[1] = clamp(arm[1], -2.7, 2.7);
  }
  if (reducedMotion.matches) {
    pose.yaw = clamp(Math.atan2(Math.sin(pose.yaw), Math.cos(pose.yaw)), -.7, .7);
    pose.jump *= .24;
  }
  return pose;
}

function polygon(points, fill, stroke, lineWidth = 1) {
  ctx.beginPath();
  ctx.moveTo(...points[0].slice(0, 2));
  for (const [x,y] of points.slice(1)) ctx.lineTo(x,y);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) {
    ctx.lineWidth = lineWidth;
    ctx.strokeStyle = stroke;
    ctx.stroke();
  }
}

function ellipse(x, y, rx, ry, fill) {
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, 0, tau);
  ctx.fillStyle = fill;
  ctx.fill();
}

const materials = {
  white: [[0,'#6a6687'],[.25,'#bdbdce'],[.49,'#fbf8f7'],[.69,'#dfdcec'],[1,'#646078']],
  black: [[0,'#171224'],[.31,'#50475f'],[.52,'#263141'],[.74,'#10121d'],[1,'#080910']],
  glass: [[0,'#2a3450'],[.37,'#161b2b'],[.68,'#080d16'],[1,'#05070d']]
};

function metal(x1,y1,x2,y2,material) {
  const gradient = ctx.createLinearGradient(x1,y1,x2,y2);
  for (const [stop, color] of materials[material]) gradient.addColorStop(stop,color);
  return gradient;
}

function ball(point, radius, material = 'black') {
  const [x,y] = point;
  ellipse(x,y,radius,radius,metal(x-radius,y-radius,x+radius,y+radius,material));
}

function shell(a,b,r1,r2,material = 'white') {
  const [x1,y1] = a;
  const [x2,y2] = b;
  const length = Math.max(.01,Math.hypot(x2-x1,y2-y1));
  ctx.save();
  ctx.translate(x1,y1);
  ctx.rotate(Math.atan2(y2-y1,x2-x1) - Math.PI / 2);
  ctx.beginPath();
  ctx.moveTo(-r1*.52, -r1*.37);
  ctx.bezierCurveTo(-r1,-r1*.32,-r1,length*.17,-r1*.93,length*.32);
  ctx.lineTo(-r2,length*.88);
  ctx.quadraticCurveTo(-r2,length+r2*.18,-r2*.58,length+r2*.23);
  ctx.quadraticCurveTo(0,length+r2*.38,r2*.58,length+r2*.23);
  ctx.quadraticCurveTo(r2,length+r2*.18,r2,length*.88);
  ctx.lineTo(r1*.93,length*.32);
  ctx.bezierCurveTo(r1,length*.17,r1,-r1*.32,r1*.52,-r1*.37);
  ctx.quadraticCurveTo(0,-r1*.55,-r1*.52,-r1*.37);
  ctx.fillStyle = metal(-r1,0,r1,0,material);
  ctx.fill();
  ctx.strokeStyle = '#e9d8ff35';
  ctx.lineWidth = .8;
  ctx.stroke();
  ctx.restore();
}

function drawRobot(pose) {
  const { yaw, lean, drop, jump } = pose;
  const size = scale * (1 + position.z / 1320);
  const baseX = width / 2 + position.x * scale;
  const baseY = height * .87 + position.z * scale * .075;
  ctx.save();
  ctx.translate(baseX,baseY);
  ctx.scale(size,size);

  const shadow = ctx.createRadialGradient(0,0,9,0,0,104);
  shadow.addColorStop(0,'#03020ac4');
  shadow.addColorStop(1,'#03020a00');
  ctx.save();
  ctx.scale(1,.19);
  ellipse(0,0,106,106,shadow);
  ctx.restore();
  const platform = ctx.createLinearGradient(-80,0,80,0);
  platform.addColorStop(0,'#f09dff24');
  platform.addColorStop(.5,'#e9a1ffb8');
  platform.addColorStop(1,'#96c3ff18');
  ctx.beginPath();
  ctx.ellipse(0,0,77,15,0,0,tau);
  ctx.strokeStyle = platform;
  ctx.stroke();

  function project([x,y,z]) {
    const turnedX = x * Math.cos(yaw) + z * Math.sin(yaw);
    const depth = z * Math.cos(yaw) - x * Math.sin(yaw);
    const distance = 1 + depth / 780;
    return [
      (turnedX * Math.cos(lean) - (y + 162) * Math.sin(lean)) * distance,
      (turnedX * Math.sin(lean) + (y + 162) * Math.cos(lean)) * distance - 162 + drop - jump,
      depth
    ];
  }

  const layers = [];
  function add(depth, draw) { layers.push({ depth, draw }); }
  function segment(a,b,r1,r2,material) {
    const p = project(a);
    const q = project(b);
    add((p[2]+q[2])/2, () => shell(p,q,r1,r2,material));
  }
  function joint(point,radius,material,front = 0) {
    const p = project(point);
    add(p[2]+front, () => ball(p,radius,material));
  }

  for (const side of [-1,1]) {
    const index = (side + 1) / 2;
    const shoulder = [side*49,-247,0];
    const elbow = plus(shoulder,direction(pose.arms[index][0],61,side*2));
    const wrist = plus(elbow,direction(pose.arms[index][0]+pose.arms[index][1],53,8));
    joint(shoulder,16,'black',-2);
    segment(shoulder,elbow,15,11);
    joint(elbow,10,'black',1);
    segment(plus(elbow,direction(pose.arms[index][0]+pose.arms[index][1],9)),wrist,10,7);
    joint(wrist,6,'black',2);
    const handAngle = pose.arms[index][0]+pose.arms[index][1];
    const palm = plus(wrist,direction(handAngle,17,2));
    segment(wrist,palm,7,6,'black');
    for (const finger of [-1,0,1]) {
      const origin = plus(palm,[finger*4,-1,1]);
      segment(origin,plus(origin,direction(handAngle + finger*.18,10)),2,1.5,'white');
    }

    const hip = [side*21,-150,0];
    const knee = plus(hip,direction(pose.legs[index][0],69,side*pose.reach*17));
    const ankle = plus(knee,direction(pose.legs[index][0]+pose.legs[index][1],67,-side*pose.reach*24));
    joint(hip,18,'black',-1);
    segment(hip,knee,18,12);
    joint(knee,11,'black',1);
    segment(plus(knee,[0,5,0]),ankle,13,8);
    joint(ankle,7,'black',1);
    const foot = plus(ankle,[side*5,4,19]);
    segment(ankle,foot,10,12,'black');
    segment(plus(ankle,[0,-3,2]),plus(foot,[0,-4,2]),8,10,'white');
  }

  const bodyPanels = [
    { depth: 2, material:'black', points:[[-28,-171,2],[28,-171,2],[34,-157,6],[24,-140,10],[-24,-140,10],[-34,-157,6]] },
    { depth: 5, material:'black', points:[[-39,-217,5],[39,-217,5],[28,-175,12],[15,-163,9],[-15,-163,9],[-28,-175,12]] },
    { depth: 8, material:'white', points:[[-46,-253,5],[-27,-259,14],[27,-259,14],[46,-253,5],[42,-231,9],[34,-207,17],[28,-199,20],[-28,-199,20],[-34,-207,17],[-42,-231,9]] }
  ];
  for (const panel of bodyPanels) {
    const points = panel.points.map(project);
    add(panel.depth, () => {
      const [left,right] = [Math.min(...points.map(p=>p[0])), Math.max(...points.map(p=>p[0]))];
      polygon(points,metal(left,0,right,0,panel.material),'#eadaff39');
    });
  }
  if (Math.cos(yaw) > .35) {
    const chest = project([0,-237,22]);
    add(chest[2]+2, () => {
      ctx.fillStyle = '#50465e';
      ctx.fillRect(chest[0]-8,chest[1],16,2);
      ctx.fillStyle = '#9aeeff';
      ctx.fillRect(chest[0]-2,chest[1]+3,4,2);
    });
  }

  segment([0,-263,0],[0,-275,0],14,12,'black');
  const head = project([0,-301,0]);
  add(head[2]+12, () => {
    ctx.save();
    ctx.translate(head[0],head[1]);
    ctx.rotate(lean+pose.head);
    const headWidth = 23 + Math.abs(Math.sin(yaw))*2;
    ctx.beginPath();
    ctx.moveTo(-headWidth,-9);
    ctx.bezierCurveTo(-headWidth,-39,headWidth,-42,headWidth,-10);
    ctx.bezierCurveTo(headWidth,8,15,28,1,28);
    ctx.bezierCurveTo(-16,28,-headWidth,9,-headWidth,-9);
    ctx.fillStyle = metal(-headWidth,-24,headWidth,24,'glass');
    ctx.fill();
    ctx.lineWidth = 1;
    ctx.strokeStyle = '#c3b6e17a';
    ctx.stroke();

    const front = Math.cos(yaw);
    if (front > -.2) {
      ctx.save();
      ctx.globalAlpha = clamp(front+.22,0,1);
      ctx.translate(Math.sin(yaw)*10,0);
      ctx.shadowColor = '#65f2ff';
      ctx.shadowBlur = 8;
      ctx.strokeStyle = '#8ef1ff';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(-17,-23);
      ctx.bezierCurveTo(-13,-17,-16,-3,-11,9);
      ctx.bezierCurveTo(-8,17,4,21,11,18);
      ctx.stroke();
      ctx.shadowBlur = 0;
      ctx.strokeStyle = '#d7eaff7f';
      ctx.beginPath();
      ctx.moveTo(10,-16);
      ctx.quadraticCurveTo(14,-7,12,2);
      ctx.stroke();
      ctx.restore();
    }
    ctx.restore();
  });

  layers.sort((a,b)=>a.depth-b.depth);
  for (const layer of layers) layer.draw();
  ctx.restore();
}

function frame(time) {
  updateMoves(time);
  const limit = Math.min(235, Math.max(75, width / (2 * scale) - 145));
  position.targetX = clamp(position.targetX + position.pendingX, -limit, limit);
  position.targetZ = clamp(position.targetZ + position.pendingZ, -165, 165);
  position.pendingX = 0;
  position.pendingZ = 0;

  ctx.clearRect(0,0,width,height);
  const damping = 1 - Math.exp(-(time-lastFrame)/85);
  lastFrame = time;
  position.x += (position.targetX-position.x)*damping;
  position.z += (position.targetZ-position.z)*damping;
  drawRobot(poseAt(time));
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
