// ---------- Dogs and cats, alive and otherwise. Designed with Codex (GPT-6.3 Astra) ----------
// Measurements below are in millimetres. Only the finished buffers and pivots use metres.
const PET = (() => {
    const cache = Object.create(null), colors = Object.create(null), materials = {};
    const {sin, cos, abs, PI, sqrt, max, min, pow} = Math;
    const tau = PI * 2, V = THREE.Vector3;
    // The same noise lattice is sampled by skin, markings and thousands of tufts.
    const lattice = new Float32Array(48*48*48).fill(-1);
    function corner(i,x,y,z) {
        if (lattice[i] < 0) lattice[i] = noise3(x,y,z);
        return lattice[i];
    }
    function field(x,y,z) {
        const a=Math.floor(x), b=Math.floor(y), c=Math.floor(z);
        const i=(a+22)+48*(b+14)+2304*(c+18);
        const u=x-a, v=y-b, w=z-c;
        const p=u*u*(3-2*u), q=v*v*(3-2*v), r=w*w*(3-2*w);
        return lerp(
            lerp(lerp(corner(i,a,b,c),corner(i+1,a+1,b,c),p),
                lerp(corner(i+48,a,b+1,c),corner(i+49,a+1,b+1,c),p),q),
            lerp(lerp(corner(i+2304,a,b,c+1),corner(i+2305,a+1,b,c+1),p),
                lerp(corner(i+2352,a,b+1,c+1),corner(i+2353,a+1,b+1,c+1),p),q),r);
    }
    function material(name, roughness, settings) {
        materials[name] = new THREE.MeshStandardMaterial(Object.assign({
            roughness, side: THREE.DoubleSide, vertexColors: true
        }, settings));
    }
    material('coat', .93);
    material('hide', .81);
    material('enamel', .48);
    material('eye', .16);
    material('mucosa', .53);
    material('hole', 1, {metalness: .98});
    material('throat', 1, {metalness: .98, skinning: true});
    material('tissue', .69, {skinning: true});
    material('shine', .15, {emissive: 0xacd5ec});
    material('coal', .3, {emissive: 0xff5409});
    material('spit', .12, {transparent: true, opacity: .48, depthWrite: false});

    function rgb(c) {
        if (typeof c !== 'number') return c;
        return colors[c] || (colors[c] = new THREE.Color(c).convertSRGBToLinear().toArray());
    }
    function tint(c, k) {
        c = rgb(c);
        return [c[0]*k, c[1]*k, c[2]*k];
    }
    function mix(c, d, t) {
        c = rgb(c); d = rgb(d);
        return [lerp(c[0],d[0],t), lerp(c[1],d[1],t), lerp(c[2],d[2],t)];
    }
    // Interpolate the profiles, including the width and depth of each section.
    function sample(path, t) {
        let u = t * (path.length-1), i = min(path.length-2, Math.floor(u));
        u -= i;
        const a = path[max(i-1,0)], b = path[i], c = path[i+1], d = path[min(i+2,path.length-1)], r = [];
        for (let j=0; j<b.length; j++) {
            r.push(b[j] + .5*u*(c[j]-a[j]+u*(2*a[j]-5*b[j]+4*c[j]-d[j]+u*(3*(b[j]-c[j])+d[j]-a[j]))));
        }
        return r;
    }
    function bake(cat, dead, coat) {
        let seed = 9717 + 103*coat + 17*cat;
        const random = () => ((seed = (Math.imul(seed,1664525)+1013904223) >>> 0) / 4294967296);
        const range = (a,b) => a+(b-a)*random();
        const size = cat ? .74 : .985, scale = size*.001;
        const neck = cat ? [0,302,66] : [0,329,76], hinge = [0,5,36];
        const arch = dead ? (cat ? 124 : 149) : (cat ? 109 : 141);
        const sides = [-1,1], batches = {}, pieces = [], anchors = [];
        const skin = dead ? 'hide' : 'coat';
        let part = 'body', mat = skin, groom = '', batch;
        function use(name, m = skin, hair = '') {
            part = name; mat = m; groom = hair;
            const id = name + '/' + m;
            batch = batches[id] || (batches[id] = {part, mat, p:[], c:[], f:[], w:[], hair:[]});
        }
        function vertex(x,y,z,c,w) {
            const b = batch;
            b.p.push(x,y,z);
            c = rgb(c);
            b.c.push(c[0],c[1],c[2]);
            if (part === 'web') b.w.push(w);
        }
        function grid(n,m,loop,draw,reverse=false) {
            const b = batch, start = b.p.length/3, stride = loop ? n : n+1;
            for (let j=0;j<=m;j++) {
                for (let i=0;i<stride;i++) {
                    draw(i/n,j/m,i,j);
                    if (!j || i>=n) continue;
                    let a = start+(j-1)*stride+i, h = i+1===stride ? a-i : a+1;
                    if (reverse) b.f.push(a,a+stride,h,h,a+stride,h+stride);
                    else b.f.push(a,h,a+stride,h,h+stride,a+stride);
                }
            }
            if (groom) b.hair.push([start,b.p.length/3,groom]);
        }
        function ball(x,y,z,rx,ry,rz,color,n=12,m=8,slant=0) {
            grid(n,m,true,(u,t) => {
                const a=tau*u, b=(t-.5)*PI, dx=sin(a)*cos(b), dy=sin(b), dz=cos(a)*cos(b);
                vertex(x+dx*rx, y+dy*ry+dx*slant, z+dz*rz,
                    typeof color==='function' ? color(dx,dy,dz) : color);
            });
        }
        function stack(path,n,m,paint) {
            let row;
            grid(n,m,true,(u,t,i) => {
                if (!i) row=sample(path,t);
                const sn=sin(tau*u), cs=cos(tau*u);
                paint((row[4]||0)+sn*row[1],row[0],lerp(row[2],row[3],.5+.5*cs),sn,cs,t);
            });
        }
        // Keep a continuous frame around each bent taper.
        function tube(path,color,n=7,m=path.length*2,adjust) {
            const axis=new V(1,0,0), side=new V(), dir=new V();
            let row;
            grid(n,m,true,(u,t,i) => {
                if (!i) {
                    row = sample(path,t);
                    const a=sample(path,max(0,t-.001)), b=sample(path,min(1,t+.001));
                    dir.set(b[0]-a[0],b[1]-a[1],b[2]-a[2]).normalize();
                    if (abs(axis.dot(dir))>.999) axis.set(0,0,1);
                    side.crossVectors(axis,dir).normalize();
                    axis.crossVectors(dir,side).normalize();
                }
                const sn=sin(tau*u), cs=cos(tau*u), h=sn*row[3], k=cs*(row[4]===undefined ? row[3] : row[4]);
                const x=row[0]+h*axis.x+k*side.x, y=row[1]+h*axis.y+k*side.y, z=row[2]+h*axis.z+k*side.z;
                const c=typeof color==='function' ? color(t,sn,cs,x,y,z) : color;
                if (adjust) adjust(x,y,z,c,t,sn,cs);
                else vertex(x,y,z,c);
            });
        }
        const palette = (cat ? [
            [0x958b78,0x352f29,0xebe2cf], [0xd48844,0x804320,0xffe5bb],
            [0x342f2c,0x191817,0xe9e5dd], [0xd6bf97,0x51413a,0xf6e6cc]
        ] : [
            [0xc5874b,0x633c28,0xf2e1bd], [0x36302d,0x161616,0xd59855],
            [0xe6d6b9,0x563c32,0xffefd8], [0x977761,0x413831,0xeadcc5]
        ])[coat];
        const [base,dark,light] = palette;
        const grit = (x,y,z) => field(x*.073,y*.073,z*.073);
        const blot = (x,y,z) => field(x*.014+coat*4,y*.014,z*.014);
        const bell = v => max(0,1-v*v)**2;
        function hide(x,y,z,pale=0,stain=0) {
            const n=grit(x,y,z), f=random(), a=blot(x,y,z);
            let c=mix(0x635e60,0xc4c6b9,smooth(.15,.82,a*.7+n*.3));
            c=mix(c,0xe3d6b6,pale);
            c=mix(c,0x351b20,clamp(stain+(n-.5)*.36,0,1));
            return tint(c,( .28+f*.78)*(.28+n*1.21));
        }
        function bodyColor(x,y,z) {
            const ax=abs(x), n=grit(x,y,z), a=blot(x,y,z);
            let c;
            if (dead) {
                const stain=smooth(174,295,y+50*(a-.5))*smooth(60,111,z);
                c=tint(hide(x,y,z,.1, .89*stain),.37+.35*n);
            }
            else {
                const pattern = cat && coat<2 ? smooth(.48,.93,sin(.183*y+.035*z+4*a+ax*.04)) :
                    smooth(.47,.57,a+.13*(n-.5));
                c=mix(base,dark,pattern*.88);
                const bib=smooth(47,28,ax+16*(n-.5)+.18*abs(y-247))*smooth(65,110,z);
                c=mix(c,light,max(bib,smooth(72,36,y+30*(a-.5)+10*(n-.5)))*smooth(-55,28,z));
            }
            return tint(c,( .43+.86*n)*(.39+.61*smooth(0,65,y))*(.62+.38*smooth(0,86,z))*(1-.46*smooth(250,319,y)));
        }
        // The line of the spine bends forward between the folded haunches and shoulders.
        use('body',skin,'body');
        const thin=dead?.77:cat?.85:.95;
        stack([[9,0,-96,-96],[18,54,-164,-31],[58,83,-185,-5],[113,78,-174,14],
            [154,65,-148,50],[193,69,-111,98],[226,72,-74,126],[252,61,-44,129],
            [280,52,-15,124],[neck[1],50,14,116],[neck[1]+26,0,60,60]],44,36,(x,y,z,s,c)=>{
            const rib=bell((y-198)/65)*sin(.29*(y+z*.33))*abs(s)*(dead?4:1.4);
            x=x*thin+rib*s;
            z-=cat?max(0,(y-190)*.085):0;
            vertex(x,y,z,tint(bodyColor(x,y,z),1+rib*.09));
        });
        for (const s of sides) {
            const off=s>0?6:-6, x=s*(cat?35:44);
            for (const back of [false,true]) {
                const px=back?s*92:x, pz=(back?40:118)+off, width=(cat?.85:1)*(dead?.86:1);
                const profile=back ? [[4,0,-94,-94,73],[19,23,-137,-37,84],[48,32,-146,5,86],[80,38,-130,31,78],
                    [111,33,-103,27,72],[140,23,-89,-4,63],[155,0,-52,-52,59]] :
                    [[12,0,102,102,abs(x)],[25,19,79,121,abs(x)],[48,16,74,111,abs(x)],
                    [82,16,64,103,abs(x)-2],[126,18,47,99,abs(x)-1],[155,21,28,92,abs(x)+2],
                    [191,26,25,102,abs(x)+3],[222,24,15,94,abs(x)-2],[249,0,48,48,abs(x)]];
                stack(profile.map(p=>[p[0],p[1]*width,p[2]+off,p[3]+off,s*p[4]]),20,18,(a,b,c)=>{
                    vertex(a,b,c,bodyColor(a,b,c));
                });
                if(back) tube([[s*85,53,-77,22],[px,25,-29,19],[px,18,pz,16]],(t,u,v,a,b,c)=>bodyColor(a,b,c),12,7);
                const pad=tint(bodyColor(px,22,pz),1.14);
                groom='';
                ball(px,18,pz-10,25*width,18,30,(a,b,c)=>tint(pad,.78+.28*b+.23*c),14,8);
                for(let i=0;i<4;i++) {
                    const dx=(i-1.5)*11*width, h=14-abs(i-1.5), z=pz+15-abs(dx)*.36;
                    ball(px+dx,h,z,8.4*width,h,17,(a,b,c)=>tint(pad,(1-.52*a*a)*(.81+.34*b)),10,6);
                    if(dead||!cat) tube([[px+dx,11,z+13,3],[px+dx*1.08,8,z+18,2],[px+dx*1.1,4,z+21,.1]],dead?0x958369:0x49382a,5,3);
                }
                groom='body';
            }
        }
        const tailRoot=[0,53,-151];
        use('tail',skin,'tail');
        const tailPath=cat ? [[0,0,0,20],[90,-26,-14,17],[150,-30,55,16],[165,-31,168,17],
            [143,-31,265,18],[78,-31,326,17],[11,-27,339,16],[-28,-10,325,14],[-33,8,306,9],[-29,15,298,0]] :
            [[0,0,0,22],[-76,-25,-41,20],[-158,-34,-8,16],[-202,-37,60,13],[-205,-30,109,8],[-198,-21,127,0]];
        tube(tailPath,(t,a,b,x,y,z)=>dead?hide(x,y,z):tint(mix(mix(base,dark,cat?smooth(.1,.8,sin(49*t)):t),light,smooth(.78,.88,t)),.54+random()*.32),16,38);

        const ex=cat?39:37, ey=(cat?48:53)+(dead?10:0), ew=cat?22:19, eh=cat?18:15.8;
        const skull=cat ? [[-15,0,20,20],[-6,53,-29,75],[17,86,-61,90],[39,93,-70,95],
            [63,87,-69,93],[86,72,-56,80],[105,46,-35,60],[114,0,12,12]] :
            [[-15,0,20,20],[-4,50,-30,73],[16,77,-58,94],[40,85,-69,98],
            [64,83,-70,92],[92,71,-56,76],[113,43,-28,54],[121,0,12,12]];
        if(dead) {
            skull[0]=[3,0,8,8]; skull[1]=[9,53,-39,53];
            skull[2]=[21,cat?75:68,-58,77];
            skull[3][1]-=4;
        }
        function front(x,y) {
            let i=0;
            while(i<skull.length-2 && y>skull[i+1][0]) i++;
            const a=skull[i], b=skull[i+1], t=clamp((y-a[0])/(b[0]-a[0]),0,1);
            const r=sample(skull,(i+t)/(skull.length-1));
            return lerp(r[2],r[3],.5+.5*sqrt(max(0,1-(x/max(1,r[1]))**2)));
        }
        function orbit(x,y) {
            const u=abs(x)-ex, v=y-ey-u*(dead?.24:cat?.13:-.08);
            return sqrt((u/ew)**2+(v/eh)**2);
        }
        function relief(x,y) {
            const d=orbit(x,y), a=abs(x);
            return (dead?-27:-10)*smooth(1.38,.36,d)+(dead?6:3)*bell((d-1.38)/.36)
                +bell((y-28)/13)*bell((a-58)/22)*(dead?8:4)
                -bell((y-17)/12)*bell((a-43)/12)*(dead?9:0);
        }
        function faceColor(x,y,z) {
            const a=abs(x), n=grit(x,y,z), h=blot(x,y,z), d=orbit(x,y);
            if(dead) {
                const pit=smooth(1.68,.96,d+.22*(n-.5))*smooth(10,50,z);
                const bone=smooth(.48,.66,h+n*.15);
                const gum=smooth(46,18,y+24*n-12)*smooth(0,53,z);
                const c=hide(x,y,z,bone,gum);
                const bruise=bell((d-1.53)/.46)*smooth(10,59,z);
                return mix(mix(c,0x44232d,bruise*.74),0x09070a,pit);
            }
            const jitter=(n-.5)*8+(h-.5)*13;
            let mask=smooth(.42,.64,h);
            if (cat && coat===3) mask=smooth(94,48,y+.39*a+jitter)*.97;
            else if (cat && coat<2) {
                const stripe=cos((a-.23*(y-75)+jitter*.3)*.31);
                mask=max(smooth(.1,.94,stripe)*smooth(54,85,y),smooth(.12,.93,sin(.43*y+.23*a+h*3))*smooth(50,77,a));
            } else if (!coat) mask=smooth(34,73,a+jitter)*.62;
            else if (coat===2) mask=smooth(9,30,abs(x+14)+jitter)*smooth(18,49,y+12*sin(x*.038));
            let c=mix(base,dark,mask);
            const blaze=(cat?5:10)+max(0,52-y)*.54+4*sin(.075*y+coat);
            const white=smooth(blaze+3,blaze-2,a+jitter)*smooth(114,87,y)*smooth(30,77,z);
            const chin=smooth(33,7,y+.24*a+jitter)*smooth(16,61,z);
            const brow=bell((a-32)/22)*bell((y-77+.21*(a-32))/11);
            c=mix(c,light,max(white,chin,brow*(cat?.41:.84)));
            return tint(c,( .51+.84*n)*(.86+.25*h)*(1-.8*smooth(1.65,.85,d)*smooth(25,60,z))*(.52+.48*smooth(-7,34,y)));
        }
        use('head',skin,'face');
        stack(skull,dead?88:68,dead?51:40,(x,y,z,s,c)=>{
            const bump=(grit(x,y,z)-.5)*(dead?6.7:2.2)+(random()-.5)*(dead?1.7:.5);
            z+=relief(x,y)*smooth(.1,.57,c)+c*bump;
            x+=s*bump;
            vertex(x,y,z,faceColor(x,y,z));
        });
        for(const s of sides) {
            use('head',skin,'ear');
            // A cupped pinna with a rolled edge, or a folded hanging flap.
            const path=cat ? [[58,58,4,30,28],[83,65,8,39,25],[111,74,8,30,18],[143,85,3,16,10],[s>0?166:171,96,-5,1,1]] :
                [[75,52,7,22,20],[94,79,20,29,23],[81,94,31,32,20],[46,99,38,27,17],[10,96,47,21,12],[-17,94,55,11,7],[-25,93,55,1,1]];
            let r;
            grid(32,27,true,(u,t,i)=>{
                if(!i) r=sample(path,t);
                const a=sin(tau*u), b=cos(tau*u), out=a>.01?1:-1;
                const rip=dead ? max(bell((t-(s>0?.63:.43))/.069),.7*bell((t-.75)/.04),.5*bell((t-.26)/.05))*smooth(.37,.96,a) : 0;
                const h=dead && s<0 ? .74:1;
                let x=r[1]+a*r[3]*(1-.67*rip), y=lerp(65,r[0],h), z=r[2]+b*r[4];
                if (cat) {
                    z+=.34*(r[1]-x)+r[4]*(.73*abs(a)-.87*max(0,b)**3);
                    x+=dead?t*(s<0?27:13):0;
                } else {
                    x+=b*r[4]*.48;
                    z+=a*r[3]*.37+cos(a*5+1)*t*4;
                    y+=s*t*8;
                    if(dead && s<0) { x+=t*19; z-=t*26; }
                }
                const n=grit(s*x,y,z);
                if(dead) { x+=range(-1.8,1.8); y+=rip*11*out+range(-2,2); z+=range(-2,2); }
                let c=dead?hide(s*x,y,z,0,.44+rip):mix(dark,base,cat?(coat===3?.22:.65):.09+.38*t);
                if(cat) c=mix(c,dead?0x331f25:0xd9867b,smooth(.39,.78,b)*smooth(.08,.31,t)*smooth(1,.79,t));
                vertex(s*x,y,z,tint(c,( .32+n*.93)*(.63+.37*t)));
            },s<0!==!cat);
        }
        // Eyelids and eyes share the curvature of the face.
        for (const s of sides) {
            const px=ex*s, pz=front(px,ey), slope=cat?.23:.26;
            const tilt=dead?.24:cat?.14:-.12;
            if (!dead) {
                use('head','eye');
                grid(48,17,true,(u,t)=>{
                    const a=tau*u, dx=sin(a)*t, dy=cos(a)*t*(1-(cat?.39:.27)*dx*dx);
                    const r=sqrt((dx+.07*s)**2+(dy-.08)**2);
                    const pup=sqrt(((dx+.07*s)*(cat?2.18:.99))**2+(dy-.075)**2);
                    let c=mix(0x19110d,cat?(coat===1?0xc5a354:0x9aaf74):0x804929,smooth(.89,.69,r)*(.71-.38*dy)*range(.77,1.13));
                    c=mix(c,0x080609,smooth(.78,.66,pup));
                    c=mix(c,0x8b9eb6,.16*bell((dy-.48+.24*dx*dx)/.31)*smooth(.94,.73,t));
                    vertex(px+dx*ew,ey+dy*eh+s*tilt*dx*ew,pz-s*dx*ew*slope+2+10*(1-t*t),c);
                });
                // Blend the outer lids down into the recess in the skull.
                use('head',skin);
                grid(40,6,true,(u,t)=>{
                    const dx=sin(u*tau), dy=cos(u*tau)*(1-(cat?.39:.27)*dx*dx);
                    const x=px+dx*(ew+t*10), y=ey+dy*(eh+t*8)+s*tilt*dx*ew;
                    const z=lerp(pz-s*dx*ew*slope+2,front(x,y)+relief(x,y)-2,t)+3*sin(PI*t);
                    vertex(x,y,z,mix(0x241c17,faceColor(x,y,z),t));
                });
                for(const upper of [true,false]) {
                    use('head',skin);
                    const line=[];
                    for(let i=0;i<=12;i++) {
                        const a=i*PI/12, dx=cos(a), dy=sin(a)*(upper?1:-1)*(1-(cat?.39:.27)*dx*dx);
                        line.push([px+s*dx*ew,ey+dy*eh+tilt*dx*ew,pz-dx*ew*slope+1,upper?2.6:1.65]);
                    }
                    tube(line,upper?0x1c1412:0x44312b,7,20);
                }
                use('head','shine');
                ball(px+4,ey+6,pz+10.1-s*1,3.55,3.55,2.2,0xf5fcff,9,6);
                ball(px-4,ey+3,pz+11+s,1.15,1.1,1,0xb4c3d0,7,4);
                use('head',skin,'brow');
                const brow=[];
                for(let i=0;i<=5;i++) {
                    const x=16+i*8, y=ey+eh+7+sin(i*.68)*3-i*2.25;
                    brow.push([s*x,y,front(x,y)+relief(x,y)-1,1+sin(i*.63)*4.4]);
                }
                tube(brow,t=>tint(mix(light,base,.51+.46*t),.71+.43*random()),9,12);
                // Taper the inner corner into a dark tear line.
                use('head','hide');
                tube([[px-s*ew,ey+1,pz+6,1.7],[px-s*(ew-2),ey-7,pz+6,1.3],
                    [px-s*(ew-5),ey-15,pz+6,.1]],mix(dark,0x17100e,.67),6,6);
            } else {
                use('head','hole');
                ball(px,ey,pz-18,ew*1.19,eh*1.23,14,0x050206,24,14,s*4);
                if (s<0) {
                    use('head','eye');
                    const rad=cat?16:14;
                    ball(px,ey,pz-8,rad,rad*.96,rad,(a,b,c)=>{
                        const r=sqrt((a-.11)**2+(b+.06)**2);
                        return tint(mix(0x676767,0xb1beb1,smooth(.77,.46,r)),(.39+.47*c)*range(.57,1.21)*(1-.39*bell(r/.22)));
                    },28,16);
                    use('head','shine');
                    ball(px+4,ey+4,pz-9+rad,1.9,2,1.4,0xffffff,8,5);
                } else {
                    use('head','eye');
                    ball(px-2,ey-2,pz-5,7,6,4,0x681400);
                    use('head','coal');
                    ball(px-2,ey-2,pz,1.65,2.15,1.45,0xffba42);
                    use('head','shine');
                    ball(px-1.6,ey-1,pz+1.6,.9,1,.5,0xffdd94,7,4);
                }
                use('head',skin);
                for (const top of [-1,1]) {
                    const path=[];
                    for(let i=0;i<=10;i++) {
                        const a=i*PI/10, x=ex+ew*1.27*cos(a), y=ey+top*eh*1.29*sin(a)+(x-ex)*tilt;
                        path.push([s*x,y,front(x,y)+relief(x,y)-1,range(2,4)+sin(a)*(top>0?3:1)]);
                    }
                    tube(path,(t,a,b,x,y,z)=>hide(x,y,z,.52,.1+.53*bell((t-.6)/.23)),8,19);
                }
            }
        }

        if (!dead) {
            use('head',skin,'muzzle');
            const nz=arch+3, ny=cat?26:31;
            tube([[0,28,54,40,31],[0,26,85,34,27],[0,ny-10,arch-16,27,19],[0,ny-8,arch,13,11]],
                (t,u,v,x,y,z)=>tint(mix(base,light,cat?.66:.9),.57+.7*grit(x,y,z)),24,12);
            for(const s of sides) {
                const w=cat?22:26, len=cat?22:39;
                ball(s*16,14,arch-len+2,w,cat?17:20,len,(a,b,c)=>tint(mix(light,base,.18+.32*abs(a)),(.75+.22*b)*range(.71,1.28)),22,14);
                use('head','hide');
                for(let i=0;i<(cat?9:3);i++) {
                    const x=23+(i%3)*5, y=8+Math.floor(i/3)*4+range(-1,1);
                    const z=arch-len+2+len*sqrt(1-((x-16)/w)**2-((y-14)/17)**2);
                    ball(s*x,y,z,1.35,1.05,1.12,0x493528,6,4);
                    const l=cat?range(72,104):range(12,24), h=(i-3.5)*(cat?4.8:2);
                    tube([[s*x,y,z,.77],[s*(x+l*.25),y+h*.4+3,z+9,.67],[s*(x+l*.67),y+h*.8+2,z+13,.48],
                        [s*(x+l),y+h-9,z+10,.08]],cat?0xe0daca:0x987458,4,7);
                }
                tube([[0,ny,arch+2,1],[0,10,arch+1,1.1],[s*9,0,arch-3,1.3],[s*22,-3,arch-9,1.4],
                    [s*31,-4,arch-23,1.2],[s*28,2,68,.4]],0x251b17,7,14);
                use('head',skin,'muzzle');
            }
            use('head','eye');
            const nw=cat?12:21, nh=cat?7:12.8;
            stack([[-1,0,0,2],[-.65,.55,-4,6],[0,1,-8,9],[.65,.94,-7,8],[1,.56,-4,5],[1.02,0,0,0]],28,13,(x,y,z)=>{
                vertex(x*nw,ny+y*nh,nz+z,tint(cat?0xb5655f:0x211919,range(.64,1.13)*(1+.48*y)));
            });
            for(const s of sides) {
                use('head','hole');
                ball(s*nw*.53,ny,nz+7.1,nw*.24,nh*.27,2,0x090506,12,6,s*1.3);
            }
            use('jaw',skin);
            const end=arch-42;
            tube([[0,-5,-12,34,13],[0,-7,end*.55,32,13],[0,-8,end-11,26,13],[0,-7,end,13,8],[0,-6,end+2,0,0]],
                (t,a,b)=>tint(light,.34+.47*t-.22*abs(a)),20,13);
            use('jaw','mucosa');
            ball(0,-.5,end*.49,29,7,end*.56,0x321920,16,7);
        } else {
            const ash=0x35171b;
            const gum=(t,a,b,x,y,z)=>tint(mix(ash,0x746058,grit(x,y,z)**2),range(.39,1.06));
            // Forked sutures and capillaries follow the brow and temple.
            use('head','hide');
            function fissure(x,y,dx,dy,steps,width,c,branch) {
                const path=[];
                for(let i=0;i<=steps;i++) {
                    const r=width*(1-i/(steps+1))**.73;
                    path.push([x,y,front(x,y)+relief(x,y)+1,r]);
                    if(branch && i===3) fissure(x,y,dy*.58,-dx*.62,5,width*.57,c,false);
                    x+=dx+range(-2.3,2.3);
                    y+=dy+range(-1.8,1.8);
                }
                tube(path,c,4,steps*2);
            }
            for(const s of sides) {
                if(s>0) fissure(21,76,-2,3.4,10,1.7,0x251a1c,true);
                else fissure(-16,72,-2,2.5,6,1.25,0x341b21,true);
                fissure(s*57,44,s*2.5,-3.6,7,1.25,0x3d1b23,true);
                fissure(s*27,43,s*1.7,-3,7,1.1,0x311922,true);
                fissure(s*48,s>0?79:87,-s*2.7,2.3,6,1.33,0x45303a,true);
                for(let i=0;i<6;i++) {
                    const x=s*(54+range(-8,9)), y=range(16,30), z=front(x,y)-2;
                    tube([[x,y,z,range(2.2,4.5)],[x+s*3,y-9,z+4,2],
                        [x+s*range(1,8),y-range(16,35),z+7,.3]],gum,5,5);
                }
            }
            // Compress the skin into short folds above the stop.
            for(let j=0;j<4;j++) {
                const crease=[];
                for(let i=-4;i<=4;i++) {
                    const x=i*(2.6+j*.47), y=55+j*5+.037*x*x+range(-1.5,1.5);
                    crease.push([x,y,front(x,y)+relief(x,y)+.9,1.9-.35*abs(i)]);
                }
                tube(crease,(t,a,b,x,y,z)=>hide(x,y,z,.15,.36),6,11);
            }
            // A stripped nose with paired openings in the nasal bone.
            use('head',skin);
            tube([[0,36,58,35,31],[0,35,86,24,24],[0,29,arch-31,19,17],[0,26,arch-9,16,13],[0,25,arch,11,9]],
                (t,a,b,x,y,z)=>hide(x,y,z,.55,smooth(38,15,y+range(-6,6))),36,24,(x,y,z,c,t,a,b)=>{
                    const fold=sin(z*.54+abs(x)*.34)*bell((t-.56)/.4);
                    vertex(x+fold*a*2,y-fold*b*2,z,tint(c,.83+fold*.23));
                });
            for(const s of sides) {
                use('head','hole');
                ball(7*s,29,arch,6.5,10,5,0x070507,13,8,-s*2);
                use('head',skin);
                tube([[s,19,arch+2,2],[s*2,30,arch+3,1.5],[6*s,39,arch,2.5],[13*s,35,arch-1,2.7],[16*s,21,arch-4,2]],gum,7,10);
                for(let i=0;i<4;i++) {
                    const z=arch-12-i*(cat?6:11);
                    tube([[s*5,40+i,z-4,1],[s*17,37+i,z+1,2.4],[s*25,29,z,2.3],[s*32,17,z-6,.7]],
                        (t,a,b,x,y,z)=>hide(x,y,z,.6,.37*t),7,8);
                }
            }
            // Fluted maxilla between the nasal bridge and the tooth roots.
            for(const s of sides) {
                grid(24,14,false,(u,v)=>{
                    const x=lerp(12+u*35,5+u*29,v), y=lerp(15,39-12*u,v)+4*sin(PI*u);
                    const z=lerp(arch-5-(arch-68)*u*u,arch-10-(arch-79)*u,v);
                    const ridge=sin(34*u+v*2);
                    vertex(s*x,y,z+2*ridge+range(-.7,.7),tint(hide(s*x,y,z,.46,.8*(1-v)),.72+.25*ridge));
                },s<0);
            }
            // The palate and the fork of the mandible follow matching U-shaped arcs.
            function dental(t,lower) {
                const a=t*PI*.5, f=lower?arch-6:arch;
                const x=(cat?60:57)*sin(a)**.87*(lower?.93:1);
                const z=lerp(37,f,cos(a)**1.72);
                return [x,lower?-2+5*t*t:10+8*sin(t*PI),z-(lower?36:0)];
            }
            for(const lower of [false,true]) {
                const who=lower?'jaw':'head', up=lower?1:-1;
                for(const s of sides) {
                    const rim=[], bone=[];
                    for(let i=0;i<=12;i++) {
                        const t=i/12, [x,y,z]=dental(t,lower);
                        rim.push([s*(x-.3),y+range(-1.5,1.5),z,range(4.2,8)]);
                        bone.push([s*(x-1),y-up*7,z-5,range(5.3,9.4),range(6.1,10.3)]);
                    }
                    use(who,skin);
                    tube(bone,(t,a,b,x,y,z)=>hide(x,y,z,.51,smooth(.23,.78,grit(x,y,z)+range(-.18,.18))),12,25,
                        (x,y,z,c)=>vertex(x+range(-.68,.68),y+range(-1,1),z+range(-1,1),c));
                    use(who,'mucosa');
                    tube(rim,gum,10,28,(x,y,z,c)=>vertex(x,y+range(-1.2,1.2),z+range(-1,1),c));
                    for(let i=0;i<12;i++) {
                        const [x,y,z]=dental((i+.5)/14,lower), h=range(6,14);
                        tube([[s*x,y,z+3,range(2.7,4.4)],[s*(x+2),y-up*h*.53,z+4,3],
                            [s*(x+4),y-up*h,z-2,.6]],(t,a,b,X,Y,Z)=>hide(X,Y,Z,.48,.82-.48*t+range(-.25,.25)),6,4);
                    }
                    use(who,'enamel');
                    for(let row=0;row<2;row++) {
                        const count=row?10:14;
                        for(let i=0;i<count;i++) {
                            const t=(i+.48+range(-.13,.13))/count, [x,y,z]=dental(t,lower);
                            const fang=!row && i===(lower?2:3);
                            const width=fang?5.9:row?2.45:range(3.1,4.35);
                            const l=(fang?range(41,53):row?range(13,25):range(15,31))*(lower?.83:1)*(1-.27*t);
                            const a=s*(x-row*8*sin(t*1.57)), h=y+up*1.6, b=z-row*8*cos(t*1.57);
                            const dx=range(-5,5)+s*(fang?5:0), dz=range(-5,5);
                            tube([[a,h,b,width],[a+dx*.42,h+up*l*.34,b+3,width*.72],
                                [a+dx,h+up*l*.76,b+dz*.56,width*.31],[a+dx*.7,h+up*l,b+dz-3,.09]],
                                (v,r,q)=>tint(mix(0x503127,0xd6cda4,smooth(.1,.76,v)),range(.76,1.04)*(row?.47:.89)),6,5);
                        }
                    }
                }
                use(who,'hole');
                grid(18,15,false,(u,t)=>{
                    const [x,y,z]=dental(t,lower);
                    vertex((2*u-1)*x,y-up*(3+7*sin(u*PI)),z,0x13080b);
                },!lower);
            }
            // Cheek tissue is weighted to both pivots so the rips pull apart in a scream.
            use('web','throat');
            grid(24,12,false,(u,v)=>{
                const x=(2*u-1)*50;
                vertex(x,lerp(-6,23,v),97-41*sin(v*PI)-.007*x*x,0x070206,1-v);
            });
            use('web','tissue');
            for(const s of sides) {
                for(let i=0;i<7;i++) {
                    const t=.43+.082*i, [x,y,z]=dental(t,false), [a,b,c]=dental(t,true);
                    const width=range(.93,2.15), lean=range(-5,5);
                    grid(6,12,true,(u,v)=>{
                        const r=width*(.37+2.87*abs(2*v-1)**3)*range(.79,1.2);
                        vertex(s*(lerp(a,x,v)+5+sin(v*PI)*lean)+r*sin(u*tau),lerp(b+2,y+6,v),
                            lerp(c+36,z,v)+cos(u*tau)*r,gum(0,0,0,x,y,v*90),1-v);
                    });
                }
            }
            use('jaw','mucosa');
            const end=arch-40;
            tube([[0,-4,0,7,1],[1,-1,32,12,5],[-5,4,end*.7,12,7],[0,9,end,13,5],
                [14,8,end+23,12,5],[29,-4,end+39,11,5],[31,-25,end+50,9,4],[22,-42,end+58,6,3],[11,-48,end+62,0,0]],
                (t,a,b,x,y,z)=>tint(mix(0x2a111c,0x895057,grit(x,y,z)*.88),(.045+smooth(.09,.75,t)*1.08)*(.27+.73*smooth(.02,.21,abs(a)))),20,41,
                (x,y,z,c,t,a,b)=>vertex(x,y+1.5*bell(a/.29)*b,z,tint(c,range(.64,1.1))));
            for(let i=0;i<6;i++) {
                const [x,y,z]=dental(.12+.13*i,true), l=range(29,91);
                anchors.push([x*(i%2?1:-1),y-11,z]);
                use('drop'+i,'spit');
                tube([[0,0,0,2.45],[0,-6,0,1.1],[0,-l*.48,0,.66],[0,-l+7,0,1],[0,-l,0,2.55],[0,-l-3,0,.05]],0xd4cfb5,7,14);
            }
        }

        // Lay short locks along the surface. Give each lock the normal of its roots.
        for(const b of Object.values(batches)) {
            const geo=new THREE.BufferGeometry();
            const count=!b.hair.length?0:dead?1850:b.part==='head'?14900:b.part==='body'?14600:1600;
            let used=b.p.length;
            const p=new Float32Array(used+count*9), c=new Float32Array(p.length);
            p.set(b.p); c.set(b.c);
            const attr=(name,data,n=3)=>geo.setAttribute(name,new THREE.Float32BufferAttribute(data,n));
            geo.setAttribute('position',new THREE.BufferAttribute(p.subarray(0,used),3));
            geo.setIndex(b.f);
            geo.computeVertexNormals();
            if(count) {
                const normals=new Float32Array(p.length);
                normals.set(geo.attributes.normal.array);
                const layers=new Array(used/3);
                for(const layer of b.hair) layers.fill(layer[2],layer[0],layer[1]);
                const N=new V(), D=new V(), W=new V();
                const end=b.hair[b.hair.length-1][1];
                for(let j=0;j<count;j++) {
                    const i=Math.floor(random()*end);
                    const type=layers[i];
                    if(!type) continue;
                    const k=i*3, x=p[k], y=p[k+1], z=p[k+2], s=x<0?-1:1;
                    N.fromArray(normals,k);
                    if(!N.lengthSq() || y<5 && b.part==='body') continue;
                    if(type==='face' && z>36 && orbit(x,y)<1.36) continue;
                    if(type==='ear' && cat && z>14 && random()<.66) continue;
                    if(dead && (blot(x,y,z)<.49 || type==='face' && z>50)) continue;
                    let l=range(6,17), w=range(.48,1.64);
                    if(type==='face') {
                        D.set(.81*s,y>ey?.69:-.93,-.66);
                        if(z>50) l*=.55;
                        if(y<43 && abs(x)>58) { l*=1.7; D.x*=1.4; }
                    } else if(type==='ear') D.set(s*.34,cat?1:-1,-.28);
                    else if(type==='muzzle'||type==='brow') { D.set(s,-.5,-.5); l*=.5; w*=.68; }
                    else if(type==='tail') D.set(cat?-1:-.55,-.42,.8);
                    else { D.set(.25*s,-1,-.47); if(y<140) l*=.7; }
                    D.x+=range(-.29,.29); D.z+=range(-.28,.28);
                    D.addScaledVector(N,-N.dot(D)).normalize().addScaledVector(N,range(.16,.53));
                    W.crossVectors(N,D).normalize().multiplyScalar(w);
                    const clump=grit(x+D.x*4,y+D.y*4,z+D.z*4);
                    const r=used/3, shade=range(.51,1.38)*(.58+clump*.85);
                    for(let q=0;q<3;q++) {
                        const a=q===2?l:0, d=q===2?0:q===1?1:-1, lift=q===2?0:-.29;
                        p[used]=x+a*D.x+d*W.x+lift*N.x;
                        p[used+1]=y+a*D.y+d*W.y+lift*N.y;
                        p[used+2]=z+a*D.z+d*W.z+lift*N.z;
                        N.toArray(normals,used);
                        const f=shade*(q===2?1.24:.76);
                        c[used]=c[k]*f; c[used+1]=c[k+1]*f; c[used+2]=c[k+2]*f;
                        used+=3;
                    }
                    b.f.push(r,r+2,r+1);
                }
                geo.setAttribute('normal',new THREE.BufferAttribute(normals.subarray(0,used),3));
                geo.setIndex(b.f);
            }
            // Flatten the tips of the coat against the floor.
            if(b.part==='body'||b.part==='tail') {
                const floor=b.part==='tail'?-tailRoot[1]:0;
                for(let i=1;i<used;i+=3) p[i]=max(floor,p[i]);
            }
            for(let i=0;i<used;i++) p[i]*=scale;
            geo.setAttribute('position',new THREE.BufferAttribute(p.subarray(0,used),3));
            geo.setAttribute('color',new THREE.BufferAttribute(c.subarray(0,used),3));
            if(b.part==='web') {
                const ids=[], weights=[];
                for(const w of b.w) { ids.push(0,1,0,0); weights.push(1-w,w,0,0); }
                geo.setAttribute('skinIndex',new THREE.Uint16BufferAttribute(ids,4));
                attr('skinWeight',weights,4);
            }
            pieces.push({part:b.part,mat:b.mat,geo});
        }
        return {pieces,anchors,neck,hinge,tailRoot,scale,face:[0,ey-10,cat?94:109]};
    }
    return function(cat,dead,coat) {
        const key=cat+'-'+dead+'-'+coat;
        const data=cache[key] || (cache[key]=bake(cat,dead,coat));
        const vec=a=>new V().fromArray(a).multiplyScalar(data.scale);
        const g=new THREE.Group(), head=new THREE.Group(), jaw=new THREE.Group(), tail=new THREE.Group();
        head.position.copy(vec(data.neck)); jaw.position.copy(vec(data.hinge)); tail.position.copy(vec(data.tailRoot));
        g.add(head,tail); head.add(jaw);
        const parents={body:g,head,jaw,tail}, strings=[];
        let rig;
        for(const {part,mat,geo} of data.pieces) {
            if(part==='web') {
                if(!rig) rig=new THREE.Skeleton([head,jaw],[new THREE.Matrix4(),new THREE.Matrix4().makeTranslation(0,-jaw.position.y,-jaw.position.z)]);
                const web=new THREE.SkinnedMesh(geo,materials[mat]);
                head.add(web);
                web.bind(rig,new THREE.Matrix4());
                web.frustumCulled=false;
            } else {
                const mesh=new THREE.Mesh(geo,materials[mat]);
                if(mat==='spit') {
                    mesh.position.copy(vec(data.anchors[strings.length]));
                    mesh.rotation.x=-.46;
                    jaw.add(mesh); strings.push(mesh);
                } else {
                    mesh.castShadow=mat==='coat'||mat==='hide'||mat==='enamel';
                    parents[part].add(mesh);
                }
            }
        }
        return {g,head,jaw,tail,strings,face:vec(data.face)};
    };
})();
function petMesh(kind, dead, coat) {
    return PET(kind==='cat',!!dead,((coat%4)+4)%4);
}
