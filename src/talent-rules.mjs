export function spent(profile, ranks) {
  return profile.nodes.reduce((sum,node) => sum + (ranks[node.id] || 0)*node.cost,0);
}
export function requirement(node,ranks,level=90) {
  const rank=ranks[node.id] || 0;
  if(rank>=node.max)return "MAX_RANK";
  if((node.levels[rank] || 0)>level)return "LEVEL_REQUIRED";
  if(node.parent && !(ranks[node.parent]>0))return "PARENT_REQUIRED";
  if(node.parents?.length && node.parents.reduce((sum,id)=>sum+(ranks[id]||0),0)<node.parentPoints)return "PARENT_REQUIRED";
  if(node.pool.reduce((sum,id)=>sum+(ranks[id]||0),0)<node.minimum)return "POINTS_REQUIRED";
  return null;
}
export function validateBuild(profile,ranks,budget=71,level=90) {
  if(!ranks || typeof ranks!=="object" || Array.isArray(ranks))return false;
  const byId=new Map(profile.nodes.map(n=>[String(n.id),n]));
  for(const [id,rank] of Object.entries(ranks)){
    const node=byId.get(id);
    if(!node || !Number.isInteger(rank) || rank<0 || rank>node.max)return false;
  }
  if(spent(profile,ranks)>budget)return false;
  const reachable={};
  let remaining=Object.values(ranks).reduce((sum,rank)=>sum+rank,0);
  while(remaining){
    let progress=0;
    for(const node of profile.nodes){
      if((reachable[node.id]||0)>=(ranks[node.id]||0) || requirement(node,reachable,level))continue;
      reachable[node.id]=(reachable[node.id]||0)+1;
      --remaining;++progress;
    }
    if(!progress)return false;
  }
  return true;
}
export function changeRank(profile,ranks,id,delta,budget=71,level=90){
  const next={...ranks,[id]:(ranks[id]||0)+delta};
  if(!next[id])delete next[id];
  return validateBuild(profile,next,budget,level)?next:null;
}

// Earlier links used one key for several native race variants.
export function resolveBuildProfile(catalog, key, ranks) {
  const current = catalog.profiles.find(profile => profile.key === key);
  if (!current || validateBuild(current, ranks, catalog.budget, catalog.level)) return current;
  return catalog.profiles.find(profile => profile.legacyKey === key &&
    validateBuild(profile, ranks, catalog.budget, catalog.level)) || current;
}
