/* View state only. All inventory mutations still go through the app's save flows. */
const element = id => document.getElementById(id);
const icon = name => `<svg aria-hidden="true" class="ico"><use href="#i-${name}"/></svg>`;
const preference = key => ({
  read(){try{return localStorage.getItem(key);}catch{return null;}},
  save(value){try{localStorage.setItem(key,value);}catch{/* private browsing */}}
});
let floorPlan;
let selectedStreet="", gridMode="all", lastQuery="", resultLimit=40, exactOnly=false;
let matches=[], visibleMatches=[], picked=null, pinned=[];
const smooth = () => matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth";
function reveal(node){
  const header=element("search").closest("header");
  const top=node.getBoundingClientRect().top+window.scrollY-(getComputedStyle(header).position==="sticky"?header.offsetHeight:0)-12;
  window.scrollTo({top:Math.max(0,top),behavior:smooth()});
}
function scrollToMap(){reveal(element("miniMapWrap"));}
function scrollToWarehouseCells(){reveal(element("cellsSection"));}
function focusAppSearch(){
  window.scrollTo({top:0,behavior:"instant"});
  element("search").focus({preventScroll:true});
  element("search").select();
}
function clearSearch(){
  clearTimeout(searchRenderTimer);
  element("search").value="";
  doSearch();
  focusAppSearch();
}
function showResultOnMap(s,l,n){
  if(!floorPlan.locate(address(s,l,n))){
    showAppToast("Результаты изменились. Повторите поиск.");
    return;
  }
  element("search").blur();
  const marker=document.querySelector(".bay.active");
  const header=document.querySelector("header");
  const top=getComputedStyle(header).position==="sticky"?header.offsetHeight:0;
  const usable=innerHeight-top-element("bottomNav").offsetHeight;
  if(marker && element("miniMapWrap").offsetHeight>usable){
    const center=window.scrollY+marker.getBoundingClientRect().top+marker.getBoundingClientRect().height/2;
    window.scrollTo({top:center-top-usable/2,behavior:smooth()});
  }else scrollToMap();
}
function locateCurrentCell(){
  if(!current)return;
  const {s,l,n}=current;
  closeModal();
  if(current)return;
  if(!visibleMatches.some(row=>row.a===address(s,l,n))){
    element("search").value=address(s,l,n);
    doSearch();
  }
  showResultOnMap(s,l,n);
}
function resultView(found,raw){
  const changed=raw!==lastQuery;
  if(changed){exactOnly=false;resultLimit=40;}
  lastQuery=raw;
  matches=found;
  const exact=found.filter(x=>x.score===10002);
  const canFilter=exact.length>0 && exact.length<found.length;
  if(!canFilter)exactOnly=false;
  visibleMatches=exactOnly?exact:matches;
  const addresses=new Set(visibleMatches.filter(x=>x.s).map(x=>x.a));
  const results=element("results");
  results.hidden=!raw;
  element("overviewStats").hidden=!!raw;
  element("clearSearch").hidden=!raw;
  element("search").parentNode.classList.toggle("has-text",!!raw);
  element("cellFilter").querySelector('[value="matched"]').disabled=!addresses.size;
  if(!addresses.size && gridMode==="matched")gridMode="all";
  const previousScroll=results.querySelector(".result-list")?.scrollTop||0;
  if(!raw)results.replaceChildren();
  else {
    const head=`<div class="results-head"><h2 role="status">Найдено · ${visibleMatches.length}</h2>
      ${canFilter?`<button id="exactOnly" aria-pressed="${exactOnly}">Точно · ${exact.length}</button>`:""}</div>`;
    const more=visibleMatches.length-resultLimit;
    const rows=visibleMatches.length ?
      visibleMatches.slice(0,resultLimit).map(searchResultMarkup).join("")+
        (more>0?`<button class="more" id="nextResults">Ещё ${Math.min(more,40)} из ${more}</button>`:""):
      '<div class="empty"><strong>Совпадений нет</strong><p>Проверьте артикул или введите адрес, например S2-A-3.</p><button onclick="clearSearch()">Очистить поиск</button></div>';
    results.innerHTML=head+`<div class="result-list">${rows}</div>`;
    if(!changed)results.querySelector(".result-list").scrollTop=previousScroll;
  }
  syncSearchHighlights(visibleMatches);
  floorPlan.updateMatches(visibleMatches,changed);
  applyGridFilters();
}

function render(){
  const map=element("map");
  if(!map.children.length){
    for(let i=1;i<=5;i++){
      const s="S"+i;
      const box=document.createElement("section");
      box.className="street";
      box.dataset.street=s;
      box.innerHTML=`<h3>${s}<small></small></h3><div class="sides"></div>`;
      for(const side of i===1?[leftLetters]:[leftLetters,rightLetters]){
        const group=document.createElement("div");
        group.className="side";
        group.innerHTML=`<h4>${i===1?"Полки A–E":side===leftLetters?"Слева · A–E":"Справа · F–K"}</h4>`;
        for(const l of side){
          const row=document.createElement("div");
          row.className="shelf";
          row.innerHTML=`<strong>${l}</strong><div class="cells"></div>`;
          for(let n=1;n<=10;n++){
            const btn=document.createElement("button");
            btn.className="cell";
            btn.id="cell-"+address(s,l,n);
            btn.innerHTML=`<b>${n}</b>`;
            btn.onclick=()=>openModal(s,l,String(n));
            row.lastElementChild.append(btn);
          }
          group.append(row);
        }
        box.lastElementChild.append(group);
      }
      map.append(box);
    }
  }
  let total=0;
  const summaries=[];
  for(const street of map.children){
    const s=street.dataset.street;
    const cells=street.querySelectorAll(".cell");
    let occupied=0;
    for(const cell of cells){
      const addr=cell.id.slice(5), [,l,n]=addr.split("-");
      const val=String(data[s][l][n]||"").trim();
      if(val)occupied++;
      cell.classList.toggle("filled",!!val);
      cell.title=addr+" · "+(val||"свободно");
      cell.setAttribute("aria-label",addr+(val?" занято":" свободно"));
    }
    street.querySelector("h3 small").textContent=occupied+" / "+cells.length;
    summaries.push(`<button data-street="${s}" title="Открыть улицу ${s}" aria-label="${s}, занято ${occupied} из ${cells.length}">
      <b>${s}</b><span class="meter"><i style="width:${occupied*100/cells.length}%"></i></span>
      <span><b>${occupied}</b> / ${cells.length}</span>${icon("next")}</button>`);
    total+=occupied;
  }
  element("streetStats").innerHTML=summaries.join("");
  element("stats").innerHTML=`<b>${total}</b> из 450 занято · <b>${450-total}</b> свободно`;
  element("percentage").textContent=Math.round(total/450*100)+"%";
  floorPlan.updateStock(data);
  renderSpecial();
  applyGridFilters();
  if(picked)renderPicker();
  if(assignment && !assignment.busy)renderAssignment();
  if(element("moveModal").style.display==="flex")previewMove();
}
function renderSpecial(){
  for(const type of ["resale","defect"]){
    const lines=linesOf(specialData[type]);
    element(type+"Preview").textContent=lines.length;
    element(type+"Cell").title=lines.slice(0,4).join("\n");
  }
}
function applyGridFilters(){
  const map=element("map");
  map.classList.toggle("single",!!selectedStreet);
  element("cellFilter").value=gridMode;
  element("streetFilter").querySelectorAll("button").forEach(btn=>{
    btn.setAttribute("aria-pressed",String(btn.dataset.street===selectedStreet));
  });
  let count=0;
  for(const street of map.children){
    street.hidden=!!selectedStreet && street.dataset.street!==selectedStreet;
    for(const cell of street.querySelectorAll(".cell")){
      const visible=gridMode==="all" || (gridMode==="matched"?cell.classList.contains("search-hit"):
        cell.classList.contains("filled")===(gridMode==="filled"));
      cell.disabled=!visible;
      if(visible && !street.hidden)count++;
    }
  }
  element("visibleCount").textContent=count;
  element("emptyGrid").hidden=count>0;
  element("resetFilters").hidden=gridMode==="all"&&!selectedStreet;
}
function chooseStreet(s){
  selectedStreet=s;
  gridMode="all";
  applyGridFilters();
  scrollToWarehouseCells();
}

function openPlanCell({s,l,n}){openModal(s,l,n);}
function pickBay(bay,hits){
  picked={bay,hits};
  renderPicker();
  element("pickerModal").style.display="flex";
}
function renderPicker(){
  const {bay,hits}=picked;
  element("pickerTitle").textContent=`${bay.s} · ячейка ${bay.n} · выберите полку`;
  element("pickerRows").innerHTML=bay.cells.map(({s,l,n,a})=>{
    const value=linesOf(data[s][l][n]);
    return `<button data-level="${l}" class="${hits.some(c=>c.a===a)?"match":""}">
      <strong>${a}</strong><span>${esc(value[0]||"Свободно")}${value.length>1?` · +${value.length-1}`:""}</span>${icon("next")}</button>`;
  }).join("");
}
function closePicker(){picked=null;element("pickerModal").style.display="none";}
function openHelp(){element("helpModal").style.display="flex";}
function closeHelp(){element("helpModal").style.display="none";}

function favoritesKey(){return "warehouseMapFavorites:"+auth.currentUser.uid;}
function loadFavorites(){
  let saved;
  try{saved=JSON.parse(preference(favoritesKey()).read());}catch{}
  pinned=Array.isArray(saved)?[...new Set(saved.filter(a=>typeof a==="string"&&findAddressResults(a)[0]?.a===a))]:[];
  renderFavorites();
}
function renderFavorites(){
  const box=element("quickAccess");
  box.hidden=!pinned.length;
  box.innerHTML=icon("star")+"Избранное"+pinned.map(a=>`<button data-address="${esc(a)}">${esc(a)}</button>`).join("");
  if(current){
    const btn=element("favoriteCell"),on=pinned.includes(address(current.s,current.l,current.n));
    btn.setAttribute("aria-pressed",String(on));
    btn.title=on?"Убрать из избранного":"В избранное";
    btn.setAttribute("aria-label",btn.title);
  }
}
function toggleFavorite(){
  if(!current)return;
  const addr=address(current.s,current.l,current.n);
  pinned=pinned.includes(addr)?pinned.filter(a=>a!==addr):[addr,...pinned];
  const key=preference(favoritesKey());
  key.save(JSON.stringify(pinned));
  renderFavorites();
  showAppToast(key.read()!==JSON.stringify(pinned)?"Избранное доступно до перезагрузки":
    pinned.includes(addr)?addr+" в избранном":addr+" убрана из избранного");
}
async function copyText(value){
  if(!value)return;
  try{
    await navigator.clipboard.writeText(value);
    showAppToast("Скопировано");
  }catch{prompt("Скопируйте текст",value);}
}
function dirtyEditor(){
  return (current && element("content").value.trim()!==cellEditBaseline.trim()) ||
    (currentSpecial && element("specialContent").value.trim()!==specialEditBaseline.trim());
}
function previewMove(){
  const from=getMoveSource(),to=getMoveDestination();
  const target=address(to.s,to.l,to.n);
  const lines=linesOf(data[to.s][to.l][to.n]);
  const same=target===address(from.s,from.l,from.n);
  const label=element("moveItem").selectedOptions[0]?.textContent;
  const duplicate=lines.includes(label);
  element("movePreview").textContent=target+" · "+(same?"выберите другую ячейку":
    duplicate?"такая строка уже есть. Проверьте количество.":
    lines.length?`занято, строк — ${lines.length}. Деталь добавится в конец.`:"свободно");
  element("moveSubmit").disabled=same||!element("moveItem").value||movePending;
}

function themeUi(){
  const dark=document.body.classList.contains("dark");
  for(const id of ["themeNavBtn","themeMobile"]){
    const b=element(id);
    b.title=dark?"Светлая тема":"Тёмная тема";
    b.setAttribute("aria-label",b.title);
    b.innerHTML=icon(dark?"sun":"theme")+(id==="themeMobile"?"Тема":"");
  }
}
function toggleDarkTheme(){
  const dark=document.body.classList.toggle("dark");
  preference("warehouseDarkTheme").save(dark?"1":"0");
  themeUi();
}

function setupWarehouseUi(){
  floorPlan=WarehousePlan.create({pick:pickBay,openCell:openPlanCell,chooseStreet,storedLayout:preference("warehousePlanLayout")});
  document.body.classList.toggle("dark",preference("warehouseDarkTheme").read()==="1");
  themeUi();
  element("clearSearch").onclick=clearSearch;
  element("results").addEventListener("click",e=>{
    if(e.target.id==="nextResults"){
      resultLimit+=40;
      resultView(matches,lastQuery);
    }else if(e.target.id==="exactOnly"){
      exactOnly=!exactOnly;
      resultLimit=40;
      resultView(matches,lastQuery);
      element("results").querySelector(".result-list").scrollTop=0;
    }
  });
  element("pickerRows").onclick=e=>{
    const l=e.target.closest("button")?.dataset.level;
    if(!l || !picked)return;
    const cell=picked.bay.cells.find(c=>c.l===l);
    closePicker();
    openPlanCell(cell);
  };
  element("quickAccess").onclick=e=>{
    const a=e.target.closest("button")?.dataset.address;
    if(a)openModal(...a.split("-"));
  };
  element("streetStats").onclick=e=>{
    const btn=e.target.closest("button");
    if(btn)chooseStreet(btn.dataset.street);
  };
  element("streetFilter").onclick=e=>{
    if(!e.target.matches("button"))return;
    selectedStreet=e.target.dataset.street;
    applyGridFilters();
  };
  element("cellFilter").onchange=e=>{gridMode=e.target.value;applyGridFilters();};
  element("resetFilters").onclick=()=>chooseStreet("");
  element("moveModal").addEventListener("change",previewMove);
  element("itemMetaList").onclick=e=>{
    const btn=e.target.closest("[data-copy]");
    if(btn)copyText(btn.dataset.copy);
  };
  element("search").addEventListener("keydown",e=>{
    if(e.isComposing||!remoteLoaded)return;
    if(e.key==="Escape"){e.preventDefault();clearSearch();return;}
    if(e.key!=="Enter" || !element("search").value.trim())return;
    e.preventDefault();
    clearTimeout(searchRenderTimer);
    doSearch();
    element("search").blur();
    const first=visibleMatches[0];
    if(first?.s)showResultOnMap(first.s,first.l,first.n);
    else if(first?.special)openSpecial(first.special);
    else if(first?.unaddressed)openUnaddressedModal(first.v);
    else reveal(element("results"));
  });
  const menu=element("toolsMenu");
  document.addEventListener("click",e=>{
    if(!menu.contains(e.target)||e.target.closest("button"))menu.open=false;
  });
  document.addEventListener("keydown",e=>{
    if(document.body.classList.contains("locked")||e.isComposing)return;
    if(e.key==="Escape" && menu.open)menu.open=false;
    if(topDialog()){
      if((e.ctrlKey||e.metaKey) && e.key==="Enter" && !e.repeat){
        e.preventDefault();
        if(topDialog().id==="modal")saveCell();
        if(topDialog().id==="specialModal")saveSpecial();
      }
      return;
    }
    if(e.key==="/"&&!e.ctrlKey&&!e.altKey&&!e.metaKey && !e.target.matches("input,textarea,select")){
      e.preventDefault();menu.open=false;focusAppSearch();
    }
  });
  window.addEventListener("beforeunload",e=>{
    if(dirtyEditor()||cellSavePending||specialSavePending||movePending||assignment?.busy||cellPendingJournals.size||specialPendingJournals.size){
      e.preventDefault();e.returnValue=true;
    }
  });
}

let dialogOrder=[];
function topDialog(){
  return dialogOrder.find(node=>node.style.display==="flex");
}
function setupDialogFocus(ids){
  dialogOrder=ids.map(element);
  let previous=null,returnTo=null;
  const update=()=>{
    const current=topDialog();
    if(current===previous)return;
    if(!previous && current)returnTo=document.activeElement;
    previous=current;
    document.body.classList.toggle("show-dialog",!!current);
    for(const node of document.querySelectorAll("main,header,#bottomNav"))node.inert=!!current;
    for(const node of dialogOrder)node.inert=node!==current;
    if(current){
      const dialog=current.firstElementChild;
      dialog.scrollTop=0;
      dialog.focus({preventScroll:true});
    }else{
      if(returnTo?.isConnected && returnTo!==element("search"))returnTo.focus({preventScroll:true});
      returnTo=null;
    }
  };
  const observer=new MutationObserver(update);
  for(const node of dialogOrder){
    const dialog=node.firstElementChild;
    const title=dialog.querySelector("h2");
    if(!title.id)title.id=node.id+"Heading";
    dialog.tabIndex=-1;
    dialog.setAttribute("role","dialog");
    dialog.setAttribute("aria-modal","true");
    dialog.setAttribute("aria-labelledby",title.id);
    observer.observe(node,{attributes:true,attributeFilter:["style"]});
  }
  document.addEventListener("keydown",e=>{
    const overlay=topDialog();
    if(!overlay || e.key!=="Tab")return;
    const items=[...overlay.querySelectorAll("input,button,select,textarea,[tabindex='0']")]
      .filter(node=>!node.disabled&&node.getClientRects().length);
    if(!items.length){e.preventDefault();return;}
    const first=items[0],last=items[items.length-1];
    if(e.shiftKey && [first,overlay.firstElementChild].includes(document.activeElement)){
      e.preventDefault();last.focus();
    }else if(!e.shiftKey && document.activeElement===last){
      e.preventDefault();first.focus();
    }
  });
}
