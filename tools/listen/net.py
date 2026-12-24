import jax, jax.numpy as jnp, numpy as np
C,K,DIL=96,5,[1,1,2,2,4,4]
def init(key,ncl):
    ks=iter(jax.random.split(key,40)); he=lambda s,f: jax.random.normal(next(ks),s)*np.sqrt(2/f)
    bn=lambda: {'g':jnp.ones(C),'b':jnp.zeros(C)}; st=lambda: {'m':jnp.zeros(C),'v':jnp.ones(C)}
    p={'in':he((5,40,C),200),'ibn':bn(),'blk':[{'dw':he((K,1,C),K),'b1':bn(),'pw':he((1,C,C),C),'b2':bn()} for _ in DIL],'out':he((1,C,ncl),C)*.1,'ob':jnp.zeros(ncl)}
    return p,{'ibn':st(),'blk':[{'b1':st(),'b2':st()} for _ in DIL]}
def conv(x,w,s=1,d=1,g=1): return jax.lax.conv_general_dilated(x,w,(s,),[((w.shape[0]-1)*d,0)],rhs_dilation=(d,),feature_group_count=g,dimension_numbers=('NWC','WIO','NWC'))
def dwise(x,w,d):
    T=x.shape[1]; q=jnp.pad(x,((0,0),((K-1)*d,0),(0,0))); return sum(q[:,k*d:k*d+T]*w[k,0] for k in range(K))
def norm(x,p,s,tr):
    if tr: m=x.mean((0,1)); v=x.var((0,1)); s={'m':.98*s['m']+.02*m,'v':.98*s['v']+.02*v}
    else: m,v=s['m'],s['v']
    return (x-m)/jnp.sqrt(v+1e-5)*p['g']+p['b'],s
def fwd(p,s,x,tr=False,key=None):
    x=(x+1.5)/1.0; n={'blk':[]}; x,n['ibn']=norm(conv(x,p['in'],2),p['ibn'],s['ibn'],tr); x=jax.nn.relu(x)
    for q,t,d in zip(p['blk'],s['blk'],DIL):
        y,a=norm(dwise(x,q['dw'],d),q['b1'],t['b1'],tr); y,b=norm(jax.nn.relu(y)@q['pw'][0],q['b2'],t['b2'],tr); x=jax.nn.relu(x+y); n['blk'].append({'b1':a,'b2':b})
    if tr: x=x*jax.random.bernoulli(key,.9,(x.shape[0],1,C))/.9
    return conv(x,p['out'])+p['ob'],n
