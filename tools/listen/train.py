import sys,glob,time,pickle,optax; from net import *
mode=sys.argv[1]; secs=float(sys.argv[2]); init_from=sys.argv[3] if len(sys.argv)>3 else None
Z=[np.load(f) for f in sorted(glob.glob('ds_*?.npz' if mode=='final' else f'ds_{mode}?.npz'))]; F=np.concatenate([z['F'] for z in Z]); Y=np.concatenate([z['Y'] for z in Z])[:,:199]; I=np.concatenate([z['I'] for z in Z])[:,:199]; print(F.shape,flush=True)
ncl=8; p,s=init(jax.random.key(0),ncl); STEPS=int(sys.argv[4]) if len(sys.argv)>4 else 4000
if init_from: p,s=pickle.load(open(init_from,'rb'))
opt=optax.chain(optax.clip_by_global_norm(1.),optax.adamw(optax.cosine_onecycle_schedule(STEPS,3e-3 if not init_from else 1e-3,.15),weight_decay=1e-3)); o=opt.init(p)
def loss(p,s,x,y,g,k):
    l,s=fwd(p,s,x,True,k); w=jnp.where(y>0,3.,1.)*(1-g); w=w.at[:,:15].set(0.); c=optax.softmax_cross_entropy(l,optax.smooth_labels(jax.nn.one_hot(y,ncl),.02)); return (c*w).sum()/w.sum(),s
@jax.jit
def step(p,s,o,x,y,g,k): (l,s),G=jax.value_and_grad(loss,has_aux=True)(p,s,x,y,g,k); u,o=opt.update(G,o,p); return optax.apply_updates(p,u),s,o,l
r=np.random.default_rng(0); k=jax.random.key(1); t=time.time(); L=[]
for i in range(STEPS):
    b=r.integers(0,len(F),64); x=F[b].astype('f4')
    for j in range(64):
        a=r.integers(0,40); x[j,:,a:a+r.integers(0,6)]=-2.; a=r.integers(0,390); x[j,a:a+r.integers(0,5)]=-2.
    k,q=jax.random.split(k); p,s,o,l=step(p,s,o,x,Y[b].astype('i4'),I[b].astype('f4'),q); L.append(l)
    if i%500==499: pickle.dump(jax.tree.map(np.asarray,(p,s)),open(f'm_{mode}.pkl','wb'))
    if i%200==199: print(i+1,float(np.mean([float(v) for v in L[-200:]])),round(time.time()-t),flush=True)
    if time.time()-t>secs: print('time'); break
pickle.dump(jax.tree.map(np.asarray,(p,s)),open(f'm_{mode}.pkl','wb')); print('saved')
