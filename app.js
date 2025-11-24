const startBtn = document.getElementById('startBtn');
const splash = document.getElementById('splash');
const main = document.getElementById('main');
const video = document.getElementById('video');
const camOverlay = document.getElementById('camOverlay');
const drawCanvas = document.getElementById('drawCanvas');
const logList = document.getElementById('logList');
const clearBtn = document.getElementById('clearBtn');
const showPerimeterCheckbox = document.getElementById('showPerimeter');

// NOVOS ELEMENTOS
const colorPicker = document.getElementById("colorPicker");
const sizePicker = document.getElementById("sizePicker");
const eraserBtn = document.getElementById("eraserBtn");
const saveBtn = document.getElementById("saveBtn");
const themeBtn = document.getElementById("themeBtn");

let camOverlayCtx = camOverlay.getContext('2d');
let drawCtx = drawCanvas.getContext('2d');

let hands, camera;
let drawing = false;
let lastPos = null;
let smoothing = 0.25;
let smoothed = null;
let perimeter = null;
const logs = [];

// --- VARIÁVEIS DE DESENHO ---
let currentColor = "#000000";
let currentSize = 4;
let erasing = false;

// ------------------------ LOG ------------------------
function addLog(text){
  const t = new Date().toLocaleTimeString();
  logs.unshift(`[${t}] ${text}`);
  logList.innerHTML = logs.map(l=>`<div>${l}</div>`).join('');
}

// ------------------------ RESIZE ------------------------
function resize(){
  const dpr = window.devicePixelRatio || 1;
  const rect = drawCanvas.getBoundingClientRect();
  drawCanvas.width = rect.width*dpr;
  drawCanvas.height = rect.height*dpr;
  drawCtx.scale(dpr,dpr);
  drawCtx.lineJoin='round';
  drawCtx.lineCap='round';
  drawCtx.lineWidth=currentSize;

  camOverlay.width = video.clientWidth;
  camOverlay.height = video.clientHeight;
}
window.onresize = resize;

// ------------------------ MÃO FECHADA ------------------------
function dist(a,b){
  return Math.sqrt((a.x-b.x)**2 + (a.y-b.y)**2);
}

function isHandClosed(landmarks){
  const wrist = landmarks[0];
  const tips = [landmarks[8], landmarks[12], landmarks[16], landmarks[20]];
  const d = tips.reduce((s,t)=>s+dist(t,wrist), 0);
  return d < 0.55;
}

// ------------------------ INICIAR ------------------------
startBtn.onclick = async ()=>{
  splash.style.transition="0.5s";
  splash.style.transform="translateX(-120%)";
  splash.style.opacity="0";
  setTimeout(()=>splash.classList.add("hidden"),400);
  main.classList.remove("hidden");

  addLog("Iniciando câmera e MediaPipe...");

  initCameraAndHands();
};

// ------------------------ LIMPAR CANVAS ------------------------
clearBtn.onclick = ()=>{
  drawCtx.clearRect(0,0,drawCanvas.width, drawCanvas.height);
  addLog("Canvas limpo.");
};

// ------------------------ INICIAR CÂMERA ------------------------
function initCameraAndHands(){
  resize();

  hands = new Hands({
    locateFile: file => `https://cdn.jsdelivr.net/npm/@mediapipe/hands/${file}`
  });

  hands.setOptions({
    maxNumHands:1,
    minDetectionConfidence:0.6,
    minTrackingConfidence:0.6,
    modelComplexity:1
  });

  hands.onResults(onResults);

  camera = new Camera(video,{
    width:640,
    height:480,
    onFrame: async ()=>hands.send({image:video})
  });

  camera.start();
  addLog("Câmera iniciada.");
  setTimeout(()=>definePerimeter(),300);
}

// ------------------------ PERÍMETRO ------------------------
function definePerimeter(){
  const w = camOverlay.width;
  const h = camOverlay.height;
  const pw = w*0.55;   // aumentado
  const ph = h*0.7;    // aumentado
  perimeter = {
    x:(w-pw)/2,
    y:(h-ph)/2,
    w:pw,
    h:ph
  };
}

// ------------------------ CONVERSÕES ------------------------
function landmarkToVideoXY(lm){
  return {
    x:(1-lm.x)*camOverlay.width,
    y:lm.y*camOverlay.height
  };
}

function mapToDrawCanvas(x,y){
  const r = drawCanvas.getBoundingClientRect();
  const vx = x/camOverlay.width;
  const vy = y/camOverlay.height;
  return {dx:vx*r.width, dy:vy*r.height};
}

// ------------------------ LOOP PRINCIPAL ------------------------
function onResults(results){
  camOverlayCtx.clearRect(0,0,camOverlay.width,camOverlay.height);

  if (showPerimeterCheckbox.checked && perimeter){
    camOverlayCtx.strokeStyle="rgba(0,120,255,0.9)";
    camOverlayCtx.lineWidth=3;
    camOverlayCtx.strokeRect(perimeter.x, perimeter.y, perimeter.w, perimeter.h);
  }

  if (!results.multiHandLandmarks || results.multiHandLandmarks.length===0){
    if (drawing){
      drawing=false;
      lastPos=null;
      addLog("Mão perdida → desenho pausado");
    }
    return;
  }

  const lm = results.multiHandLandmarks[0];
  const indicator = lm[8];
  const pos = landmarkToVideoXY(indicator);

  const closed = isHandClosed(lm);

  // desenhar ponto na câmera
  camOverlayCtx.fillStyle = closed ? "red" : "lime";
  camOverlayCtx.beginPath();
  camOverlayCtx.arc(pos.x,pos.y,8,0,Math.PI*2);
  camOverlayCtx.fill();

  // regra: mão fechada = pausa
  if (closed){
    if (drawing){
      drawing=false;
      lastPos=null;
      addLog("Mão fechada → pausa");
    }
    return;
  }

  // verificar perímetro
  const inside =
    pos.x>=perimeter.x && pos.x<=perimeter.x+perimeter.w &&
    pos.y>=perimeter.y && pos.y<=perimeter.y+perimeter.h;

  if (inside && !drawing){
    drawing=true;
    smoothed={x:pos.x,y:pos.y};
    lastPos=null;
    addLog("Indicador detectado → desenhando");
  }

  if (!inside && drawing){
    drawing=false;
    lastPos=null;
    addLog("Dedo fora do perímetro → pausa");
  }

  // desenhar
  if (drawing){
    smoothed.x += (pos.x-smoothed.x)*smoothing;
    smoothed.y += (pos.y-smoothed.y)*smoothing;

    const {dx,dy} = mapToDrawCanvas(smoothed.x,smoothed.y);

    if (!lastPos){
      lastPos={x:dx,y:dy};
      return;
    }

    drawCtx.strokeStyle = erasing ? "white" : currentColor;
    drawCtx.lineWidth   = currentSize;

    drawCtx.beginPath();
    drawCtx.moveTo(lastPos.x,lastPos.y);
    drawCtx.lineTo(dx,dy);
    drawCtx.stroke();

    lastPos={x:dx,y:dy};
  }
}

// ------------------------ FERRAMENTAS ------------------------
colorPicker.oninput = ()=>{
  currentColor = colorPicker.value;
  erasing = false;
  addLog("Cor alterada: " + currentColor);
};

sizePicker.oninput = ()=>{
  currentSize = Number(sizePicker.value);
  addLog("Espessura alterada: " + currentSize);
};

eraserBtn.onclick = ()=>{
  erasing = !erasing;
  addLog(erasing ? "Borracha ativada" : "Borracha desativada");
};

saveBtn.onclick = ()=>{
  const a = document.createElement("a");
  a.href = drawCanvas.toDataURL("image/png");
  a.download = "desenho.png";
  a.click();
  addLog("Imagem salva.");
};

themeBtn.onclick = ()=>{
  document.body.classList.toggle("dark");
  addLog("Tema alterado.");
};

// ------------------------ INICIAL ------------------------
addLog("Aguardando iniciar...");
