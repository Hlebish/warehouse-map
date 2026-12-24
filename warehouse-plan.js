/* The schematic and the original plan use the same 1277 × 694 coordinates.
   A physical bay represents five shelf levels. S1 has only A–E, drawn to
   the right of the S1 aisle in the original plan. */
(function (root) {
  "use strict";
  const aisles = [175, 411, 638, 866, 1103];
  const rackCenters = [[246], [337,483], [571,709], [795,936], [1030,1175]];
  const rows = [0,640,575,519,316,282,248,214,180,146,112];
  const bays = [];
  rackCenters.forEach((sides, i) => sides.forEach((x, side) => {
    const s = "S" + (i+1);
    const levels = side ? "FGHJK" : "ABCDE";
    for (let n=1; n<=10; n++) {
      bays.push({
        s, n, x, y:rows[n], aisle:aisles[i], levels,
        cells:Array.from(levels, l=>({s, l, n:String(n), a:`${s}-${l}-${n}`}))
      });
    }
  }));

  function routePath(bay) {
    const end = bay.x + (bay.x > bay.aisle ? -36 : 36);
    return `M66 427 H${bay.aisle} V${bay.y} H${end}`;
  }

  function drawing() {
    const label = (x,y,text,style="") =>
      `<text x="${x}" y="${y}" text-anchor="middle" dominant-baseline="central" class="${style}">${text}</text>`;
    return `<defs>
        <pattern id="dots" width="19" height="19" patternUnits="userSpaceOnUse"><circle cx="3" cy="3" r="1.4"/></pattern>
        <pattern id="lines" width="12" height="12" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><path d="M0 0V12" stroke-width="5"/></pattern>
      </defs>
      <rect width="1277" height="694" fill="url(#dots)"/>
      <path class="wall" d="M34 366V20H1243V674H34V491" stroke-width="9" fill="none"/>
      <rect x="48" y="34" width="74" height="318" rx="10" fill="url(#lines)"/>
      <g transform="translate(85 193) rotate(-90)">${label(0,0,"РАМПА","area")}</g>
      <rect class="photo" x="52" y="510" width="145" height="145" rx="15" stroke-width="3" stroke-dasharray="9 7"/>
      <path class="camera" d="M104 551h12l5-7h9l5 7h11v29h-42z M132 565a7 7 0 1 1-14 0a7 7 0 1 1 14 0" fill="none" stroke-width="3" stroke-linejoin="round"/>
      ${label(124,611,"Фотозона","area")}
      <path class="walkway" d="M25 427H1217" stroke-width="56"/>
      <path class="lane" d="M114 427H1217" stroke-width="2" stroke-dasharray="12 10"/>
      ${label(67,380,"Вход","entry")}
      <path class="entry" d="M18 420h41v-11l21 18-21 18v-11H18z"/>
      ${aisles.map((x,i)=>`
        <rect class="aisle" x="${x-35}" y="45" width="70" height="43" rx="12"/>
        ${label(x,66,"S"+(i+1),"street-label")}
        <path class="lane" d="M${x} 110V354M${x} 496V649" stroke-width="2" stroke-dasharray="10 9"/>
        <path class="camera" d="M${x-10} 382l10-10 10 10M${x-10} 471l10 10 10-10" fill="none" stroke-width="3"/>
      `).join("")}
      ${bays.filter(b=>b.n===10).map(b=>`
        ${label(b.x,66,b.levels==="ABCDE"?"A–E":"F–K","levels")}
        <rect class="frame" x="${b.x-32}" y="91" width="64" height="246" rx="7"/>
        <rect class="frame" x="${b.x-32}" y="491" width="64" height="173" rx="7"/>
      `).join("")}`;
  }

  function create({pick, openCell, chooseStreet, storedLayout}) {
    const el = id => document.getElementById(id);
    const plan=el("warehousePlan"), layer=el("warehousePlanZoom"), scheme=el("scheme");
    const route=el("route"), original=el("originalPlan"), focus=el("focusCell");
    const legend=el("miniMapLegend"), markers=el("planMarkers");
    let active=null, matched=new Set();
    const byAddress=new Map();
    const zoom=setupZoom(plan,layer,el);
    scheme.innerHTML=drawing();
    function place(node,x,y) {
      node.style.left=100*x/1277+"%";
      node.style.top=100*y/694+"%";
      markers.append(node);
      return node;
    }
    const buttons=bays.map(bay=>{
      const button=document.createElement("button");
      button.type="button";
      button.className="bay";
      button.innerHTML=`<b>${bay.n}</b><span class="slots">${'<i></i>'.repeat(5)}</span>`;
      button.addEventListener("click",()=>{
        const hits=bay.cells.filter(cell=>matched.has(cell.a));
        if (hits.length===1) openCell(hits[0]);
        else pick(bay,hits);
      });
      bay.cells.forEach(cell=>byAddress.set(cell.a,{cell,bay,button}));
      return place(button,bay.x,bay.y);
    });
    const streetButtons=aisles.map((x,i)=>{
      const button=document.createElement("button");
      button.className="aisle-link";
      button.textContent="S"+(i+1);
      button.title="Показать ячейки улицы "+button.textContent;
      button.setAttribute("aria-label",button.title);
      button.onclick=()=>chooseStreet(button.textContent);
      return place(button,x,66);
    });
    function changeLayout(mode) {
      if(mode==="original" && !original.hasAttribute("src"))original.src="warehouse-plan.png";
      original.hidden=mode!=="original";
      scheme.toggleAttribute("hidden",mode==="original");
      plan.dataset.layout=mode;
      el("planStyle").querySelectorAll("button").forEach(btn=>btn.setAttribute("aria-pressed",String(btn.dataset.layout===mode)));
      streetButtons.forEach(btn=>{btn.style.top=100*(mode==="original"?396:66)/694+"%";});
      storedLayout.save(mode);
    }
    el("planStyle").onclick=e=>{
      const mode=e.target.closest("button")?.dataset.layout;
      if(mode)changeLayout(mode);
    };
    original.onerror=()=>{
      changeLayout("scheme");
      showAppToast("Не удалось открыть исходный план");
    };
    changeLayout(storedLayout.read()==="original"?"original":"scheme");
    function updateStock(data) {
      bays.forEach((bay,i)=>{
        const button=buttons[i];
        let occupied=0;
        bay.cells.forEach(({s,l,n},slot)=>{
          const filled=!!String(data[s][l][n]||"").trim();
          button.lastElementChild.children[slot].classList.toggle("used",filled);
          if(filled)occupied++;
        });
        button.dataset.occupied=occupied;
      });
    }
    function draw() {
      bays.forEach((bay,i)=>{
        const button=buttons[i];
        const hits=bay.cells.filter(cell=>matched.has(cell.a));
        const current=hits.find(cell=>cell.a===active);
        const title=hits.length ? hits.map(c=>c.a).join(", ") :
          `${bay.s} · ячейка ${bay.n} · полки ${bay.levels[0]}–${bay.levels[4]} · занято ${button.dataset.occupied} из 5`;
        button.setAttribute("aria-label",title);
        button.title=title;
        button.classList.toggle("hit",!!hits.length);
        button.classList.toggle("active",!!current);
        button.firstElementChild.textContent=current ? current.l+bay.n :
          hits.length===1 ? hits[0].l+bay.n : hits.length ? `${bay.n} ×${hits.length}` : bay.n;
      });
      focus.hidden=!active;
      route.innerHTML="";
      if(active) {
        const {bay,cell}=byAddress.get(active);
        route.innerHTML=`<path d="${routePath(bay)}" class="route-back"/><path d="${routePath(bay)}" class="route-line"/>`;
        legend.textContent=`Вход → ${cell.s} → полка ${cell.l} → ячейка ${cell.n}`;
        focus.textContent="Открыть "+active;
      } else {
        legend.textContent=matched.size ? `Адресов на плане · ${matched.size}. Нажмите на метку для выбора.` :
          "Нажмите на номер, чтобы выбрать полку, или на улицу для просмотра ячеек.";
      }
    }
    function updateMatches(results,resetView) {
      matched=new Set(results.map(x=>x.a).filter(a=>byAddress.has(a)));
      if(resetView || !matched.has(active))active=matched.size===1 ? [...matched][0] : null;
      if(resetView)zoom.reset();
      draw();
    }
    function locate(a) {
      const location=byAddress.get(a);
      if(!location || !matched.has(a))return false;
      active=a;
      draw();
      zoom.locate(location.bay);
      return true;
    }
    focus.onclick=()=>{if(active)openCell(byAddress.get(active).cell);};
    return {updateStock,updateMatches,locate};
  }

  function setupZoom(plan,layer,el) {
    const pointers=new Map();
    let x=0,y=0,scale=1,start=null,moved=false;
    const limit=z=>Math.max(1,Math.min(z,5));
    function apply(){
      const w=plan.clientWidth,h=plan.clientHeight;
      x=Math.min(0,Math.max(x,w*(1-scale)));
      y=Math.min(0,Math.max(y,h*(1-scale)));
      layer.style.transform=`translate3d(${x}px,${y}px,0) scale(${scale})`;
      plan.classList.toggle("zoomed",scale>1);
      el("zoomReset").textContent=Math.round(scale*100)+"%";
      el("zoomIn").disabled=scale>=5;
      el("zoomOut").disabled=scale<=1;
    }
    function reset(){x=y=0;scale=1;apply();}
    function step(delta,cx=plan.clientWidth/2,cy=plan.clientHeight/2){
      const next=limit(scale+delta);
      x=cx-(cx-x)*next/scale;
      y=cy-(cy-y)*next/scale;
      scale=next;
      apply();
    }
    function locate(bay){
      if(plan.clientWidth<760)scale=Math.max(scale,Math.min(3.5,970/plan.clientWidth));
      x=plan.clientWidth*(.5-(bay.x+bay.aisle)/2/1277*scale);
      y=plan.clientHeight*(.5-bay.y/694*scale);
      apply();
    }
    el("zoomIn").onclick=()=>step(.5);
    el("zoomOut").onclick=()=>step(-.5);
    el("zoomReset").onclick=reset;
    plan.addEventListener("wheel",e=>{
      if(!e.altKey)return;
      e.preventDefault();
      const rect=plan.getBoundingClientRect();
      step(e.deltaY<0 ? .5 : -.5,e.clientX-rect.left,e.clientY-rect.top);
    },{passive:false});
    function sample(){
      const [a,b=a]=pointers.values(), rect=plan.getBoundingClientRect();
      return {cx:(a.clientX+b.clientX)/2-rect.left,cy:(a.clientY+b.clientY)/2-rect.top,
        d:Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY),x,y,scale};
    }
    plan.addEventListener("pointerdown",e=>{
      if(e.button!==0 || pointers.size>=2)return;
      if(!pointers.size)moved=false;
      pointers.set(e.pointerId,e);
      start=sample();
      if(pointers.size===2)moved=true;
    });
    plan.addEventListener("pointermove",e=>{
      if(!pointers.has(e.pointerId))return;
      pointers.set(e.pointerId,e);
      const next=sample();
      if(!moved && Math.hypot(next.cx-start.cx,next.cy-start.cy)<6)return;
      moved=true;
      if(!plan.hasPointerCapture(e.pointerId))plan.setPointerCapture(e.pointerId);
      scale=start.d ? limit(start.scale*next.d/start.d) : start.scale;
      x=next.cx-(start.cx-start.x)*scale/start.scale;
      y=next.cy-(start.cy-start.y)*scale/start.scale;
      apply();
    });
    function release(e){
      if(!pointers.delete(e.pointerId))return;
      start=pointers.size?sample():null;
    }
    for(const name of ["pointerup","pointercancel","pointerleave"])plan.addEventListener(name,release);
    plan.addEventListener("click",e=>{
      if(moved && e.detail){e.preventDefault();e.stopPropagation();}
    },true);
    if(typeof ResizeObserver!=="undefined")new ResizeObserver(apply).observe(plan);
    return {reset,locate};
  }
  const api={bays,routePath,create};
  if(typeof module!=="undefined" && module.exports)module.exports=api;
  else root.WarehousePlan=api;
})(globalThis);
