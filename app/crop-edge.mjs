export function shiftEdge([x,y,w,h],edge,delta,width,height){
 const bounds=[x,y,x+w,y+h]
 bounds[edge]+=delta
 const [l,t,r,b]=bounds
 if(l<0||t<0||r>width||b>height||r-l<18||b-t<12)return null
 return [l,t,r-l,b-t]
}
