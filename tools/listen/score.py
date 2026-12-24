import sys,pickle,json,difflib; from data import *; from net import *
p,s=pickle.load(open(sys.argv[1],'rb')); f=jax.jit(lambda x:jax.nn.softmax(fwd(p,s,x)[0])); NAMES=CL
def probs(xs):
    L=max(len(x) for x in xs); L+=(-(L-400)//160%2)*160; X=np.stack([np.pad(x,(0,L-len(x))) for x in xs]); return np.asarray(f(logmel(X.astype('f4'))))
def detect(P,T,use):
    out=[];armed=True;last=-99;low=0
    for i in range(1,len(P)):
        q=(P[i]+P[i-1])/2; k=use[int(np.argmax(q[[u+1 for u in use]]))]; v=q[k+1]
        if armed and v>T and i-last>8: out.append((NAMES[k],i)); armed=False; last=i; low=0
        elif not armed:
            low=low+1 if v<.35 else 0
            if low>=2: armed=True
    return out
bg=noises(); r=np.random.default_rng(5)
def wrap(a,lv=.004): a=a.astype('f4')/32768; a=a/(np.abs(a).max()+1e-4)*.4; n=bg[r.integers(len(bg))]; o=r.integers(0,len(n)-48000); x=n[o:o+len(a)+24000]; return np.concatenate([np.zeros(12000,'f4'),a,np.zeros(12000,'f4')])+x/(x.std()+1e-6)*lv
if __name__=='__main__':
    use4=[0,1,2,3]; real=load_sc(['stop','six','bed','yes'],'test',400); neg=load_sc('zero one two three four five seven eight nine left right up down go no on off cat dog bird tree house happy wow marvin sheila'.split(),'test',60)
    PR={w:probs([wrap(a) for a in v]) for w,v in real.items()}; NG=[]; 
    for w,v in neg.items(): q=probs([wrap(a) for a in v]); NG+=[(w,x) for x in q]
    meta=json.load(open('meta.json')); SY=[(n,w,probs([sf.read(f'wav/{n}.wav',dtype='float32')[0]])[0]) for n,w in meta]
    for T in (.5,.7,.85):
        o=[]
        for w,q in PR.items(): u=[CL.index(w)]; h=[len(detect(x,T,u)) for x in q]; o.append(f'{w} {np.mean([a>=1 for a in h]):.3f} (double {np.mean([a>1 for a in h]):.3f})')
        fa=[(w,d[0][0]) for w,x in NG for d in [detect(x,T,use4)] if d]
        import collections; print('T',T,'REAL',', '.join(o),'| false on real words',f'{len(fa)}/{len(NG)}',collections.Counter(fa).most_common(4))
        R={}
        for n,w,x in SY:
            g=[a for a,_ in detect(x,T,use4)]; a=R.setdefault(n.rstrip('0123456789'),[0,0,0]); a[0]+=len(w); a[1]+=len(g); a[2]+=sum(b.size for b in difflib.SequenceMatcher(None,w,g,False).get_matching_blocks())
        print('   SYN',{k:f'{v[2]}/{v[0]} fired {v[1]}' for k,v in R.items()})
