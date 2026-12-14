import {input} from './inputs.js'
export const theme='industrial',title='Configure a quote',table='Feasible alternatives',columns=['Assembly','Quote','Pricing'],start='Load a product catalogue',intro='Choose a catalogue, inventory counts, compatibility rules and price settings. Unit prices are integer Canadian cents. Adjust quantity and preserve selected options in the configurator.'
export function fields(root,d,change){
 input(root,'Catalogue · JSON','file','',t=>{Object.assign(d,JSON.parse(t));change()})
 for(let [key,label] of [['quantity','Units'],['tax_bps','Tax · basis points'],['discount_bps','Discount · basis points']])input(root,label,'number',d[key]||0,v=>{d[key]=v;change()})
}
let dispose
export async function stage(root,j,{el,button,save,write}){
 if(dispose)dispose()
 let d=structuredClone(j.source),holder=el(root,'div'),controls=el(root,'div')
 el(controls,'small','Lock a selection to keep it in every quote')
 let draw=()=>{}
 for(let key of Object.keys(d.selected)){
  let label=el(controls,'label',key),select=el(label,'select')
  for(let part of d.parts.filter(p=>p.group===key))el(select,'option',part.sku).value=part.sku
  select.value=d.selected[key];select.onchange=()=>{d.selected[key]=select.value;draw()}
  let lock=el(label,'input');lock.type='checkbox';lock.checked=d.locked?.includes(key);lock.title='Lock '+key
  lock.onchange=()=>{let locks=new Set(d.locked);if(lock.checked)locks.add(key);else locks.delete(key);d.locked=[...locks]}
 }
 let qty=input(controls,'Quantity','number',d.quantity||1,v=>d.quantity=v);qty.min=1;qty.style.width='106px'
 let explode=input(controls,'Exploded view','range',65,()=>{});explode.oninput=()=>draw()
 if(write())button(controls,'Recalculate quote',()=>save(d),'primary')
 el(controls,'p','Drag to rotate. The illustration shows fit and placement only. Prices and stock are examples.')
 let T=await import('./three.module.js')
 let renderer
 try{renderer=new T.WebGLRenderer({antialias:true})}catch{
  el(holder,'p','3D unavailable · component list').style.color='white'
  for(let v of Object.values(d.selected))el(holder,'p',v).style.color='white'
  return
 }
 let scene=new T.Scene(),camera=new T.OrthographicCamera(-4,4,3,-3,.01,100)
 camera.position.set(5,4,6);camera.lookAt(0,0,0)
 scene.background=new T.Color(0x222829)
 let model=new T.Group();scene.add(model)
 scene.add(new T.HemisphereLight(0xffffff,0xa9bfc7,2.1))
 const light=new T.DirectionalLight(0xfff3d9,3);light.position.set(3,10,6);scene.add(light)
 holder.appendChild(renderer.domElement)
 let canvas=renderer.domElement
 renderer.setPixelRatio(Math.min(devicePixelRatio,2))
 function reset(){for(let m of [...model.children]){m.geometry.dispose();m.material.dispose();model.remove(m)}}
 function part(x,y,z,w,h,depth,color,circle=false){
 let geom=circle?new T.CylinderGeometry(w,w,h,32):new T.BoxGeometry(w,h,depth)
 let obj=new T.Mesh(geom,new T.MeshStandardMaterial({color,metalness:.32,roughness:.58}));obj.position.set(x,y,z);model.add(obj)
 }
 function paint(){renderer.render(scene,camera)}
 draw=()=>{
 reset()
 let offset=Number(explode.value)/100*1.27
 if(d.selected.Adapter&&d.selected.Drive){
 let board=d.selected.Adapter==='Compact'?2.65:3.7,drive=d.selected.Drive.includes('2242')?3.25:2.22
 let tone=d.selected.Finish==='Graphite'?0x596369:0xcbd0ce
 part(0,-.36-offset,0,4.2,.19,2.9,tone)
 part(0,0,0,board,.12,2.32,0x216456)
 for(let x of [-1,1])for(let z of [-1,1]){
 part(x*(board/2-.18),.08,z*.95,.104,.2,0,0xe7b753,true)
 part(x*1.88,-.20-offset,z*1.2,.095,.25,0,0xe2bb70,true)
 }
 for(let i=0;i<22;i++)part(-1.05+i*.097,.095,.88,.052,.055,.20,0xe7bf72)
 part(-board/2+.31,.17,0,.25,.22,1.5,0x161c1e)
 let center=-board/2+.28+drive/2,top=.33+offset
 part(center,top,0,drive,.085,1.15,board<drive?0xbb542a:0x283d46)
 for(let i=0;i<3;i++)part(center+drive*(i-1)*.28,top+.09,0,drive*.21,.1,.83,0x141a21)
 for(let i=0;i<12;i++)part(-board/2+.33,top+.06,-.5+i*.088,.16,.03,.046,0xeab65d)
 part(center+drive/2-.112,top+.06,0,.08,.09,0,0xf3cc83,true)
 }else{
 Object.values(d.selected).forEach((v,i)=>{let partInfo=d.parts.find(p=>p.sku===v)
 let size=partInfo.size||[3,.25,2];part(0,(i-(Object.keys(d.selected).length-1)/2)*(.4+offset),0,...size,partInfo.color||0x4ba98a)})
 }
 paint()
 }
 function resize(){let w=holder.clientWidth,h=365;renderer.setSize(w,h,false);camera.left=-3*w/h;camera.right=3*w/h;camera.updateProjectionMatrix();paint()}
 let observer=new ResizeObserver(resize);observer.observe(holder);resize();draw()
 canvas.style.touchAction='none';canvas.onpointerdown=e=>canvas.setPointerCapture(e.pointerId)
 canvas.onpointermove=e=>{if(canvas.hasPointerCapture(e.pointerId)){model.rotation.y+=e.movementX*.01;model.rotation.x+=e.movementY*.01;paint()}}
 dispose=()=>{observer.disconnect();reset();renderer.dispose()}
}
export function inspect(root,row,j,{el,button,save,write}){
 if(!row.parts)return
 for(let p of row.parts)el(root,'p',p.sku+' · '+p.stock+' in stock · C$'+(p.cents/100).toFixed(2))
 if(write())button(root,'Quote this build',()=>save({...j.source,selected:Object.fromEntries(row.parts.map(p=>[p.group,p.sku]))}))
}
