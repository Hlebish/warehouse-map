const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const vm=require('node:vm');
const {bays,routePath}=require('../warehouse-plan.js');
const html=readFileSync(join(__dirname,'..','index.html'),'utf8');

test('every visible address has one bay and S1 has only five levels',()=>{
  assert.equal(bays.length,90);
  const expected=new Set();
  for(let i=1;i<=5;i++)for(const l of i===1?'ABCDE':'ABCDEFGHJK'){
    for(let n=1;n<=10;n++)expected.add(`S${i}-${l}-${n}`);
  }
  for(const bay of bays){
    assert.equal(bay.cells.length,5);
    for(const cell of bay.cells){
      assert.equal(cell.s,bay.s);
      assert.equal(Number(cell.n),bay.n);
      assert.ok(expected.delete(cell.a),cell.a+' is duplicated or unknown');
    }
  }
  assert.equal(expected.size,0);
});

test('paths stay in the correct aisle and end beside the rack',()=>{
  const seen=new Set();
  for(const bay of bays){
    const key=bay.x+'-'+bay.y;
    assert.ok(!seen.has(key));
    seen.add(key);
    const x=[175,411,638,866,1103][Number(bay.s[1])-1];
    const dir=bay.s==='S1'||bay.levels==='FGHJK'?1:-1;
    assert.equal(Math.sign(bay.x-x),dir);
    assert.equal(routePath(bay),`M66 427 H${x} V${bay.y} H${bay.x-dir*36}`);
    assert.equal(bay.y<427,bay.n>=4);
  }
});

test('all local scripts and inline code parse as classic scripts',()=>{
  const context=vm.createContext({});
  for(const match of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)){
    const [,attrs,body]=match;
    const src=attrs.match(/src="([^"]+)"/)?.[1];
    if(src?.startsWith('https://'))continue;
    const code=src?readFileSync(join(__dirname,'..',src.split('?')[0]),'utf8'):body;
    const script=new vm.Script(code,{filename:src||'index.html'});
    if(src)script.runInContext(context);
  }
});

test('assignment accepts valid lists and rejects partial or invalid input',()=>{
  const context=vm.createContext({
    leftLetters:[...'ABCDE'],data:{},address:(...args)=>args.join('-')
  });
  function part(start,end){
    const a=html.indexOf(start),b=html.indexOf(end,a);
    assert.ok(a>=0 && b>a);
    return html.slice(a,b);
  }
  vm.runInContext(part('function findAddressResults(','function articleLineMatchesQuery(')+
    part('function assignmentAddresses(','function renderAssignment('),context);
  const parse=v=>Array.from(context.assignmentAddresses(v));
  assert.deepEqual(parse('S2, A3, A4, A4; S5-K-10'),['S2-A-3','S2-A-4','S5-K-10']);
  assert.deepEqual(parse('(S1, E9) (S3, F10)'),['S1-E-9','S3-F-10']);
  assert.deepEqual(parse('с3-а-2'),['S3-A-2']);
  for(const bad of ['S1-F-1','A3','S2-A-2 S1-K-2','S5 A11','S5 I5','S3-A-1 S4','S3-A-1 ?','S0 A1','S3-A-100']){
    assert.deepEqual(parse(bad),[],bad);
  }
});
