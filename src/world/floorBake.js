export function bake({map,X,Z,S}){
    const W=2*X*S,H=2*Z*S,data=new Uint8Array(W*H*4);
    for(let i=0;i<W*H;i++){
      const x=i%W,y=Math.floor(i/W),u=(x+.5)/S-X,v=Z-(y+.5)/S;
      const grid=x%28===0||y%28===0;
      const line=Math.abs(v)<.09||Math.abs(Math.hypot(u,v)-6)<.09||Math.abs(Math.abs(u)-22)<.09;
      const tint=((x/28|0)+(y/28|0))%2*9;
      const base=grid?[62,89,112]:line?[213,241,239]:[125+tint,162+tint,179+tint];
      data.set(base,i*4);data[4*i+3]=255;
    }
    // Bake proximity shadows only inside the footprint and a narrow apron.
    const shade=new Uint8Array(W*H);
    const bake=(a,b,w,d,r=0)=>{
      const x0=Math.max(0,Math.floor((X+a-w-2)*S)),x1=Math.min(W,Math.ceil((X+a+w+2)*S));
      const y0=Math.max(0,Math.floor((Z-b-d-2)*S)),y1=Math.min(H,Math.ceil((Z-b+d+2)*S));
      for(let y=y0;y<y1;y++)for(let x=x0;x<x1;x++){
        const dx=Math.abs((x+.5)/S-X-a),dz=Math.abs(Z-(y+.5)/S-b);
        const dist=r?Math.hypot(dx,dz)-r:Math.hypot(Math.max(0,dx-w),Math.max(0,dz-d));
        if(dist>=2)continue;
        const i=y*W+x;
        shade[i]=Math.max(shade[i],Math.round(78*(1-Math.max(0,dist)*.5)**3));
      }
    };
    for(const [a,b,w,d] of map.blocks)bake(a,b,w/2,d/2);
    for(const [a,b,r] of map.towers)bake(a,b,r,r,r);
    for(let i=0;i<shade.length;i++){
      const x=i%W,y=Math.floor(i/W);
      const bevel=x%28===1||y%28===1?10:0;
      for(let c=0;c<3;c++)data[i*4+c]=Math.min(255,(data[i*4+c]+bevel)*(1-shade[i]/255));
    }
    return data;
}
