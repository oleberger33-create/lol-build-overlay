// find the smallest enclosing JSON object around position i (string-aware enough for RSC payload)
function enclosing(s,i,levels=1){
  let depth=0,j=i;
  for(;j>=0;j--){const c=s[j];if(c==='}'||c===']')depth++;else if(c==='{'||c==='['){if(depth===0){if(c==='{'&&--levels===0)break;}else depth--;}}
  // forward match
  let d=0,k=j,inStr=false;
  for(;k<s.length;k++){const c=s[k];if(inStr){if(c==='\\')k++;else if(c==='"')inStr=false;continue;}
    if(c==='"')inStr=true;else if(c==='{'||c==='[')d++;else if(c==='}'||c===']'){d--;if(d===0)break;}}
  return s.slice(j,k+1);
}
function objsWithKey(s,key,levels=1){const out=[];let i=-1;while((i=s.indexOf(`"${key}":`,i+1))>=0){try{out.push(JSON.parse(enclosing(s,i,levels)))}catch(e){out.push({_err:e.message})}}return out;}
module.exports={enclosing,objsWithKey};
