function buildTicks(){
  const ns='http://www.w3.org/2000/svg';
  if(!dom.ticksGroup) return;
  dom.ticksGroup.innerHTML = '';
  const frag=document.createDocumentFragment();
  for(let i=0;i<60;i++){
    const angle=i*6*Math.PI/180;
    const isHour=i%5===0;
    const rOuter=96, rInner=isHour?83:90;
    const x1=100+rOuter*Math.sin(angle), y1=100-rOuter*Math.cos(angle);
    const x2=100+rInner*Math.sin(angle), y2=100-rInner*Math.cos(angle);
    const line=document.createElementNS(ns,'line');
    line.setAttribute('x1',x1.toFixed(2)); line.setAttribute('y1',y1.toFixed(2));
    line.setAttribute('x2',x2.toFixed(2)); line.setAttribute('y2',y2.toFixed(2));
    line.setAttribute('class', isHour?'tick tick-hour':'tick tick-minute');
    frag.appendChild(line);
  }
  dom.ticksGroup.appendChild(frag);
}
function setupRings(){
  if(dom.secondsProgress) dom.secondsProgress.setAttribute('stroke-dasharray', SEC_C.toFixed(2));
  if(dom.pomodoroProgress) dom.pomodoroProgress.setAttribute('stroke-dasharray', PRING_C.toFixed(2));
}
function renderClock(){
  const now=getSyncedNow();
  const h=now.getHours()%12, m=now.getMinutes(), s=now.getSeconds(), ms=now.getMilliseconds();
  const secFrac=(s+ms/1000)/60;
  dom.secondsProgress.setAttribute('stroke-dashoffset', (SEC_C*(1-secFrac)).toFixed(2));
  const secAngle=secFrac*2*Math.PI;
  dom.secondsDot.setAttribute('cx',(100+SEC_R*Math.sin(secAngle)).toFixed(2));
  dom.secondsDot.setAttribute('cy',(100-SEC_R*Math.cos(secAngle)).toFixed(2));
  const minDeg=180+((m+s/60)/60)*360;
  const hourDeg=180+((h+m/60)/12)*360;
  const secDeg = 180 + secFrac * 360;
  if(dom.handSecond) dom.handSecond.style.transform = `rotate(${secDeg.toFixed(2)}deg)`;
  dom.handMinute.style.transform='rotate('+minDeg.toFixed(2)+'deg)';
  dom.handHour.style.transform='rotate('+hourDeg.toFixed(2)+'deg)';
  if(state.mode==='pomodoro'){
    if(pomodoro.timerMode==='stopwatch'){
      dom.digitalTime.textContent=formatMs(pomodoro.elapsedTimeMs);
    } else {
      dom.digitalTime.textContent=formatMs(pomodoro.remainingMs);
    }
  } else if(s!==lastDigitalSecond){
    lastDigitalSecond=s;
    dom.digitalTime.textContent=[now.getHours(),m,s].map(n=>String(n).padStart(2,'0')).join(':');
  }
}

const LOCALE_CYCLE=['tr-TR','en-US','iso'];
let localeIdx=0;
function getISOWeek(date){
  const d=new Date(Date.UTC(date.getFullYear(),date.getMonth(),date.getDate()));
  const dayNum=d.getUTCDay()||7;
  d.setUTCDate(d.getUTCDate()+4-dayNum);
  const yearStart=new Date(Date.UTC(d.getUTCFullYear(),0,1));
  return Math.ceil((((d-yearStart)/86400000)+1)/7);
}
function updateDateCluster(){
  const now = getSyncedNow();
  const loc = LOCALE_CYCLE[localeIdx];
  let text;

  if(loc === 'iso'){
    text = now.getFullYear() + '.' + String(now.getMonth() + 1).padStart(2, '0') + '.' + String(now.getDate()).padStart(2, '0');
  } else if(loc === 'en-US'){
    // Short weekday and month to prevent mobile overflow
    text = now.toLocaleDateString('en-US', { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' });
  } else {
    // tr-TR: "26 Eylül 2026 Cumartesi"
    text = now.toLocaleDateString('tr-TR', { weekday: 'long', day: '2-digit', month: 'long', year: 'numeric' });
  }

  if(dom.dateLocaleText){
    dom.dateLocaleText.style.opacity = '0';
    setTimeout(() => {
      dom.dateLocaleText.textContent = text.toUpperCase();
      dom.dateLocaleText.style.opacity = '1';
    }, 200);
  }

  localeIdx = (localeIdx + 1) % LOCALE_CYCLE.length;

  updateExamCountdownText(now);
}

function updateExamCountdownText(nowOverride){
  const now = nowOverride || getSyncedNow();
  const yks2027Target = new Date('2027-06-19T00:00:00');
  const yksDays = Math.max(0, Math.ceil((yks2027Target - now) / (1000 * 60 * 60 * 24)));

  if(!dom.dateCycleText) return;

  if(state.showTusCountdown){
    const isTus2 = (state.tusTerm === 'tus2');
    const tusTarget = new Date(isTus2 ? '2027-08-22T00:00:00' : '2027-03-27T00:00:00');
    const tusDays = Math.max(0, Math.ceil((tusTarget - now) / (1000 * 60 * 60 * 24)));
    const tusLabel = isTus2 ? 'TUS 2027 (2. DÖNEM)' : 'TUS 2027 (1. DÖNEM)';
    const tusShort = isTus2 ? 'TUS 2' : 'TUS 1';

    if(state.tusDisplayMode === 'both'){
      dom.dateCycleText.textContent = `YKS 2027 · ${yksDays} GÜN  •  ${tusShort} · ${tusDays} GÜN`;
    } else {
      dom.dateCycleText.textContent = `${tusLabel} · ${tusDays} GÜN KALDI`;
    }
  } else {
    dom.dateCycleText.textContent = 'YKS 2027 · ' + yksDays + ' GÜN KALDI';
  }
}

function onMouseMove(e){ mouseNX=(e.clientX/window.innerWidth)*2-1; mouseNY=(e.clientY/window.innerHeight)*2-1; }
function applyMode3D(enabled, opts){
  opts = opts || {};
  state.mode3D = !!enabled;
  document.body.setAttribute('data-mode3d', state.mode3D ? 'on' : 'off');
  if(dom.mode3dToggle) dom.mode3dToggle.checked = state.mode3D;
  if(dom.mode3dValue) dom.mode3dValue.textContent = state.mode3D ? '3D' : '2D';
  if(!state.mode3D){
    if(dom.ringCluster) dom.ringCluster.style.transform = 'rotateX(0deg) rotateY(0deg)';
    if(dom.layerBack) dom.layerBack.style.transform = 'translate3d(0px, 0px, 0px)';
    if(dom.layerMid) dom.layerMid.style.transform = 'translate3d(0px, 0px, 0px)';
    if(dom.layerFront) dom.layerFront.style.transform = 'translate3d(0px, 0px, 0px)';
  }
  if(!opts.skipSave) saveSettingsToStorage();
}
function updateParallax(){
  if(!state.mode3D || prefersReducedMotion || window.innerWidth <= 768 || ('ontouchstart' in window)) return;
  if(Math.abs(mouseNX - curNX) < 0.001 && Math.abs(mouseNY - curNY) < 0.001) return;

  curNX += (mouseNX - curNX) * 0.06;
  curNY += (mouseNY - curNY) * 0.06;

  const tiltX = (-curNY*6).toFixed(2);
  const tiltY = (curNX*8).toFixed(2);

  if(dom.ringCluster) dom.ringCluster.style.transform = `rotateX(${tiltX}deg) rotateY(${tiltY}deg)`;
  if(dom.layerBack) dom.layerBack.style.transform = `translate3d(${(curNX*7).toFixed(1)}px, ${(curNY*7).toFixed(1)}px, 0px)`;
  if(dom.layerMid) dom.layerMid.style.transform = `translate3d(${(curNX*13).toFixed(1)}px, ${(curNY*13).toFixed(1)}px, 0px)`;
  if(dom.layerFront) dom.layerFront.style.transform = `translate3d(0px, 0px, 0px)`;
}

function setMode(mode, opts){
  opts = opts || {};
  const prevMode = state.mode;

  // Prevent re-triggering slide animations if already in the same mode
  if(mode === prevMode && !opts.force){
    return;
  }

  state.mode = mode;
  document.querySelectorAll('#modeTabs button').forEach(b=>b.classList.toggle('active', b.dataset.mode===mode));

  const isPomo = (mode === 'pomodoro');
  const isJourney = (mode === 'journey');
  document.body.classList.toggle('mode-pomodoro', isPomo);
  document.body.classList.toggle('mode-journey', isJourney);

  if(isJourney){
    if(state.deepFocus && typeof exitDeepFocus === 'function') exitDeepFocus();
    if(window.JourneyMode && typeof window.JourneyMode.enter === 'function') window.JourneyMode.enter();
  } else {
    if(window.JourneyMode && typeof window.JourneyMode.exit === 'function') window.JourneyMode.exit();
    if(isPomo){
      if(dom.pomodoroWorkspace){
        dom.pomodoroWorkspace.style.display = 'flex';
        dom.pomodoroWorkspace.classList.remove('slide-in-left', 'slide-in-right');
        void dom.pomodoroWorkspace.offsetWidth;
        dom.pomodoroWorkspace.classList.add('slide-in-left');
      }
      renderPomodoroTimeline();
      renderPomodoro();
    } else {
      if(dom.pomodoroWorkspace){
        dom.pomodoroWorkspace.style.display = 'none';
      }
      const targets = [dom.ringCluster, dom.digitalTime || document.querySelector('.digital-time')].filter(Boolean);
      targets.forEach(el => {
        el.classList.remove('slide-in-left', 'slide-in-right');
        void el.offsetWidth;
        el.classList.add('slide-in-right');
      });
      renderClock();
    }
  }

  if(state.deepFocus && !isJourney){
    enterDeepFocus();
  }
  if(!opts.skipSave) saveSettingsToStorage();
}
