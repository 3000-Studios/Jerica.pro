/* Realistic procedural trees (2026-12-19 quality standard).
   Replaces the single smooth lollipop blob both kid cities shipped:
   a tapered, slightly leaning trunk with root flare and real branches
   reaching into a canopy built from several displaced leaf clusters,
   textured with thousands of drawn leaves and shaded with vertex
   colour (dark heart, sunlit crown) so the silhouette and the light
   both read as a tree instead of a green balloon on a stick.
   No imports and no document requirement: the caller passes THREE,
   textures degrade to flat colour headlessly. Geometry is built once
   per kind and meant to be instanced or shared — a canopy is ~600
   triangles, so hundreds of trees cost a phone almost nothing. */
function mulberry(a){return function(){a|=0;a=a+0x6D2B79F5|0;var t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}}
function canvasTex(T,size,draw){
  if(typeof document==='undefined'||!document.createElement) return null;
  try{var c=document.createElement('canvas');c.width=c.height=size;var g=c.getContext('2d');if(!g)return null;
    draw(g,size);var t=new T.CanvasTexture(c);t.colorSpace=T.SRGBColorSpace;
    t.wrapS=t.wrapT=T.RepeatWrapping;t.anisotropy=4;return t;}catch(e){return null}
}
/* Leaves, not noise: overlapping pointed-ellipse leaves in layered
   tones over a near-black heart, so gaps between leaves read as depth. */
function leafTexture(T,palette,seed){
  return canvasTex(T,256,function(g,S){
    var r=mulberry(seed);g.fillStyle=palette[0];g.fillRect(0,0,S,S);
    for(var pass=0;pass<3;pass++)for(var i=0;i<420;i++){
      var x=r()*S,y=r()*S,len=7+r()*11,wid=len*(0.32+r()*0.18),a=r()*Math.PI*2;
      var tone=palette[1+Math.min(palette.length-2,Math.floor(pass*1.4+r()*2))];
      g.save();g.translate(x,y);g.rotate(a);g.fillStyle=tone;
      g.beginPath();g.moveTo(-len/2,0);
      g.quadraticCurveTo(0,-wid,len/2,0);g.quadraticCurveTo(0,wid,-len/2,0);g.fill();
      g.strokeStyle='rgba(0,0,0,0.22)';g.lineWidth=0.7;
      g.beginPath();g.moveTo(-len/2,0);g.lineTo(len/2,0);g.stroke();g.restore();
      if(x<16||x>S-16||y<16||y>S-16){/* wrap copies keep the tile seamless */
        g.save();g.translate(x<S/2?x+S:x-S,y<S/2?y+S:y-S);g.rotate(a);g.fillStyle=tone;
        g.beginPath();g.moveTo(-len/2,0);g.quadraticCurveTo(0,-wid,len/2,0);
        g.quadraticCurveTo(0,wid,-len/2,0);g.fill();g.restore();}
    }
  });
}
function barkTexture(T){
  return canvasTex(T,256,function(g,S){
    var r=mulberry(97);g.fillStyle='#5b4632';g.fillRect(0,0,S,S);
    for(var i=0;i<130;i++){ /* long furrows */
      var x=r()*S,w=2+r()*7,light=r()<0.4;
      g.fillStyle=light?'rgba(146,118,88,0.55)':'rgba(38,27,18,0.65)';
      var y=-10;while(y<S){var h=18+r()*50;g.fillRect(x+Math.sin(y*0.05+i)*3,y,w,h);y+=h+3+r()*14;}
    }
    for(var k=0;k<26;k++){g.fillStyle='rgba(30,20,12,0.8)';
      g.beginPath();g.ellipse(r()*S,r()*S,2+r()*3,4+r()*7,0,0,7);g.fill();}
    for(var m=0;m<160;m++){g.fillStyle=r()<0.5?'rgba(110,125,80,0.20)':'rgba(200,180,150,0.14)';
      g.fillRect(r()*S,r()*S,2+r()*5,1+r()*3);}
  });
}
function mergeGeos(T,list){
  var pos=[],nor=[],uv=[],col=[];
  list.forEach(function(g){
    if(!g)return;var geo=g.index?g.toNonIndexed():g;
    if(!geo.getAttribute('normal'))geo.computeVertexNormals();
    var p=geo.getAttribute('position'),n=geo.getAttribute('normal'),u=geo.getAttribute('uv'),c=geo.getAttribute('color');
    for(var i=0;i<p.count;i++){
      pos.push(p.getX(i),p.getY(i),p.getZ(i));nor.push(n.getX(i),n.getY(i),n.getZ(i));
      uv.push(u?u.getX(i):0,u?u.getY(i):0);col.push(c?c.getX(i):1,c?c.getY(i):1,c?c.getZ(i):1);}
  });
  var o=new T.BufferGeometry();
  o.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  o.setAttribute('normal',new T.Float32BufferAttribute(nor,3));
  o.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  o.setAttribute('color',new T.Float32BufferAttribute(col,3));
  return o;
}
function limb(T,a,b,r0,r1){
  var dir=new T.Vector3().subVectors(b,a),len=dir.length();
  var g=new T.CylinderGeometry(r1,r0,len,7,1);
  g.translate(0,len/2,0);
  var q=new T.Quaternion().setFromUnitVectors(new T.Vector3(0,1,0),dir.clone().normalize());
  g.applyQuaternion(q);g.translate(a.x,a.y,a.z);return g;
}
function blob(T,r,cx,cy,cz,squash,seed,shade){
  var g=new T.IcosahedronGeometry(r,1),p=g.getAttribute('position'),v=new T.Vector3();
  var cols=[],uvs=[];
  for(var i=0;i<p.count;i++){
    v.fromBufferAttribute(p,i);
    /* displacement keyed to the vertex itself, so shared corners of the
       non-indexed icosahedron move together and the shell stays closed */
    var key=Math.round(v.x*97)+Math.round(v.y*131)*7+Math.round(v.z*173)*13+seed*101;
    var h=Math.abs(Math.sin(key*12.9898)*43758.5453)%1;
    var h2=Math.abs(Math.sin(key*3.7+1.3)*12543.21)%1;
    v.multiplyScalar(0.80+h*0.34);v.y*=squash;
    p.setXYZ(i,v.x,v.y,v.z);
    var up=Math.max(0,Math.min(1,(v.y/(r*squash)+1)/2));
    var k=(0.66+up*0.52)*(0.88+h2*0.24)*shade;   /* dark underside, lit crown */
    cols.push(k*0.94,k,k*0.90);
    uvs.push((Math.atan2(v.z,v.x)/Math.PI+1)*1.05,(v.y/r+1)*0.75);
  }
  g.setAttribute('color',new T.Float32BufferAttribute(cols,3));
  g.setAttribute('uv',new T.Float32BufferAttribute(uvs,2));
  g.computeVertexNormals();
  /* the icosahedron is non-indexed, so computeVertexNormals gives flat
     facets — average normals over coincident corners for a soft crown */
  var nn=g.getAttribute('normal'),acc={};
  for(var j=0;j<p.count;j++){var kk=Math.round(p.getX(j)*500)+','+Math.round(p.getY(j)*500)+','+Math.round(p.getZ(j)*500);
    var e=acc[kk]||(acc[kk]=[0,0,0]);e[0]+=nn.getX(j);e[1]+=nn.getY(j);e[2]+=nn.getZ(j);}
  for(var q=0;q<p.count;q++){var k2=Math.round(p.getX(q)*500)+','+Math.round(p.getY(q)*500)+','+Math.round(p.getZ(q)*500);
    var e2=acc[k2],l=Math.hypot(e2[0],e2[1],e2[2])||1;nn.setXYZ(q,e2[0]/l,e2[1]/l,e2[2]/l);}
  g.translate(cx,cy,cz);return g;
}
/* One species. clusters: [x,y,z,radius] — branches are grown to meet
   the outer clusters, which is what sells it up close. */
function species(T,seed,trunkH,lean,clusters,squash){
  var r=mulberry(seed),parts=[],V=function(x,y,z){return new T.Vector3(x,y,z)};
  var top=V(lean,trunkH,lean*0.4),mid=V(lean*0.35,trunkH*0.55,0);
  parts.push(limb(T,V(0,-0.15,0),mid,0.30,0.20));
  parts.push(limb(T,mid,top,0.20,0.10));
  for(var f=0;f<5;f++){var a=f/5*Math.PI*2+r(); /* root flare */
    parts.push(limb(T,V(0,0.42,0),V(Math.cos(a)*0.62,-0.08,Math.sin(a)*0.62),0.13,0.05));}
  clusters.forEach(function(c,i){
    if(i===0)return;
    var from=i%2?mid.clone().lerp(top,0.45):top;
    var to=V(c[0]*0.82,c[1]-c[3]*0.35,c[2]*0.82);
    var elbow=from.clone().lerp(to,0.5);elbow.y+=0.35+r()*0.3;
    parts.push(limb(T,from,elbow,0.10,0.065));
    parts.push(limb(T,elbow,to,0.065,0.03));
  });
  var canopy=mergeGeos(T,clusters.map(function(c,i){
    return blob(T,c[3],c[0],c[1],c[2],squash,seed+i*17,i===0?1:0.94);}));
  return {trunk:mergeGeos(T,parts),canopy:canopy,
    height:Math.max.apply(null,clusters.map(function(c){return c[1]+c[3]}))};
}
export function createTreeKit(T,opts){
  opts=opts||{};
  var leafTex=leafTexture(T,['#16240f','#223a16','#2e4d1e','#3c6228','#4f7c33','#6b9a45','#8cb55e'],11);
  var leafTex2=leafTexture(T,['#1a2610','#2a4016','#38541d','#496c26','#5f8731','#7da348','#a3c46a'],29);
  var blossomTex=leafTexture(T,['#3a2230','#6e3a52','#a85a7d','#d98aab','#f0b4cb','#f8d3e0','#fff0f4'],47);
  var pineTex=leafTexture(T,['#0e1c12','#16291a','#1e3a24','#2a4c2f','#375f3a','#4a7748','#628f5c'],61);
  function leafMat(tex,fallback){
    return new T.MeshStandardMaterial(tex?{map:tex,vertexColors:true,roughness:0.92,metalness:0}
      :{color:fallback,vertexColors:true,roughness:0.92,metalness:0});}
  var barkTex=barkTexture(T);
  var mats={
    bark:new T.MeshStandardMaterial(barkTex?{map:barkTex,roughness:1}:{color:0x5b4632,roughness:1}),
    leaf:leafMat(leafTex,0x3c6228),leaf2:leafMat(leafTex2,0x496c26),
    blossom:leafMat(blossomTex,0xd98aab),pine:leafMat(pineTex,0x2a4c2f)
  };
  var kinds={
    /* broad street oak: wide crown, clear trunk you can walk under */
    oak:species(T,5,3.4,0.25,[[0,6.2,0,2.5],[2.2,5.3,0.6,1.7],[-2.1,5.5,-0.4,1.8],
      [0.7,5.0,2.1,1.6],[-0.8,5.2,-2.0,1.6],[1.4,7.3,-1.2,1.5],[-1.5,7.1,1.1,1.4],[0.2,7.9,0.2,1.3]],0.82),
    /* taller, narrower park tree */
    elm:species(T,19,4.2,-0.3,[[0,7.4,0,2.1],[1.6,6.2,0.8,1.5],[-1.7,6.6,-0.5,1.5],
      [0.4,6.0,-1.7,1.3],[-0.5,8.4,1.0,1.4],[0.9,8.8,-0.7,1.2],[0,9.5,0,1.05]],0.95),
    /* small round ornamental — blossom in Jerica's city, green in Jadon's */
    ornamental:species(T,37,2.5,0.15,[[0,4.4,0,1.9],[1.5,3.8,0.5,1.25],[-1.4,4.0,-0.4,1.3],
      [0.3,3.7,1.5,1.15],[-0.4,3.9,-1.4,1.15],[0.6,5.5,-0.6,1.1],[-0.7,5.4,0.7,1.0]],0.86)
  };
  /* pine: straight trunk, whorled tiers of flattened clusters */
  (function(){
    var parts=[],V=function(x,y,z){return new T.Vector3(x,y,z)};
    parts.push(limb(T,V(0,-0.15,0),V(0.08,5.6,0),0.24,0.07));
    var tiers=[];
    for(var i=0;i<7;i++){var y=2.0+i*0.82,rad=2.05-i*0.24;
      tiers.push(blob(T,rad,0.08*i/7,y,0,0.78,71+i*13,0.92+i*0.025));
      for(var b=0;b<4;b++){var a=b/4*Math.PI*2+i*0.8;
        parts.push(limb(T,V(0,y-0.25,0),V(Math.cos(a)*rad*0.8,y+0.05,Math.sin(a)*rad*0.8),0.06,0.025));}}
    tiers.push(blob(T,0.62,0.08,7.6,0,1.3,151,1.05));
    kinds.pine={trunk:mergeGeos(T,parts),canopy:mergeGeos(T,tiers),height:8.4};
  })();
  return {mats:mats,kinds:kinds,
    /* one tree as a group, for hand-placed spots */
    tree:function(kind,matName,scale){
      var k=kinds[kind]||kinds.oak,grp=new T.Group();
      var t=new T.Mesh(k.trunk,mats.bark),c=new T.Mesh(k.canopy,mats[matName]||mats.leaf);
      t.castShadow=c.castShadow=true;t.receiveShadow=c.receiveShadow=true;
      grp.add(t);grp.add(c);if(scale)grp.scale.setScalar(scale);return grp;}};
}

/* Asphalt shingles in any colour, at real scale: staggered courses,
   shadow line under each course, mineral granules. Pitched roofs in
   both cities were flat-coloured cones and slabs. */
var _shingleCache = {};
export function shingleMaterial(T, base) {
  if (_shingleCache[base]) return _shingleCache[base];
  function shade(hex, k) {
    var n = parseInt(String(hex).replace('#', ''), 16);
    var c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map(function (v) {
      return Math.max(0, Math.min(255, Math.round(v * k))); });
    return 'rgb(' + c.join(',') + ')';
  }
  var tex = canvasTex(T, 256, function (g, S) {
    var rng = mulberry(83), row, col, i;
    g.fillStyle = base; g.fillRect(0, 0, S, S);
    var rh = 32, sw = 42;
    for (row = 0; row < 8; row++) {
      var off = row % 2 ? sw / 2 : 0;
      for (col = -1; col < 7; col++) {
        var x = col * sw + off, y = row * rh;
        g.fillStyle = shade(base, 0.84 + rng() * 0.32);
        g.fillRect(x + 1, y, sw - 2, rh - 3);
        g.fillStyle = 'rgba(255,255,255,0.15)'; g.fillRect(x + 1, y, sw - 2, 3);
        g.fillStyle = 'rgba(0,0,0,0.58)'; g.fillRect(x, y + rh - 4, sw, 4);
        g.fillStyle = 'rgba(0,0,0,0.42)'; g.fillRect(x, y, 2, rh);
      }
    }
    for (i = 0; i < 4600; i++) {
      g.fillStyle = rng() < 0.4 ? 'rgba(230,222,208,0.34)' : 'rgba(20,16,14,0.34)';
      g.fillRect(rng() * S, rng() * S, 1.6, 1.4);
    }
  });
  if (tex) tex.repeat.set(3, 2);
  _shingleCache[base] = tex
    ? new T.MeshStandardMaterial({ map: tex, roughness: 0.95 })
    : new T.MeshStandardMaterial({ color: base, roughness: 0.95 });
  return _shingleCache[base];
}
