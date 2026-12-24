import sys,numpy as np,time
from data import *
part=int(sys.argv[1]); mode=sys.argv[2]; n=int(sys.argv[3])
D=load_syn(); pos={k:D[k] for k in CL if k in D}; phr={k:v for k,v in D.items() if ' ' in k}; neg={k:v for k,v in D.items() if k not in CL and ' ' not in k}
W=[w for w in 'zero one two three four five seven eight nine left right up down go no on off cat dog bird tree house happy wow marvin sheila visual forward follow learn'.split()]
R=load_sc(W+['backward'],'train',500,part)
for k,v in R.items(): neg[k+'_r']=[trim(a) for a in v]
if mode=='final':
    for k,v in load_sc(['stop'],'train',3000,part).items(): pos[k]=list(pos[k])+[trim(a) for a in v]
bg=noises()
m=Mixer(pos,neg,phr,bg,(1000 if mode=="proxy" else 7000)+part).prep({'next':2.2,'back':1.4,'repeat':1.4,'stop':1.1,'six':.5,'bed':.5,'yes':.5})
F=np.zeros((n,398,40),'f2');Y=np.zeros((n,200),'i1');I=np.zeros((n,200),'i1');t=time.time()
for i in range(n): x,l,g=m.stream(); F[i]=logmel(x); Y[i]=l; I[i]=g
np.savez(f'ds_{mode}{part}.npz',F=F,Y=Y,I=I); print(part,n,time.time()-t,np.bincount(Y.ravel()))
