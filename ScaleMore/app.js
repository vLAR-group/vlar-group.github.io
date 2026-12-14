const $ = s => document.querySelector(s);

// Mark the chapter just below the sticky header without changing the URL.
function setupChapterNav() {
  const header = $('header');
  const chapters = Array.from(document.querySelectorAll('nav a'), link => ({
    link, section: $(link.hash)
  }));
  let active;
  function update() {
    const y = header.offsetHeight + Math.min(innerHeight * .2, 160);
    const next = chapters.find(({section}) => {
      const box = section.getBoundingClientRect();
      return box.top <= y && box.bottom > y;
    })?.link;
    if (next === active) return;
    active?.removeAttribute('aria-current');
    next?.setAttribute('aria-current', 'location');
    active = next;
  }
  window.addEventListener('scroll', update, {passive:true});
  window.addEventListener('resize', update);
  new ResizeObserver(update).observe($('main'));
  update();
}
setupChapterNav();

const icons = {
  play: '<path d="M6 3L21 12 6 21Z" fill="currentColor"/>',
  pause: '<path d="M7 4V20M17 4V20" stroke="currentColor" stroke-width="4"/>',
};
function icon(button, name) {
  button.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true">'+icons[name]+'</svg>';
  button.setAttribute('aria-label',name+' videos');
  button.title=name[0].toUpperCase()+name.slice(1);
}
// Comparison assets are encoded at 4×. Keep timestamps and example splits in media seconds.
const comparisonRate = 2 / 4;
for (const group of document.querySelectorAll('.player')) {
  const toggle=document.createElement('button');
  toggle.className='clipToggle';
  group.querySelector('figure:last-of-type').append(toggle);
  const videos = [...group.querySelectorAll('video')];
  let paused = matchMedia('(prefers-reduced-motion: reduce)').matches, visible=false, frame;
  let duration=0, start=0, offset=0, running=false;
  function stop(){
    if(running) offset=(performance.now()-start)/1000;
    running=false;
    cancelAnimationFrame(frame);
    videos.forEach(v=>v.pause());
    icon(toggle,'play');
  }
  const simulation=!!group.closest('.simTasks');
  const holdLast=group.id==='hero'||simulation;
  const rate=simulation?comparisonRate:1;
  function onPlayError(error){
    // A blocked autoplay needs a user gesture. Stop the shared clock until then.
    if(error.name==='NotAllowedError'&&running){
      paused=true;
      stop();
    }
  }
  function tick(){
    let t=(performance.now()-start)/1000*rate;
    if(t>=duration){ start=performance.now(); t=0; }
    for(const v of videos){
      const target=holdLast?Math.min(t,v.duration):t%v.duration;
      if(simulation && v.classList.contains('finished')!==(t>=v.duration)){
        v.classList.toggle('finished',t>=v.duration);
      }
      if(Math.abs(v.currentTime-target)>.16) v.currentTime=target;
      if(v.paused && target<v.duration-.04) v.play().catch(onPlayError);
    }
    frame=requestAnimationFrame(tick);
  }
  function run(){
    if(!visible||paused||running||document.hidden)return;
    // Start downloading a comparison only when the pair comes into view.
    for(const v of videos) if(v.preload==='none') v.preload='auto';
    if(videos.some(v=>v.readyState<1))return;
    duration=Math.max(...videos.map(v=>v.duration));
    start=performance.now()-offset*1000;
    running=true;
    icon(toggle,'pause');
    tick();
  }
  videos.forEach(v=>{
    v.loop=false;
    v.defaultPlaybackRate=v.playbackRate=rate;
    v.onloadedmetadata=()=>{
      v.playbackRate=rate;
      if(videos.every(x=>x.readyState)) duration=Math.max(...videos.map(x=>x.duration));
      run();
    };
  });
  toggle.onclick=()=>{paused=running; if(paused)stop();else run();};
  document.addEventListener('visibilitychange',()=>document.hidden?stop():run());
  stop();
  new IntersectionObserver(([entry])=>{
    visible=entry.isIntersecting;
    if(visible)run();else stop();
  },{threshold:.08}).observe(group);
}
const wall=$('#motionPlayer figure');
const pan=$('.wallPan');
function updatePan(){
  const remaining=wall.scrollWidth-wall.clientWidth;
  pan.hidden=remaining<=1;
  const back=wall.scrollLeft>=remaining-2;
  pan.classList.toggle('back',back);
  pan.textContent=back?'←':'→';
  pan.setAttribute('aria-label',back?'Show left columns':'Show right columns');
}
pan.onclick=()=>wall.scrollTo({
  left:pan.classList.contains('back')?0:wall.scrollLeft+wall.clientWidth,
  behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'
});
wall.addEventListener('scroll',updatePan);
new ResizeObserver(updatePan).observe(wall);
updatePan();

// The three columns share one video clock. Split points are frame indices at 30 fps.
for(const trial of document.querySelectorAll('.trial')){
  const video=trial.querySelector('video');
  video.defaultPlaybackRate=video.playbackRate=comparisonRate;
  const toggle=trial.querySelector('.trialPlay');
  const choices=trial.querySelectorAll('[aria-pressed]');
  const outcomes=trial.querySelectorAll('small');
  const split=Number(trial.dataset.split)/30;
  if(document.fullscreenEnabled||video.webkitEnterFullscreen){
    const expand=document.createElement('button');
    expand.className='expandTrial';
    expand.setAttribute('aria-label','View '+trial.getAttribute('aria-label')+' fullscreen');
    expand.innerHTML='<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M3 8V3h5m4 0h5v5m0 4v5h-5m-4 0H3v-5" stroke="currentColor" fill="none" stroke-width="1.8"/></svg>';
    expand.onclick=()=>{
      if(document.fullscreenEnabled)video.requestFullscreen().catch(()=>{});
      else video.webkitEnterFullscreen();
    };
    toggle.after(expand);
  }
  let paused=matchMedia('(prefers-reduced-motion: reduce)').matches;
  let visible=false, current=-1, pendingIndex=null, loading;
  // Local static previews may lack byte ranges. A blob keeps both examples seekable.
  function prepare(){
    if(!loading){
      loading=fetch(video.src).then(response=>{
        if(!response.ok)throw Error(response.status);
        return response.blob();
      }).then(blob=>{video.src=URL.createObjectURL(blob);}).catch(()=>{video.load();});
    }
    return loading;
  }
  function syncLabels(){
    const index=Number(video.currentTime>=split);
    if(current===index)return;
    current=index;
    choices.forEach((button,i)=>button.setAttribute('aria-pressed',i===index));
    outcomes.forEach(el=>{
      const label=index ? el.dataset.second : el.dataset.first;
      el.dataset.outcome=label;
      el.textContent=label;
    });
  }
  function playback(){
    if(!visible||paused||document.hidden){video.pause();return;}
    prepare().then(()=>{
      if(visible&&!paused&&!document.hidden)return video.play();
    }).catch(err=>{
      if(err.name!=='AbortError')icon(toggle,'play');
    });
  }
  choices.forEach((button,index)=>button.onclick=()=>{
    if(video.readyState>=1){
      video.currentTime=index*split;
      syncLabels();
    }else{
      pendingIndex=index;
      prepare().then(()=>{if(!video.readyState)video.preload='auto';});
    }
    playback();
  });
  toggle.onclick=()=>{paused=!video.paused;playback();};
  icon(toggle,'play');
  video.onplay=()=>icon(toggle,'pause');
  video.onpause=()=>icon(toggle,'play');
  video.onloadedmetadata=()=>{
    video.playbackRate=comparisonRate;
    if(pendingIndex!==null){video.currentTime=pendingIndex*split;pendingIndex=null;}
    syncLabels();
  };
  video.ontimeupdate=video.onseeked=syncLabels;
  document.addEventListener('visibilitychange',playback);
  new IntersectionObserver(([entry])=>{
    visible=entry.isIntersecting;
    playback();
  }).observe(video);
  syncLabels();
}

// Tables 12–15. Retain published averages, including rows without per-suite results.
const fullTwin = {
  label:'Full-Data Training',
  columns:['Clean','Randomized','Mean'],
  data:`π₀|65.92|58.40|62.16
π₀.₅|82.74|76.76|79.75
X-VLA|72.80|72.84|72.82
ABot-M0|86.06|85.08|85.57
LingBot-VA|92.93|91.55|92.24
Fast-WAM|91.88|91.78|91.83
4D-WAM|91.92|90.76|91.34
ScaleMore|91.36|90.84|91.10`
};
const liberoPlus = {
  label:'LIBERO-Plus',
  columns:['Camera','Robot','Language','Light','Background','Noise','Layout','Overall'],
  data:`π₀|13.8|6.0|58.8|85.0|81.4|79.0|68.9|53.6
π₀.₅|78.4|73.6|80.8|96.2|94.1|89.0|84.5|84.4
X-VLA|23.4|89.7|75.7|88.2|96.0|62.7|71.8|71.4
ABot-M0|60.4|67.9|86.4|96.2|91.6|86.4|82.6|80.5
Track4Action|76.6|60.7|87.1|96.3|96.1|88.4|78.7|82.3
Fast-WAM|16.4|44.5|68.9|78.2|53.7|37.7|60.7|51.5
LaMP|64.5|69.6|88.2|95.3|97.4|76.9|73.8|79.3
Being-H0.7|—|—|—|—|—|—|—|82.1
World Pilot|82.8|60.6|87.2|98.6|96.4|93.6|80.5|84.7
ImageWAM|80.8|50.3|91.4|98.1|85.5|93.8|80.5|83.1
4D-WAM|45.15|64.26|90.63|94.29|57.71|69.08|79.21|71.0
π₀.₅ + JEPA Obj.|66.0|82.0|86.5|96.8|96.0|88.3|88.3|86.3
ScaleMore|86.12|88.19|85.17|97.81|98.98|91.88|86.23|90.0`
};
const liberoID = {
  label:'LIBERO Standard',
  columns:['Spatial','Object','Goal','Long','Overall'],
  data:`π₀|98.0|96.8|94.4|88.4|94.4
π₀.₅|98.8|98.2|98.0|92.4|96.9
X-VLA|98.2|98.6|97.8|97.6|98.1
ABot-M0|98.8|99.8|99.0|96.6|98.6
Track4Action|95.0|99.6|97.6|95.8|97.0
Fast-WAM|98.2|100.0|97.0|95.2|97.6
LaMP|99.4|99.8|97.4|96.7|98.3
Being-H0.7|—|—|—|—|99.2
World Pilot|—|—|—|—|98.5
ImageWAM|97.2|99.2|98.8|98.4|98.4
4D-WAM|98.8|99.5|98.6|97.4|98.6
π₀.₅ + JEPA Obj.|99.0|98.0|97.6|96.4|97.8
ScaleMore|98.4|100.0|99.4|97.2|98.8`
};
const liberoPro = {
  label:'LIBERO-PRO',
  columns:['Object','Position','Semantic','Task','Overall'],
  data:`π₀|90.50|0.00|90.50|0.00|45.25
π₀.₅|96.00|20.75|95.75|0.75|53.31
X-VLA|79.00|0.75|96.75|6.75|45.81
ScaleMore|85.75|30.70|97.50|26.25|60.05`
};
const cleanTwin = {
    label:'Clean-Only Training',
    columns:['Clean','Randomized','Mean'],
    data:`π₀|46.42|16.34|31.38
π₀.₅|70.70|46.00|58.35
X-VLA|70.00|39.00|54.50
ABot-M0|57.40|30.36|43.88
LingBot-VA|80.70|34.60|57.65
Fast-WAM|77.80|1.90|39.85
μ₀ †|23.88|2.90|13.39
ImageWAM|84.40|18.30|51.35
4D-WAM|81.50|41.80|61.65
ScaleMore|86.68|61.24|73.96`
};
const roboCasa = {
    label:'Overall success',
    columns:['RoboCasa24'],
    data:`π₀|42.4
π₀.₅|41.4
ABot-M0|54.0
Cosmos Policy|67.1
Being-H0.7|62.1
World Pilot|65.5
μ₀ †|36.1
ScaleMore|70.7`
};
const resultSets = {
  robotwin: [cleanTwin, fullTwin],
  libero: [liberoID, liberoPlus, liberoPro],
  robocasa: [roboCasa]
};
for (const [id, sets] of Object.entries(resultSets)) {
  const notes=[];
  if(sets.some(set=>set.data.includes('—'))) notes.push('— Not reported');
  if(sets.some(set=>set.data.includes('†'))) notes.push('† Reproduced by us');
  document.getElementById(id).querySelector('.matrix').innerHTML=sets.map(scoreTable).join('')+
    (notes.length?'<p class="note">'+notes.join(' · ')+'</p>':'');
}
function scoreTable(info){
  const rows=info.data.split('\n').map(row=>row.split('|'));
  const maxima=info.columns.map((_,i)=>Math.max(...rows.map(row=>Number(row[i+1])).filter(Number.isFinite)));
  return '<div class="dataScroll"><table><caption>'+info.label+'</caption><thead><tr><th>Method</th>'+info.columns.map(c=>'<th>'+c+'</th>').join('')+'</tr></thead><tbody>'+
    rows.map(([name,...values])=>'<tr class="'+(name==='ScaleMore'?'selected':'')+'"><th scope="row">'+name+'</th>'+values.map((v,i)=>'<td>'+ (+v===maxima[i]?'<b>'+v+'</b>':v)+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';
}

// Each clip contains four rows on one clock. Move one column after the
// trajectories finish, reversing at the ends so comparison stays in context.
for (const group of document.querySelectorAll('.trajectoryGroup')) {
  const strip = group.querySelector('.trajectoryCases');
  const [prev, toggle, next] = group.querySelectorAll('button');
  const videos = [...strip.querySelectorAll('video')];
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let paused = reduced, visible = false, direction = 1, timer;
  let current = [];
  const active = () => visible && !paused && !document.hidden;
  function update() {
    prev.disabled = strip.scrollLeft <= 1;
    next.disabled = strip.scrollLeft + strip.clientWidth >= strip.scrollWidth - 1;
    if (toggle.dataset.paused === String(paused)) return;
    toggle.dataset.paused = String(paused);
    icon(toggle, paused ? 'play' : 'pause');
    toggle.setAttribute('aria-label', toggle.title + ' ' + group.querySelector('h3').textContent + ' videos and scrolling');
  }
  function stop() {
    clearTimeout(timer);
    current.forEach(v => v.pause());
  }
  function advance(step) {
    stop();
    const width = strip.firstElementChild.getBoundingClientRect().width + parseFloat(getComputedStyle(strip).columnGap);
    strip.scrollBy({ left: step * width, behavior: reduced ? 'instant' : 'smooth' });
  }
  function play() {
    if (!active()) return;
    const rect = strip.getBoundingClientRect();
    const newRound = !current.length;
    current = videos.filter(video => {
      const r = video.getBoundingClientRect();
      return r.left + r.width / 2 > rect.left && r.left + r.width / 2 < rect.right;
    });
    if (!current.length) return;
    if (newRound || current.some(v => v.ended)) {
      for (const v of current) if (v.currentTime) v.currentTime = 0;
    }
    current.forEach(v => v.play().catch(error => {
      if (error.name === 'NotAllowedError' && active() && current.includes(v)) {
        paused = true;
        stop();
        update();
      }
    }));
  }
  function settle() {
    stop();
    update();
    current = [];
    if (active()) timer = setTimeout(play, 140);
  }
  for (const video of videos) {
    video.onended = () => {
      if (!active() || !current.includes(video) || !current.every(v => v.ended || v.error)) return;
      if (next.disabled) direction = -1;
      if (prev.disabled) direction = 1;
      advance(direction);
    };
  }
  toggle.onclick = () => {
    paused = !paused;
    update();
    if (paused) stop(); else play();
  };
  prev.onclick = () => advance(-1);
  next.onclick = () => advance(1);
  strip.addEventListener('scroll', settle, { passive: true });
  new ResizeObserver(settle).observe(strip);
  document.addEventListener('visibilitychange', () => active() ? play() : stop());
  new IntersectionObserver(([entry]) => {
    visible = entry.intersectionRatio >= .15;
    if (active()) play(); else stop();
  }, { threshold: .15 }).observe(strip);
  update();
}

const citation = $('#citation');
$('#showCitation').onclick=()=>{
  $('#copyResult').textContent='';
  citation.showModal();
};
$('#citation .dismiss').onclick=()=>citation.close();
citation.onclick=e=>{if(e.target===citation) citation.close();};
$('#copyBib').onclick=async()=>{
  const entry=$('#bibEntry');
  try{
    await navigator.clipboard.writeText(entry.textContent);
    $('#copyResult').textContent='Copied';
  }catch{
    const range=document.createRange();
    range.selectNodeContents(entry);
    const selection=window.getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
    $('#copyResult').textContent='Selected. Press ⌘C or Ctrl+C.';
  }
};

// The two detail views share the original 1000 × 760, 30 fps Astribot video.
// Hand-annotated image coordinates, not model outputs or calibrated 3D poses.
function setupPickViews(){
  const video=$('#hero video');
  const object=$('#pickObject').getContext('2d');
  const grasp=$('#pickGrasp').getContext('2d');
  // frame, object centre x/y
  const path=[[0,580,541],[60,580,541],[62,581,533],[64,584,506],[66,595,481],
    [68,617,452],[70,622,450],[72,665,425],[74,722,413],[76,772,409],
    [78,773,409],[80,809,424],[82,830,445],[84,832,470],[88,832,495],
    [90,832,507],[92,832,515],[94,832,542],[96,836,545],[179,836,545]];
  // frame, visible tips of the active gripper (x1,y1,x2,y2)
  const tips=[[0,286,351,393,350],[8,325,351,434,350],[12,340,366,444,359],
    [16,380,386,481,365],[20,420,417,514,394],[24,444,431,527,403],
    [28,476,460,555,430],[32,490,472,572,438],[36,508,497,588,453],
    [40,515,506,596,468],[44,530,535,605,486],[48,536,549,609,500],
    [52,542,552,601,498],[56,554,553,588,501],[60,556,553,587,502],
    [62,556,542,586,495],[64,562,517,589,470],[66,571,489,596,443],
    [68,594,460,617,415],[70,596,460,622,415],[72,638,433,665,390],
    [74,696,420,722,377],[76,747,417,772,374],[78,747,417,772,374],
    [80,783,431,809,389],[82,805,453,830,411],[84,806,478,832,434],
    [88,808,503,832,460],[90,807,514,832,472],[92,807,523,832,480],
    [94,788,530,828,481],[96,784,532,823,479],[100,778,525,819,474],
    [102,773,513,815,464],[104,747,491,793,445],[108,705,474,765,430],
    [112,566,430,654,390],[116,482,414,583,380],[120,350,398,459,375],
    [124,286,392,386,386],[128,281,393,376,396],[132,305,414,408,399],
    [136,324,422,427,414],[140,340,436,441,412],[148,350,438,452,417],
    [160,366,465,466,442],[179,366,465,466,442]];
  function sample(points,t){
    const i=points.findIndex(row=>row[0]>=t);
    if(i<=0)return points[i===0?0:points.length-1].slice(1);
    const a=points[i-1],b=points[i],u=(t-a[0])/(b[0]-a[0]);
    return a.slice(1).map((v,k)=>v+(b[k+1]-v)*u);
  }
  function crop(ctx,source,x,y,w){
    ctx.setTransform(720/w,0,0,720/w,-x*720/w,-y*720/w);
    ctx.drawImage(source,0,0,1000,760);
    ctx.lineCap='round';ctx.lineJoin='round';
  }
  function line(ctx,points,color,width){
    ctx.beginPath();
    for(const [x,y] of points)ctx.lineTo(x,y);
    ctx.strokeStyle='rgba(12,32,40,.48)';ctx.lineWidth=width+2;ctx.stroke();
    ctx.strokeStyle=color;ctx.lineWidth=width;ctx.stroke();
  }
  function dot(ctx,[x,y],color,r){
    ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);
    ctx.fillStyle=color;ctx.fill();ctx.strokeStyle='white';ctx.lineWidth=2.5;ctx.stroke();
  }
  // Weak perspective. Depth is underdetermined in the single view. Assume
  // a 27° elevation and interpolate depth between table and dish anchors.
  const tilt=27*Math.PI/180, c=Math.cos(tilt), s=Math.sin(tilt);
  const offsets=[[-28,-17,14],[-21,-23,-20],[-3,-35,5],[8,-27,29],[15,-22,-25],[29,-17,-5]];
  const trajectory=path.map(([frame,x,y])=>{
    const depth=-30*(x-580)/256;
    return [frame,x-580,depth,36+(541-y-depth*s)/c];
  });
  const add=(a,b)=>a.map((v,i)=>v+b[i]);
  const videoProjection=([x,y,z])=>[580+x,541-y*s-(z-36)*c];
  function render(source,t){
    crop(object,source,445,295,540);
    const center=sample(trajectory,t);
    offsets.forEach(offset=>{
      const track=trajectory.filter(([f])=>f<t).map(([, ...p])=>videoProjection(add(p,offset)));
      const point=videoProjection(add(center,offset));
      line(object,[...track,point],'#53f1dc',2.6);
      dot(object,point,'#008578',5.5);
    });
    // Copy the first view before overlaying the gripper paths.
    grasp.resetTransform();
    grasp.drawImage(object.canvas,0,0);
    grasp.setTransform(object.getTransform());
    grasp.lineCap=grasp.lineJoin='round';
    const end=Math.min(t,96);
    const pair=sample(tips,end);
    for(const k of [0,2]){
      const trail=tips.filter(row=>row[0]<end).map(row=>[row[k+1],row[k+2]]);
      const point=[pair[k],pair[k+1]];
      grasp.globalAlpha=t>96?.78:1;
      line(grasp,[...trail,point],'#ffca46',4);
      if(t<=96)dot(grasp,point,'#ffb317',7);
    }
    grasp.globalAlpha=1;
  }
  const poster=new Image();
  poster.onload=()=>{if(video.readyState<2)render(poster,0)};
  poster.src=video.poster;
  const draw=()=>{if(video.readyState>=2)render(video,Math.round(video.currentTime*30))};
  video.addEventListener('loadeddata',draw);
  video.addEventListener('seeked',draw);
  if(video.requestVideoFrameCallback){
    function next(_,meta){
      render(video,Math.round(meta.mediaTime*30));
      video.requestVideoFrameCallback(next);
    }
    video.requestVideoFrameCallback(next);
  }else{
    video.addEventListener('timeupdate',draw);
  }
  draw();
}
setupPickViews();
