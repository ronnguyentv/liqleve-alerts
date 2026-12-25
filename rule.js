// Made by site/bot_rule.py from the liqleve.com chart. Do not edit by hand.
'use strict';
var D=null,tf=0;
var DAY=1440,WK=10080,MO=43200,TF={1:['1m',1,[3,5,10,15],30],2:['1m',1,[5,10,15],30],3:['3m',3,[5,10,15,30],60],5:['5m',5,[10,15,30,45],60],10:['5m',5,[15,30,45],60],15:['15m',15,[30,45,60,120],240],30:['30m',30,[45,60,120,180],240],45:['15m',15,[60,120,180],240],60:['1h',60,[120,180,240,480],720],90:['30m',30,[120,180,240,480],720],120:['2h',120,[180,240,360,480],720],180:['1h',60,[240,360,480],720],240:['4h',240,[360,480,720],DAY],300:['1h',60,[360,480,720],DAY],360:['2h',120,[480,720],DAY],480:['8h',480,[720],DAY],720:['12h',720,[],DAY],1440:['1d',DAY,[WK],MO],2880:['1d',DAY,[WK],MO],4320:['1d',DAY,[WK],MO],5760:['1d',DAY,[WK],MO],10080:['1d',DAY,[],MO],43200:['1d',DAY,[],0]};
function rma(x,n){var o=[],s=0,c=0,p=NaN,i;for(i=0;x.length>i;i++){if(isNaN(x[i])){o.push(NaN);continue;}if(n>c){s+=x[i];c++;if(c===n)p=s/n;}else p=(p*(n-1)+x[i])/n;o.push(p);}return o;}
function ema(x,n){var o=[],s=0,c=0,p=NaN,a=2/(n+1),i;for(i=0;x.length>i;i++){if(isNaN(x[i])){o.push(NaN);continue;}if(n>c){s+=x[i];c++;if(c===n)p=s/n;}else p=a*x[i]+(1-a)*p;o.push(p);}return o;}
function wma(x,n){var o=[],i,k,s;for(i=0;x.length>i;i++){s=0;if(n-1>i)s=NaN;else for(k=0;n>k;k++)s+=x[i-k]*(n-k);o.push(s/(n*(n+1)/2));}return o;}
function jma(b,L,ph,pw){var pr=ph/100+1.5,be=.45*(L-1)/(.45*(L-1)+2),a=Math.pow(be,pw),e0=b[0].c,e1=0,e2=0,j=e0,o=[],i,x;for(i=0;b.length>i;i++){x=b[i].c;e0=(1-a)*x+a*e0;e1=(x-e0)*(1-be)+be*e1;e2=(e0+pr*e1-j)*(1-a)*(1-a)+a*a*e2;j=e2+j;o.push(j);}return o;}
function osc(b){var u=[NaN],d=[NaN],i,x;for(i=1;b.length>i;i++){x=b[i].c-b[i-1].c;u.push(Math.max(x,0));d.push(Math.max(-x,0));}u=rma(u,14);d=rma(d,14);var r=u.map(function(v,k){return isNaN(v)?NaN:d[k]===0?100:v===0?0:100-100/(1+v/d[k]);});return {r:r,e:ema(r,9),w:wma(r,45)};}
function adx(b){var p=[NaN],m=[NaN],t=[NaN],i,u,d;for(i=1;b.length>i;i++){u=b[i].h-b[i-1].h;d=b[i-1].l-b[i].l;p.push(u>d&&u>0?u:0);m.push(d>u&&d>0?d:0);t.push(Math.max(b[i].h-b[i].l,Math.abs(b[i].h-b[i-1].c),Math.abs(b[i].l-b[i-1].c)));}p=rma(p,14);m=rma(m,14);t=rma(t,14);var x=p.map(function(v,k){var P=100*v/t[k],M=100*m[k]/t[k],s=P+M;return isNaN(s)?NaN:100*Math.abs(P-M)/(s===0?1:s);});return rma(x,14);}
/* momentum phases: 1 = RSI reached 80 (or 20), 2 = pullback, 3 = back to the old extreme, F = failed */
function phases(b,o){var d=0,st=0,ext=0,oc=0,dp=0,und=false,ev=[],S=[],Q=[],C=[],i,R,E,W,H,L,up,dn,nw,or,z;for(i=0;b.length>i;i++){R=o.r[i];E=o.e[i];W=o.w[i];H=b[i].h;L=b[i].l;C.push(0);if(isNaN(W)){S.push([0,0]);Q.push(NaN);continue;}up=R>=80;dn=20>=R;nw=false;
if(st===2&&(d===1?(H>=ext||up):(ext>=L||dn))){st=3;ev.push([i,'3',d]);}
if(up){if(d===1&&st===1){if(H>=ext)dp=L;ext=Math.max(ext,H);}else{d=1;st=1;ext=H;oc=0;nw=true;dp=L;}}else if(dn){if(d===-1&&st===1){if(ext>=L)dp=H;ext=Math.min(ext,L);}else{d=-1;st=1;ext=L;oc=0;nw=true;dp=H;}}
if(nw)ev.push([i,'1',d]);
if((st===1||st===2)&&!nw&&(d===1?40>=R:R>=60)){st=-1;ev.push([i,'F',d]);}
else if(st===1&&!nw){if(d===1){dp=H>=ext?L:Math.min(dp,L);ext=Math.max(ext,H);}else{dp=ext>=L?H:Math.max(dp,H);ext=Math.min(ext,L);}or=d===1?(W>E&&E>R):(E>W&&R>E);oc=or?oc+1:0;if(oc>=2){st=2;und=true;ev.push([i,'2',d]);}}
else if(st===2){dp=d===1?Math.min(dp,L):Math.max(dp,H);or=d===1?(W>E&&E>R):(E>W&&R>E);z=d===1?R>Math.max(E,W):Math.min(E,W)>R;if(or)und=true;else if(und&&z){und=false;C[i]=d;}}
S.push([d,st]);Q.push(dp);}return {ev:ev,d:d,st:st,S:S,q:Q,cu:C};}
/* rule marks, same conditions as the TradingView script v2; only for the timeframes it was tested on */
var SGT=[5,10,15,30,45,60,90,120,180,240,300,360,480,720,1440],showSig=true;
function atr(b){var t=[NaN],i;for(i=1;b.length>i;i++)t.push(Math.max(b[i].h-b[i].l,Math.abs(b[i].h-b[i-1].c),Math.abs(b[i].l-b[i-1].c)));return rma(t,14);}
function signals(L,DD,tt){DD=DD||D;tt=tt||tf;var out=[],b=DD.b,n=b.length,A,P,cap=TF[tt][3],i,k,d,c,sl,ok,x,y,j,R,E,tp,o;if(SGT.indexOf(tt)===-1)return out;A=atr(b);P=L.map(function(){return 0;});
for(i=0;n-1>i;i++){for(k=0;L.length>k;k++)while(L[k].b.length>P[k]&&b[i].t>=L[k].b[P[k]].t)P[k]++;d=DD.ph.cu[i];if(!d||150>i)continue;c=b[i].c;sl=DD.ph.q[i];if(d*(DD.f[i]-DD.s[i])>0&&d*(c-DD.f[i])>0&&DD.x[i]>=25&&d*(c-sl)>0&&Math.abs(c-sl)/c*100>=1.3&&(15>tt||Math.abs(c-sl)>=3.5*A[i])){ok=true;
for(k=0;L.length>k&&ok;k++){x=L[k];j=P[k]-2;if(0>j||isNaN(x.o.w[j])){ok=false;break;}R=x.o.r[j];var hi=Math.max(x.o.e[j],x.o.w[j]),lo=Math.min(x.o.e[j],x.o.w[j]),q,m;y=d>0?R>hi:lo>R;if(x.m===cap){if(!x.S)x.S=phases(x.b,x.o).S;q=x.S[j];m=q[1]===1||q[1]===2;if(m)y=q[0]===d;}if(!y||(d>0?40>=R:R>=60))ok=false;}
if(ok&&!(d*(b[i+1].o-sl)>0))ok=false;
if(ok){E=b[i+1].o;tp=E+d*.75*Math.abs(E-sl);o={i:i,d:d,e:E,sl:sl,tp:tp,x:-1,r:0};for(j=i+1;n>j;j++){if(d>0?sl>=b[j].l:b[j].h>=sl){o.x=j;o.r=-1;break;}if(d>0?b[j].h>=tp:tp>=b[j].l){o.x=j;o.r=1;break;}}out.push(o);if(o.x===-1)break;i=o.x-1;for(k=0;L.length>k;k++)P[k]=0;}}}
return out;}
function agg(a,m,sm){if(m===sm)return a.slice();var o=[],c=null,k,i,x,w=m*6e4;for(i=0;a.length>i;i++){x=a[i];k=m===MO?Date.UTC(new Date(x.t).getUTCFullYear(),new Date(x.t).getUTCMonth(),1):m===WK?Math.floor((x.t-3456e5)/w)*w+3456e5:m===300?x.t-x.t%864e5%w:Math.floor(x.t/w)*w;if(!c||c.t!==k){c={t:k,o:x.o,h:x.h,l:x.l,c:x.c,v:x.v};if(o.length||x.t===k)o.push(c);else c=null;}else{c.h=Math.max(c.h,x.h);c.l=Math.min(c.l,x.l);c.c=x.c;c.v+=x.v;}}return o;}
function calc(b){var o=osc(b);return {b:b,o:o,f:jma(b,70,5,2),s:jma(b,150,0,2),x:adx(b),ph:phases(b,o)};}
module.exports={TF:TF,agg:agg,osc:osc,calc:calc,signals:signals};
