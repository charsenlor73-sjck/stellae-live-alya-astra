/* Stellae Live · rig: layered meshes + parameters + springs + WebGL2.
   Coordinates are the pixels of a 1254-wide bust drawing; a full body simply continues below y=1254. */
import {softGL} from './soft.js';
import {emotionName} from './brain.js';
const S=1254, ZERO=[0,0,0], clamp=(v,a,b)=>v<a?a:v>b?b:v, lerp=(a,b,t)=>a+(b-a)*t, sm=t=>{t=clamp(t,0,1);return t*t*(3-2*t)};
/* ---------- 参数表：[参数名, 显示名, 最小, 最大, 默认] ---------- */
const PARAMS=[
 ['姿态',[['ParamAngleX','角度 X',-30,30,0],['ParamAngleY','角度 Y',-30,30,0],['ParamAngleZ','角度 Z',-30,30,0],['ParamBodyAngleX','身体旋转 X',-10,10,0],['ParamBodyAngleZ','身体旋转 Z',-10,10,0],['ParamBreath','呼吸',0,1,0]]],
 ['眼睛',[['ParamEyeLOpen','左眼 开闭',0,1.2,1],['ParamEyeROpen','右眼 开闭',0,1.2,1],['ParamEyeLSmile','左眼 微笑',0,1,0],['ParamEyeRSmile','右眼 微笑',0,1,0],['ParamEyeBallX','眼珠 X',-1,1,0],['ParamEyeBallY','眼珠 Y',-1,1,0],['ParamEyeBallForm','眼珠 缩放',-1,1,0],['ParamEyeFlat','上睑微压',0,1,0],['ParamEyeShadow','额头阴影',0,1,0],['ParamEyeTremor','瞳孔颤动',0,1,0]]],
 ['眉毛',[['ParamBrowLY','左眉 上下',-1,1,0],['ParamBrowRY','右眉 上下',-1,1,0],['ParamBrowLAngle','左眉 角度',-1,1,0],['ParamBrowRAngle','右眉 角度',-1,1,0],['ParamBrowLForm','左眉 变形',-1,1,0],['ParamBrowRForm','右眉 变形',-1,1,0]]],
 ['嘴·脸颊',[['ParamMouthForm','嘴 变形',-1,1,0],['ParamMouthOpenY','嘴 开合',0,1,0],['ParamMouthStyle','口型',0,6,0],['ParamCheek','脸红',0,2,0],['ParamBlushLines','腮红细线',0,1,0],['ParamSweat','汗滴',0,1,0]]],
 ['全身',[['ParamHipX','重心左右',-1,1,0],['ParamDip','下沉',-1,1,0],['ParamArmL','左臂抬起',-1,1,0],['ParamArmR','右臂抬起',-1,1,0],['ParamForeL','左小臂',-1,1,0],['ParamForeR','右小臂',-1,1,0],['ParamShoulder','耸肩',0,1,0]]],
 ['摇动（物理输出）',[['ParamAhoge','呆毛 弹跳',-1,1,0],['ParamHairFront','刘海 摇动',-1,1,0],['ParamHairSide','侧发 摇动',-1,1,0],['ParamHairBack','后发 摇动',-1,1,0],['ParamRibbon','领结 摇动',-1,1,0],['ParamBadge','工作牌 摇动',-1,1,0],['ParamCord','饰绳 摇动',-1,1,0],['ParamSkirt','裙摆 摇动',-1,1,0]]],
];
const DEF={}; PARAMS.forEach(g=>g[1].forEach(p=>DEF[p[0]]={name:p[1],min:p[2],max:p[3],def:p[4]}));
const IDS=Object.keys(DEF);
/* ---------- Expression presets. Package-level overrides are applied in setup. ---------- */
const E2=(o)=>{const r={};for(const k in o){if(k==='Eye'){r.ParamEyeLOpen=r.ParamEyeROpen=o[k]}else if(k==='Smile'){r.ParamEyeLSmile=r.ParamEyeRSmile=o[k]}else if(k==='BrowY'){r.ParamBrowLY=r.ParamBrowRY=o[k]}else if(k==='BrowA'){r.ParamBrowLAngle=r.ParamBrowRAngle=o[k]}else if(k==='BrowF'){r.ParamBrowLForm=r.ParamBrowRForm=o[k]}else r['Param'+k]=o[k]}return r};
const EXPR={
 neutral:E2({MouthForm:.12}),
 sigh:E2({Eye:.82,EyeFlat:.50,EyeBallX:.32,EyeBallY:-.22,BrowA:.35,BrowY:.08,MouthForm:-.42,MouthOpenY:.10,MouthStyle:6,Cheek:.22,Sweat:0,AngleY:-5,AngleZ:2,Dip:.10}),
 surprised:E2({Eye:1.14,EyeBallForm:-.30,BrowY:.78,BrowF:.45,MouthForm:-.22,MouthOpenY:.25,MouthStyle:3,Cheek:.35,AngleY:5,Shoulder:.32,Dip:-.08}),
 shy:E2({Eye:.92,EyeBallX:.55,EyeBallY:-.18,BrowY:-.06,BrowA:.42,MouthForm:-.13,MouthStyle:6,Cheek:1.46,BlushLines:1,AngleY:-7,AngleX:8,AngleZ:-5,BodyAngleX:1.7,Shoulder:.4,HipX:.18}),
 proud:E2({Eye:1,Smile:.54,EyeBallForm:.12,BrowY:.32,BrowA:-.22,MouthForm:.86,MouthStyle:1,Cheek:.25,AngleY:6,AngleZ:-2.5,Dip:-.09,BodyAngleZ:-.5}),
 tender:E2({Eye:.91,Smile:.62,EyeBallX:-.21,EyeBallY:-.05,BrowY:.24,BrowA:.12,BrowF:.25,MouthForm:.70,Cheek:.48,BlushLines:.36,AngleZ:4.5,AngleY:-2,HipX:.14}),
 angry:E2({Eye:.98,EyeFlat:.32,EyeBallForm:-.28,BrowY:-.68,BrowA:-.95,BrowF:-.55,EyeShadow:.68,MouthForm:-.95,MouthStyle:2,Cheek:.25,Sweat:0,AngleY:-4,Shoulder:.56}),
 shock:E2({Eye:1.17,EyeBallForm:-.36,EyeTremor:.45,EyeShadow:0,BrowY:.62,BrowA:.55,MouthForm:-.60,MouthStyle:3,MouthOpenY:.21,Cheek:.45,BlushLines:.83,AngleY:3,AngleZ:2}),
 deadpan:E2({Eye:.75,EyeFlat:.67,EyeBallX:-.52,BrowY:-.18,BrowA:.25,BrowF:-.35,MouthForm:-.51,MouthStyle:6,Cheek:.65,BlushLines:.91,Sweat:0,AngleX:-5,AngleY:-2}),
 sad:E2({Eye:.85,EyeBallY:-.48,EyeShadow:0,BrowY:.28,BrowA:.88,BrowF:-.35,MouthForm:-.84,MouthStyle:6,MouthOpenY:.06,Cheek:.10,AngleY:-8,AngleZ:-4.5,Dip:.18}),
 contempt:E2({Eye:.71,EyeFlat:.94,EyeBallX:-.62,EyeBallForm:-.25,BrowY:-.38,BrowA:-.36,BrowF:-.45,EyeShadow:.38,MouthForm:-.40,MouthStyle:6,AngleX:8,AngleY:-6}),
 tease:E2({Eye:.81,EyeFlat:.62,EyeBallX:.35,BrowLY:.16,BrowRY:.29,BrowA:-.20,MouthForm:.20,MouthOpenY:.34,MouthStyle:4,Cheek:.04,BlushLines:.50,AngleZ:6,AngleY:3,Shoulder:.16}),
 panic:E2({Eye:1.13,EyeBallForm:-.38,EyeTremor:.55,BrowY:-.20,BrowA:-.78,BrowF:.35,MouthForm:-.72,MouthOpenY:.74,MouthStyle:5,Cheek:1.96,BlushLines:.23,Sweat:.35,AngleX:6,AngleY:-3,AngleZ:-4,Shoulder:.58}),
 listening:E2({Eye:.92,EyeFlat:.36,BrowY:-.06,BrowA:-.16,MouthForm:-.26,MouthStyle:6,AngleZ:3,AngleY:1.5,HipX:.2}),
 thinking:E2({Eye:.90,EyeBallX:-.55,EyeBallY:.42,BrowY:.12,BrowA:.18,MouthForm:-.18,MouthStyle:6,AngleX:-9,AngleY:5,AngleZ:-5,HipX:-.3}),
 smile:E2({Eye:.97,Smile:.66,BrowY:.18,BrowF:.25,MouthForm:.98,Cheek:.38,BlushLines:.31,AngleY:1.5,AngleZ:2.5,ArmL:.1,ArmR:.1}),
 happy:E2({Eye:.94,Smile:.94,BrowY:.42,BrowF:.42,MouthForm:1,MouthOpenY:.72,Cheek:.58,BlushLines:.22,AngleY:4,AngleZ:-2,Shoulder:.35,ArmL:.38,ArmR:.38,ForeL:.25,ForeR:.25}),
 pout:E2({Eye:.86,EyeFlat:.38,EyeBallX:.42,BrowY:-.38,BrowA:-.48,BrowF:-.35,MouthForm:-.91,MouthStyle:6,Cheek:.42,BlushLines:.48,AngleX:-8,AngleZ:-4,Shoulder:.25,HipX:-.4}),
};
const NAMES={
 neutral:['Neutral','平静'],sigh:['Sigh','轻叹'],surprised:['Surprised','惊讶'],shy:['Shy','害羞'],proud:['Proud','得意'],tender:['Tender','温柔'],angry:['Angry','生气'],shock:['Shock','震惊'],deadpan:['Deadpan','无奈'],sad:['Sad','难过'],contempt:['Contempt','蔑视'],tease:['Tease','调侃'],panic:['Panic','慌乱'],
 listening:['Listening','倾听'],thinking:['Thinking','思考'],smile:['Smile','微笑'],happy:['Happy','大笑'],pout:['Pout','不满'],
 point:['Point','讲解竖食指'],ojou:['Lady’s laugh','大小姐掩嘴'],cover:['Cover face','慌乱遮脸'],guard:['Guard','退缩防御'],polite:['Polite','礼貌叠手'],glance:['Glance','侧目'],
 nod:['Nod','点头'],shake:['Shake','摇头'],tilt:['Tilt','歪头'],lean:['Lean in','凑近'],bounce:['Bounce','雀跃'],breathe:['Breathe','深呼吸'],breeze:['Breeze','微风'],gaze:['Gaze','注视'],away:['Look away','移开视线'],wave:['Wave','挥手'],talk:['Present','摊手']
};
// These poses use the existing joints and need no drawings.
const STANCE={
 polite:E2({ArmL:-.19,ArmR:-.19,ForeL:-.24,ForeR:-.24,AngleY:-2}),
 glance:E2({EyeBallX:-.7,EyeBallY:.03,AngleX:-10,AngleZ:-2}),
 guard:E2({AngleY:5,Dip:-.13,Shoulder:.28,BodyAngleZ:1.5}),
};
/* ---------- Motions: seconds on the time axis, values are added on top of the emotion; eye multiplies eye opening ---------- */
const MOTION={
 point:{d:1.4,k:{ParamAngleY:[[0,0],[.38,3],[.65,-2],[1.4,0]]}},
 ojou:{d:1.7,k:{ParamShoulder:[[0,0],[.45,.23],[.7,.06],[1,.16],[1.7,0]]}},
 cover:{d:1.4,k:{ParamAngleX:[[0,0],[.25,8],[.6,-2],[1.4,0]]}},
 guard:{d:1.5,k:{ParamDip:[[0,0],[.2,-.32],[.5,.08],[1.5,0]]}},
 polite:{d:2.8,k:{ParamAngleY:[[0,0],[.55,-5],[1.3,0],[2.8,0]]}},
 glance:{d:1.8,k:{ParamEyeBallX:[[0,0],[.12,-.27],[.36,0],[1.8,0]]}},

 nod:{d:1.5,k:{ParamAngleY:[[0,0],[.28,-17],[.58,5],[.88,-12],[1.2,1.5],[1.5,0]],ParamBodyAngleX:[[0,0],[.5,1],[1.5,0]]}},
 shake:{d:1.6,k:{ParamAngleX:[[0,0],[.25,-15],[.6,14],[.95,-11],[1.25,7],[1.6,0]],ParamAngleY:[[0,0],[.4,-3],[1.6,0]],ParamHipX:[[0,0],[.5,-.2],[1.1,.15],[1.6,0]]}},
 tilt:{d:2.4,k:{ParamAngleZ:[[0,0],[.5,17],[1.7,16],[2.4,0]],ParamAngleX:[[0,0],[.5,-6],[1.7,-5],[2.4,0]],ParamBodyAngleZ:[[0,0],[.6,2.5],[1.7,2.5],[2.4,0]],ParamMouthForm:[[0,0],[.5,.5],[1.7,.5],[2.4,0]]}},
 lean:{d:2.6,k:{ParamDip:[[0,0],[.5,.5],[1.9,.45],[2.6,0]],ParamAngleY:[[0,0],[.5,6],[1.9,5],[2.6,0]],ParamBodyAngleX:[[0,0],[.5,3],[1.9,3],[2.6,0]],ParamEyeBallForm:[[0,0],[.5,.4],[1.9,.4],[2.6,0]],ParamShoulder:[[0,0],[.5,.3],[1.9,.3],[2.6,0]]}},
 bounce:{d:1.5,k:{ParamDip:[[0,0],[.16,.6],[.38,-.8],[.6,.5],[.82,-.55],[1.05,.25],[1.5,0]],ParamAngleZ:[[0,0],[.38,5],[.82,-5],[1.5,0]],ParamArmL:[[0,0],[.38,.5],[.6,.2],[.82,.45],[1.5,0]],ParamArmR:[[0,0],[.38,.5],[.6,.2],[.82,.45],[1.5,0]],ParamShoulder:[[0,0],[.38,.5],[.82,.4],[1.5,0]]}},
 breeze:{d:3.6,wind:1,k:{ParamAngleX:[[0,0],[.6,-5],[2.4,-4],[3.6,0]],ParamAngleZ:[[0,0],[.7,3],[2.6,2],[3.6,0]]},eye:[[0,1],[.35,1],[.6,.8],[2.4,.84],[3.2,1]]},
 blink:{d:.95,k:{},eye:[[0,1],[.09,0],[.16,0],[.32,1],[.5,1],[.59,0],[.66,0],[.86,1],[.95,1]]},
 breathe:{d:4.2,k:{ParamBreath:[[0,0],[1.5,1.6],[2.1,1.6],[3.6,-.4],[4.2,0]],ParamAngleY:[[0,0],[1.5,7],[2.1,7],[3.4,-5],[4.2,0]]},eye:[[0,1],[.9,1],[1.4,.86],[2.9,.90],[3.3,1]]},
 gaze:{d:3,gaze:1,k:{ParamEyeBallForm:[[0,0],[.5,.5],[2.4,.5],[3,0]],ParamAngleY:[[0,0],[.6,4],[2.4,4],[3,0]],ParamMouthForm:[[0,0],[.6,.45],[2.4,.45],[3,0]],ParamCheek:[[0,0],[1,.5],[2.4,.5],[3,0]]}},
 away:{d:2.4,k:{ParamAngleX:[[0,0],[.4,14],[1.6,12],[2.4,0]],ParamAngleY:[[0,0],[.4,-4],[1.6,-3],[2.4,0]],ParamEyeBallX:[[0,0],[.22,.9],[1.5,.8],[2.2,0]],ParamHipX:[[0,0],[.5,.3],[1.6,.3],[2.4,0]]}},
 _head:{d:2.3,k:{ParamAngleY:[[0,0],[.35,-7],[1.7,-6],[2.3,0]],ParamAngleZ:[[0,0],[.5,3.5],[1.1,-3],[1.7,2],[2.3,0]],ParamMouthForm:[[0,0],[.3,.8],[1.8,.8],[2.3,0]],ParamCheek:[[0,0],[.4,.5],[1.8,.5],[2.3,0]]},eye:[[0,1],[.28,.93],[1.75,.96],[2.05,1]]},
 _cheekL:{d:2.5,k:{ParamCheek:[[0,0],[.25,1],[2,1],[2.5,0]],ParamEyeBallX:[[0,0],[.3,.8],[1.9,.8],[2.4,0]],ParamEyeBallY:[[0,0],[.3,-.35],[1.9,-.35],[2.4,0]],ParamAngleX:[[0,0],[.4,9],[1.9,8],[2.5,0]],ParamAngleY:[[0,0],[.4,-6],[1.9,-5],[2.5,0]],ParamBrowLAngle:[[0,0],[.3,.7],[1.9,.7],[2.5,0]],ParamBrowRAngle:[[0,0],[.3,.7],[1.9,.7],[2.5,0]]},eye:[[0,1],[.1,.35],[.35,.8],[2,.8],[2.4,1]]},
 _arm:{d:1.8,k:{ParamHipX:[[0,0],[.35,.5],[1.1,.4],[1.8,0]],ParamAngleY:[[0,0],[.35,-8],[1.2,-7],[1.8,0]],ParamEyeBallY:[[0,0],[.25,-.6],[1.2,-.6],[1.7,0]],ParamArmL:[[0,0],[.35,.35],[1.8,0]],ParamArmR:[[0,0],[.35,.35],[1.8,0]]}},
 _skirt:{d:2.2,k:{ParamHipX:[[0,0],[.3,-.8],[.8,.7],[1.3,-.3],[2.2,0]],ParamDip:[[0,0],[.35,.35],[1.4,.2],[2.2,0]],ParamAngleY:[[0,0],[.35,-13],[1.4,-11],[2.2,0]],ParamEyeBallY:[[0,0],[.25,-.8],[1.4,-.8],[2,0]],ParamShoulder:[[0,0],[.35,.5],[1.5,.4],[2.2,0]]}},
};
MOTION._cheekR={...MOTION._cheekL,k:{...MOTION._cheekL.k,ParamEyeBallX:MOTION._cheekL.k.ParamEyeBallX.map(([t,v])=>[t,-v]),ParamAngleX:MOTION._cheekL.k.ParamAngleX.map(([t,v])=>[t,-v])}};
/* 单调三次插值，时间轴曲线与动作共用 */
function curve(ks,t){const n=ks.length;if(!n)return 0;if(t<=ks[0][0])return ks[0][1];if(t>=ks[n-1][0])return ks[n-1][1];let i=0;while(t>ks[i+1][0])i++;
 const sl=j=>(ks[j+1][1]-ks[j][1])/Math.max(1e-6,ks[j+1][0]-ks[j][0]),m=j=>{if(j<=0||j>=n-1)return 0;const a=sl(j-1),b=sl(j);return a*b<=0?0:2*a*b/(a+b)};
 const h=ks[i+1][0]-ks[i][0],u=(t-ks[i][0])/h,u2=u*u,u3=u2*u;return (2*u3-3*u2+1)*ks[i][1]+(u3-2*u2+u)*h*m(i)+(-2*u3+3*u2)*ks[i+1][1]+(u3-u2)*h*m(i+1)}

/* distance from a point to the segment a-b */
const segd=(x,y,a,b)=>{const vx=b[0]-a[0],vy=b[1]-a[1],t=clamp(((x-a[0])*vx+(y-a[1])*vy)/(vx*vx+vy*vy||1),0,1);return Math.hypot(x-a[0]-vx*t,y-a[1]-vy*t)};
class Rig{
 constructor(canvas,data,images){this.cv=canvas;this.setup(data,images);
  this.v={};this.auto={};this.over={};IDS.forEach(k=>{this.v[k]=DEF[k].def;this.auto[k]=DEF[k].def});
  this.expr='neutral';this.ex={};IDS.forEach(k=>this.ex[k]=DEF[k].def);this.motions=[];this.t=0;this.look={x:0,y:0,on:false};this.lk={hx:0,hy:0,ex:0,ey:0,vx:0,vy:0};
  this.flags={mesh:false,grid:true,physics:true,idle:true};this.view={zoom:1,x:0,y:0};this.vt={zoom:1,x:0,y:0};this.track=null;this.seed=20261221;this.nextBlink=2.2;this.blinkT=-1;this.glow=0;
  this.spr={};for(const k of ['ahoge','front','side','side2','back','back2','bow','badge','cord','star','skirt','skirt2','arm','tip','tail','tail2'])this.spr[k]={p:0,v:0};this.wind=0;this.breeze=0;this.kick={bow:0,badge:0};this.exprK=1;this.talk={on:0,open:0,form:0,env:0};this.cam=null;this.camT=null;this.pose='';this.poseK=1;this.poseFrom='';this.initEyes();this.initGL()}
 /* data: {eyes,line,brow,mouth,turn,mono,layers:[{id,base,x,y,w,h,pose?}],F,poses}. images: {layerId: image, lidL, lidR, "map": weight image, "map:wave": ...} */
 setup(data,images){this.data=data;this.htop=data.top??62;this.images={...images};this.eyes=data.eyes;this.line=data.line;this.round=!!data.round;this.mono=!!data.mono;this.lw=data.lw||1.3;this.R={rx:226,up:352,dn:300,b:150,near:20,...data.turn};
  this.mth={x:0,y:0,w:1,c:1,lip:1,mid:[202,104,108],end:[74,20,30],sm:13,ws:1.04,up:3,big:1,lw:1,tall:0,in:['#a8202e','#c5333f','#f07a7a'],...data.mouth};this.es=data.eyeScale||1;this.hairTint=data.hairTint||[.74,.60,.68];this.xpr={...EXPR};for(const k in data.expr||{})this.xpr[k]=E2(data.expr[k]);this.brow={L:[558,40],R:[726,38],...data.brow};this.mk=null;this.eyeLightMix=0;this.layers=data.layers.map(l=>({...l}));
  const field=(F,img)=>{const c=document.createElement('canvas'),w=c.width=img.naturalWidth||img.width,h=c.height=img.naturalHeight||img.height,g=c.getContext('2d',{willReadFrequently:true});g.drawImage(img,0,0);const D=g.getImageData(0,0,w,h).data,m=F.map,o=[0,0,0];
   return {...F,at(x,y){const u=clamp((x-m.x)/m.w*w-.5,0,w-1.001),v=clamp((y-m.y)/m.h*h-.5,0,h-1.001),i=u|0,j=v|0,a=u-i,b=v-j,p=(j*w+i)*4,q=p+w*4;for(let k=0;k<3;k++)o[k]=((D[p+k]*(1-a)+D[p+4+k]*a)*(1-b)+(D[q+k]*(1-a)+D[q+4+k]*a)*b)/255;return o}}};
  this.F=data.F?field(data.F,images.map):null;
  /* 身体比例。默认是普通头身；大头小身体的角色在 F.fit 里带自己的数值：k=身体动作的幅度，neck 颈根，top 腰以上开始，chest 呼吸最明显处，sh 肩 */
  this.B={k:1,neck:700,top:860,chest:930,cw:190,sh:1180,shw:330,half:1330,face:900,lift:20,...(data.F&&data.F.fit)};this.poses=Object.create(null);
  for(const l of this.layers)if(l.base==='arm'){
   const A=this.F[l.side];l.sh=A.sh;
   if(l.pose)this.poses[l.pose]=(this.poses[l.pose]||'')+l.side;
   else{l.el=A.el;l.hand=A.hand}
  }
  for(const l of this.layers)if(l.base==='arm'&&l.pose){const r=this.layers.find(q=>q.base==='arm'&&!q.pose&&q.side===l.side);if(!r)continue;const an=(p,q)=>Math.atan2(q[1]-p[1],q[0]-p[0]),wr=a=>Math.atan2(Math.sin(a),Math.cos(a)),dl=(p,q)=>Math.hypot(q[0]-p[0],q[1]-p[1]);l.sw_={u:wr(an(l.sh,l.el)-an(r.sh,r.el)),f:wr(an(l.el,l.hand)-an(r.el,r.hand)),lu:dl(l.sh,l.el)/dl(r.sh,r.el),lf:dl(l.el,l.hand)/dl(r.el,r.hand)}}
  this.arms={L:{pose:null,k:0},R:{pose:null,k:0}};
  this.vis={};this.layers.forEach(l=>this.vis[l.id]=true);this.vis.mouth=true;this.vis0={...this.vis}}
 /* 换图层后重新载入，保留当前表情和参数 */
 load(data,images){for(const l of this.draw)if(l.tex){this.gl.deleteTexture(l.tex);[l.b,l.i,l.li].forEach(b=>this.gl.deleteBuffer(b))}this.setup(data,images);this.pose=this.poseFrom='';this.poseK=1;this.initEyes();this.initGL();this.mk=null}
 rnd(){this.seed=(this.seed*1664525+1013904223)>>>0;return this.seed/4294967296}
 /* ---------- 眼睑曲线 ---------- */
 initEyes(){this.eye={};for(const s of ['L','R']){const e=this.eyes[s],N=26,x0=e.U[0][0],x1=e.U[e.U.length-1][0],U=[],L=[],X=[];const low=e.L;
   const f=(pts,x)=>{for(let i=0;i<pts.length-1;i++)if(x<=pts[i+1][0]+1e-6&&pts[i+1][0]>pts[i][0])return curve(pts,x);return pts[pts.length-1][1]};
   const mono=p=>{const o=[p[0]];for(const q of p.slice(1))if(q[0]>o[o.length-1][0]+.01)o.push(q);else o[o.length-1]=[o[o.length-1][0],q[1]];return o};const um=mono(e.U),lm=mono(low);
   for(let i=0;i<=N;i++){const x=lerp(x0,x1,.5-.5*Math.cos(Math.PI*i/N));X.push(x);U.push(f(um,x));L.push(Math.max(f(lm,x),U[i]))}
   this.eye[s]={X,U,L,N,x0,x1,bottom:Math.max(...L),height:Math.max(...L)-Math.min(...U),c0:e.U[0][1],c1:e.U[e.U.length-1][1],cx:e.cx,cy:e.cy}}}
 lidAt(s,x){
  const e=this.eye[s],open=this.v['ParamEye'+s+'Open'],smile=this.v['ParamEye'+s+'Smile'];
  const xx=clamp(x,e.x0,e.x1);
  let i=0;while(i<e.N-1&&e.X[i+1]<xx)i++;
  const u=(xx-e.X[i])/(e.X[i+1]-e.X[i]);
  const U=lerp(e.U[i],e.U[i+1],u),L=lerp(e.L[i],e.L[i+1],u);
  const t=(xx-e.x0)/(e.x1-e.x0),arc=Math.sin(Math.PI*t),base=lerp(e.c0,e.c1,t);
  const outer=s==='L'?1-t:t,inner=1-outer,z=this.es;
  // The blink has one downward resting curve, independent of expression.
  const K=base+(9+arc*14+outer*3+inner*6)*z;
  const brow=this.v['ParamBrow'+s+'Angle'],flat=this.v.ParamEyeFlat;
  let C=open<=1?lerp(K,U,open):U-(open-1)*38*arc*z;
  if(flat||smile||brow){
   // Lower the drawn arch as a unit. Pressing it reduces its height by
   // at most 38%, leaving the wing and the original eyelash asymmetry.
   const crown=e.bottom-e.height;
   const pressed=U+(1-open)*e.height*.84-.38*flat*(U-crown);
   const focus=Math.max(0,-brow)*(17*inner**2-3*outer)*z;
   const worry=Math.max(0,brow)*(outer-.42)*9*z;
   const soften=smile*3.4*outer*arc*z;
   const held=lerp(C,pressed,flat)+focus+worry-soften;
   C=lerp(C,held,sm((open-.32)/.35));
  }
  const lift=smile*5.75*z*arc**.85;
  const Lw=lerp(K,L-lift,sm(open*2.2));
  return {U,C,L:Math.max(C,Lw),lower:L,K,open}
 }
 /* ---------- 变形 ---------- */
 pre(){const v=this.v,d=Math.PI/180;const p=this.pr={};p.yaw=v.ParamAngleX/30*.45;p.pit=v.ParamAngleY/30*.40;p.rz=v.ParamAngleZ*.52*d;p.sy=Math.sin(p.yaw);p.cy=Math.cos(p.yaw);p.sp=Math.sin(p.pit);p.cp=Math.cos(p.pit);p.bx=v.ParamBodyAngleX+v.ParamAngleX*.07;p.bz=v.ParamBodyAngleZ*.42*d;p.br=v.ParamBreath;
  const nk=this.B.neck,o=this.body(637,nk);p.hx=o[0]-637+v.ParamAngleX*.3;p.hy=o[1]-nk-p.br*1.2-v.ParamAngleY*.34;p.hr=p.rz+p.bz*.9;p.chr=Math.cos(p.hr);p.shr=Math.sin(p.hr);p.c2=Math.cos(p.hr*.35);p.s2=Math.sin(p.hr*.35)}
 body(x,y){if(this.F)return this.full(x,y,this.F);const p=this.pr,w=sm((1254-y)/430),b=p.br;let X=x,Y=y;X=637+(X-637)*(1+.006*b*Math.exp(-Math.pow((y-930)/170,2)));Y-=4.6*b*w;
  const u=(x-637)/480,cyl=Math.sqrt(Math.max(0,1-u*u));X+=p.bx*(1.7*w+cyl*1.5*sm((1254-y)/200));Y+=Math.abs(p.bx)*.12*w;
  const a=p.bz*w,c=Math.cos(a),s=Math.sin(a),dx=X-637,dy=Y-1254;return [637+dx*c-dy*s,1254+dx*s+dy*c]}
 /* 全身：脚钉在地上，胯部带动重心，腰以上侧倾和呼吸；手臂绕肩和肘转，裙摆按布料权重摆。
    权重图 F.map 三个通道 = 左臂、右臂、布料，高清半身和全身两层用同一个函数，所以永远对得上 */
 /* 手臂：独立图层，先绕肘再绕肩转，最后跟着身体走。姿势手臂（挥手、摊手）换一张画，同一套关节 */
 arm(l,x,y){const v=this.v,q=this.sw,R=l.side==='R',sg=R?-1:1,sh=l.sh,el=l.el,rot=(p,c,a)=>{const k=Math.cos(a),s=Math.sin(a),dx=p[0]-c[0],dy=p[1]-c[1];return [c[0]+dx*k-dy*s,c[1]+dx*s+dy*k]},n=this.B.k,w=sm((y-sh[1]+40*n)/(340*n));let o=[x,y],a=sg*v[R?'ParamArmR':'ParamArmL']*.42+q.arm*.045,f;
  const state=this.arms[l.side], P=state.pose, m=sm(state.k);
  if(l.pose){
   const T=this.talk,k=T.k||0,d=l.fore?Number(!!l.foreOnly):sm((segd(x,y,sh,el)-segd(x,y,el,l.hand))/(70*n)+.5);
   const swing=l.pose==='wave'?Math.sin(this.t*7.6)*.2-sg*.02:
    l.pose==='talk'?sg*(Math.sin(this.t*1.7)*.05+(T.slow||0)*.26*k)+Math.sin(this.t*2.9)*.03*k:
    sg*Math.sin(this.t*2.8)*.012;
   if(m<1&&l.sw_)o=this.reach(l,o,d,m-1,rot);
   o=rot(o,el,swing*m*d);a*=.4
  }else{
   f=sg*v[R?'ParamForeR':'ParamForeL']*.5+q.arm*.03;
   if(m>0&&P?.sw_){
    const d=sm((segd(x,y,sh,el)-segd(x,y,el,l.hand))/(80*n)+.5);
    o=this.reach(l,o,d,m,rot,P.sw_)
   }
   o=rot(o,el,f*sm((y-el[1]+70*n)/(160*n)))
  }
  o=rot(o,sh,a*w);
  const p=this.full(o[0],o[1],this.F,ZERO,0);
  if(l.pose==='cover'||l.pose==='ojou'){
   // Follow the mouth with the fingertips, leaving the shoulder under the cuff.
   const follow=l.foreOnly?sm((sh[1]+90*n-y)/(sh[1]+90*n-l.hand[1]))*m:0;
   const aim=this.head(637,550,1,9,0), body=this.full(637,550,this.F,ZERO,0);
   p[0]+=(aim[0]-body[0])*follow;p[1]+=(aim[1]-body[1])*follow
  }
  return p
 }
 /* 把一张手臂图摆到两副骨架之间：k 正数=从垂手走向姿势，负数=从姿势退回垂手 */
 reach(l,o,d,k,rot,rest){
  const w=rest||l.sw_,sh=l.sh,el=l.el;
  // The two bones share one moving elbow. Rotate each in its own frame,
  // then skin only the narrow band around the joint. A folded forearm is
  // already in front of the upper arm and must remain rigid along its length.
  const along=(p,from,to,ratio)=>{
   const dx=to[0]-from[0],dy=to[1]-from[1];
   const t=((p[0]-from[0])*dx+(p[1]-from[1])*dy)/(dx*dx+dy*dy||1)*(ratio-1);
   return [p[0]+dx*t,p[1]+dy*t]
  };
  const ru=rest?lerp(1,w.lu,k):lerp(1,1/w.lu,-k);
  let rf=rest?lerp(1,w.lf,k):lerp(1,1/w.lf,-k);
  if(Math.abs(w.f)>2.2)rf*=1-.38*Math.sin(k*Math.PI)**2;
  const upper=p=>rot(along(p,sh,el,ru),sh,w.u*k);
  const a=upper(o);
  if(!d)return a;
  const pivot=upper(el),b=rot(along(o,el,l.hand,rf),el,w.f*k);
  return [lerp(a[0],pivot[0]+b[0]-el[0],d),lerp(a[1],pivot[1]+b[1]-el[1],d)]
 }
 full(x,y,F,wt,wi){const p=this.pr,q=this.sw,v=this.v,B=this.B,n=B.k,W=wt?null:F.at(x,y),w0=wt?wt[wi]:W[0],w1=wt?wt[wi+1]:W[1],w2=wt?wt[wi+2]:W[2];let X=x,Y=y;
  /* 没能单独拆出来的手臂：留在身体里，只小幅度动 */
  for(let i=0;i<2;i++){const w=(i?w1:w0)*.28;if(w<.002)continue;const sg=i?-1:1,A=i?F.R:F.L;if(!A)continue;const a=(sg*(v[i?'ParamArmR':'ParamArmL']*.42)+q.arm*.045)*w,f=(sg*(v[i?'ParamForeR':'ParamForeL']*.5)+q.arm*.03)*w;
   if(Y>A.el[1]-60){const k=sm((Y-A.el[1]+60)/140)*f,c=Math.cos(k),s=Math.sin(k),dx=X-A.el[0],dy=Y-A.el[1];X=A.el[0]+dx*c-dy*s;Y=A.el[1]+dx*s+dy*c}
   const c=Math.cos(a),s=Math.sin(a),dx=X-A.sh[0],dy=Y-A.sh[1];X=A.sh[0]+dx*c-dy*s;Y=A.sh[1]+dx*s+dy*c}
  if(w2>.004){const t=clamp((y-F.waist)/(F.hem-F.waist),0,1),s=t*t*(3-2*t),sd=(x-637)/(600*n);X+=w2*n*(q.skirt*s*40+q.skirt2*s*t*46+this.wind*s*Math.sin(this.t*4.4-y*.0042/n+x*.004/n)*16+this.ambient*Math.sin(this.t*1.25-y*.0022/n+x*.003/n)*s*4);Y-=w2*n*(Math.abs(q.skirt)*s*7+q.skirt*sd*s*10)}
  const wU=sm((F.hip-Y)/(F.hip-B.top)),wL=Y<F.hip?1:sm((F.foot-30-Y)/(F.foot-30-F.hip)),b=p.br;
  X=637+(X-637)*(1+.007*b*Math.exp(-Math.pow((Y-B.chest)/B.cw,2)));Y-=n*(6*b+v.ParamShoulder*20*sm((B.sh-Y)/B.shw))*wU;
  const u=(X-637)/(560*n),cyl=Math.sqrt(Math.max(0,1-u*u));X+=n*p.bx*(2.6*wU+cyl*1.9*sm((F.hip-Y)/(420*n)))+v.ParamHipX*40*n*wL*(1-.45*wU);Y+=Math.abs(p.bx)*.14*n*wU;
  const a=(p.bz*1.25-v.ParamHipX*.025)*wU,c=Math.cos(a),s=Math.sin(a),dx=X-637,dy=Y-F.hip;return [637+dx*c-dy*s,F.hip+dx*s+dy*c+v.ParamDip*46*n*wL]}
 /* 头部转动。参考 LivLiv Player（Apache-2.0）公开的思路，代码为自写：
    脸是有前后深度的曲面，转头时近侧展开、远侧收窄；头发越靠外轮廓越不压扁（后脑勺会补进来），下巴和鼻子一起走；垂到身上的长发只跟一部分。
    k=曲面强度，z=额外前后位置（正数更靠前），hang=头发垂坠，hair=按头发处理 */
 depth(x,y){const u=(x-637)/this.R.rx,v=y<392?(392-y)/this.R.up:(y-392)/this.R.dn,a=Math.max(0,1-Math.pow(Math.abs(u),2.2)),f=(a+Math.sqrt(a*a+.004)-.063)/1.94,g=1-Math.pow(Math.min(1,v),y<392?2.4:3)*(y<392?1:.2);return f*g}
 head(x,y,k,z,hang,hair){const p=this.pr,cx=637,cy=392;let yy=y,ext=0,rest=1;if(hang&&y>470){ext=y-470;yy=470;rest=1-.62*sm((y-560)/230)}
  const dx0=x-cx,au=Math.abs(dx0)/this.R.rx,d=this.depth(x,yy),Z=d*this.R.b*k+z*(hair&&z>0?.25+.75*d:1);
  /* 近侧脸缘往耳朵方向留，远侧收进去 */
  const near=hair||!k?0:-Math.sign(p.sy*dx0)>0?this.R.near*sm((au-.5)/.32)*Math.abs(p.sy)*Math.sign(p.sy):0;
  const c=hair?lerp(p.cy,1+(1-p.cy)*.25,sm((au-.55)/.5)):p.cy;
  const sx=Z*p.sy*rest-near,z2=Z*p.cy-dx0*p.sy*(k?.55:.2)*(hair?1-sm((au-.6)/.5):1);
  let X=cx+dx0*c+sx,Y=cy+(yy-cy)*p.cp-z2*p.sp;const px=637,py=668;let dx=X-px,dy=Y-py;X=px+dx*p.chr-dy*p.shr;Y=py+dx*p.shr+dy*p.chr;
  if(ext){X+=-ext*p.s2;Y+=ext*p.c2}return [X+p.hx,Y+p.hy]}
 deform(l,x,y,k){const v=this.v,q=this.sw,id=l.base||l.id;if(l.soft)for(const s of l.soft){const u=(x-s.x)/s.r;if(u*u<1&&y>s.y0){const t=clamp((y-s.y0)/(s.y1-s.y0),0,1),w=(1-u*u)*(1-u*u)*t*t*(3-2*t)*(y>s.y1?Math.max(0,1-(y-s.y1)/(s.fade||60)):1);x+=q[s.k]*s.a*w;y+=-Math.abs(q[s.k])*s.a*.22*w}}switch(id){
  case 'hair_back':{const w=sm((y-300)/520),w2=w*w;const fl=this.wind*w2*Math.sin(this.t*6.1-y*.010+x*.013)*7;return this.head(x+q.back*w*16+q.back2*w2*16+fl,y-Math.abs(q.back)*w2*4,-.1,-46,1,1)}
  /* 长发：根在头上，越往下越晚跟上，发梢最飘 */
  case 'long':{const n=Math.min(1,this.B.k*1.25),t=clamp((y-l.top)/(l.y+l.h-l.top),0,1),t2=t*t,u=(x-637)/600,W=this.wind,T=this.t,wv=n*(Math.sin(T*1.15-t*3.2+u*1.3)*t2*(11*this.ambient+30*W)+Math.sin(T*2.1-t*5.2+x*.006)*t2*(5*this.ambient+12*W)),sp=1+.05*t2*Math.sin(T*.9+u)*(this.ambient+2*W);
   return this.head(637+(x-637)*sp+n*(q.back*t*26+q.back2*t2*58+q.tip*t2*t*86)+wv,y-n*(Math.abs(q.back2)*t2*12+Math.abs(q.tip)*t2*t*22),-.1,-46,1,1)}
  /* 翅膀：绕肩胛扇动，开心时扇得快 */
  case 'wing':{const s=x<637?-1:1,d=Math.abs(x-637)/(640*this.B.k),f=(Math.sin(this.t*1.7)*.045+Math.sin(this.fl||0)*.16*(this.joy||0)-q.arm*s*.03+this.wind*.05*Math.sin(this.t*4.2))*sm(d*1.6)*s,c=Math.cos(f),n=Math.sin(f),rx=637+s*50*this.B.k,dx=x-rx,dy=y-l.root[1];return this.full(rx+(dx*c-dy*n)*(1-.05*Math.abs(Math.sin(this.fl||0))*(this.joy||0)),l.root[1]+dx*n+dy*c,this.F,ZERO,0)}
  /* 尾巴：从尾根开始一节一节地甩 */
  case 'tail':{const dx=x-l.root[0],dy=y-l.root[1],d=clamp(Math.hypot(dx,dy)/l.len,0,1.2),a=(Math.sin(this.t*1.25-d*2.3)*(.085+.16*(this.joy||0))+q.tail*.10+q.tail2*.16*d)*d,c=Math.cos(a),n=Math.sin(a);return this.full(l.root[0]+dx*c-dy*n,l.root[1]+dx*n+dy*c,this.F,ZERO,0)}
  case 'hair_sideL':case 'hair_sideR':{const s=(y-300)/520,w=clamp(s,0,1),inner=y<530&&(id==='hair_sideL'?x>430:x<830)?1:0;const ww=w*w*(3-2*w),fl=this.wind*ww*Math.sin(this.t*7.3-y*.011+x*.018)*6;return this.head(x+q.side*ww*20+q.side2*ww*w*20+fl,y-Math.abs(q.side)*ww*4.5-Math.abs(q.side2)*ww*w*3,1,22,1,1)}
  case 'hair_bangs':{let w=sm((y-(l.y0||240))/190);if(l.edge)w*=sm((x-440)/90)*sm((820-x)/90);const c=1+.25*Math.sin(x*.021),fl=this.wind*w*Math.sin(this.t*8.1+x*.03)*2.2;return this.head(x+q.front*w*13*c+fl,y-Math.abs(q.front)*w*1.5,1,34,1,1)}
  case 'shade':{const w=sm((y-240)/190);return this.head(x+q.front*w*9,y,1,8,0)}
  case 'hair_top':{
   // The rigged tip ends just above the headband. Keep the root pinned.
   const h=this.data.ahoge, w=h?sm((l.y+l.h*h-y)/(l.h*h)):0;
   const a=v.ParamAhoge*w;
   return this.head(x+35*a,y-18*a+(x-637)*.11*a,1,28,0,1)
  }
  case 'bunny':case 'pin':{const cx=l.c?l.c[0]:id==='bunny'?790:463,cy=l.c?l.c[1]:id==='bunny'?225:285,a=(l.c?l.sw||0:id==='bunny'?.06:0)*q.front*sm((y-cy+10)/90);const o=this.head(cx,cy,1,30,0,1),e=this.head(cx+20,cy,1,30,0,1),f=this.head(cx,cy+20,1,30,0,1);const dx=x-cx+a*-(y-cy)*1.4,dy=y-cy,ex=(e[0]-o[0])/20,ey=(e[1]-o[1])/20,q0=Math.hypot(ex,ey)||1,q1=clamp(q0,.8,1.04)/q0;return [o[0]+ex*q1*dx+(f[0]-o[0])/20*dy,o[1]+ey*q1*dx+(f[1]-o[1])/20*dy]}
  /* 帽子、护目镜这类头饰：跟着头转，帽尖按高度晃一点 */
  case 'hat':{const t=clamp((l.tip-y)/(l.tip-l.y+1),0,1),w=t*t*(l.sw||0);return this.head(x+q.front*w*22,y+Math.abs(q.front)*w*5,1,l.z===undefined?34:l.z,0,1)}
  case 'charm':{const t=sm((y-l.cy)/Math.max(30,l.y+l.h-l.cy));return this.head(x+q.side*t*(l.sw||10),y-Math.abs(q.side)*t*2,1,l.z===undefined?30:l.z,0,1)}
  case 'ears':return this.head(x,y,.78,-3,0);
  case 'face':return this.head(x,y,1,0,0);
  case 'blush':case 'blush_soft':case 'blush_lines':case 'blush_heavy':case 'eye_shadow':case 'sweat':return this.head(x,y,1,2,0);
  case 'nose':return this.head(x,y,1,26,0);
  case 'mouth':return this.head(x,y,1,9,0);
  case 'browL':case 'browR':{const L=id==='browL',c=this.brow[L?'L':'R'][0],h=this.brow[L?'L':'R'][1],t=Math.tanh((x-c)/h)*(L?1:-1);const by=v[L?'ParamBrowLY':'ParamBrowRY'],ba=v[L?'ParamBrowLAngle':'ParamBrowRAngle'],bf=v[L?'ParamBrowLForm':'ParamBrowRForm'];
    // Press just the inner end towards the crease as the brow furrows.
    const press=this.eyeLightMix*sm((-ba-.38)/.5)*sm((t+1)*.5);
    const Y=y-by*16-ba*t*(ba<0?30:18)-ba*(ba<0?10:2)-bf*(1-t*t)*5+bf*1.6+15*press;
    return this.head(x+(L?1:-1)*(ba>0?ba*1.5:-ba*5),Y,1,11,0)}
  case 'lashL':case 'lashR':{const s=id[4],e=this.lidAt(s,x),dy=e.C-e.U,o=clamp(e.open,0,1),r=y-e.U;let Y=e.C+r*lerp(.4,1,Math.pow(o,1.5));const oc=s==='L'?clamp((e0=>(e0-x)/30)(this.eye.L.x0+12),0,1):clamp((x-(this.eye.R.x1-12))/30,0,1);if(r>0)Y=e.C+r*lerp(.45,1,o);Y+=oc*(1-o)*3;return this.head(x,Y,1,5,0)}
  case 'creaseL':case 'creaseR':{const e=this.lidAt(id[6],x);return this.head(x,y+(e.C-e.U)*.6,1,5,0)}
  case 'neck':{const w=sm((700-y)/88);const b=this.body(x,y),h=this.head(x,y,0,26,0);return [lerp(b[0],h[0],w),lerp(b[1],h[1],w)]}
  case 'arm':return this.arm(l,x,y);
  case 'bodyF':{const b=this.full(x,y,this.F,l.wt,k*3),n=l.nk||[700,88,98,32],w=y<n[0]?sm((n[0]-y)/n[1])*sm((n[2]-Math.abs(x-635))/n[3]):0;if(w>0){const h=this.head(x,y,0,26,0);return [lerp(b[0],h[0],w),lerp(b[1],h[1],w)]}return b}
  /* 耳坠：挂在耳朵上，靠重力垂着 */
  case 'drop':{const o=this.head(l.c[0],l.c[1],.78,-3,0),a=q.side*l.sw-this.pr.rz*.25,c=Math.cos(a),s=Math.sin(a),dx=x-l.c[0],dy=y-l.c[1];return [o[0]+dx*c-dy*s,o[1]+dx*s+dy*c]}
  case 'body':{const b=this.body(x,y),w=.34*sm((735-y)/85)*sm(1-Math.abs(x-637)/130);if(w>0){const h=this.head(x,y,0,26,0);return [lerp(b[0],h[0],w),lerp(b[1],h[1],w)]}return b}
  case 'bodyT':{const b=this.body(x,y),n=l.nk||[700,88,98,32],w=sm((n[0]-y)/n[1])*sm((n[2]-Math.abs(x-635))/n[3]);if(w>0){const h=this.head(x,y,0,26,0);return [lerp(b[0],h[0],w),lerp(b[1],h[1],w)]}return b}
  case 'bow':{const u=(x-637)/140,w=Math.min(1,Math.abs(u)),t=sm((y-800)/200),b=q.bow;return this.body(x+b*t*13,y+b*u*w*7-Math.abs(b)*w*t*5)}
  case 'star':return this.hang(x,y,637,836,q.star*.20+q.bow*.02,q.bow*2);
  case 'badge':{const t=sm((y-838)/40);return this.hang(x,y,850,838,q.badge*.13*t,0)}
  case 'chain':{const t=clamp((x-450)/175,0,1),w=y>965?Math.sin(Math.PI*t):0;return this.body(x+q.cord*w*7,y+Math.abs(q.cord)*w*3)}
  case 'cordL':case 'cordR':{const w=sm((y-812)/140),sgn=id==='cordL'?1:-1;return this.body(x+q.cord*w*11,y-q.cord*sgn*w*2)}
  case 'lineL':case 'lineR':{const s=id[4],e=this.lidAt(s,x);return this.head(x,e.C+(y-(this.images['lid'+s]?24:12.9))+(this.images['lid'+s]?3.5:1),1,5,0)}
  case 'lowL':case 'lowR':{const e=this.lidAt(id[3],x);return this.head(x,e.L+(y-6),1,4,0)}
  default:return this.body(x,y)}}
 hang(x,y,ax,ay,a,ox){const c=Math.cos(a),s=Math.sin(a),dx=x-ax,dy=y-ay,o=this.body(ax,ay);return [o[0]+ox+dx*c-dy*s,o[1]+dx*s+dy*c]}
 /* ---------- 每帧更新 ---------- */
 play(name){const m=MOTION[name];if(!m)return;this.motions=this.motions.filter(a=>a.n!==name&&!(name[0]==='_'&&a.n[0]==='_'));this.motions.push({n:name,m,t:0});if(m.bow)this.kick.bow=1;if(m.badge)this.kick.badge=1;if(name==='blink')this.blinkT=-1}
 setExpr(n,k=1){
  n=emotionName(n);if(!n)return;
  this.exprK=clamp(k,.2,1.15);
  this.expr=n;this.exprAt=this.t;
  const burst={surprised:17,panic:21,shy:-12,angry:11}[n]||0;
  this.spr.ahoge.v=clamp(this.spr.ahoge.v+burst*this.exprK,-27,27)
 }
 // Discard motion history, including easing offsets and the previous speaker.
 resetRest(){
  this.flags.idle=false;this.eyeLightMix=0;this.t=0;this.exprAt=0;this.expr='neutral';this.exprK=1;
  this.motions=[];this.pose=this.poseFrom='';this.poseK=1;
  this.over={};this.off={};this.src={};this.track=null;this.resync=false;
  this.blinkT=-1;this.nextBlink=2.2;this.wind=this.breeze=this.joy=this.fl=0;
  this.talk={on:0,open:0,form:0,env:0};this.look={on:false,x:0,y:0};
  this.lastTilt=0;this.kick.bow=this.kick.badge=0;
  for(const k in this.lk)this.lk[k]=0;
  for(const s of Object.values(this.spr))s.p=s.v=0;
  for(const arm of Object.values(this.arms)){arm.pose=null;arm.k=0}
  for(const k of IDS)this.ex[k]=this.v[k]=this.xpr.neutral[k]??DEF[k].def;
  this.step(0)
 }
 step(dt){dt=Math.min(dt,.05);this.t+=dt;const t=this.t,A=this.auto,fx=this.flags,ease=r=>1-Math.exp(-r*dt);
  const E=this.xpr[this.expr],age=t-(this.exprAt??0),strength=this.exprK;
  const light=this.data.eyeLight&&this.expr!=='neutral'?sm(strength):0;
  this.eyeLightMix=Math.abs(light-this.eyeLightMix)<.0001?light:lerp(this.eyeLightMix,light,ease(14));
  for(const k of IDS){
   // A mouth style is an enum. Interpolating its index flashes unrelated expressions.
   if(k==='ParamMouthStyle'){this.ex[k]=E[k]??0;continue}
   const tg=E[k]!==undefined?DEF[k].def+(E[k]-DEF[k].def)*(E[k]===0&&/Open$/.test(k)?1:strength):DEF[k].def;
   const speed=k.includes('Eye')||k.includes('Mouth')?13:k==='ParamCheek'?6:8;
   this.ex[k]=Math.abs(tg-this.ex[k])<.0001?tg:lerp(this.ex[k],tg,ease(speed))
  }
  for(const k of IDS)A[k]=this.ex[k];
  this.advancePose(dt);
  // Short attacks settle into the held expression. Time comes from the rig clock.
  const impulse=Math.sin(age*16)*Math.exp(-age*5)*strength;
  if(this.expr==='surprised')A.ParamAngleY+=impulse*12;
  if(this.expr==='angry')A.ParamShoulder+=impulse*.55;
  if(this.expr==='sigh'){
   const breath=curve([[0,0],[.28,.7],[1.48,0]],age)*strength;
   A.ParamBreath+=breath;A.ParamAngleY+=breath*4;A.ParamMouthOpenY+=breath*.12
  }
  if(this.expr==='panic')A.ParamEyeBallX+=.19*Math.sin(age*8.7)*strength;
  this.ambient=fx.idle?(this.data.restrainedIdle ? .22 : 1):0;
  /* 待机 */
  if(fx.idle&&this.data.restrainedIdle){
   A.ParamBreath+=.22*(1-Math.cos(t*1.65));
   A.ParamEyeBallX+=.024*Math.sin(t*.89)
  }else if(fx.idle){const s=Math.sin;A.ParamBreath+=.5-.5*Math.cos(t*2*Math.PI/3.6);if(!this.track||!this.track.playing){A.ParamAngleX+=s(t*.71)*1.7+s(t*1.33+1)*.8;A.ParamAngleY+=s(t*.59+2)*1.4+s(t*1.12)*.6;A.ParamAngleZ+=s(t*.47+.6)*1.8+s(t*.93+2)*.6;A.ParamBodyAngleX+=s(t*.52+.4)*.8;A.ParamBodyAngleZ+=s(t*.41)*.5;A.ParamEyeBallX+=s(t*.83+2)*.05;A.ParamHipX+=s(t*.62+1)*.42+s(t*1.07)*.12;A.ParamDip+=.05-.05*Math.cos(t*1.24+2);A.ParamArmL+=.05+s(t*.62)*.05;A.ParamArmR+=.05+s(t*.58+1.3)*.05;A.ParamForeL+=s(t*.71+.5)*.06;A.ParamForeR+=s(t*.66+2)*.06}}
  /* 视线跟随：头慢、眼快 */
  const lk=this.lk,on=this.look.on&&!(this.track&&this.track.playing);let gx=on?this.look.x:0,gy=on?this.look.y:0;if(this.motions.some(m=>m.m.gaze)){gx*=.1;gy*=.1}
  const kH=42,cH=11.5;lk.vx+=((gx-lk.hx)*kH-lk.vx*cH)*dt;lk.vy+=((gy-lk.hy)*kH-lk.vy*cH)*dt;lk.hx+=lk.vx*dt;lk.hy+=lk.vy*dt;lk.ex+=(gx-lk.ex)*ease(13);lk.ey+=(gy-lk.ey)*ease(13);
  let damp=1;for(const m of this.motions)if(m.n[0]==='_')damp=Math.min(damp,1-.75*sm(Math.min(m.t/.3,(m.m.d-m.t)/.4)));
  A.ParamAngleX+=lk.hx*24*damp;A.ParamAngleY+=lk.hy*19*damp;A.ParamAngleZ+=(-lk.hx*lk.hy*5+lk.hx*2.5)*damp;A.ParamBodyAngleX+=lk.hx*4.2*damp;A.ParamBodyAngleZ+=lk.hx*1.2*damp;A.ParamEyeBallX+=lk.ex*.78*damp;A.ParamEyeBallY+=lk.ey*.7*damp;
  /* 说话：口型听声音的，表情只留嘴角；重音时轻轻点头 */
  {const T=this.talk;T.k=(T.k||0)+((T.on?1:0)-(T.k||0))*ease(T.on?14:9);if(T.k>.003){A.ParamMouthOpenY=lerp(A.ParamMouthOpenY,T.open,T.k);A.ParamMouthForm=lerp(A.ParamMouthForm,clamp(A.ParamMouthForm*.55+T.form,-1,1),T.k);T.slow=(T.slow||0)+(T.env-(T.slow||0))*ease(5);A.ParamAngleY+=(-T.slow*7+2)*T.k;A.ParamAngleZ+=Math.sin(t*1.9)*2.4*T.k*(.4+T.slow);A.ParamAngleX+=Math.sin(t*1.27+.6)*3*T.k;A.ParamBodyAngleX+=Math.sin(t*1.1)*1.3*T.k;A.ParamBrowLY+=T.slow*.28*T.k;A.ParamBrowRY+=T.slow*.28*T.k;A.ParamArmL+=(.05+T.slow*.16*(1+Math.sin(t*2.3)))*T.k;A.ParamForeR+=(.05+T.slow*.3*(1+Math.sin(t*1.7+2)))*T.k;A.ParamDip+=T.slow*.1*T.k}}
  /* 眨眼 */
  let eye=1;if(this.blinkT>=0){this.blinkT+=dt;const b=this.blinkT;eye=b<.075?1-b/.075:b<.115?0:b<.26?(b-.115)/.145:1;if(b>.26){this.blinkT=-1;this.nextBlink=t+1.8+this.rnd()*3.4;if(this.rnd()<.18)this.nextBlink=t+.12}}else if(fx.idle&&t>this.nextBlink&&A.ParamEyeLOpen>.3)this.blinkT=0;
  /* 动作 */
  let wind=0;for(const a of this.motions){a.t+=dt;const m=a.m;for(const k in m.k)A[k]+=curve(m.k[k],a.t);if(m.eye)eye=Math.min(eye,curve(m.eye,a.t));if(m.wind)wind=Math.max(wind,(m.wind||1)*sm(Math.min(a.t/.5,(m.d-a.t)/1.1)))}this.motions=this.motions.filter(a=>a.t<a.m.d);
  /* 时间轴 */
  const tr=this.track;if(tr&&(tr.playing||tr.scrub)){for(const c of tr.tracks)A[c.id]=(c.id==='ParamBreath'?0:DEF[c.id].def)+curve(c.keys,tr.time)+(E[c.id]!==undefined&&c.id.includes('Mouth')?this.ex[c.id]:0)}
  const lid=1+Math.min(0,A.ParamEyeBallY)*.26*(E.ParamEyeBallY===undefined?1:0);A.ParamEyeLOpen*=eye*lid;A.ParamEyeROpen*=eye*lid;
  /* 数值来源切换（手动锁定／时间轴／待机）时，把差值留作偏移再衰减，避免瞬移 */
  const base=(tr&&(tr.playing||tr.scrub)?2:0)+(fx.idle?1:0);this.off=this.off||{};this.src=this.src||{};
  for(const k of IDS){
   if(k==='ParamMouthStyle'){this.v[k]=Math.round(clamp(this.over[k]??A[k],0,DEF[k].max));continue}
   const ov=this.over[k]!==undefined,x=clamp(ov?this.over[k]:A[k],DEF[k].min,DEF[k].max),sc=ov?9:base;if(this.src[k]!==undefined&&(this.src[k]!==sc||this.resync)&&!/Open$/.test(k))this.off[k]=this.v[k]-x;this.src[k]=sc;const of=(this.off[k]||0);this.off[k]=Math.abs(of)<1e-4?0:of*Math.exp(-(ov?15:8.5)*dt);this.v[k]=clamp(x+this.off[k],DEF[k].min,DEF[k].max)}this.resync=false;
  /* 物理 */
  wind=Math.max(wind,this.breeze);this.wind+=(wind-this.wind)*ease(5);const v=this.v,W=this.wind,gust=W*(.75+.35*Math.sin(t*5.1)+.25*Math.sin(t*8.3+1)+.18*Math.sin(t*13.1)),amb=fx.idle?Math.sin(t*1.15)*.05+Math.sin(t*1.9+1)*.03:0;
  const drv=v.ParamAngleX*.060+v.ParamAngleZ*.075+v.ParamBodyAngleX*.06,bdv=v.ParamBodyAngleX*.16+v.ParamBodyAngleZ*.14+v.ParamAngleX*.012,sp=this.spr;
  const go=(s,tg,k,c)=>{if(!fx.physics){s.p=tg;s.v=0;return}const n=3;for(let i=0;i<n;i++){s.v+=((tg-s.p)*k-s.v*c)*dt/n;s.p+=s.v*dt/n}};
  const tilt=v.ParamAngleX*.45+v.ParamAngleY+v.ParamAngleZ*.7;
  const velocity=dt>0?(tilt-(this.lastTilt??tilt))/dt:0;this.lastTilt=tilt;
  go(sp.ahoge,clamp(velocity*.0035,-.65,.65)+v.ParamBreath*.09+gust*.4+amb,410,6.8);
  go(sp.front,drv,150,9);go(sp.side,drv,70,5.2);go(sp.side2,sp.side.p,55,4.6);go(sp.back,drv,46,4.8);go(sp.back2,sp.back.p,36,4);go(sp.tip,sp.back2.p,26,3.1);
  sp.bow.v+=this.kick.bow*9;sp.badge.v+=this.kick.badge*13;sp.star.v+=this.kick.bow*14;this.kick.bow=this.kick.badge=0;
  go(sp.bow,bdv-v.ParamBreath*.1,95,5);go(sp.badge,bdv,38,2.1);go(sp.cord,bdv-v.ParamBreath*.15,60,3.2);go(sp.star,bdv,75,2.6);const sdv=v.ParamHipX*.8+v.ParamBodyAngleX*.13+v.ParamBodyAngleZ*.1-v.ParamDip*.35;go(sp.skirt,sdv,34,3.4);go(sp.skirt2,sp.skirt.p,26,2.8);go(sp.tail,sdv+bdv*.6,30,2.6);go(sp.tail2,sp.tail.p,24,2.2);{const j=Math.max(this.expr==='happy'?.5*this.exprK:0,this.motions.some(m=>m.n==='bounce'||m.n==='_tail')?1:0);this.joy=(this.joy||0)+(j-(this.joy||0))*ease(4);this.fl=(this.fl||0)+dt*(3+12*this.joy)}go(sp.arm,bdv+v.ParamHipX*.4,42,4.2);
  const c1=(x)=>clamp(x,-2.8,2.8),ph=fx.physics?1:0,q={front:c1((sp.front.p-drv)*1.1*ph-gust*1.55+amb*.6),side:c1((sp.side.p-drv)*1.0*ph-gust*2.1+amb),side2:c1((sp.side2.p-sp.side.p)*1.3*ph-W*(1.0*Math.sin(t*5.1-.9)+.8)+amb),back:c1((sp.back.p-drv)*.9*ph-gust*1.8+amb),back2:c1((sp.back2.p-sp.back.p)*1.2*ph-W*(.9*Math.sin(t*4.6-1.2)+.7)+amb),bow:c1((sp.bow.p-bdv)*1.7*ph-gust*.6+amb*.4),badge:c1((sp.badge.p-bdv)*2.1*ph-gust*1.1+amb*.8),cord:c1((sp.cord.p-bdv)*2*ph-gust*1.0+amb),star:c1((sp.star.p-bdv)*2.2*ph-gust*1.2+amb),skirt:c1((sp.skirt.p-sdv)*1.5*ph-gust*1.1+amb*1.6),skirt2:c1((sp.skirt2.p-sp.skirt.p)*1.7*ph-W*(.8*Math.sin(t*3.7-1.1)+.4)+amb*1.4),tip:c1((sp.tip.p-sp.back2.p)*1.5*ph-W*(1.0*Math.sin(t*3.9-2)+.6)+amb*1.3),tail:c1((sp.tail.p-sdv-bdv*.6)*1.4*ph-gust*.5),tail2:c1((sp.tail2.p-sp.tail.p)*1.8*ph-gust*.6),arm:c1((sp.arm.p-bdv-v.ParamHipX*.4)*1.2*ph)};
  q.ahoge=c1(sp.ahoge.p*1.3);
  const map={ParamAhoge:['ahoge'],ParamHairFront:['front'],ParamHairSide:['side','side2'],ParamHairBack:['back','back2','tip'],ParamRibbon:['bow','star'],ParamBadge:['badge'],ParamCord:['cord'],ParamSkirt:['skirt','skirt2']};
  for(const k in map){if(this.over[k]!==undefined)map[k].forEach(n=>q[n]=this.over[k]*1.3);else{v[k]=clamp(q[map[k][0]]/1.3,-1,1);A[k]=v[k]}}
  this.sw=q;const vw=this.view,vt=this.vt,r=ease(9);vw.zoom+=(vt.zoom-vw.zoom)*r;vw.x+=(vt.x-vw.x)*r;vw.y+=(vt.y-vw.y)*r;if(this.cam){const c=this.cam,T=this.camT||c,k=this.camSpeed||4.2;for(const n of ['x','y','h','ox']){const w=c['v_'+n]||0,a=(T[n]-c[n])*k*k-w*2*k;c['v_'+n]=w+a*dt;c[n]+=c['v_'+n]*dt}}this.pre()}
 /* ---------- 画嘴：线条形状由 变形/开合 决定 ---------- */
 // Neutral keeps the fitted v2 curve, segmented ink and lower-lip wash.
 // Its stroke is independent of the expression palette in the pack.
 drawRestMouth(g,f){
  const Q={...this.mth,...this.mth.rest},cx=642.5+Q.x;
  const hw=Q.w*lerp(38.5,39.5*Q.ws,f),cv=lerp(9*Q.c,Q.sm,f);
  const yc=558+Q.y-f*Q.up,top=u=>yc+cv*(1-Math.pow(Math.abs(u),2+f*.25));
  const N=64;
  for(let i=0;i<N;i++){
   const u=-1+2*i/N,u2=u+2/N,e=Math.abs(u+1/N),k=sm((e-.12)/.62),tip=1-.62*sm((e-.86)/.14);
   g.strokeStyle='rgb('+Q.mid.map((v,j)=>lerp(v,Q.end[j],k)|0).join(',')+')';
   g.lineWidth=lerp(1.5,2.7,k)*tip*Q.lw;
   g.beginPath();g.moveTo(cx+u*hw,top(u));g.lineTo(cx+u2*hw,top(u2));g.stroke()
  }
  const ly=yc+cv+4,lg=g.createRadialGradient(cx,ly,1,cx,ly,17);
  lg.addColorStop(0,'rgba(243,160,160,'+(.5*Q.lip)+')');lg.addColorStop(1,'rgba(243,160,160,0)');
  g.save();g.translate(0,ly);g.scale(1,.24);g.translate(0,-ly);
  g.fillStyle=lg;g.fillRect(cx-20,ly-20,40,40);g.restore()
 }
 drawMouth(){
  const {ParamMouthForm:f,ParamMouthOpenY:o,ParamMouthStyle:style}=this.v;
  const rest=this.expr==='neutral'&&!style&&!o&&f>=0&&f<=.12;
  const key=[rest,style,f.toFixed(3),o.toFixed(3)].join('/');
  if(key===this.mk)return false;
  this.mk=key;
  const Q=this.mth,c=this.mc,g=c.getContext('2d'),K=4;
  g.setTransform(1,0,0,1,0,0);g.clearRect(0,0,c.width,c.height);
  g.setTransform(K,0,0,K,-this.mb.x*K,-this.mb.y*K);
  g.lineCap='round';g.lineJoin='round';
  if(rest){this.drawRestMouth(g,f);return true}

  // Coordinates are local to the lip. Both endpoints and the arch of
  // each cubic change with articulation, even for the small closed mouths.
  const tense=style===2||style===5;
  const open=style===2?Math.max(0,(o-.05)/.95):o;
  const part=sm(open/.22),wide=sm((f+.4)/1.4);
  const height=Q.tall?clamp(Q.tall,.78,1.46):Q.big;
  const h=open*height*(tense?44:style===4?56:style===3?39:lerp(35,41,wide));
  const surprise=style===3?sm((f+.57)/.32):0;
  const flex=sm((open-.32)/.6);
  let w,lip; // [first y, [control x/y, control x/y, end x/y], ...], x in half-widths
  switch(style){
   case 1: // Smirk. The left corner barely moves.
    w=Q.w*(39+4*f+open*4);
    lip=[-1,[-.65,1,-.38,.7,-.12,.5],[.38,.3,.80,-3,1,-6-7*f]];break;
   case 2:case 5:{
    // A tense line unfolds into the same open silhouette as panic.
    const a=sm(open/.34),y=(line,shout)=>lerp(line,shout,a);
    w=Q.w*(36+10*a+5*open+3*f);
    lip=[y(6.5,3),[-.84,y(3.6,-6),-.75,y(1.2,-7),-.51,y(1.5,-6)],
     [-.34,y(1.7,-5),-.23,y(-1.2,-2),-.04,y(-1.1,-2)],
     [.18,y(-1,-2),.34,y(1.2,-7),.53,y(.55,-7)],
     [.72,y(.1,-7),.87,y(2.6,-6),1,y(5.8,2)]];break
   }
   case 3:{ // Narrow almond, a shallower bow for surprise.
    const arch=lerp(.48,.24,surprise)*h, bow=h*surprise;
    w=Q.w*(23+1.5*surprise+9*flex+3*f);
    lip=[arch,[-.72,.07*h-.18*bow,-.30,-.04*h+.12*bow,0,-.04*h+.14*bow],
     [.31,-.04*h+.16*bow,.78,.04*h-.16*bow,1,arch]];break
   }
   case 4: // Slight lean and an uneven upper arc.
    w=Q.w*(11+7*open+f);
    lip=[.46*h,[-.93,.15*h,-.60,-.06*h,-.18,-.03*h],[.54,-.01*h,.96,.18*h,1,.47*h]];break;
   case 6:{
    const turn=1-5.6*f;
    w=Q.w*(15+5*Math.abs(f)+13*open);
    lip=[turn,[-.56,-.7,.38,-1,1,turn*.93]];break
   }
   default:{
    const lift=lerp(f>=0?lerp(9*Q.c,Q.sm,f):8*f,lerp(-3,5,wide),part);
    w=lerp(Q.w*(31+6*f),Q.big*lerp(17+6*open,34+9*open,wide),part);
    lip=[-lift,[-.82,-lift*.20,-.31,.50,.03,0],[.40,-.32,.81,-lift*.17,1,-lift*1.05]];
   }
  }
  const left=lip[0],right=lip.at(-1)[5],bottom=h+(style===6?-.5:0);
  g.save();g.translate(642.5+Q.x,558+Q.y+1.5*f-h*.30);
  if(style===4)g.rotate(-.16);
  const rgba=(rgb,a)=>'rgba('+rgb.join(',')+','+a+')';
  const upper=()=>{
   g.moveTo(-w,left);
   for(let i=1;i<lip.length;i++){
    const [a,b,c,d,e,f]=lip[i];g.bezierCurveTo(w*a,b,w*c,d,w*e,f)
   }
  };
  const rim=[];let x0=-1,y0=left;
  for(let j=1;j<lip.length;j++){
   const [x1,y1,x2,y2,x3,y3]=lip[j];
   for(let i=j===1?0:1;i<=24;i++){
    const t=i/24,a=1-t,cubic=(p,q,r,s)=>a*a*a*p+3*a*a*t*q+3*a*t*t*r+t*t*t*s;
    const x=cubic(x0,x1,x2,x3),y=cubic(y0,y1,y2,y3);
    const taper=1-.83*sm((Math.abs(x)-.79)/.21);
    const width=Q.lw*lerp((.91+.22*Math.abs(x))*taper,1.0,part);
    rim.push([w*x,y,width])
   }
   x0=x3;y0=y3
  }
  const laugh=this.data.eyeLight&&style===0?wide*sm((h-8)/24):0;
  const lower=()=>{
   // At the start of a syllable the lower lip follows the same contour.
   // This keeps small, downturned openings from crossing the upper lip.
   if(tense&&h<10){
    const blend=sm(h/10);
    for(let i=rim.length-2;i>=0;i--){
     const [x,y]=rim[i],a=Math.max(0,1-(x/w)**2);
     g.lineTo(x,lerp(y+h*a**.62,lerp(x<0?left:right,bottom-1.5,a**.38),blend))
    }
   }else if(tense){
    g.bezierCurveTo(.98*w,.46*h,.84*w,bottom+1,.59*w,bottom);
    g.bezierCurveTo(.23*w,bottom-2,-.19*w,bottom-2,-.57*w,bottom);
    g.bezierCurveTo(-.86*w,bottom+1,-.97*w,.46*h,-w,left)
   }else if(style===4){
    g.bezierCurveTo(1.02*w,.78*h,.61*w,h,0,h);
    g.bezierCurveTo(-.64*w,h,-1.02*w,.77*h,-w,left)
   }else if(style===3){
    const edge=lerp(.66,1.04,surprise),corner=lerp(.91,1.06,surprise)*h;
    g.bezierCurveTo(edge*w,corner,.51*w,h,.04*w,(1-.035*surprise)*h);
    g.bezierCurveTo(-.46*w,h,-edge*w,corner,-w,left)
   }else if(style===6){
    g.bezierCurveTo(.38*w,-1+h*4/3,-.56*w,-.7+h*4/3,-w,left)
   }else{
    const edge=lerp(.72,.95,part),round=lerp(.40,.57,wide);
    // For an open smile, pull the corners out and soften the chin-side arc.
    // Keep that shape continuous as speech returns to a closed smile.
    const depth=bottom*(1-.10*laugh);
    g.bezierCurveTo((edge-.12*laugh)*w,lerp(right,h,.58+.06*laugh),
     (round+.05*laugh)*w,depth,.045*laugh*w,depth);
    g.bezierCurveTo((-round-.04*laugh)*w,depth,(-edge+.09*laugh)*w,lerp(left,h,.58-.06*laugh),-w,left)
   }
  };
  if(h>.12){
   g.save();g.beginPath();upper();lower();g.closePath();g.clip();
   g.globalAlpha=sm(h/3);
   const inside=g.createLinearGradient(0,tense?-6:0,0,h);
   const small=style===3||style===4||style===6;
   inside.addColorStop(0,tense?'#963D4B':small?'#B65C5B':Q.in[0]);
   inside.addColorStop(.45,tense?'#CE6268':small?'#EA9189':Q.in[1]);
   inside.addColorStop(1,small?'#FFBCAD':Q.in[2]);
   g.fillStyle=inside;g.fillRect(-w-1,-22,2*w+2,h+42);
   // A soft-edged, slightly off-centre tongue, under the upper lip.
   const tongue=g.createRadialGradient(.08*w,1.06*h,.04*h,0,1.08*h,Math.max(1,.91*h));
   tongue.addColorStop(0,'rgba(255,193,174,.93)');tongue.addColorStop(.68,'rgba(255,159,151,.76)');
   tongue.addColorStop(1,'rgba(255,153,151,0)');
   g.fillStyle=tongue;g.fillRect(-w,-8,2*w,h+19);
   if(style<=1&&f>.15){
    const pearl=g.createLinearGradient(0,-3,0,6);
    pearl.addColorStop(0,'rgba(255,236,222,.40)');pearl.addColorStop(.46,'rgba(255,249,239,.95)');
    pearl.addColorStop(1,'rgba(255,227,220,0)');
    g.globalAlpha=sm((h-7)/13)*sm((f-.15)/.5);
    g.fillStyle=pearl;g.beginPath();upper();
    g.bezierCurveTo(.67*w,6.9,-.71*w,7.2,-w,left);g.fill()
   }
   g.restore();
   const edge=g.createLinearGradient(-w,0,w,0);
   for(const [k,a] of [[0,.94],[.27,.68],[.52,.26],[.78,.64],[1,.94]])edge.addColorStop(k,rgba(Q.mid,a));
   g.save();g.globalAlpha=sm(h/5);g.strokeStyle=edge;g.lineWidth=1.56*Q.lw;
   g.beginPath();g.moveTo(w,right);lower();g.stroke();g.restore()
  }

  // Fill a single variable-width ribbon. The centre can fade without the
  // dark beads that round caps leave where separate strokes meet.
  const ink=g.createLinearGradient(-w,0,w,0);
  for(const [k,a] of [[0,.72],[.09,.99],[.35,.88],[.48,.21],[.51,.06],[.56,.36],[.72,.95],[.93,1],[1,.75]])
   ink.addColorStop(k,rgba(Math.abs(k-.5)<.24?Q.mid:Q.end,lerp(tense?Math.max(.83,a):a,.97,part)));
  if(style===4){
   // A near-vertical tangent needs a stroke normal to the lip at both corners.
   g.beginPath();upper();g.strokeStyle=ink;g.lineWidth=1.75*Q.lw;g.stroke()
  }else{
   g.beginPath();for(const [x,y,d] of rim)g.lineTo(x,y-d);
   for(const [x,y,d] of rim.reverse())g.lineTo(x,y+d);
   g.closePath();g.fillStyle=ink;g.fill()
  }
  const ly=h*(1-.10*laugh)+5;
  g.save();g.translate(0,ly);g.scale(1,.26);
  const shadow=g.createRadialGradient(0,0,0,0,0,w*.58);
  shadow.addColorStop(0,rgba([215,116,108],.19*Q.lip+.10*part));shadow.addColorStop(1,rgba([238,152,138],0));
  g.fillStyle=shadow;g.fillRect(-w,-w,2*w,2*w);g.restore();
  if(h>2){
   // Let the small lip glint stand out against pale skin even at bust scale.
   if(style===3){
    const halo=g.createRadialGradient(1,ly+1,1,1,ly+1,10);
    halo.addColorStop(0,'rgba(217,120,117,.28)');halo.addColorStop(1,'rgba(237,140,123,0)');
    g.globalAlpha=sm((h-2)/6)*(1-surprise);
    g.fillStyle=halo;g.fillRect(-10,ly-9,21,20)
   }
   g.globalAlpha=sm((h-2)/6)*(style===3?1-.60*surprise:.54);
   g.fillStyle='rgba(255,255,255,0.92)';g.beginPath();
   g.ellipse(1.4,ly+.95,style===3?5.4-1.2*surprise:4.8,style===3?3.05-.5*surprise:1.45,-.10,0,2*Math.PI);g.fill()
  }
  g.restore();return true
 }
 /* ---------- WebGL ---------- */
 // An optional translucent reflection follows the exact iris mesh. The
 // dark upper rim is exposed only when the lid opens beyond the drawn eye.
 eyeLightTex(side){
  const c=document.createElement('canvas');c.width=c.height=256;
  const g=c.getContext('2d');
  g.scale(256,256);
  g.beginPath();g.ellipse(.50,.494,.422,.432,0,0,2*Math.PI);g.clip();
  const rim=g.createLinearGradient(0,0,0,1);
  for(const [at,colour] of [[0,'#24437c'],[.22,'#234d88'],[.27,'rgba(35,87,154,.89)'],
    [.345,'rgba(55,110,176,0)'],[.76,'rgba(155,248,255,0)'],[.818,'rgba(152,242,255,.56)'],
    [.86,'rgba(78,171,222,.96)'],[.91,'#385795']])rim.addColorStop(at,colour);
  g.fillStyle=rim;g.fillRect(0,0,1,1);
  const glint=(x,y,w,h,colour)=>{
   g.beginPath();g.ellipse(x,y,w,h,-.36,0,2*Math.PI);g.fillStyle=colour;g.fill()
  };
  const x=side==='L'?.27:.73;
  glint(1-x,.26,.078,.043,'rgba(188,139,231,.34)');
  glint(x,.39,.034,.031,'rgba(250,254,255,.93)');
  glint(1-x,.63,.022,.020,'rgba(231,255,255,.84)');
  return c
 }
 lineTex(s){const c=document.createElement('canvas');c.width=440;c.height=140;const g=c.getContext('2d'),X=u=>s==='L'?20+(1-u)*400:20+u*400,mid=50;g.fillStyle=g.strokeStyle=this.line||'#4b1a27';g.lineCap='round';
  const th=u=>1.5+Math.pow(Math.sin(Math.PI*Math.min(1,u*.62+.03)),1.1)*8.6*this.lw*(u>.93?Math.max(.12,1-(u-.93)/.07):1);g.beginPath();for(let i=0;i<=60;i++){const u=i/60;g[i?'lineTo':'moveTo'](X(u),mid-th(u)*.75)}for(let i=60;i>=0;i--){const u=i/60;g.lineTo(X(u),mid+th(u)*.75)}g.closePath();g.fill();
  for(const [u,du,l,w] of [[.60,.018,15,3.4],[.72,.034,24,4.4],[.835,.052,31,5.2],[.93,.075,33,5.4]]){const a=[X(u-.012),mid+2*this.lw],b=[X(u+du),mid+l*lerp(1,this.lw,.6)],n=s==='L'?-1:1;g.beginPath();g.moveTo(a[0]-n*w,a[1]);g.quadraticCurveTo((a[0]+b[0])/2-n*w*.9,(a[1]+b[1])/2+3,b[0],b[1]);g.quadraticCurveTo((a[0]+b[0])/2+n*w*.7,(a[1]+b[1])/2-3,a[0]+n*w,a[1]);g.fill()}return c}
 lowTex(s){const c=document.createElement('canvas');c.width=400;c.height=48;const g=c.getContext('2d'),X=u=>s==='L'?400-u*400:u*400;g.fillStyle=this.line||'#4b1a27';g.beginPath();const th=u=>.6+3.1*Math.pow(Math.sin(Math.PI*clamp((u-.12)/.86,0,1)),.8);for(let i=0;i<=50;i++){const u=.12+.86*i/50;g[i?'lineTo':'moveTo'](X(u),24-th(u))}for(let i=50;i>=0;i--){const u=.12+.86*i/50;g.lineTo(X(u),24+th(u))}g.fill();return c}
 initGL(){const gl=this.gl=this.cv.getContext('webgl2',{alpha:true,antialias:true,premultipliedAlpha:true,preserveDrawingBuffer:true})||softGL(this.cv);if(!gl)throw new Error('This browser cannot draw the character / 当前浏览器无法绘制角色');
  const sh=(t,s)=>{const o=gl.createShader(t);gl.shaderSource(o,s);gl.compileShader(o);if(!gl.getShaderParameter(o,gl.COMPILE_STATUS))throw new Error(gl.getShaderInfoLog(o));return o},pg=(a,b)=>{const p=gl.createProgram();gl.attachShader(p,sh(gl.VERTEX_SHADER,a));gl.attachShader(p,sh(gl.FRAGMENT_SHADER,b));gl.linkProgram(p);return p};
  this.p=pg(`#version 300 es
in vec2 a;in vec2 t;uniform vec4 m;out vec2 v;void main(){v=t;gl_Position=vec4(a*m.xy+m.zw,0.,1.);}`,`#version 300 es
precision highp float;in vec2 v;uniform sampler2D s;uniform float o;uniform float noseFade;uniform vec4 sd;uniform vec3 st;out vec4 c;void main(){vec4 k=texture(s,v);k*=o;if(sd.z!=0.){float q=(sd.x+v.x*sd.y)*sign(sd.z),a=abs(sd.z);k.rgb*=mix(vec3(1.),st,smoothstep(.05,1.,q)*a);k.rgb=min(k.rgb*(1.+sd.w*a*smoothstep(.1,.9,-q)),vec3(k.a));}if(noseFade>0.)k*=1.-noseFade*(1.-smoothstep(.61,.70,v.y));c=k;}`);
  this.pl=pg(`#version 300 es
in vec2 a;uniform vec4 m;void main(){gl_Position=vec4(a*m.xy+m.zw,0.,1.);}`,`#version 300 es
precision mediump float;uniform vec4 k;out vec4 c;void main(){c=k;}`);
  const u=(p,n)=>gl.getUniformLocation(p,n);this.u={m:u(this.p,'m'),o:u(this.p,'o'),noseFade:u(this.p,'noseFade'),sd:u(this.p,'sd'),st:u(this.p,'st'),lm:u(this.pl,'m'),lk:u(this.pl,'k')};
  const tex=(img,mip)=>{const t=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,t);gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,true);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,img);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);if(mip){gl.generateMipmap(gl.TEXTURE_2D);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);const e=gl.getExtension('EXT_texture_filter_anisotropic');if(e)gl.texParameterf(gl.TEXTURE_2D,e.TEXTURE_MAX_ANISOTROPY_EXT,4)}else gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);return t};
  {const Q=this.mth,w=Math.max(75,48*Math.max(Q.w,Q.big)+14),h=Math.max(104,Q.tall?60+58*Q.tall:0);this.mb={x:643-w+Math.round(Q.x),y:520+Math.round(Q.y),w:w*2,h}}this.mc=document.createElement('canvas');this.mc.width=this.mb.w*4;this.mc.height=this.mb.h*4;
  const list=[];for(const l of this.layers){list.push(l);
   if(this.data.eyeLight&&/^iris[LR]$/.test(l.id))list.push({...l,id:'spark'+l.id.at(-1),hidden:true});
   if(l.id==='nose')list.push({id:'mouth',name:'嘴',group:'脸',...this.mb});if(l.id==='lashR')for(const s of ['L','R']){const e=this.eye[s];list.push({id:'line'+s,x:e.x0-6,y:0,w:e.x1-e.x0+12,h:this.images['lid'+s]?44:36,hidden:true},{id:'low'+s,x:e.x0,y:0,w:e.x1-e.x0,h:12,hidden:true})}}
  // A single asset supplies both passes. Only the part past the elbow can
  // cross the bodice and face. A normal pack needs no additional textures.
  for(const l of this.layers)if(l.base==='arm'&&l.fore)list.push({...l,foreOnly:true});
  this.draw=list;
  const step={bodyF:52,arm:34,long:44,wing:44,tail:36,drop:12,lineL:6,lineR:6,lowL:6,lowR:6,face:20,body:24,hair_back:24,lashL:5,lashR:5,browL:7,browR:7,mouth:12,nose:14,star:10,bow:14,chain:14,neck:14,shade:18,blush:16,bunny:16,pin:16,ears:14,badge:16,cordL:14,cordR:14};
  this.prep=l=>{
   let image=this.images[l.id];
   if(l.fore){
    const c=document.createElement('canvas');c.width=image.naturalWidth;c.height=image.naturalHeight;
    const g=c.getContext('2d');g.beginPath();
    for(const [u,v] of l.fore)g.lineTo(u*c.width,v*c.height);
    g.closePath();
    if(!l.foreOnly)g.rect(0,0,c.width,c.height);
    g.clip('evenodd');g.drawImage(image,0,0);image=c
   }
   l.tex=tex(l.id==='mouth'?this.mc:/^spark/.test(l.id)?this.eyeLightTex(l.id.at(-1)):/^line/.test(l.id)?this.images['lid'+l.id[4]]||this.lineTex(l.id[4]):/^low/.test(l.id)?this.lowTex(l.id[3]):image,true);const strip=/^(white|iris|spark)/.test(l.id);l.strip=strip;const st=l.st||step[l.base||l.id]||18,nx=strip?this.eye[l.id.slice(-1)].N:Math.max(2,Math.ceil(l.w/st)),ny=strip?4:Math.max(2,Math.ceil(l.h/st));l.nx=nx;l.ny=ny;const n=(nx+1)*(ny+1);l.vb=new Float32Array(n*4);l.rest=new Float32Array(n*2);
   if(/^body(F|_|$)/.test(l.base||l.id)&&this.F){const F=this.F;l.wt=new Float32Array(n*3);for(let j=0,k=0;j<=ny;j++)for(let i=0;i<=nx;i++,k+=3)l.wt.set(F.at(l.x+l.w*i/nx,l.y+l.h*j/ny),k)}
   const ix=[],ln=[],id=(i,j)=>j*(nx+1)+i,full=strip||l.id==='mouth'||/^(line|low)/.test(l.id),im=full?null:this.images[l.id];let A=null;if(im){const c=document.createElement('canvas');c.width=im.naturalWidth;c.height=im.naturalHeight;const g=c.getContext('2d',{willReadFrequently:true});g.drawImage(im,0,0);A=g.getImageData(0,0,c.width,c.height)}
   const used=(i,j)=>{if(!A)return true;if(i<0||j<0||i>=nx||j>=ny)return false;const x0=Math.max(0,Math.floor(A.width*i/nx)-1),x1=Math.min(A.width,Math.ceil(A.width*(i+1)/nx)+1),y0=Math.max(0,Math.floor(A.height*j/ny)-1),y1=Math.min(A.height,Math.ceil(A.height*(j+1)/ny)+1);for(let y=y0;y<y1;y++)for(let x=x0;x<x1;x++)if(A.data[(y*A.width+x)*4+3]>2)return true;return false},U=[];for(let j=0;j<ny;j++)for(let i=0;i<nx;i++)U.push(used(i,j));const u=(i,j)=>i>=0&&j>=0&&i<nx&&j<ny&&U[j*nx+i];for(let j=0;j<=ny;j++)for(let i=0;i<=nx;i++){const x=l.x+l.w*i/nx,y=l.y+l.h*j/ny,k=id(i,j);l.rest[k*2]=x;l.rest[k*2+1]=y;l.vb[k*4+2]=i/nx;l.vb[k*4+3]=j/ny;if(u(i,j)){if((i+j)&1)ix.push(id(i,j),id(i+1,j),id(i,j+1),id(i+1,j),id(i+1,j+1),id(i,j+1));else ix.push(id(i,j),id(i+1,j),id(i+1,j+1),id(i,j),id(i+1,j+1),id(i,j+1))}if(u(i,j)||u(i,j-1))ln.push(k,id(i+1,j));if(u(i,j)||u(i-1,j))ln.push(k,id(i,j+1));if(u(i,j))((i+j)&1)?ln.push(id(i+1,j),id(i,j+1)):ln.push(k,id(i+1,j+1))}
   l.use=new Uint8Array(n);for(const i of ix)l.use[i]=1;l.n=ix.length;l.nl=ln.length;l.b=gl.createBuffer();l.i=gl.createBuffer();l.li=gl.createBuffer();gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,l.i);gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,new Uint16Array(ix),gl.STATIC_DRAW);gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,l.li);gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,new Uint16Array(ln),gl.STATIC_DRAW)};
  gl.enable(gl.BLEND);gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA)}
 setPose(n){
  if(!this.poses[n]&&n!=='polite'&&n!=='glance')n='';
  if(n===this.pose)return;
  this.poseFrom=this.pose;this.pose=n;this.poseK=0;
  if(this.cam&&this.data.restrainedIdle)this.shot(this.shotName)
 }
 advancePose(dt){
  this.poseK=Math.min(1,this.poseK+dt/.42);
  for(const [name,weight] of [[this.poseFrom,1-sm(this.poseK)],[this.pose,sm(this.poseK)]]){
   for(const [id,value] of Object.entries(STANCE[name]||{}))this.auto[id]+=value*weight
  }
  // Each side has one active drawing and one joint trajectory, even when a
  // second gesture interrupts the first. Both guard arms use the same clock.
  const replacing=this.pose==='guard'&&Object.values(this.arms).some(a=>a.k&&a.pose?.pose!=='guard');
  for(const side of ['L','R']){
   const a=this.arms[side],target=this.poses[this.pose]?.includes(side)?this.layers.find(l=>l.pose===this.pose&&l.side===side):null;
   if(replacing||a.pose!==target&&a.k>0)a.k=Math.max(0,a.k-dt/(target ? .24 : .42));
   else{a.pose=target;a.k=target?Math.min(1,a.k+dt/.42):0}
  }
 }
 poseA(l){
  const a=this.arms[l.side],blend=sm((a.k-.45)/.1);
  // Source-over compositing loses opacity in the middle of a linear crossfade.
  return Math.sqrt(l.pose?(l.pose===a.pose?.pose?blend:0):1-blend)
 }
 mesh(l){const b=l.vb,r=l.rest;if(l.strip){const s=l.id.slice(-1),e=this.eye[s],iris=l.id[0]!=='w',v=this.v,t=v.ParamEyeTremor;
   const sc=1+v.ParamEyeBallForm*(v.ParamEyeBallForm<0?.24:.14)-t*.04;
   const gaze=v.ParamEyeBallX;
   const ox=gaze*((gaze*(s==='L'?-1:1)>0?12.5:11.5)+6*sm((Math.abs(gaze)-.08)/.42))+t*(Math.sin(this.t*93)+.55*Math.sin(this.t*141));
   const oy=-v.ParamEyeBallY*(8.5+6*this.eyeLightMix)+v.ParamEyeFlat*e.height*.035+t*.78*Math.sin(this.t*117);
   // Keep the two reflections just beneath a lowered lash. The centre
   // and lower rim retain their positions when the gaze turns sideways.
   const anchor=this.lidAt(s,e.cx+ox);
   const shift=this.eyeLightMix*clamp(anchor.C-e.cy+21-oy,0,9);
   let k=0;
   for(let j=0;j<=l.ny;j++)for(let i=0;i<=l.nx;i++,k+=4){const x=e.X[i],q=this.lidAt(s,x),top=q.C-Math.min(1.2,(q.L-q.C)*.2),y=lerp(top,q.L,j/l.ny),p=this.head(x,y,1,iris?3:2,0);b[k]=p[0];b[k+1]=p[1];let tx,ty;if(iris){tx=e.cx+(x-e.cx-ox)/sc;ty=e.cy+(y-e.cy-oy-shift*sm((e.cy+10-y)/22))/sc}else{tx=x;ty=q.C<q.U?lerp(q.U,q.lower,(y-q.C)/Math.max(.01,q.L-q.C)):q.U+(y-q.C)}b[k+2]=(tx-l.x)/l.w;b[k+3]=(ty-l.y)/l.h}return}
  for(let k=0,n=r.length/2;k<n;k++){if(l.use&&!l.use[k])continue;const p=this.deform(l,r[k*2],r[k*2+1],k);b[k*4]=p[0];b[k*4+1]=p[1]}}
 matrix(){const w=this.cv.width,h=this.cv.height,c=this.cam,s=h/c.h;return {s,ox:w*(.5+c.ox)-c.x*s,oy:h/2-c.y*s}}
 /* 镜头：full 全身、knee 膝上、half 半身、face 特写。ox 是人物在画面里的左右偏移（占画面宽度） */
 frame(shot){
  const F=this.F,t=Math.min(this.htop,62),f=F?F.foot:1254;
  const [a,b]={
   full:[t-110,f+130],knee:[t-90,F?lerp(F.hip,f,.42):1254],
   half:[t-60,this.B.half+(this.data.restrainedIdle?185*this.B.k:0)],
   face:[t+(this.data.ahoge?-54:this.B.lift),this.B.face],
  }[shot]||[t-110,f+130];
  const full=!shot||shot==='full',aspect=this.cv.height/this.cv.width;
  let width=full?0:(this.B.wide||0)*1.03;
  if(this.data.restrainedIdle&&shot!=='face'){
   // On a narrow stage keep the outer fingertip in frame, even for an open palm.
   for(const l of this.layers)if(l.base==='arm'&&(!l.pose||l.pose===this.pose))
    width=Math.max(width,2*Math.max(637-l.x,l.x+l.w-637)+60);
  }
  if(this.pad&&full){
   const [p,q]=this.pad,top=t-36,bottom=f+34;
   const h=Math.max((bottom-top)/Math.max(.1,1-p-q),width*aspect);
   return {x:637,y:(top+bottom+(q-p)*h)/2,h}
  }
  const h0=b-a,h=Math.max(h0,width*aspect);
  return {x:637,y:(a+b)/2+(h-h0)*.35,h}
 }
 shot(name,{ox,cut,speed}={}){const T={ox:0,...(this.camT||{}),...this.frame(this.F||name==='face'||name==='half'?name:'half')};if(ox!==undefined)T.ox=ox;this.camT=T;this.shotName=name;this.camSpeed=speed||4.2;if(cut||!this.cam)this.cam={...T}}
 toImage(px,py){const m=this.matrix();return [(px-m.ox)/m.s,(py-m.oy)/m.s]}
 render(){const gl=this.gl,w=this.cv.width,h=this.cv.height,M=this.matrix(),m=[2*M.s/w,-2*M.s/h,2*M.ox/w-1,1-2*M.oy/h];gl.viewport(0,0,w,h);gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT);
  gl.useProgram(this.p);gl.uniform4fv(this.u.m,m);if(this.drawMouth()){const l=this.draw.find(l=>l.id==='mouth');if(!l.tex)this.prep(l);gl.bindTexture(gl.TEXTURE_2D,l.tex);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,this.mc);gl.generateMipmap(gl.TEXTURE_2D)}
  for(const l of this.draw){let o=l.id==='shade'?(this.vis.hair_bangs&&this.vis.face?1:0):this.vis[l.id]?1:0;if(l.base==='arm')o*=this.poseA(l);const cheek=this.v.ParamCheek,flush=sm(cheek-1);
   if(l.id==='blush'||l.id==='blush_soft')o*=Math.min(1,cheek)*(1-.66*flush);
   if(l.id==='blush_heavy')o*=flush;
   if(l.id==='blush_lines')o*=this.v.ParamBlushLines;
   if(l.id==='eye_shadow')o*=this.v.ParamEyeShadow;
   if(l.id==='sweat')o*=this.expr==='panic'?this.v.ParamSweat*sm((this.exprK-.78)/.22):0;
   if(l.id.startsWith('spark')){
    o=this.vis['iris'+l.id.at(-1)]?this.eyeLightMix:0
   }
   // Never submit a sliver of white or iris through a closed eyelash.
   if(/^(iris|white|spark)[LR]$/.test(l.id)){
    const eye='ParamEye'+l.id.slice(-1);
    o*=sm((this.v[eye+'Open']-.24)/.09)
   }
   const em=/^(lash|line|crease|low)([LR])$/.exec(l.id);
   if(em){
    const [,kind,side]=em,op=this.v['ParamEye'+side+'Open'],lash=this.vis['lash'+side];
    if(kind==='crease')o=lash ? .35+.65*sm(op/.6) : 0;
    else if(kind==='low'){
     // A thin lower lid connects the light iris rim to the skin. Fade it
     // with the expression so the resting portrait keeps its original line.
     const lift=.62*sm((this.v['ParamEye'+side+'Smile']-.15)/.6);
     o=lash?Math.max(.29*this.eyeLightMix,lift)*sm((op-.3)/.3):0
    }else if(kind==='line')o=lash?1-sm((op-.25)/.07):0;
    else o*=sm((op-.23)/.06)
   }
   if(o<=.003){l.on=false;continue}l.on=true;if(!l.tex)this.prep(l);this.mesh(l);
   // Alya's original nose has a white specular above the warm ink mark.
   // Attenuate only that reflection in expressions. Leave the rest pose intact.
   gl.uniform1f(this.u.noseFade,l.id==='nose'?this.eyeLightMix:0);
   {const B=l.base||l.id,hr=/^(hair|long|bunny|pin|hat|charm|drop)/.test(B),fc=/^(face|ears|nose|white)/.test(B);
   if((hr||fc)&&!l.strip){const sw=B==='long'?800:226;gl.uniform4f(this.u.sd,(l.x-637)/sw,l.w/sw,this.pr.sy,B==='long'?.09:hr?.16:.03);gl.uniform3f(this.u.st,...(this.mono?[.74,.74,.74]:/^(bunny|pin|hat|charm|drop)/.test(B)?[.86,.82,.86]:hr?this.hairTint:[.86,.68,.70]))}else gl.uniform4f(this.u.sd,0,0,0,0)}gl.uniform1f(this.u.o,o);gl.bindTexture(gl.TEXTURE_2D,l.tex);gl.bindBuffer(gl.ARRAY_BUFFER,l.b);gl.bufferData(gl.ARRAY_BUFFER,l.vb,gl.DYNAMIC_DRAW);const a=gl.getAttribLocation(this.p,'a'),t=gl.getAttribLocation(this.p,'t');gl.enableVertexAttribArray(a);gl.vertexAttribPointer(a,2,gl.FLOAT,false,16,0);gl.enableVertexAttribArray(t);gl.vertexAttribPointer(t,2,gl.FLOAT,false,16,8);gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,l.i);gl.drawElements(gl.TRIANGLES,l.n,gl.UNSIGNED_SHORT,0)}
  if(this.flags.mesh){gl.useProgram(this.pl);gl.uniform4fv(this.u.lm,m);for(const l of this.draw){if(!l.on||l.id==='shade'||l.id.startsWith('blush')||/^(line|low|crease|white|spark)/.test(l.id))continue;const hi=this.hover===l.id;gl.uniform4fv(this.u.lk,hi?[.93*.8,.28*.8,.5*.8,.8]:[.13*.32,.33*.32,.74*.32,.32]);gl.bindBuffer(gl.ARRAY_BUFFER,l.b);const a=gl.getAttribLocation(this.pl,'a');gl.enableVertexAttribArray(a);gl.vertexAttribPointer(a,2,gl.FLOAT,false,16,0);gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,l.li);gl.drawElements(gl.LINES,l.nl,gl.UNSIGNED_SHORT,0)}}if(gl.soft)gl.present()}
 /* ---------- 点到哪里：把指针换回立绘坐标 ---------- */
 hit(px,py){const [x,y]=this.toImage(px,py),p=this.pr,X=x-p.hx-637,Y=y-p.hy-668,hx=637+X*p.chr+Y*p.shr-p.sy*110,hy=668-X*p.shr+Y*p.chr+p.sp*110,inn=(a,b,rx,ry,u=hx,v=hy)=>((u-a)/rx)**2+((v-b)/ry)**2<1,E=this.eye,F=this.F;
  if(inn(E.L.cx-18,E.L.cy+66,58,46))return 'cheekL';if(inn(E.R.cx+18,E.R.cy+66,58,46))return 'cheekR';if(hy<E.L.cy-50&&inn(637,340,290,290))return 'head';if(inn(637,430,230,225))return 'face';if(inn(637,520,330,330)&&y<this.B.top)return 'hair';if(!F)return y>720&&inn(637,1000,420,300,x,y)?'body':null;
  const W=F.at(x,y),seg=(a,b)=>segd(x,y,a,b)<105*this.B.k,limb=s=>{const l=this.layers.find(l=>l.base==='arm'&&l.side===s&&l.pose===(this.arms[s].k>=.5?this.arms[s].pose?.pose:undefined)),A=F[s];return A&&(seg(l?l.el:A.el,l&&l.hand||A.hand)||y>A.sh[1]+140*this.B.k&&seg(A.sh,l?l.el:A.el))};if(y>this.B.neck&&y<F.foot+40){if(limb('L'))return 'armL';if(limb('R'))return 'armR';if(y<F.hip&&Math.abs(x-637)<330*this.B.k)return 'body';if(W[2]>.35&&Math.abs(x-637)<900&&y<F.hem)return 'skirt';if(Math.abs(x-637)<360)return 'legs'}return null}
}
export {Rig,PARAMS,DEF,IDS,EXPR,MOTION,NAMES,E2,curve,clamp,lerp,sm};
