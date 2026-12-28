// All profiles and paint coordinates are in mm. The face is measured from the eye line.
const BOY = (() => {
    const {PI,sin,cos,sqrt,abs,min,max,pow,exp} = Math, tau=2*PI;
    const sat = x=>clamp(x,0,1), bell = x=>exp(-x*x);
    const spot = (x,y,w,h)=>bell(x/w)*bell(y/h);
    const palette={}, mats={}, V=THREE.Vector3;
    const rgb=c=>typeof c==='number' ? palette[c] || (palette[c]=new THREE.Color(c).convertSRGBToLinear().toArray()) : c;
    function mix(c,d,t) {
        c=rgb(c); d=rgb(d);
        return [lerp(c[0],d[0],t),lerp(c[1],d[1],t),lerp(c[2],d[2],t)];
    }
    function tint(c,t) {
        c=rgb(c);
        return [c[0]*t,c[1]*t,c[2]*t];
    }
    function material(name,roughness,extra) {
        mats[name]=new THREE.MeshStandardMaterial(Object.assign({vertexColors:true,side:THREE.DoubleSide,roughness},extra));
    }
    const moving={morphTargets:true,morphNormals:true};
    material('skin',.79,moving);
    material('flesh',.79);
    material('neck',.84,moving);
    material('hair',.37,{metalness:.34});
    material('eye',.22,{metalness:.93});
    material('glint',.29,{emissive:0xb6d1db});
    material('void',1,{...moving,metalness:1});
    material('wet',.29,{...moving,metalness:.57});
    material('enamel',.54,moving);
    material('shirt',.98,moving);
    material('cotton',.98);
    material('stain',.55,{metalness:.74});
    function sample(path,t) {
        let f=sat(t)*(path.length-1), i=min(path.length-2,Math.floor(f));
        f-=i;
        const a=path[max(0,i-1)], b=path[i], c=path[i+1], d=path[min(path.length-1,i+2)];
        return b.map((v,j)=>v+.5*f*(c[j]-a[j]+f*(2*a[j]-5*v+4*c[j]-d[j]+f*(3*(v-c[j])+d[j]-a[j]))));
    }
    const roots={g:[0,0,0],head:[0,896,12],armL:[-105,834,0],armR:[105,834,0],legL:[-54,509,0],legR:[54,509,0]};
    let cache;
    function bake() {
        let seed=7302;
        const rnd=(a=0,b=1)=>lerp(a,b,(seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
        const batches={}, sides=[-1,1];
        let B;
        function use(part,mat) {
            const key=part+mat;
            B=batches[key] || (batches[key]={part,mat,p:[],c:[],f:[],targets:[]});
        }
        function put(x,y,z,c,...ends) {
            const dy=B.part==='head'?104:0;
            B.p.push(x,y+dy,z);
            c=rgb(c);
            B.c.push(c[0],c[1],c[2]);
            for(let j=0;j<ends.length;j++) {
                const p=ends[j];
                (B.targets[j]||(B.targets[j]=[])).push(p[0],p[1]+dy,p[2]);
            }
        }
        function grid(n,m,loop,draw,flip=false,skip) {
            const stride=loop?n:n+1, start=B.p.length/3;
            for(let j=0;j<=m;j++) for(let i=0;i<stride;i++) {
                draw(i/n,j/m,i,j);
                if(j===m||i===n||skip&&skip(i,j)) continue;
                const a=start+j*stride+i,b=a+1-(i===stride-1?stride:0);
                if(flip) B.f.push(a,a+stride,b,b,a+stride,b+stride);
                else B.f.push(a,b,a+stride,b,b+stride,a+stride);
            }
        }
        function orb(x,y,z,w,h,d,c,n=10,m=6,tilt=0) {
            grid(n,m,true,(u,v)=>{
                const a=tau*u,b=PI*(v-.5),l=sin(a)*cos(b),r=cos(a)*cos(b);
                put(x+w*l,y+h*sin(b)+l*tilt,z+d*r,typeof c==='function'?c(l,sin(b),r):c);
            });
        }
        function tube(path,c,n=7,m=path.length*2) {
            const A=new V(1,0,0),D=new V(),S=new V();
            let p;
            grid(n,m,true,(u,t,i)=>{
                if(!i) {
                    p=sample(path,t);
                    const a=sample(path,t-.002),b=sample(path,t+.002);
                    D.set(b[0]-a[0],b[1]-a[1],b[2]-a[2]).normalize();
                    if(abs(A.dot(D))>.999) A.set(0,0,1);
                    S.crossVectors(A,D).normalize();
                    A.crossVectors(D,S).normalize();
                }
                const l=sin(tau*u)*p[3],r=cos(tau*u)*(p[4]??p[3]);
                put(p[0]+l*A.x+r*S.x,p[1]+l*A.y+r*S.y,p[2]+l*A.z+r*S.z,typeof c==='function'?c(t,u):c);
            },true);
        }

        // Cross sections of the skull, from the chin up to the crown.
        const skull=[[-96,0,66,66],[-93,18,49,79],[-88,32,29,84],[-80,43,8,87],
            [-70,53,-11,88],[-54,61,-32,90],[-40,66,-54,90],[-28,69,-72,89],
            [-14,73,-88,88],[0,75,-96,87],[17,76,-100,91],[35,78,-101,91],
            [55,78,-97,87],[76,72,-86,77],[92,61,-69,63],[103,42,-49,44],[110,0,-6,-6]];
        function section(y) {
            let i=0;
            while(i<skull.length-2 && skull[i+1][0]<y) i++;
            return sample(skull,(i+sat((y-skull[i][0])/(skull[i+1][0]-skull[i][0])))/(skull.length-1));
        }
        function relief(x,y) {
            const l=abs(x),e=l-32;
            let z= -12*spot(e,y,23,16) + 4.3*spot(e,y-15-.05*e,25,7);
            z+=5*spot(l-43,y+18,18,12)-7*spot(l-43,y+43,12,16);
            z+=11*spot(x,y+9,7.5,21)+17*spot(x,y+23,8,7)+10*spot(l-10,y+25,4.8,5);
            z-=3*spot(l-7,y+29,3,2.5);
            z+=2*spot(l-4,y+36,2,7)-2.4*spot(l-16+.5*(y+28),y+38,3,11);
            z+=3*spot(x,y+46,22,10)-2*spot(x,y+64,20,5)+2*spot(x,y+78,20,9);
            return z;
        }
        function depth(x,y,r=section(y)) {
            const p=sat(abs(x)/max(.01,r[1])), c=sqrt(1-p*p);
            const front=lerp((r[2]+r[3])/2,r[3],c);
            return front+smooth(-85,-24,y)*c*p*p*22+relief(x,y)*smooth(0,.55,c);
        }
        function pallor(x,y,z) {
            const e=abs(x)-32,g=noise3(.068*x,.085*y,.08*z), grain=rnd(.91,1.05);
            let c=mix(0x9ca5a4,0xf3eee0,.23+.69*g);
            if(z>24) {
                const d=Math.hypot(e/23,(y+3+.025*e)/18)+.39*(g-.5);
                c=mix(c,0x655968,.97*smooth(1.85,.7,d));
                c=mix(c,0x1a1720,smooth(1.03,.48,d));
                c=mix(c,0x716775,.78*spot(abs(x)-42,y+42,13,18));
                c=mix(c,0x605862,.48*spot(abs(x)-12,y+22,4.5,7));
                c=mix(c,0x827578,.85*spot(x,y+30,16,5));
                c=mix(c,0x53484b,.8*spot(abs(x)-8,y+29,5,2));
                c=mix(c,0x6a6668,.5*smooth(19,43,y+g*7));
            }
            return tint(c,grain*(.32+.31*smooth(-5,79,z)));
        }
        const angle=1.01;
        function skullPoint(a,y,r=section(y)) {
            const x=r[1]*sin(a),ct=cos(a);
            const z=ct>0?depth(x,y,r):lerp((r[2]+r[3])/2,r[2],-ct);
            const w=smooth(-28,-80,y)*smooth(-.2,.77,ct);
            return [[x,y,z],[x*(1+w*.055),y-145*w,z+w*(42+8*ct)]];
        }
        const rows=[-96,-93,-90,-86,-83];
        for(let i=0;i<=18;i++) rows.push(lerp(-80,-28,i/18));
        rows.push(-26,-24,-22,-20,-18,-16,-14,-12,-10,-8,-6,-4,-2,0,2,4,6,8,10,13,16,20,25,32,41,52,65,77,87,95,102,107,110);
        const arcs=[];
        for(let i=0;i<28;i++) arcs.push(lerp(-angle,angle,i/28)-.105*sin(tau*(i/28-.5)));
        for(let i=0;i<32;i++) arcs.push(lerp(angle,tau-angle,i/32));
        use('head','skin');
        let row;
        grid(arcs.length,rows.length-1,true,(u,v,i,j)=>{
            if(!i) row=section(rows[j]);
            const [p,q]=skullPoint(arcs[i],rows[j],row);
            put(...p,pallor(...p),q);
        },false,(i,j)=>i<28&&j>=5&&j<23);

        // The lip and the outer jaw share a ring. Trace the rim clockwise from upper left.
        const rim=[];
        function spoke(i,j,b) {
            const a=arcs[i], y=rows[j],outer=skullPoint(a,y);
            const s=sin(b),c=cos(b),l=abs(s);
            const shut=[20*s,-49+.68*c-1.5*l*l+.45*sin(s*6)-.48*bell(s*5),94-4*l*l];
            const open=[39*s*(1+.14*c)+1.35*(1-c)+.9*sin(7*b),-119+80*c+2*s,97-10*l*l+43*pow(.5-.5*c,2)+2*s];
            rim.push({outer,shut,open,s,c});
        }
        for(let i=0;i<28;i++) spoke(i,23,lerp(-1.06,1.06,i/28));
        for(let i=0;i<18;i++) spoke(28,23-i,lerp(1.06,PI-1.06,i/18));
        for(let i=0;i<28;i++) spoke(28-i,5,lerp(PI-1.06,PI+1.06,i/28));
        for(let i=0;i<18;i++) spoke(0,5+i,lerp(PI+1.06,tau-1.06,i/18));
        const steps=[0,.035,.085,.15,.22,.31,.41,.52,.64,.76,.88,1];
        function ink(x,y) {
            const h=-y-49;
            let f=0;
            for(const [p,w,k] of [[-16,2.1,25],[-11,3.6,51],[-4,1.6,34],[4,2.8,51],[14,1.2,39],[19,1.3,14]]) {
                f=max(f,bell((x-p-sin(h*.21+p)*.82)/(w*(1.5-.93*sat(h/k))))*smooth(k,k-6,h));
            }
            return f*smooth(-1,3,h);
        }
        grid(rim.length,steps.length-1,true,(u,v,i,j)=>{
            const {shut,open,outer,s,c}=rim[i],t=steps[j],l=abs(s);
            const x=lerp(shut[0],outer[0][0],t),y=lerp(shut[1],outer[0][1],t);
            const roll=(2.95*bell((t-.115)/.095)-1.1*bell((t-.27)/.09))*smooth(0,.05,t);
            const z=lerp(shut[2],depth(x,y),smooth(0,.43,t))+roll*(1-.73*l*l)-1.25*spot(x,y+44,2,3);
            const q=open.map((p,k)=>lerp(p,outer[1][k],t));
            q[2]+=roll+sin(PI*t)*(sin(s*32+c*11)*1.4*l-6*bell((t-.63)/.3)*l);
            const taut=bell((t-.44)/.31)*l*l;
            let col=mix(0x483d46,pallor(x,y,z),smooth(.07,.36,t));
            col=tint(col,1-.35*taut+.17*taut*sin(s*32+c*11));
            col=mix(col,0x130f16,smooth(.132,0,t));
            col=mix(col,0x09080b,sat(ink(x,y)*1.38));
            put(x,y,z,col,q);
        });
        use('head','void');
        grid(rim.length,5,true,(u,t,i)=>{
            const {shut,open}=rim[i];
            const q=[open[0]*(1-t*t),lerp(open[1],-111,t*t),lerp(open[2],85,t)];
            put(shut[0]*(1-t*t),lerp(shut[1],-49,t*t),shut[2]-t*22,0x040305,q);
        },true);
        use('head','wet');
        // The tip curls back just inside the lower lip.
        const tongue=[[-99,5,75,1],[-115,10,82,3],[-140,17,98,6],[-166,21,121,9],
            [-181,19,138,8],[-186,14,144,6],[-188,8,146,4],[-188,0,145,0]];
        grid(20,18,true,(u,v)=>{
            const [y,w,z,d]=sample(tongue,v),s=sin(u*tau),c=cos(u*tau);
            const groove=bell(6*s)*smooth(.12,.47,v)*(1-v**6);
            put(w*s*.65,-49,78,tint(0x17121a,.12+v*.62-.19*groove),
                [w*s-4*sin(v*6-1),y+3.7*s+2*groove,z+d*c-2.4*groove+sin(s*9)*.74]);
        });
        // Roll the dark gum in behind the upper lip.
        grid(32,5,false,(u,t)=>{
            const a=(u-.5)*1.84,x=42*sin(a);
            put(x*.48,-49,90,tint(0x120d12,t),[x,-120+80*cos(a)+t*6+sin(5*a)*.6,
                96-10*sin(a)**2+2*sin(t*PI)+1.6*sin(a)-t*1.5]);
        });
        use('head','enamel');
        for(const [x,len] of [[-26,6],[-17,7],[-6,9],[4,8],[15,5],[26,6]]) {
            const top=-119+80*sqrt(1-(x/42)**2)+x*.05;
            grid(9,6,true,(u,t)=>{
                const d=.98-.14*t-.83*smooth(.81,1,t),a=sin(u*tau)*d;
                put(x*.4,-49,87,tint(0x403a39,.12+.71*t),[x+4.7*a,top+2-t*(len+2)-a*x*.059,95-9*(x/38)**2+2.6*cos(u*tau)*d+x*.04]);
            },true);
        }

        for(const s of sides) {
            use('head','eye');
            const eyeY=s*.6;
            function eyelid(sn,cs) {
                return (cs>0?8.7+s*.54:7.2)*cs*(.56+.44*abs(cs))-.95*sn*sn+.7*sn;
            }
            grid(36,8,true,(u,t)=>{
                const a=tau*u,l=sin(a),c=cos(a),x=l*16*t,h=eyelid(l,c)*t;
                const z=71.3-x*.38+12.7*sqrt(sat(1-(x/17.4)**2-(h/11.6)**2));
                put(s*(32+x),eyeY+h,z,0x030204);
            },s<0);
            use('head','glint');
            orb(32*s+2.2,eyeY+1.9,83.81-s*.84,1,.92,.65,0xd3ecff,7,4);
            use('head','flesh');
            // Taut lids and a second crease below the eye.
            grid(36,7,true,(u,t,i,j)=>{
                const a=tau*u,cs=cos(a),sn=sin(a);
                const h=eyelid(sn,cs),l=sn*16;
                const x=s*(32+l+sn*t*9),y=eyeY+h+cs*t*(cs>0?10:13);
                const z=71.3-l*.38+12.7*sqrt(sat(1-(l/17.4)**2-(h/11.6)**2));
                const f=[0,1.05,.04,-1.3,.35,-.16,.24,-1.9][j]*abs(cs);
                const base=depth(x,y);
                const col=mix(j<2?0x190f15:0x352632,pallor(x,y,base),smooth(.24,.91,t));
                put(x,y,j===0?z:lerp(z,base,smooth(0,.78,t))+f,
                    tint(col,(.79+.36*sin(a*6+1)*sin(t*3))*(j===3?.53:1)));
            },s<0);
            orb(s*7.7,-28,depth(8,-28)+1.2,3.3,1.6,1.85,0x30282b,10,6,s*.5);
            orb(s*73,-11,-2,11,23,14,(a,b,c)=>mix(0x706263,0xb1a59f,.4+.42*b),12,9,s*4);
            orb(s*81,-10,0,4,14,9,0x655458);
            tube([[s*79,-24,6,1],[s*85,-13,6,2],[s*86,1,1,3],[s*82,5,-7,3],[s*79,-6,-12,3],[s*77,-23,-9,1]],0xb0a39a,6,13);
            tube([[s*82,-21,4,.3],[s*85,-13,-4,2],[s*85,-5,-3,1.7],[s*84,0,2,.5]],0x948783,5,9);
            // Small capillaries at the temples and below the orbits.
            function vein(path,w) {
                grid(1,path.length*4,false,(u,t)=>{
                    const [a,y]=sample(path,t),x=s*(a+(u-.5)*w*(1-t*.83)+.42*sin(t*31+s));
                    const z=depth(x,y);
                    put(x,y,z+.55,mix(pallor(x,y,z),0x364765,.76-.31*t));
                });
            }
            vein([[54,5],[58,9],[57,15],[61,19],[60,27],[55,33]],1.2);
            vein([[57,15],[51,16],[48,19],[40,20]],.74);
            vein([[44,-11],[46,-17],[43,-22],[45,-24],[43,-28]],1.35);
            vein([[46,-17],[51,-18],[54,-22]],.74);
            vein([[24,-13],[22,-19],[24,-21],[21,-24],[20,-27]],.83);
            vein([[29,32],[31,26],[27,21],[29,17]],.82);
        }
        use('head','hair');
        function lock(a,t,add,cut) {
            const c=cos(a);
            const end=lerp(-46,34,smooth(-.42,.66,c))+5*sin(4*a)+4.5*sin(9*a)+2*sin(16*a)+cut;
            const b=t*Math.acos((end-17)/101);
            const y=17+101*cos(b),r=section(min(110,max(-37,y-8*smooth(0,88,y))));
            const f=smooth(118,111,y),w=r[1]+(5+add)*f;
            const z=(r[2]+r[3])*.5+((r[3]-r[2])*.5+(5+add)*f)*c+19*(1-c*c)*max(0,c);
            return [w*sin(a)+5*(1-t),y,z-4*bell((y+39)/36)+.34*sin(26*a)];
        }
        grid(64,18,true,(u,t,i)=>{
            const a=u*tau+.39*(1-t);
            put(...lock(a,t,1.1*sin(32*a),sin(i*53)*3),tint(0x181615,rnd(.32,1.22)));
        });
        for(let i=0;i<108;i++) {
            const a=i*2.39996,start=rnd(.08,.58),end=rnd(-18,3),thick=rnd(1.3,3.8);
            const width=rnd(.01,.067),drift=rnd(.05,.61),col=tint(0x241f1d,rnd(.31,1.4));
            grid(2,9,false,(u,v)=>{
                const t=lerp(start,1,v),l=(u-.5)*2;
                const b=a+drift*(1-t)+l*width*(1-.88*v**5)+.04*sin(t*6+a*3);
                put(...lock(b,t,thick*(1-l*l*.53)+1.25*sin(v*PI),end+abs(l)*2),tint(col,1-.6*abs(l)));
            },true);
        }
        for(let i=0;i<125;i++) {
            const a=rnd(-2.56,2.56),end=rnd(-23,2),drift=rnd(-.12,.46);
            const w=rnd(.0025,.012),col=tint(0x211e1d,rnd(.35,1.7)),start=rnd(.24,.78);
            grid(1,8,false,(u,v)=>{
                const t=lerp(start,1,v),b=a+(u-.5)*w*(1-v*v)+drift*(1-t)+.036*sin(t*9+a);
                put(...lock(b,t,3.8+.67*sin(v*8),end),col);
            });
        }
        // The base stays tucked into the collar while the upper folds twist.
        use('g','neck');
        grid(32,16,true,(u,v)=>{
            const a=tau*u,y=855+100*v,f=sin(39*v+2*sin(2*a)+a*3);
            const r=38+10*(v-.5)**2+1.8*f+2*sin(a*6+v*4);
            const twist=.97*smooth(.19,.96,v);
            const turn=b=>[sin(b)*r,y+1.8*f*twist,10+cos(b)*r];
            put(sin(a)*r,y,10+cos(a)*r,tint(0x696264,.33+.15*f+.12*sin(a*6+v*4)),
                turn(a+twist),turn(a-twist));
        });


        // Folds radiate from the collar and straighten towards the soaked edge.
        const gown=[[181,138,101,0],[186,139,102,0],[195,137,100,0],[243,135,97,-1],
            [341,131,92,-3],[476,127,88,-4],[620,120,83,-5],[734,113,78,-6],
            [791,115,77,-7],[827,123,70,-6],[846,116,64,-4],[858,98,57,-1],
            [868,69,49,4],[874,44,40,8],[863,30,28,10]];
        function cotton(x,y,z,fold,damp=0) {
            const stain=noise3(x*.019,y*.012,z*.021), grit=noise3(x*.081,y*.074,z*.07);
            const dirt=smooth(.46,.76,.62*stain+.38*grit);
            let c=mix(0xc3bfaf,0x665942,dirt);
            c=mix(c,0x211f1e,damp);
            return tint(c,(.62+fold*.235)*rnd(.72,1.1)*(.61+.57*grit));
        }
        function cloth(a,t,p=sample(gown,t)) {
            const [y,w,d,z]=p,s=sin(a),c=cos(a);
            const b=a+.039*sin(y*.011+3*a)+.09*sin(2*a+y*.003);
            const f=.55*sin(13*b)+.41*sin(19*b+2.1)+.38*sin(8*b+.6)+.21*sin(27*b+y*.009);
            const h=smooth(460,175,y),top=smooth(740,880,y);
            const drape=f*(5+4*h-3*top)+4*sin(6*a+y*.024)*top+2*sin(3*a+y*.035)+3*sin(y*.086+4*sin(a*3))*bell((y-776)/67)+1.2*sin(26*b+2*sin(9*b));
            const hem=h*(6*sin(5*a)+4*sin(12*b)+9*s);
            return [s*(w+drape),y+hem,z+c*(d+drape),f];
        }
        function walk(x,y,z,c,sign) {
            const r=max(0,530-y),w=r*smooth(0,181,r);
            const k=pow(smooth(-.07,.88,c*sign),.71);
            return [x*(1+w*.00033),y+w*(.06+.307*k),z+sign*w*.708*k];
        }
        use('g','shirt');
        grid(78,52,true,(u,t,i,j)=>{
            if(!i) row=sample(gown,t);
            const a=tau*u,c=cos(a),[x,y,z,f]=cloth(a,t,row);
            const d=noise3(x*.033,y*.016,z*.04);
            let col=cotton(x,y,z,f,smooth(303,202,y+94*(d-.49)));
            col=tint(col,(1-.45*smooth(776,875,y))*(1-.53*abs(sin(a))**6*smooth(350,690,y))*(j===2?.42:j===3?1.14:1));
            if(c>0) {
                const stain=bell((x+8*sin(y*.021))/(17+24*d))*smooth(513,801,y+d*68);
                col=mix(col,0x171514,sat(stain*1.61));
            }
            put(x,y,z,col,walk(x,y,z,c,1),walk(x,y,z,c,-1));
        },true);
        // A folded band around the neck, two turned-down points and a narrow placket.
        use('g','cotton');
        grid(38,6,true,(u,t)=>{
            const a=tau*u,w=45+16*t+sin(a*8+2*t)*1.85;
            put(w*sin(a),889-28*t-5*cos(a)+sin(a*9),9+(w-2)*cos(a),
                tint(0xada699,(.47+.22*t+.14*sin(a*11))*(t===0?.43:1)*(1-.97*smooth(.83,1,cos(a)))));
        });
        for(const s of sides) {
            grid(15,10,false,(u,t)=>{
                const a=s*(.035+1.6*u+.14*t),r=46+t*(30-8*u)+2*sin(7*u+4*t);
                const y=885+3*s-30*t+u*7-18*t*bell((u-.22)*6)-5*sin(PI*t+u*8);
                const edge=min(1-t,u,1-u);
                put(r*sin(a),y,10+r*cos(a)+4*sin(t*PI)+4*t,
                    tint(0xb4ae9c,(.59+.22*cos(u*9+t*5))*(.06+.94*smooth(.04,.36,u+.035*sin(t*10)))*(edge<.02?.62:1)*rnd(.79,1.13)));
            });
        }
        grid(4,20,false,(u,v)=>{
            const x=14*(u-.5),[a,y,z]=cloth(x/120,.53+.36*v);
            put(a,y,z+2+sin(u*PI),tint(0x28221f,.3+.57*u));
        });
        for(const t of [.58,.654,.745]) {
            const [x,y,z]=cloth(0,t);
            orb(x,y,z+4,4.2,4.2,1.8,0x39342c,8,4);
        }
        use('g','stain');
        for(let j=0;j<14;j++) {
            const a=rnd(-.26,.22),end=rnd(.4,.69),w=rnd(.006,.057);
            grid(2,22,false,(u,v)=>{
                const b=a+(u-.5)*w*(1-v**4)+.035*sin(j+v*9)+.012*sin(v*28);
                const [x,y,z]=cloth(b,lerp(.9,end,v));
                put(x,y,z+2.1,tint(0x080708,.8+.44*v));
            });
        }

        for(const s of sides) {
            const name=s<0?'L':'R';
            use('arm'+name,'cotton');
            const sleeve=[[-344,29,28,45,23],[-340,30,29,45,22],[-321,29,28,45,19],
                [-318,34,34,45,19],[-304,37,36,45,17],[-260,35,38,44,7],
                [-208,37,40,41,-5],[-181,39,39,40,-11],[-159,39,43,38,-10],
                [-113,39,43,35,-6],[-65,41,46,28,-3],[-30,44,48,19,-2],
                [-5,45,49,10,0],[14,36,40,3,0],[21,25,30,-4,0],[24,0,0,-13,0]];
            grid(24,36,true,(u,t,i)=>{
                if(!i) row=sample(sleeve,t);
                const [y,w,d,x,z]=row,a=u*tau;
                const r=sin(a*6+y*.04+s*.58)+.6*sin(a*10+t*7)+1.5*sin(y*.23+sin(a)*3)*bell((y+186)/46);
                const f=r*(1.58+1.6*bell((y+300)/28))*smooth(24,0,y);
                const X=s*(x+sin(a)*(w+f)),Y=y+3*cos(a*3+y*.05)+4*sin(t*15+s),Z=z+cos(a)*(d+f);
                const c=cotton(X,Y,Z,r,smooth(-284,-349,Y)*.66);
                put(X,Y,Z,tint(c,(.7+.35*sin(a))*(abs(y+321)<3||abs(y+340)<1?.43:1)));
            },s<0);
            use('arm'+name,'flesh');
            const hand=(t,u)=>tint(mix(0xaaa99d,0x51484b,smooth(.22,.96,t)),rnd(.61,.9)*(.75-.21*cos(tau*u)));
            tube([[s*45,-322,20,19,20],[s*46,-344,23,15,17],[s*48,-372,27,13,25],
                [s*49,-391,29,10,26],[s*49,-400,29,6,19]],hand,12,10);
            for(let i=0;i<4;i++) {
                const z=11+i*12,len=[38,48,52,46][i],d=-394-len;
                tube([[s*49,-388,z,6.6],[s*(49+i*.6),-406,z+i-2,5.7],
                    [s*45,d+11,z+2*i-4,4.9],[s*(38+2*i),d,z+2*i-3,4.4],
                    [s*(35+2*i),d-2,z+2*i-3,.2]],hand,7,10);
            }
            tube([[s*46,-364,40,9],[s*41,-378,54,8],[s*36,-395,59,6],[s*32,-402,57,4],[s*31,-404,56,.3]],hand,8,10);

            use('leg'+name,'flesh');
            const leg=[[34,22,26,-2],[56,19,23,-5],[79,18,20,-4],[126,22,24,-7],
                [173,26,31,-10],[203,29,32,-9],[250,27,28,0],[326,22,23,0]];
            function dirt(x,y,z) {
                const d=noise3(x*.12,y*.1,z*.1);
                return tint(mix(0x524843,0xa4a69d,smooth(-8,69,y+42*(d-.5))),
                    rnd(.68,1.06)*(.43+.66*d)*(1-.79*smooth(134,191,y)));
            }
            grid(18,14,true,(u,t,i)=>{
                if(!i) row=sample(leg,t);
                const [y,w,h,z]=row,x=sin(tau*u)*w,l=z+cos(tau*u)*h;
                put(x,y-509,l,dirt(x,y,l));
            });
            const foot=[[-38,0,29,29],[-34,18,8,45],[-20,24,1,58],[0,24,0,63],[26,22,5,52],
                [49,27,3,40],[75,32,0,30],[91,32,1,24],[100,26,4,18],[103,0,10,10]];
            grid(16,16,true,(u,t,i)=>{
                if(!i) row=sample(foot,t);
                const [z,w,lo,hi]=row,x=sin(tau*u)*w+s*.085*z,y=lerp(lo,hi,.5+.5*cos(tau*u));
                put(x,max(0,y)-509,z,dirt(x,y,z));
            });
            for(let j=0;j<5;j++) {
                const w=[9,7,6.6,6,5.5][j],x=s*(-15+13*j),z=109-1.36*j*j;
                orb(x,w-509,z,w,w,17-j,(a,b,c)=>dirt(x+a*8,w+w*b,z+12*c),8,6);
                orb(x,1.83*w-509,z+5,w*.65,1.4,w*.77,0x807465,6,4);
            }
        }


        // Bake normals at both ends so animating the rig only changes weights.
        return Object.values(batches).map(({part,mat,p,c,f,targets})=>{
            const geo=new THREE.BufferGeometry();
            const position=a=>new THREE.Float32BufferAttribute(a,3);
            const scaled=a=>position(a.map(v=>v*.001));
            geo.setIndex(f);
            geo.setAttribute('color',position(c));
            // A second open pose pulls the stretched jaw up and over the shoulder.
            if(part==='head'&&targets.length) {
                const turned=targets[0].slice();
                for(let i=0;i<turned.length;i+=3) {
                    const k=smooth(-3,-104,turned[i+1]);
                    turned[i+1]+=k*49;
                    turned[i+2]+=k*67;
                }
                targets.push(turned);
            }
            if(targets.length) {
                geo.morphAttributes.position=targets.map(scaled);
                geo.morphAttributes.normal=geo.morphAttributes.position.map(attr=>{
                    geo.setAttribute('position',attr);
                    geo.deleteAttribute('normal');
                    geo.computeVertexNormals();
                    return geo.attributes.normal;
                });
            }
            geo.setAttribute('position',scaled(p));
            geo.deleteAttribute('normal');
            geo.computeVertexNormals();
            return {part,mat,geo};
        });
    }
    return function() {
        const rig={}, mouth=[];
        let hem,neck;
        for(const part in roots) {
            const group=rig[part]=new THREE.Group();
            group.position.fromArray(roots[part]).multiplyScalar(.001);
            if(part!=='g') rig.g.add(group);
        }
        for(const {part,mat,geo} of cache||(cache=bake())) {
            const mesh=new THREE.Mesh(geo,mats[mat]);
            mesh.castShadow=mat!=='glint';
            rig[part].add(mesh);
            if(mat==='shirt') hem=mesh.morphTargetInfluences;
            else if(mat==='neck') neck=mesh.morphTargetInfluences;
            else if(mesh.morphTargetInfluences) mouth.push(mesh.morphTargetInfluences);
        }
        const {g,head,legL,legR}=rig;
        let gape=0, lastTurn=0;
        function pose(turn) {
            for(const weights of mouth) {
                weights[0]=gape*(1-turn);
                weights[1]=gape*turn;
            }
            lastTurn=turn;
        }
        const overShoulder=()=>smooth(.39,.96,abs(sin(head.rotation.y)));
        g.updateMatrixWorld=function(force) {
            const turn=overShoulder();
            if(turn!==lastTurn) pose(turn);
            neck[0]=sat(head.rotation.y/PI);
            neck[1]=sat(-head.rotation.y/PI);
            const a=legL.rotation.x,b=legR.rotation.x;
            hem[0]=sat(-min(a,b)/.9);
            hem[1]=sat(max(a,b)/.9);
            THREE.Group.prototype.updateMatrixWorld.call(this,force);
        };
        rig.face=new V(0,.087,.088);
        rig.setMouth=k=>{gape=sat(k); pose(overShoulder());};
        return rig;
    };
})();
function boyMesh() {
    return BOY();
}
