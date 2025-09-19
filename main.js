/*
 * Universe Simulator (random planets+moons; hunger/despawn + trails)
 *
 * Two modes:
 * 1) Cosmic N-body gravity with unit collisions (elastic-ish).
 *    - Spawns 1 star + 2..8 planets; each planet gets 0..3 moons.
 *    - Planets equally spaced in orbital radius, farther apart.
 *    - Trails: 3s of fading dots at body centers.
 * 2) Digital life with organisms that grow from food, hunt smaller orgs by
 *    radius-add, and despawn if they don't eat within 100 seconds
 *    (flash red after 95s).
 */

/* Canvas setup */
const canvas = document.getElementById('simulationCanvas');
const ctx = canvas.getContext('2d');

function resizeCanvas() {
  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight - 100; // header+controls
}
window.addEventListener('resize', resizeCanvas);
resizeCanvas();

/* Simulation control variables */
let running = true;
let mode = 'cosmic';

// UI elements
const toggleModeBtn   = document.getElementById('toggleMode');
const startPauseBtn   = document.getElementById('startPause');
const resetBtn        = document.getElementById('reset');
const addBodyBtn      = document.getElementById('addBody');
const addOrganismBtn  = document.getElementById('addOrganism');
const addFoodBtn      = document.getElementById('addFood');

if (startPauseBtn) startPauseBtn.textContent = running ? 'Pause' : 'Start';

/* Utils */
function randomColour() {
  const palette = ['#FF6B6B','#FFD93D','#6BCB77','#4D96FF','#FF9F45','#B983FF'];
  return palette[Math.floor(Math.random() * palette.length)];
}
function distance(x1, y1, x2, y2) {
  const dx = x2 - x1, dy = y2 - y1;
  return Math.sqrt(dx*dx + dy*dy);
}
function torusDXDY(ax, ay, bx, by) {
  let dx = bx - ax, dy = by - ay;
  if (dx >  canvas.width/2)  dx -= canvas.width;
  if (dx < -canvas.width/2)  dx += canvas.width;
  if (dy >  canvas.height/2) dy -= canvas.height;
  if (dy < -canvas.height/2) dy += canvas.height;
  return {dx, dy};
}
function randInt(min, max){ return Math.floor(Math.random()*(max-min+1))+min; }

/* ------------------------- COSMIC SIMULATION ------------------------- */
class Body {
  constructor(x, y, mass, radius, vx = 0, vy = 0, type = 'planet') {
    this.x = x; this.y = y;
    this.mass = mass; this.radius = radius;
    this.vx = vx; this.vy = vy;
    this.type = type; // 'planet', 'star', 'blackhole'
    this.colour = (type === 'star') ? '#FFC857' : (type === 'blackhole' ? '#222' : randomColour());
    this.fx = 0; this.fy = 0;
    this.trail = []; // {x,y,t}
  }
  update(dt) {
    this.vx += (this.fx / this.mass) * dt;
    this.vy += (this.fy / this.mass) * dt;
    this.x += this.vx * dt;
    this.y += this.vy * dt;

    // wrap
    if (this.x < 0) this.x += canvas.width;
    if (this.x > canvas.width) this.x -= canvas.width;
    if (this.y < 0) this.y += canvas.height;
    if (this.y > canvas.height) this.y -= canvas.height;
  }
}

class Universe {
  constructor() {
    this.bodies = [];
    this.G = 20.0;      // visible gravity
    this.dt = 0.6;
    this.restitution = 0.6; // collision bounciness
    this.time = 0;          // seconds
    this.trailMaxAge = 3000;   // seconds to keep trail points
    this.initSystem();
  }

  addBody(b) { this.bodies.push(b); }
  reset() { this.initSystem(); }

  initSystem() {
    this.bodies = [];
    this.time = 0;

    const cx = canvas.width/2, cy = canvas.height/2;

    // Star
    const starMass = 280, starRadius = 24;
    const sx = cx + (Math.random()-0.5)*10;
    const sy = cy + (Math.random()-0.5)*10;
    const star = new Body(sx, sy, starMass, starRadius, 0, 0, 'star');
    this.bodies.push(star);

    const scale = Math.min(canvas.width, canvas.height);
    // farther apart band
    const baseRmin = scale * 0.20;
    const baseRmax = scale * 0.50;

    const tangential = (dx,dy,v) => {
      const tx = dy, ty = -dx;
      const n = Math.hypot(tx,ty) || 1;
      return {vx:(tx/n)*v, vy:(ty/n)*v};
    };

    // Random planets 2..8, equally spaced radii
    const planetCount = randInt(2,8);
    const radii = [];
    for (let i=0;i<planetCount;i++){
      const fraction = (i+1)/(planetCount+1); // evenly spaced fractions
      const rP = baseRmin + fraction * (baseRmax - baseRmin);
      radii.push(rP);
    }

    for (let i=0;i<planetCount;i++){
      const rP = radii[i];
      const angle = Math.random()*Math.PI*2;
      const px = sx + rP*Math.cos(angle);
      const py = sy + rP*Math.sin(angle);

      const massP = 5 + Math.random()*8;          // 5..13
      const radP  = 7 + Math.random()*5;          // visible
      const vPmag = Math.sqrt(this.G*starMass/rP);
      const tP    = tangential(rP*Math.cos(angle), rP*Math.sin(angle), vPmag);
      const planet = new Body(px, py, massP, radP, tP.vx, tP.vy, 'planet');
      this.bodies.push(planet);

      // 0..3 moons
      const moonCount = randInt(0,3);
      for (let m=0;m<moonCount;m++){
        const rM = (radP*3.0) + Math.random()* (radP*4.0);
        const aM = Math.random()*Math.PI*2;

        const mx = planet.x + rM*Math.cos(aM);
        const my = planet.y + rM*Math.sin(aM);

        const massM = Math.max(0.8, massP*0.08 + Math.random()*1.2);
        const radM  = Math.max(3, radP*0.35 + Math.random()*2.0);

        const vMmag = Math.sqrt(this.G*massP/rM);
        const tM    = tangential(rM*Math.cos(aM), rM*Math.sin(aM), vMmag);

        const moon = new Body(mx, my, massM, radM, planet.vx + tM.vx, planet.vy + tM.vy, 'planet');
        this.bodies.push(moon);
      }
    }
  }

  update() {
    this.time += this.dt;

    const n = this.bodies.length;
    for (let i=0;i<n;i++){ this.bodies[i].fx = 0; this.bodies[i].fy = 0; }

    // Gravity
    for (let i=0;i<n;i++){
      const bi = this.bodies[i];
      for (let j=i+1;j<n;j++){
        const bj = this.bodies[j];
        const {dx,dy} = torusDXDY(bi.x, bi.y, bj.x, bj.y);
        const d2 = dx*dx + dy*dy + 25; // softening
        const d  = Math.sqrt(d2);
        const F  = (this.G * bi.mass * bj.mass) / d2;
        const fx = F * dx / d, fy = F * dy / d;
        bi.fx += fx; bi.fy += fy;
        bj.fx -= fx; bj.fy -= fy;
      }
    }

    // Integrate
    for (const b of this.bodies) b.update(this.dt);

    // Trails: record & prune last 3s
    for (const b of this.bodies) {
      b.trail.push({ x: b.x, y: b.y, t: this.time });
      const cutoff = this.time - this.trailMaxAge;
      while (b.trail.length && b.trail[0].t < cutoff) b.trail.shift();
    }

    // Unit collisions (elastic-ish)
    for (let i=0;i<this.bodies.length;i++){
      const bi = this.bodies[i];
      for (let j=i+1;j<this.bodies.length;j++){
        const bj = this.bodies[j];
        const {dx, dy} = torusDXDY(bi.x, bi.y, bj.x, bj.y);
        const dist = Math.hypot(dx,dy);
        const minDist = bi.radius + bj.radius;

        if (dist < minDist && dist > 0) {
          const nx = dx / dist, ny = dy / dist;

          // Positional correction
          const overlap = (minDist - dist);
          const totalMass = bi.mass + bj.mass;
          const corr_i = overlap * (bj.mass / totalMass);
          const corr_j = overlap * (bi.mass / totalMass);

          bi.x -= nx * corr_i; bi.y -= ny * corr_i;
          bj.x += nx * corr_j; bj.y += ny * corr_j;

          // Wrap after correction
          if (bi.x < 0) bi.x += canvas.width; if (bi.x > canvas.width) bi.x -= canvas.width;
          if (bi.y < 0) bi.y += canvas.height; if (bi.y > canvas.height) bi.y -= canvas.height;
          if (bj.x < 0) bj.x += canvas.width; if (bj.x > canvas.width) bj.x -= canvas.width;
          if (bj.y < 0) bj.y += canvas.height; if (bj.y > canvas.height) bj.y -= canvas.height;

          // Impulse
          const rvx = bj.vx - bi.vx;
          const rvy = bj.vy - bi.vy;
          const vn  = rvx*nx + rvy*ny;
          if (vn < 0) {
            const e = this.restitution;
            const invMass1 = 1/bi.mass, invMass2 = 1/bj.mass;
            const jImpulse = -(1+e) * vn / (invMass1 + invMass2);
            const jx = jImpulse * nx, jy = jImpulse * ny;

            bi.vx -= jx * invMass1; bi.vy -= jy * invMass1;
            bj.vx += jx * invMass2; bj.vy += jy * invMass2;
          }
        }
      }
    }
  }

  draw() {
    ctx.fillStyle = '#03040a';
    ctx.fillRect(0,0,canvas.width,canvas.height);

    for (const b of this.bodies){
      // trail dots
      if (b.trail && b.trail.length > 1) {
        for (const p of b.trail){
          const age = this.time - p.t;
          const alpha = Math.max(0, 1 - age / this.trailMaxAge);
          ctx.fillStyle = `rgba(200,220,255,${alpha * 0.6})`;
          ctx.fillRect(p.x, p.y, 1.5, 1.5);
        }
      }

      // body
      ctx.save();
      ctx.shadowBlur = (b.type === 'star') ? 18 : 8;
      ctx.shadowColor = b.colour;
      ctx.beginPath();
      ctx.fillStyle = b.colour;
      ctx.arc(b.x,b.y,Math.max(2.5,b.radius),0,Math.PI*2);
      ctx.fill();
      ctx.lineWidth = 1.2;
      ctx.strokeStyle = 'rgba(255,255,255,0.28)';
      ctx.stroke();
      ctx.restore();
    }
  }
}

/* ------------------------- DIGITAL LIFE ------------------------- */
class Organism {
  constructor(x,y){
    this.x=x; this.y=y;
    this.vx=0; this.vy=0;
    this.radius=12;                       // baseline size (2×)
    this.energy=30+Math.random()*20;
    this.timeSinceMeal = 0;               // seconds since last food/prey
    this.flashStart = 95;                  // start flashing at 95s
    this.starveTime = 100;                 // despawn at 100s
  }
  get area(){ return Math.PI*this.radius*this.radius; }
  set area(A){ this.radius = Math.sqrt(Math.max(4, A/Math.PI)); }

  thinkAndAct(foods, orgs, dt){
    this.timeSinceMeal += dt; // hunger timer

    // Build target list: foods + strictly smaller organisms
    const targets = [];
    for (const f of foods) targets.push({x:f.x, y:f.y, food:true, ref:f});
    for (const o of orgs) {
      if (o === this) continue;
      if (o.radius < this.radius * 0.95) targets.push({x:o.x, y:o.y, prey:true, ref:o});
    }

    // Nearest target on torus
    let nearest=null, dmin=Infinity, ndx=0, ndy=0;
    for (const t of targets){
      const {dx,dy} = torusDXDY(this.x, this.y, t.x, t.y);
      const d2 = dx*dx + dy*dy;
      if (d2 < dmin){ dmin=d2; nearest=t; ndx=dx; ndy=dy; }
    }

    // Move toward it
    const accel = 0.65;
    if (nearest){
      const d = Math.sqrt(dmin) || 1;
      const ax = (ndx/d) * accel;
      const ay = (ndy/d) * accel;
      this.vx += ax * dt;
      this.vy += ay * dt;
    } else {
      this.vx *= 0.985; this.vy *= 0.985;
    }

    // speed cap (bigger -> slower)
    const sp=Math.hypot(this.vx,this.vy);
    const max = Math.max(2.2, 4.2 - this.radius*0.08);
    if (sp>max){ this.vx=(this.vx/sp)*max; this.vy=(this.vy/sp)*max; }

    // integrate + wrap
    this.x+=this.vx*dt; this.y+=this.vy*dt;
    if (this.x<0) this.x+=canvas.width; if (this.x>canvas.width) this.x-=canvas.width;
    if (this.y<0) this.y+=canvas.height; if (this.y>canvas.height) this.y-=canvas.height;

    // light energy drain (kept)
    this.energy -= dt*(0.10 + 0.002*this.radius + 0.01*sp);
  }

  hungryFlash() {
    // true when flashing red
    if (this.timeSinceMeal < this.flashStart) return false;
    // flash ~3Hz
    return Math.floor(this.timeSinceMeal * 6) % 2 === 0;
  }

  isStarved() {
    return this.timeSinceMeal >= this.starveTime;
  }
}

class Food { constructor(x,y){ this.x=x; this.y=y; this.radius=4; this.energy=16; } }

class LifeSim {
  constructor(){ this.organisms=[]; this.foods=[]; this.dt=0.35; }
  reset(){
    this.organisms=[]; this.foods=[];
    for(let i=0;i<12;i++) this.addOrganism();
    for(let i=0;i<24;i++) this.addFood();
  }
  addOrganism(org=null){ 
    if(org) this.organisms.push(org); 
    else this.organisms.push(new Organism(Math.random()*canvas.width, Math.random()*canvas.height)); 
  }
  addFood(){ this.foods.push(new Food(Math.random()*canvas.width, Math.random()*canvas.height)); }

  update(){
    if (Math.random()<0.06) this.addFood();

    const newborn=[];
    // main loop
    for (let i=0;i<this.organisms.length;i++){
      const o=this.organisms[i];
      o.thinkAndAct(this.foods, this.organisms, this.dt);

      // Eat foods -> area growth + reset hunger timer
      for (let j=0;j<this.foods.length;j++){
        const f=this.foods[j];
        const {dx,dy} = torusDXDY(o.x,o.y,f.x,f.y);
        if (Math.hypot(dx,dy) < o.radius+f.radius){
          const addedArea = Math.PI * (f.radius*f.radius) * 0.5; // growth from food
          o.area = o.area + addedArea;
          o.timeSinceMeal = 0; // reset hunger
          this.foods.splice(j,1); j--;
        }
      }

      // Predator: consume smaller organisms -> radius += prey.radius ONLY, reset hunger
      for (let k=0;k<this.organisms.length;k++){
        if (k===i) continue;
        const prey = this.organisms[k];
        if (prey.radius >= o.radius * 0.95) continue; // only smaller
        const {dx,dy} = torusDXDY(o.x,o.y,prey.x,prey.y);
        if (Math.hypot(dx,dy) < o.radius + prey.radius){
          o.radius = o.radius + prey.radius; // radius-add only
          o.vx *= 0.85; o.vy *= 0.85;
          o.timeSinceMeal = 0; // reset hunger on successful hunt
          this.organisms.splice(k,1);
          if (k < i) i--;
          break;
        }
      }

      // Reproduce
      if (o.energy>90){
        o.energy*=0.55;
        const child = new Organism(
          o.x + (Math.random()-0.5)*12,
          o.y + (Math.random()-0.5)*12
        );
        child.radius = Math.max(8, o.radius*0.6 + (Math.random()-0.5)*2);
        child.energy = o.energy;
        newborn.push(child);
      }
    }

    // Despawn any starved organisms (no meal for >= 100s)
    this.organisms = this.organisms.filter(o => !o.isStarved());

    // Add newborns
    if (newborn.length) this.organisms.push(...newborn);
  }

  draw(){
    ctx.fillStyle='#001100'; ctx.fillRect(0,0,canvas.width,canvas.height);

    // foods
    for (const f of this.foods){
      ctx.beginPath(); ctx.fillStyle='#00CC44';
      ctx.arc(f.x,f.y,f.radius,0,Math.PI*2); ctx.fill();
      ctx.lineWidth=1; ctx.strokeStyle='rgba(0,0,0,0.35)'; ctx.stroke();
    }

    // organisms
    for (const o of this.organisms){
      const flashing = o.hungryFlash();
      const R=flashing ? 255 : 200;
      const G=flashing ? 60  : 200;
      const B=flashing ? 60  : 255;

      ctx.beginPath();
      ctx.fillStyle=`rgb(${R},${G},${B})`;
      ctx.arc(o.x,o.y,o.radius,0,Math.PI*2); ctx.fill();
      ctx.lineWidth=1; ctx.strokeStyle='rgba(255,255,255,0.25)'; ctx.stroke();
    }
  }
}

/* Instantiate simulations */
const universe = new Universe();
const lifeSim  = new LifeSim();
lifeSim.reset();

/* Animation loop */
function animate(){
  if (running){
    if (mode==='cosmic'){ universe.update(); universe.draw(); }
    else { lifeSim.update(); lifeSim.draw(); }
  } else {
    if (mode==='cosmic') universe.draw(); else lifeSim.draw();
  }
  requestAnimationFrame(animate);
}
animate();

/* UI handlers */
if (startPauseBtn) startPauseBtn.addEventListener('click', ()=>{
  running = !running;
  startPauseBtn.textContent = running ? 'Pause' : 'Start';
});
if (resetBtn) resetBtn.addEventListener('click', ()=>{
  if (mode==='cosmic'){ universe.reset(); }
  else { lifeSim.reset(); }
});
if (toggleModeBtn) toggleModeBtn.addEventListener('click', ()=>{
  if (mode==='cosmic'){
    mode='digital';
    toggleModeBtn.textContent='Switch to Cosmic Mode';
    if (addOrganismBtn) addOrganismBtn.style.display='inline-block';
    if (addFoodBtn) addFoodBtn.style.display='inline-block';
    if (addBodyBtn) addBodyBtn.style.display='none';
  } else {
    mode='cosmic';
    toggleModeBtn.textContent='Switch to Digital Life Mode';
    if (addOrganismBtn) addOrganismBtn.style.display='none';
    if (addFoodBtn) addFoodBtn.style.display='none';
    if (addBodyBtn) addBodyBtn.style.display='inline-block';
  }
});
if (addBodyBtn) addBodyBtn.addEventListener('click', ()=>{
  const mass = parseFloat(prompt('Mass (e.g., 10):','10'));
  const radius = parseFloat(prompt('Radius (e.g., 5):','6'));
  const vx = parseFloat(prompt('Initial vx (e.g., 0):','0'));
  const vy = parseFloat(prompt('Initial vy (e.g., 0):','0'));
  if (!isNaN(mass) && !isNaN(radius) && !isNaN(vx) && !isNaN(vy)){
    const x = Math.random()*canvas.width, y = Math.random()*canvas.height;
    let type='planet'; if (mass>80) type='star'; if (mass>160) type='blackhole';
    universe.addBody(new Body(x,y,mass,Math.max(3,radius),vx,vy,type));
  }
});
if (addOrganismBtn) addOrganismBtn.addEventListener('click', ()=> lifeSim.addOrganism());
if (addFoodBtn) addFoodBtn.addEventListener('click', ()=> lifeSim.addFood());

