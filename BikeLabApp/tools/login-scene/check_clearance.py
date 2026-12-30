# Clearance between every pair of bikes, every frame: oriented boxes on the road.
import sys; sys.argv=['x']
import world as W, numpy as np, itertools
def box(m, hw):
    return np.array([(m@W.Vector((x,y,0))).to_2d()[:] for x,y in ((-.76,-hw),(.94,-hw),(.94,hw),(-.76,hw))])
def seg(p,a,b):
    ab=b-a; t=np.clip(((p-a)@ab)/(ab@ab),0,1); return np.linalg.norm(p-a-t*ab)
def dist(A,B):
    def inside(P,p): c=[np.cross(P[(i+1)%4]-P[i],p-P[i]) for i in range(4)]; return min(c)>0 or max(c)<0
    def cr(a,b,c,d): f=lambda p,q,r:np.sign((q[0]-p[0])*(r[1]-p[1])-(q[1]-p[1])*(r[0]-p[0])); return f(a,b,c)!=f(a,b,d) and f(c,d,a)!=f(c,d,b)
    if any(cr(A[i],A[(i+1)%4],B[j],B[(j+1)%4]) for i in range(4) for j in range(4)): return 0.
    return min(min(seg(p,B[i],B[(i+1)%4]) for p in A for i in range(4)),min(seg(p,A[i],A[(i+1)%4]) for p in B for i in range(4)))
names=[g[0] for g in W.GROUP]; worst={}
for f in range(W.FRAMES):
    r=W.pose(f)[0]; B=[box(m,.23) for m in r]
    for i,j in itertools.combinations(range(3),2):
        d=dist(B[i],B[j]); k=(names[i],names[j])
        if k not in worst or d<worst[k][0]: worst[k]=(d,f)
print({k:(round(float(v[0]),2),v[1]) for k,v in worst.items()})
L=[W.formation(f) for f in range(W.FRAMES)]
print('closest to centre line, m:',round(.95-max(l for q in L for _,l in q),2),' max sideways speed m/s:',round(max(abs(L[(f+1)%W.FRAMES][k][1]-L[f][k][1])*30 for f in range(W.FRAMES) for k in (1,2)),2))
